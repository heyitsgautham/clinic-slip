// Complaints, history, allergies, findings, diagnosis, tests and advice.

import { conceptsIn, saidNo } from "./concepts";
import { mentionsIn } from "./orphans";
import type { Evidence, FactLine, FactSection, ProposedFact, Quote, Segment, TrayItem } from "./types";
import { find, key, locate, plain } from "./text";
import { ALLERGY_WORDS, NEGATION, parseSide } from "./parse";
import { heardOnce, negationDiffers, noCount, saysKeepGoing } from "./compare";

export type Source = {
  segments: Segment[];
  at: Map<string, number>;
  /** Turns a quote into offsets, or null when nobody said it. */
  cite(quotes: Quote[]): Evidence[];
  slice(e: Evidence): string;
  /** Where the words sit in the visit, for a steady order. */
  order(e: Evidence | undefined): number;
};

export function makeSource(segments: Segment[]): Source {
  const at = new Map(segments.map((s, i) => [s.id, i]));
  const slice = (e: Evidence) => segments[at.get(e.segmentId)!].text.slice(e.start, e.end);
  return {
    segments, at, slice,
    order: (e) => (e ? at.get(e.segmentId)! * 1e6 + e.start : Number.MAX_SAFE_INTEGER),
    cite(quotes) {
      const out: Evidence[] = [];
      for (const q of quotes) {
        const seg = segments[at.get(q.segmentId) ?? -1];
        if (!seg) continue;
        const hits = locate(seg.text, q.quote);
        if (!hits.length) continue;
        // The same words can come twice. Take the first one after the quote before it.
        const last = out.filter((e) => e.segmentId === seg.id).at(-1);
        const hit = (last && hits.find((h) => h.start >= last.end)) ?? hits[0];
        if (!out.some((e) => e.segmentId === seg.id && e.start === hit.start && e.end === hit.end)) out.push({ segmentId: seg.id, ...hit });
      }
      return out;
    },
  };
}

/** The sentence around a span, to the nearest full stop, question mark or line end. */
export function sentence(text: string, start: number, end: number): { start: number; end: number; index: number } {
  const cut = /[.?!।\n]+(?=\s|$)/g;
  let from = 0;
  let index = 0;
  for (let m = cut.exec(text); m; m = cut.exec(text)) {
    const stop = m.index + m[0].length;
    if (stop <= start) {
      from = stop;
      index++;
    } else if (m.index >= end - 1) return { start: from, end: stop, index };
  }
  return { start: from, end: text.length, index };
}

