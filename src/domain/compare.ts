// Lines up two listeners' words and says where they disagree. A difference is always shown, never settled here.

import type { Evidence, Segment } from "./types";
import { find, key, plain, sound, alike, tokens, type Token } from "./text";
import { withoutForm } from "./medicines";
import { NEGATION, STOP_WORDS } from "./parse";

/** The other listeners' words for a segment, leaving out the one the pad reads. */
export function otherListeners(seg: Segment): { listener: string; text: string }[] {
  if (seg.source === "text" || seg.source === "photo") return [];
  const own = plain(seg.text);
  let skipped = false;
  return seg.heard
    .filter((h) => {
      if (h.error || !h.text.trim()) return false;
      if (!skipped && plain(h.text) === own) return !(skipped = true);
      return true;
    })
    .map((h) => ({ listener: h.listener, text: h.text }));
}
/** True when speech was heard by one listener only, so nothing could be compared. */
export const heardOnce = (seg: Segment) => (seg.source === "mic" || seg.source === "upload") && seg.heard.filter((h) => !h.error && h.text.trim()).length < 2;

function cost(a: Token, b: Token): number {
  if (a.n !== undefined || b.n !== undefined) return a.n === b.n ? 0 : a.n !== undefined && b.n !== undefined ? 0.7 : 1.3;
  if (a.c === b.c) return 0;
  const s = alike(sound(a.c), sound(b.c));
  return s > 0.5 ? (1 - s) * 1.2 : 1.3;
}

/** For each of our words, the matching word in the other text, or -1. */
export function align(a: Token[], b: Token[]): number[] {
  const gap = 0.65;
  const rows = a.length + 1;
  const cols = b.length + 1;
  const d = new Float64Array(rows * cols);
  for (let i = 1; i < rows; i++) d[i * cols] = i * gap;
  for (let j = 1; j < cols; j++) d[j] = j * gap;
  for (let i = 1; i < rows; i++)
    for (let j = 1; j < cols; j++) d[i * cols + j] = Math.min(d[(i - 1) * cols + j - 1] + cost(a[i - 1], b[j - 1]), d[(i - 1) * cols + j] + gap, d[i * cols + j - 1] + gap);
  const map = new Array<number>(a.length).fill(-1);
  let i = a.length;
  let j = b.length;
  while (i > 0 && j > 0) {
    const here = d[i * cols + j];
    if (Math.abs(here - d[(i - 1) * cols + j - 1] - cost(a[i - 1], b[j - 1])) < 1e-9) {
      map[i - 1] = j - 1;
      i--;
      j--;
    } else if (Math.abs(here - d[(i - 1) * cols + j] - gap) < 1e-9) i--;
    else j--;
  }
  return map;
}

/** The other listener's words for a stretch of ours, taking in anything they heard at its edges. */
export function theirWords(ours: string, theirs: string, start: number, end: number): string {
  // Commas and full stops differ between listeners and mean nothing here.
  const spoken = (text: string) => tokens(text).filter((t) => /[\p{L}\p{N}½¼¾%]/u.test(t.c));
  const a = spoken(ours);
  const b = spoken(theirs);
  if (!b.length) return "";
  const map = align(a, b);
  const inside = a.map((t, i) => (t.start < end && t.end > start ? i : -1)).filter((i) => i >= 0);
  if (!inside.length) return "";
  let from = -1;
  for (let i = inside[0] - 1; i >= 0 && from < 0; i--) from = map[i];
  let to = b.length;
  for (let i = inside[inside.length - 1] + 1; i < a.length; i++)
    if (map[i] >= 0) {
      to = map[i];
      break;
    }
  if (to - from <= 1) return "";
  return theirs.slice(b[from + 1].start, b[to - 1].end);
}

/** True when the other text holds this name somewhere, whatever the spelling or script. */
export function mentions(text: string, name: string): boolean {
  const want = sound(name);
  const k = key(name);
  const t = tokens(text);
  for (let i = 0; i < t.length; i++)
    for (let n = 1; n <= 3 && i + n <= t.length; n++) {
      const words = text.slice(t[i].start, t[i + n - 1].end);
      const bare = n === 1 ? withoutForm(words) : words;
      if (key(words) === k || key(bare) === k || (sound(words) === want && want.length > 2) || (/[^\x00-\x7F]/.test(words) && alike(sound(words), want) >= 0.88)) return true;
    }
  return false;
}

const DOUBLE_NO = "(?:band|bandh|stop|बंद) (?:mat|na|nahi|मत|न|नहीं)(?! (?:ho|हो))|(?:don't|dont|do not|never|mat|nahi|मत) (?:stop|band|discontinue|बंद)|niruththa(?:athe|vendam)|நிறுத்த வேண்டாம்";
/** Heard "don't stop" or "band mat karna". */
export const saysKeepGoing = (text: string) => !!find(plain(text), DOUBLE_NO);

/** A lone "na" ends a question in Hindi. Only before a verb, as in "na lein", does it say no. */
const FORBIDS = "le|lo|len|lein|lena|leni|de|do|den|dena|deni|kha|khaen|khaye|khana|kare|karen|karna|ho|ले|लो|लें|लेना|लेनी|दें|देना|खाएं|खाना|करें|करना|हो";
/** How many words say no, and stop too unless told otherwise. */
export const noCount = (text: string, stops = true) => {
  const words = plain(text).trim().split(" ");
  return words.filter((w, i) => (find(` ${w} `, "na|ना|न") ? !!find(` ${words[i + 1] ?? ""} `, FORBIDS) : !!find(` ${w} `, stops ? `${NEGATION}|${STOP_WORDS}` : NEGATION))).length;
};
export const saysStop = (text: string) => !!find(plain(text), STOP_WORDS);

export function negationDiffers(seg: Segment, e: Evidence): string | null {
  const ours = noCount(seg.text.slice(e.start, e.end)) % 2;
  for (const o of otherListeners(seg)) {
    const theirs = theirWords(seg.text, o.text, e.start, e.end);
    if (theirs && noCount(theirs) % 2 !== ours) return theirs;
  }
  return null;
}
