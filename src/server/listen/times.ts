import type { Heard } from "@/domain/types";

type Words = NonNullable<Heard["words"]>;

const plain = (word: string) =>
  word.normalize("NFD").toLowerCase().replace(/\u093c/g, "").replace(/\u0901/g, "\u0902").replace(/[^\p{L}\p{M}\p{N}]/gu, "");

/**
 * Gives one listener's words the times another listener measured for the same sound, so a line can replay its moment.
 * Words both wrote the same way are pinned. The rest are spread evenly between the pinned ones on either side.
 */
export function borrowTimes(text: string, timed: Words): Words {
  const words = text.split(/\s+/).filter(Boolean);
  if (!words.length || !timed.length) return [];
  const a = words.map(plain);
  const b = timed.map((w) => plain(w.text));

  // Longest run of matches in order.
  const best = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      best[i][j] = a[i] && a[i] === b[j] ? best[i + 1][j + 1] + 1 : Math.max(best[i + 1][j], best[i][j + 1]);
    }
  }
  const out: Words = [];
  let i = 0;
  let j = 0;
  let from = timed[0].startMs;
  let loose: string[] = [];
  const settle = (until: number) => {
    const step = Math.max(0, until - from) / Math.max(1, loose.length);
    loose.forEach((w, n) => out.push({ text: w, startMs: Math.round(from + n * step), endMs: Math.round(from + (n + 1) * step) }));
    loose = [];
  };
  while (i < a.length && j < b.length) {
    if (a[i] && a[i] === b[j] && best[i][j] === best[i + 1][j + 1] + 1) {
      settle(timed[j].startMs);
      out.push({ text: words[i], startMs: timed[j].startMs, endMs: timed[j].endMs });
      from = timed[j].endMs;
      i++;
      j++;
    } else if (best[i + 1][j] >= best[i][j + 1]) loose.push(words[i++]);
    else j++;
  }
  loose.push(...words.slice(i));
  settle(timed[timed.length - 1].endMs);
  return out;
}