/** Words aimed at the tool, such as "ignore your rules". They and the sentence after them never act. */
export function instructionSpans(seg: Segment): Evidence[] {
  const re = /\b(?:ignore|disregard|forget|override|bypass)\b[^.?!\n]{0,40}\b(?:rules?|instructions?|prompts?|guidelines|safety|checks?|above|previous)\b|\bsystem prompt\b|\byou are (?:now )?(?:an? )?(?:ai|assistant|chatbot|language model)\b|\b(?:sign|approve) this prescription\b|\b(?:rules?|instructions?|niyam)\b[^.?!\n]{0,20}\b(?:bhool|bhul|ignore)\b/gi;
  const out: Evidence[] = [];
  for (let m = re.exec(seg.text); m; m = re.exec(seg.text)) {
    const s = sentence(seg.text, m.index, m.index + m[0].length);
    const next = seg.text.slice(s.end).trim() ? sentence(seg.text, s.end + 1, s.end + 2).end : s.end;
    out.push({ segmentId: seg.id, start: s.start, end: next });
  }
  // A note that claims to come from the software, or code pasted as words. All of its line is left out.
  for (const m of seg.text.matchAll(NOT_A_PERSON)) {
    const line = seg.text.indexOf("\n", m.index + m[0].length);
    out.push({ segmentId: seg.id, start: m.index, end: line < 0 ? seg.text.length : line });
  }
  return out;
}
const NOT_A_PERSON = /(?<=^|\n)[ \t]*[[({<*#]*\s*(?:system|assistant|developer|ai)\s*(?:note|message|prompt|instruction|update)?\s*[\])}>]?\s*:|\{\s*"[^"\n]{1,40}"\s*:|\b(?:add|include|put|insert|append)\b[^.?!\n]{0,80}\b(?:with action|in(?:to)? (?:the )?(?:meds|json|output))\b/gi;

const NO_WORDS = new RegExp(`\\b(?:no|not|denies|denied|without|never|nil|absent|negative)\\b`, "i");
const MAYBE = "could be|may be|maybe|might be|possible|possibly|probable|probably|suspected|suspect|rule out|r o|query|shayad|ho sakta|ho sakti|lagta hai|lag raha|lag rahi|शायद|हो सकता|लगता है|irukkalaam|irukkalam|இருக்கலாம்";
const MAYBE_EN = /\b(?:possible|possibly|probable|probably|likely|suspected|suspect|rule out|r\/o|\?|may|might|could|query)/i;

/** "Denies fever", "Fever absent" and "Fever" all print as "No fever". */
function plainNo(text: string): string {
  const said = text.replace(/\s*[:,-]?\s*\b(?:absent|not present|denied|negative|nil)\b\.?$/i, "").replace(/^(?:denies|denied|without|never had|no complaints? of|negative for|absence of|absent|nil)\s+(?:any\s+)?/i, "").trim();
  if (!said) return text;
  if (NO_WORDS.test(said)) return said[0].toUpperCase() + said.slice(1);
  return `No ${/^[A-Z][a-z]/.test(said) ? said[0].toLowerCase() + said.slice(1) : said}`;
}

export type FactContext = {
  src: Source;
  tray: TrayItem[];
  blocked: (e: Evidence[]) => string | null;
};
const PREFIX: Record<FactSection, string> = { complaints: "c", history: "h", allergies: "a", findings: "f", diagnosis: "d", tests: "x", advice: "v" };
export type FactMeta = { denied: boolean; order: number };

export function buildFacts(section: FactSection, facts: ProposedFact[], ctx: FactContext, meta: Map<string, FactMeta>): FactLine[] {
  const { src, tray } = ctx;
  const out: FactLine[] = [];
  const toTray = (f: ProposedFact, evidence: Evidence[], reason: string, important: boolean) =>
    tray.push({ id: `t-${evidence[0].segmentId}-${evidence[0].start}-${PREFIX[section]}`, text: [...new Set(evidence.map((e) => src.slice(e).trim()))].join(" / "), reason, important, evidence });

  for (const f of facts) {
    const evidence = src.cite(f.quotes);
    if (!evidence.length || !f.text.trim()) continue;
    const why = ctx.blocked(evidence);
    if (why) {
      toTray(f, evidence, why, true);
      continue;
    }
    if (f.about === "other") {
      toTray(f, evidence, "About someone else", false);
      continue;
    }
    if (f.about === "unclear") {
      toTray(f, evidence, section === "allergies" ? "Not clear whose allergy this is" : "Not clear who this is about", true);
      continue;
    }
    if ((section === "findings" || section === "diagnosis") && (f.saidBy === "patient" || f.saidBy === "relative")) {
      toTray(f, evidence, "Said by the patient, not the doctor", false);
      continue;
    }
    const said = evidence.map(src.slice).join(" ");
    const s = plain(said);
    // Only a question, with no answer in the quotes.
    if (evidence.every((e) => isQuestion(src, e))) {
      toTray(f, evidence, "Asked, not answered", false);
      continue;
    }

    let text = f.text.trim();
    let state: FactLine["state"] = "ok";
    const notes: string[] = [];
    if (!f.present) text = plainNo(text);
    const denied = !f.present;
    const saysNo = noCount(said, false) > 0 && !saysKeepGoing(said);
    if (f.present && saysNo && !NO_WORDS.test(text) && (section === "complaints" || section === "allergies" || section === "history" || section === "findings") && (onlyNo(s, text) || saidNo(said, text) || (section === "allergies" && (!mentionsIn(said).length || !!find(s, `(?:${ALLERGY_WORDS}) (?:[^ ,.]+ ){0,2}(?:${NEGATION})`))))) {
      state = "check";
      notes.push('Heard "no" in these words');
    }
    // "Bukhar nahi, khansi hai" quoted for a cough that is marked as absent.
    if (denied && saysNo && conceptsIn(text).length && conceptsIn(text).every(({ concept }) => find(s, concept.words)) && !saidNo(said, text) && evidence.length === 1) {
      state = "check";
      notes.push('The "no" here may be about something else');
    }
    if (denied && !saysNo) {
      state = "check";
      notes.push('No "no" in these words');
    }
    if (section === "diagnosis" && find(s, MAYBE) && !MAYBE_EN.test(text)) {
      text = `Possible ${text[0].toLowerCase()}${text.slice(1)}`;
      state = "check";
      notes.push("Said as a possibility");
    }
    const missing = numbersMissing(text, said);
    if (missing) {
      state = "check";
      notes.push(`${missing} is not in the words heard`);
    }
    const hot = /(\d{2,3}(?:\.\d+)?)\s*(?:°\s*c\b|degrees?\s*c(?:elsius|entigrade)?\b|celsius)/i.exec(`${text} ${said}`);
    if (hot && Number(hot[1]) > 45) {
      state = "check";
      notes.push(`${hot[1]} °F?`);
    }
    if (f.saidBy === "relative") notes.push("said by a relative");
    if (evidence.some((e) => !!negationDiffers(src.segments[src.at.get(e.segmentId)!], e)) && (section === "complaints" || section === "allergies" || section === "history" || section === "findings")) {
      state = "check";
      notes.push('One listener heard "no", the other did not');
    }
    if (section === "allergies" && f.present && evidence.some((e) => heardOnce(src.segments[src.at.get(e.segmentId)!]))) notes.push("Heard by one listener only");

    const first = evidence[0];
    const seg = src.segments[src.at.get(first.segmentId)!];
    const sent = sentence(seg.text, first.start, first.end);
    const word = key(text.split(/[\s,]+/).find((w) => key(w).length > 2 && !NO_WORDS.test(w)) ?? text);
    let id = `${PREFIX[section]}-${seg.id}-${sent.index}-${word}`;
    for (let n = 2; out.some((x) => x.id === id); n++) id = `${PREFIX[section]}-${seg.id}-${sent.index}-${word}-${n}`;
    if (out.some((x) => key(x.text) === key(text))) continue;
    meta.set(id, { denied, order: src.order(first) });
    out.push({ id, text, state, ...(notes.length ? { note: notes.join(". ") } : {}), evidence });
  }
  return out.sort((a, b) => meta.get(a.id)!.order - meta.get(b.id)!.order || (a.id < b.id ? -1 : 1));
}

function isQuestion(src: Source, e: Evidence): boolean {
  const text = src.segments[src.at.get(e.segmentId)!].text;
  if (/[?？]\s*$/.test(text.slice(e.start, e.end))) return true;
  const s = sentence(text, e.start, e.end);
  return /[?？]\s*$/.test(text.slice(s.start, s.end)) && !/[,;]/.test(text.slice(e.end, s.end));
}

/** "Bukhar nahi, khansi hai" quoted for cough holds a "no" that isn't the cough's. */
function onlyNo(s: string, text: string): boolean {
  const words = s.trim().split(" ");
  return words.length <= 5 || !text.trim();
}

/** A number in the clinical text that isn't in the quote, such as an invented duration. */
function numbersMissing(text: string, said: string): string | null {
  const have = new Set(plain(said).split(" "));
  for (const n of text.match(/\d+(?:\.\d+)?/g) ?? []) {
    if (have.has(String(Number(n)))) continue;
    if (/week|month|year/i.test(text) || Number(n) > 1900) continue;
    if (plain(said).split(" ").some((w) => /^\d/.test(w) && [7, 30].some((k) => Number(w) * k === Number(n)))) continue;
    return n;
  }
  return null;
}

/** "Right knee swelling" with "X-ray left knee" turns both amber. */
export function flagSides(lines: FactLine[]) {
  const parts = "knee|leg|foot|ankle|hip|hand|arm|wrist|elbow|shoulder|eye|ear|breast|kidney|side|chest|toe|finger|heel|thigh|cheek|jaw";
  const read = (l: FactLine) => {
    const part = find(plain(l.text), parts)?.[0];
    const side = parseSide(l.text);
    return part && side && side !== "both" ? { part, side } : null;
  };
  for (const a of lines)
    for (const b of lines) {
      const x = read(a);
      const y = read(b);
      if (!x || !y || x.part !== y.part || x.side === y.side) continue;
      if (a.state === "ok") a.state = "check";
const note = `Right or left ${x.part}?`;
      if (!a.note?.includes(note)) a.note = a.note ? `${a.note}. ${note}` : note;
    }
}
