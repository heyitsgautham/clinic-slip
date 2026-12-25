// Finds the model's words in the stored text. What comes back is always sliced from the text itself.
import type { Segment } from "@/domain/types";

/** A numbered line as the model sees it, and where it sits in its segment. */
export type Line = { no: number; segment: Segment; start: number; text: string };

export type Span = { segmentId: string; start: number; end: number };

const LONG_LINE = 240;

/** Numbers every line, and breaks a long unbroken line at sentence ends so quotes can point somewhere. */
export function toLines(segments: Segment[]): Line[] {
  const lines: Line[] = [];
  for (const segment of segments) {
    for (const row of segment.text.matchAll(/[^\n]+/g)) {
      const pieces = row[0].length > LONG_LINE ? row[0].matchAll(/.+?(?:[.?!।](?=\s)|$)/gu) : [Object.assign([row[0]], { index: 0 })];
      for (const piece of pieces) {
        const text = piece[0];
        const lead = text.length - text.trimStart().length;
        if (text.trim()) lines.push({ no: lines.length + 1, segment, start: row.index + piece.index + lead, text: text.trim() });
      }
    }
  }
  return lines;
}

/** A listening service sometimes writes "TabletAzithral" as one word. Only a form word may be split off like that. */
const FORM = "tablets?|tab(?!let)|capsules?|cap(?!sule)|syrup|syp|injection|inj(?!ection)|ointment|cream|drops|lotion|inhaler|spray|टैबलेट|कैप्सूल|सिरप|इंजेक्शन|மாத்திரை|டேப்லெட்";
const isForm = new RegExp(`^(?:${FORM})$`, "iu");

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Matches the same letters and digits in the same order, whatever the case, spacing or punctuation.
 * "5" never matches inside "650", "0.5" or "1/5", because half a number is a wrong number.
 * `gap` allows that many extra words in between, so "roz raat ko" finds "roz ek raat ko".
 */
export function pattern(words: string, gap = 0): RegExp | null {
  const tokens = words.normalize("NFC").match(/\p{N}+(?:[.,/]\p{N}+)*|[\p{L}\p{M}]+/gu);
  if (!tokens) return null;
  const digit = (s: string | undefined) => /\p{N}/u.test(s ?? "");
  const first = tokens[0];
  const last = tokens[tokens.length - 1];
  const before = digit(first[0]) ? "(?<!\\p{N}|\\p{N}[.,/]|(?<!\\p{L})\\.)" : `(?:(?<![\\p{L}\\p{M}])|(?<=(?<![\\p{L}\\p{M}])(?:${FORM})))`;
  const after = digit(last[last.length - 1]) ? "(?!\\p{N}|[.,/]\\p{N})" : isForm.test(last) ? "" : "(?![\\p{L}\\p{M}])";
  return new RegExp(before + tokens.map(escape).join(gap ? `[^\\p{L}\\p{M}\\p{N}]*(?:[\\p{L}\\p{M}\\p{N}]+[^\\p{L}\\p{M}\\p{N}]+){0,${gap}}` : "[^\\p{L}\\p{M}\\p{N}]*") + after, "iu");
}

function inLine(line: Line, re: RegExp): Span | null {
  const m = re.exec(line.text);
  return m && { segmentId: line.segment.id, start: line.start + m.index, end: line.start + m.index + m[0].length };
}

/** Looks in the line the model named, then in its whole segment, then in the rest of the visit. */
export function locate(words: string, lines: Line[], no?: number, gap = 0): Span | null {
  const re = pattern(words, gap);
  if (!re) return null;
  const named = lines.find((l) => l.no === no);
  if (named) {
    const hit = inLine(named, re);
    if (hit) return hit;
    const m = re.exec(named.segment.text);
    if (m) return { segmentId: named.segment.id, start: m.index, end: m.index + m[0].length };
  }
  // Nearest line first, because a misnumbered line is usually off by one.
  const order = named ? [...lines].sort((a, b) => Math.abs(a.no - named.no) - Math.abs(b.no - named.no)) : lines;
  for (const line of order) {
    const hit = inLine(line, re);
    if (hit) return hit;
  }
  return null;
}

/**
 * For a long quote with a word changed ("my tonsils" for "your tonsils"): the longest unbroken part that was really said.
 * It must be more than half of the quote. What it returns is still the text's own words.
 */
export function locateMost(words: string, lines: Line[], no?: number): Span | null {
  const named = lines.filter((l) => l.no === no);
  const parts = words.trim().split(/\s+/);
  if (!named.length || parts.length < 5) return null;
  for (let size = parts.length - 1; size > parts.length / 2; size--) {
    for (let from = 0; from + size <= parts.length; from++) {
      const hit = locate(parts.slice(from, from + size).join(" "), named, no);
      if (hit) return hit;
    }
  }
  return null;
}
