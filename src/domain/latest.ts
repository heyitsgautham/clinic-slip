// "How much are you taking?" "Mixtard 20 in the morning and 14 at night." "Make it 20 morning and 10 night."
// The order is the doctor's last sentence. The page once joined the patient's old dose to the doctor's next words, and printed the 14.
// This runs before any field is read. It takes the old telling out of the order, and reads the dose from the later words.

import type { Evidence, ProposedMedicine } from "./types";
import { sentence, type Source } from "./facts";
import { asksSomething, tellsOfTaking, theirOwnWords } from "./leftovers";
import { pin, sameRate } from "./line";
import { parseQuantity, parseStrength, parseTiming, UNIT_WORDS } from "./parse";
import { find, plain, speakerAt, tokens } from "./text";

/** The doctor sets a dose: "make it 22", "ab 28 kar do", "from today two in the morning". */
const SETS = "make it|make that|make this|now take|take only|only take|then take|change (?:it |this )?to|reduce (?:it |this )?to|increase (?:it |this )?to|bring (?:it )?(?:down |up )?to|cut (?:it )?(?:down )?to|cut (?:it )?to|raise (?:it )?to|go to|step up to|from (?:today|tonight|now|tomorrow)|let us do|let's do|we will do|start taking|ab|ab se|abhi se|aaj se|kar do|kar dete|kar dijiye|kar lo|karo|kijiye|le lo|lijiye|kar denge|kar dein|अब|कर दो|कर देते|कर देंगे|कर दें|कर दीजिए|कर लो|लीजिए|आज से|inimel|inime|maathunga|pannunga|podunga|edunga|இனிமே|இனிமேல்|மாத்துங்க|பண்ணுங்க|போடுங்க|எடுங்க";
const REPLACES = "not|no|sorry|actually|instead|nahi|nahin|mat|hata|hatake|galat|illa|illai|vendam|badhila|नहीं|मत|हटा|सॉरी|இல்ல|இல்லை|வேண்டாம்|பதிலா";
/** "Increase the night dose by 4 units" needs the old dose to mean anything, so nothing is worked out from it. */
const BY = "(?:increase|increased|raise|add|reduce|decrease|lower|cut|badha|badhao|badhakar|ghata|ghatao|बढ़ा|बढ़ाओ|घटा|घटाओ)(?: [^ ]+){0,4} (?:by )?\\d+(?:\\.\\d+)?|\\d+(?:\\.\\d+)? (?:units? )?(?:more|less|extra|badha|badhao|ghata|ghatao|zyada|kam|बढ़ा|घटा|ज्यादा|कम)|by \\d+(?:\\.\\d+)? ";
const IF = /^\s*(?:doctor\s*:\s*)?(?:and |but |aur |lekin )?(?:if|when|unless|agar|jab|अगर|जब)\b/i;
const NOT_DOSE = "days?|din|weeks?|hafte|hafta|months?|mahine|hours?|hrs?|ghante|ghanta|minutes?|min|times?|baar|pm|am|baje|kg|kilos?|years?|दिन|हफ्ते|महीने|घंटे|बार|बजे|naal|vaaram|நாள்|வாரம்|மணி";
const RESULT = "sugar|bp|pressure|inr|hb|hba1c|fasting|pp|pulse|temp|temperature|spo2|tsh|weight|शुगर|बीपी|சர்க்கரை";

type Said = { at: Evidence; text: string; who: "doctor" | "family" | null; asks: boolean };
/** The sentences from the medicine's name on, up to the next medicine and at most ten of them. */
function after(name: Evidence, others: Evidence[], src: Source): Said[] {
  const out: Said[] = [];
  const first = src.at.get(name.segmentId)!;
  let who: Said["who"] = null;
  for (let i = first; i < src.segments.length && out.length < 10; i++) {
    const seg = src.segments[i];
    if (seg.source === "photo") break;
    const stop = Math.min(...others.filter((o) => o.segmentId === seg.id && (i > first || o.start >= name.end)).map((o) => sentence(seg.text, o.start, o.end).start), Infinity);
    for (let from = i === first ? sentence(seg.text, name.start, name.end).start : 0; from < seg.text.length && out.length < 10; ) {
      // Skip blanks, and never past the next medicine's own sentence.
      const lead = /^\s*/.exec(seg.text.slice(from))![0].length;
      const s = sentence(seg.text, from + lead, from + lead + 1);
      if (s.start >= stop && !(i === first && s.start <= name.start)) return out;
      const text = seg.text.slice(from, s.end);
      who = speakerAt(seg.text, from + lead) ?? (/^\s*[\p{L} ]{2,14}:/u.test(text) ? null : who);
      if (text.trim()) out.push({ at: { segmentId: seg.id, start: from + lead, end: s.end }, text: seg.text.slice(from + lead, s.end), who, asks: asksSomething(text.replace(/^\s*[\p{L} .]{2,20}:\s*/u, "")) });
      from = Math.max(s.end, from + lead + 1);
    }
  }
  return out;
}
/** A number that could be a dose: not a length, a time or a test result. */
const doseNumbers = (text: string) => {
  const all = tokens(text).filter((t) => /[\p{L}\p{N}]/u.test(t.c));
  return all.filter((t, i) => t.n !== undefined && t.n > 0 && !find(` ${all[i + 1]?.c ?? ""} `, NOT_DOSE));
};

