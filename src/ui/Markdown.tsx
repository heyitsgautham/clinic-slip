// Shows a results file as it was written: headings, tables, lists, code and plain paragraphs. Nothing else is needed here.

import type { ReactNode } from "react";

function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g).map((part, i) => {
    if (part.startsWith("**")) return <strong key={i}>{part.slice(2, -2)}</strong>;
    if (part.startsWith("`")) return <code key={i}>{part.slice(1, -1)}</code>;
    const link = /^\[([^\]]+)\]\((https?:[^)]+)\)$/.exec(part);
    if (link)
      return (
        <a key={i} href={link[2]}>
          {link[1]}
        </a>
      );
    // A link to a file in the repo has nowhere to go from here, so only its words are shown.
    return /^\[([^\]]+)\]\(/.exec(part)?.[1] ?? part;
  });
}

const cells = (row: string) =>
  row
    .trim()
    .replace(/^\||\|$/g, "")
    .split(/(?<!\\)\|/)
    .map((c) => c.trim().replace(/\\\|/g, "|"));

type Block = { kind: "heading" | "table" | "list" | "code" | "text"; lines: string[]; level?: number };

export function blocksOf(source: string): Block[] {
  const blocks: Block[] = [];
  let code: Block | null = null;
  for (const line of source.split(/\r?\n/)) {
    if (line.startsWith("```")) {
      if (code) code = null;
      else blocks.push((code = { kind: "code", lines: [] }));
      continue;
    }
    if (code) {
      code.lines.push(line);
      continue;
    }
    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    if (heading) {
      blocks.push({ kind: "heading", level: heading[1].length, lines: [heading[2]] });
      continue;
    }
    if (!line.trim()) {
      blocks.push({ kind: "text", lines: [] });
      continue;
    }
    const kind = line.trimStart().startsWith("|") ? "table" : /^\s*([-*]|\d+\.)\s+/.test(line) ? "list" : "text";
    const last = blocks.at(-1);
    if (last?.kind === kind && last.lines.length) last.lines.push(line);
    else if (last?.kind === "list" && kind === "text" && /^\s{2,}/.test(line)) last.lines[last.lines.length - 1] += ` ${line.trim()}`;
    else blocks.push({ kind, lines: [line] });
  }
  return blocks.filter((b) => b.lines.length);
}

/** Each table is named after the heading above it, because a screen reader lists them all and has to tell them apart. */
function tableName(blocks: Block[], at: number): string {
  const heading = blocks.slice(0, at).findLast((b) => b.kind === "heading");
  const number = blocks.slice(0, at + 1).filter((b) => b.kind === "table").length;
  return `${heading ? `${heading.lines[0].replace(/[*`]/g, "")}, table` : "Table"} ${number}`;
}

/** Headings start under the page's own, so the outline stays in order. */
export function Markdown({ source, under = 2 }: { source: string; under?: number }) {
  const blocks = blocksOf(source);
  return blocks.map((b, i) => {
    switch (b.kind) {
      case "heading": {
        const Tag = `h${Math.min(6, Math.max(under + 1, (b.level ?? 1) + under - 1))}` as "h3" | "h4" | "h5" | "h6";
        return <Tag key={i}>{inline(b.lines[0])}</Tag>;
      }
      case "code":
        return (
          <pre key={i} tabIndex={0}>
            <code>{b.lines.join("\n")}</code>
          </pre>
        );
      case "list": {
        const Tag = /^\s*\d/.test(b.lines[0]) ? "ol" : "ul";
        return (
          <Tag key={i}>
            {b.lines.map((l, n) => (
              <li key={n}>{inline(l.replace(/^\s*([-*]|\d+\.)\s+/, ""))}</li>
            ))}
          </Tag>
        );
      }
      case "table": {
        const [head, ...rest] = b.lines;
        const body = rest.filter((r) => !/^[\s|:-]+$/.test(r));
        return (
          <div key={i} className="wide-table" tabIndex={0} role="region" aria-label={tableName(blocks, i)}>
            <table>
              <thead>
                <tr>
                  {cells(head).map((c, n) =>
                    // An empty corner is not a heading for anything.
                    c ? (
                      <th key={n} scope="col">
                        {inline(c)}
                      </th>
                    ) : (
                      <td key={n} />
                    ),
                  )}
                </tr>
              </thead>
              <tbody>
                {body.map((r, n) => (
                  <tr key={n}>
                    {cells(r).map((c, m) => (
                      <td key={m}>{inline(c)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      }
      default:
        return <p key={i}>{b.lines.map((l, n) => [n > 0 ? " " : "", ...inline(l)])}</p>;
    }
  });
}