export type Latest = { p: ProposedMedicine; evidence: Evidence[]; /** The old telling, which is no part of the order. */ old: Evidence[]; /** What still holds of it: the strength on the box, or the time of day. */ keep: Evidence[]; /** False when the reader did not quote the new dose at all. */ quoted: boolean; /** True for "by 4 units", which gives no dose of its own. */ by: boolean; now: Evidence[] };

/** Reads the dose the doctor set after the patient told the old one. Null when there is no such pair of sentences. */
export function latestDose(p: ProposedMedicine, evidence: Evidence[], c: { name: Evidence | null; others: Evidence[]; src: Source; insulin: boolean; listed: (words: string) => boolean }): Latest | null {
  if (!c.name || p.action === "stop" || p.action === "cancelled" || p.about === "other") return null;
  const { src, name } = c;
  if (src.segments[src.at.get(name.segmentId)!].source === "photo") return null;
  const said = after(name, c.others, src);
  const before = (e: Evidence) => { const text = src.segments[src.at.get(e.segmentId)!].text.slice(0, e.start); const prev = text.split(/(?<=[.?!।\n])(?=\s)|\n/).filter((x) => x.trim()).at(-1) ?? src.segments[src.at.get(e.segmentId)! - 1]?.text ?? ""; return prev.replace(/^\s*[\p{L} .]{2,20}:\s*/u, ""); };
  const time = (text: string) => parseTiming(text, { insulin: c.insulin }).value;
  // The old dose: told by the patient or the family, or the answer to a question.
  const told = said.findIndex((x) => !x.asks && x.who !== "doctor" && doseNumbers(x.text).length > 0 && (x.who === "family" || (p.action !== "start" && (asksSomething(before(x.at)) || tellsOfTaking(plain(x.text)) || theirOwnWords(plain(x.text))))));
  if (told < 0) return null;
  const T = said[told];
  const sets = (x: Said) => {
    const s = plain(x.text);
    if (x.asks || x.who === "family" || IF.test(x.text) || theirOwnWords(s)) return false;
    // "Not in the morning, at night" holds the old value too. leftovers.ts asks about those.
    if (find(s, REPLACES)) return false;
    const cue = !!find(s, SETS);
    const numbers = doseNumbers(x.text);
    if (find(s, RESULT) && !cue) return false;
    if (find(s, BY)) return !find(s, RESULT);
    if (!numbers.length) return cue && !!time(x.text) && time(x.text)!.kind !== "once";
    const t = time(x.text);
    return (cue || x.who === "doctor") && ((t?.kind === "daily" && /\d/.test(s)) || !!find(s, "\\d+(?:\\.\\d+)? (?:units?|mg|mcg|यूनिट|யூனிட்)") || (cue && (c.insulin || numbers.some((n) => c.listed(n.c)))));
  };
  const at = said.findIndex((x, i) => i > told && sets(x));
  if (at < 0) return null;
  const N = said[at];
  const inside = (e: Evidence, o: Evidence) => e.segmentId === o.segmentId && e.start < o.end && o.start < e.end;
  const quoted = evidence.some((e) => inside(e, N.at));
  const words = N.text.replace(/^\s*[\p{L} .]{2,20}:\s*/u, "");
  const nowAt = { segmentId: N.at.segmentId, start: N.at.end - words.length, end: N.at.end - (/[.।!\s]*$/.exec(words)?.[0].length ?? 0) };
  const mine = src.slice(nowAt);
  const by = !!find(plain(mine), BY);
  // The words of the old dose, without the name. A strength on the box, as in "Eptoin 100, one in the morning", stays.
  const oldAt = { ...T.at, start: inside(name, T.at) ? name.end : T.at.start };
  const oldWords = src.slice(oldAt);
  const reads = (w: string | null, where: string) => !!w?.trim() && find(plain(where), plain(w).trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")) !== null;
  const strongNow = !by && !c.insulin ? newStrength(mine, c.listed) : null;
  const box = !c.insulin && !strongNow && p.strength && reads(p.strength, oldWords) ? p.strength : null;
  const pinned = by ? null : pin(mine, (w) => time(w), (a, b) => sameRate(a, b, true) && JSON.stringify(a) === JSON.stringify(b));
  const units = !by && c.insulin && !(pinned && /\d/.test(plain(mine.slice(pinned.start, pinned.end)))) ? doseNumbers(mine)[0] : undefined;
  const next: ProposedMedicine = {
    ...p, action: "change",
    strength: strongNow ?? box ?? (c.insulin || by ? null : reads(p.strength, mine) ? p.strength : null),
    amount: units ? mine.slice(units.start, units.end) : !c.insulin && !by && reads(p.amount, mine) && parseQuantity(p.amount!).value && !time(p.amount!) ? p.amount : null,
    // The whole sentence is read here, because "in the morning and two at night" was once filed for "two in the morning and two at night".
    timing: pinned && !(pinned.value.kind === "once") ? mine.slice(pinned.start, pinned.end) : null,
    previously: oldDose(p, oldWords, c.insulin),
    instructions: p.instructions?.filter((x) => !reads(x, oldWords)),
    steps: p.steps?.filter((s) => !src.cite([s.quote]).some((e) => inside(e, T.at))),
  };
  // What the patient takes at the old time still holds when the doctor changes only the strength.
  if (!next.timing && strongNow) {
    const when = p.timing && reads(p.timing, oldWords) ? null : pin(oldWords, (w) => time(w), (a, b) => sameRate(a, b, true));
    next.timing = when ? oldWords.slice(when.start, when.end) : reads(p.timing, oldWords) ? p.timing : null;
  }
  const keep: Evidence[] = [next.strength && next.strength === box ? next.strength : null, !by && next.timing && !reads(next.timing, mine) ? next.timing : null].flatMap((w) => { const i = w ? oldWords.toLowerCase().indexOf(w.toLowerCase()) : -1; return i < 0 ? [] : [{ segmentId: oldAt.segmentId, start: oldAt.start + i, end: oldAt.start + i + w!.length }]; });
  const rest = evidence.filter((e) => !inside(e, T.at) && !inside(e, N.at) && !inside(e, name));
  // "Morning same" goes with "increase the night dose by 4".
  const follow = by ? said[at + 1] : undefined;
  const also = follow && !follow.asks && follow.who !== "family" && follow.text.trim().split(/\s+/).length <= 4 && find(plain(follow.text), "same|wahi|utna hi|waisa hi|वही|adhe|அதே") ? [{ ...follow.at, end: follow.at.end - (/[.।!\s]*$/.exec(follow.text)?.[0].length ?? 0) }] : [];
  return { p: next, evidence: [name, ...keep, nowAt, ...also, ...rest], old: [oldAt].flatMap((e) => keep.reduce<Evidence[]>((parts, k) => parts.flatMap((x) => (k.start < x.end && x.start < k.end ? [{ ...x, end: k.start }, { ...x, start: k.end }].filter((y) => y.end > y.start) : [x])), [e])), keep, quoted, by, now: [nowAt, ...also] };
}

/** "Take 3 mg every night", or "make it 80" when it is sold as 80. */
function newStrength(text: string, listed: (words: string) => boolean): string | null {
  const all = tokens(text).filter((t) => /[\p{L}\p{N}]/u.test(t.c));
  for (const [i, t] of all.entries()) {
    if (t.n === undefined || find(` ${all[i + 1]?.c ?? ""} `, `${NOT_DOSE}|${UNIT_WORDS}`)) continue;
    const unit = find(` ${all[i + 1]?.c ?? ""} `, "mg|mcg|gm|g|milligram|मिलीग्राम|மில்லிகிராம்") ? all[i + 1].end : null;
    const words = text.slice(t.start, unit ?? t.end);
    if (unit ? parseStrength(words) : listed(words)) return words;
  }
  return null;
}
/** The old dose in the patient's own words, for "changed from". */
function oldDose(p: ProposedMedicine, words: string, insulin: boolean): string | null {
  const all = doseNumbers(words);
  if (!all.length) return null;
  if (insulin) return words.slice(all[0].start).replace(/[.।!\s]+$/, "");
  return p.previously && find(plain(words), plain(p.previously).trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")) ? p.previously : words.slice(all[0].start, all[0].end);
}
