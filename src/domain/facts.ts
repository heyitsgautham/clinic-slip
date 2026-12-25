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
  // A new line ends a sentence, with or without a space after it. Pasted talk has none.
  const cut = /[.?!।]+(?=\s|$)|\n+/g;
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

const NONE_AT_START = /^\s*(?:no|nil|none|nkda|nka|denies|denied|not)\b/i;
const NONE_AT_END = /(?:[:,;-]|\bis|\ballergy|\ballergic)\s*(?:no|nil|none|denied|negative|absent|nahi|nahin|नहीं|இல்லை)\s*\.?\s*$/iu;
const BUT = /\b(?:except(?: for)?|but|only|apart from|other than)\b(.*)$/i;
/**
 * The part of an allergy line that names a real one, or null when the line says there is none.
 * "Penicillin, rash but no anaphylaxis" is an allergy, and "No other allergies except aspirin" is one to aspirin.
 */
export function allergyIn(text: string): string | null {
  if (NONE_AT_START.test(text)) {
    const rest = BUT.exec(text)?.[1].trim();
    return rest && !NONE_AT_START.test(rest) ? rest : null;
  }
  return NONE_AT_END.test(text) ? null : text;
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
    // What an old slip complained of or tested belongs to that day, not to this one.
    if (["complaints", "tests", "advice", "diagnosis"].includes(section) && evidence.every((e) => src.segments[src.at.get(e.segmentId)!].source === "photo")) {
      toTray(f, evidence, "On an old paper, not said today", false);
      continue;
    }
    // The reader leaves a closing ❌ out of its quote, and that is the "no".
    for (const e of evidence) {
      const crossed = /^[\s\p{Extended_Pictographic}\uFE0F]{0,6}?[\u274C\u{1F6AB}\u26D4]\uFE0F?/u.exec(src.segments[src.at.get(e.segmentId)!].text.slice(e.end, e.end + 12));
      if (crossed) e.end += crossed[0].length;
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
    else if (section === "allergies") text = substance(text, s);
    const denied = !f.present;
    // "No beer, no red meat" cut down to "Beer. Red meat" says the opposite. The words themselves are safer than a summary that lost a "no".
    if (f.present && section === "tests" && losesNo(said, text)) {
      toTray(f, evidence, "The words say no to this test", true);
      continue;
    }
    if (f.present && (section === "advice" || (section === "diagnosis" && !find(s, MAYBE))) && losesNo(said, text)) text = spoken(said);
    // "Do not take them together" was once cut to "Do not take iron", which is the opposite of the order beside it.
    if (section === "advice" && find(s, "together|saath|sath|साथ|ek saath|onnaa|ஒன்றாக|சேர்த்து|them|these|both|dono|inko|दोनों|rendum|இரண்டும்") && !find(plain(text), "together|with|gap|apart|same time|saath|sath|साथ|them|these|both|dono|दोनों|and|rendum|இரண்டும்|ஒன்றாக|சேர்த்து")) text = spoken(said);
    const saysNo = noCount(said, false) > 0 && !saysKeepGoing(said);
    // "Bhookh nahi lagti" is a loss of appetite, so its "no" is already in the text.
    if (f.present && saysNo && !NO_WORDS.test(text) && !LACKING.test(text) && (section === "complaints" || section === "allergies" || section === "history" || section === "findings") && (onlyNo(s, text) || saidNo(said, text) || (section === "allergies" && (!mentionsIn(said).length || !!find(s, `(?:${ALLERGY_WORDS}) (?:[^ ,.]+ ){0,2}(?:${NEGATION})`))))) {
      state = "check";
      notes.push("Is this a yes or a no?");
    }
    // "Bukhar nahi, khansi hai" quoted for a cough that is marked as absent.
    if (denied && saysNo && conceptsIn(text).length && conceptsIn(text).every(({ concept }) => find(s, concept.words)) && !saidNo(said, text) && evidence.length === 1 && !(find(s, "(?<=^ )(?:no|nil|without|denies)") && !/[,;]|\band\b|\bbut\b/i.test(said))) {
      // "No fracture on X-ray" opens with its no, so there is nothing to ask.
      state = "check";
      notes.push("Is this a yes or a no?");
    }
    if (denied && !saysNo) {
      state = "check";
      notes.push("Did they say no to this?");
    }
    if (section === "diagnosis" && find(s, MAYBE) && !MAYBE_EN.test(text)) {
      text = `Possible ${text[0].toLowerCase()}${text.slice(1)}`;
      state = "check";
      notes.push("Said as a possibility");
    }
    if (section === "findings" || section === "history") {
      text = bloodPressure(text, said);
      const odd = impossibleVital(text);
      if (odd) {
        state = "check";
        notes.push(odd);
      }
    }
    let missing = numbersMissing(text, said);
    // "Kamar dard hai." "Kitne din se?" "Das din." The answer sits two lines below the quote.
    if (missing) {
      const at = src.at.get(evidence[evidence.length - 1].segmentId)!;
      const [asked, answer] = [src.segments[at + 1], src.segments[at + 2]];
      if (asked && answer && find(plain(asked.text), HOW_LONG) && plain(answer.text).trim().split(" ").length <= 6 && !numbersMissing(text, `${said} ${answer.text}`)) {
        missing = null;
        evidence.push({ segmentId: answer.id, start: 0, end: answer.text.length });
      }
    }
    if (missing) {
      state = "check";
      notes.push(missing);
    }
    const hot = /(\d{2,3}(?:\.\d+)?)\s*(?:°\s*c\b|degrees?\s*c(?:elsius|entigrade)?\b|celsius)/i.exec(`${text} ${said}`);
    if (hot && Number(hot[1]) > 45) {
      state = "check";
      notes.push(`${hot[1]} °F?`);
    }
    if (f.saidBy === "relative") notes.push("said by a relative");
    if (evidence.some((e) => !!negationDiffers(src.segments[src.at.get(e.segmentId)!], e)) && (section === "complaints" || section === "allergies" || section === "history" || section === "findings")) {
      state = "check";
      notes.push("Is this a yes or a no?");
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
    out.push({ id, text, state, ...(notes.length ? { note: [...new Set(notes)].join(". ").replace(/\?\. /g, "? ") } : {}), evidence });
  }
  return out.sort((a, b) => meta.get(a.id)!.order - meta.get(b.id)!.order || (a.id < b.id ? -1 : 1));
}

function isQuestion(src: Source, e: Evidence): boolean {
  const text = src.segments[src.at.get(e.segmentId)!].text;
  if (/[?？]\s*$/.test(text.slice(e.start, e.end))) return true;
  const s = sentence(text, e.start, e.end);
  return /[?？]\s*$/.test(text.slice(s.start, s.end)) && !/[,;]/.test(text.slice(e.end, s.end));
}

/** Emoji count as a "no" too. */
const signed = (s: string) => s.replace(/[\u274C\u{1F6AB}\u26D4\u{1F645}\u2716\u{1F44E}]\uFE0F?/gu, " no ");
const HOLDS_NO = /\b(?:no|not|never|avoid\w*|don't|dont|without|stop\w*|skip|nothing|neither|nor|less|reduce\w*|limit\w*|cut down|until|only|keep away|stay away|away from|out of|dry|unbroken|untouched|nahi|nahin|mat|na|bina|band|illa|vendam)\b|नहीं|मत|बिना|बंद|परहेज|இல்ல|வேண்டாம்|கூடாது/i;
/** True when the words refuse something and some sentence of the summary doesn't. */
export function losesNo(said: string, text: string): boolean {
  const no = noCount(signed(said), false);
  if (!no || saysKeepGoing(said)) return false;
  const parts = text.split(/[.;]\s+|\n/).filter((x) => x.trim());
  const bare = parts.filter((x) => !HOLDS_NO.test(x));
  if (!bare.length || LACKING.test(text)) return false;
  // "Paani piyo, thanda mat piyo" gives "Drink water. Avoid cold drinks", and nothing is lost there.
  return no > parts.length - bare.length;
}
const spoken = (said: string) => { const s = said.replace(/\s+/g, " ").trim().slice(0, 160); return s[0].toUpperCase() + s.slice(1); };

/** "Bukhar nahi, khansi hai" quoted for cough holds a "no" that isn't the cough's. */
function onlyNo(s: string, text: string): boolean {
  const words = s.trim().split(" ");
  return words.length <= 5 || !text.trim();
}

/** Words that mean a feeling or a function is missing. */
const LACKING = /\b(?:loss|lost|poor|less|low|lack|reduced|decreased|unable|cannot|can't|difficult\w*|trouble|insomnia|sleepless\w*|disturbed|weak\w*)\b/i;

const REACTIONS: [string, string, RegExp][] = [
  ["rash", "rash|rashes|daane|chakatte|hives|रैश|दाने|चकत्ते|thadippu|தடிப்பு", /rash|hives|spots|urticaria/i],
  ["swelling", "swelling|swollen|sujan|soojan|sooj gaya|sooj gayi|sooj jaata|sooj jaati|sooj jata|swelled up|swells up|सूजन|सूज गया|सूज जाता|veekkam|வீக்கம்", /swell|swollen|angio/i],
  ["breathing trouble", "saans|breathless|breathing|breathlessness|सांस|moochu|மூச்சு", /breath|dyspn|wheez/i],
  ["vomiting", "ulti|vomiting|vomit|उल्टी|vaanthi|வாந்தி", /vomit|nausea/i],
  ["itching", "khujli|itching|itch|खुजली|arippu|அரிப்பு", /itch/i],
];
/** "Penicillin allergy" under the heading Allergy says it twice. The substance stays, and what it did if somebody said so. */
function substance(text: string, said: string): string {
  const bare = text
    .replace(/\b(?:is |known |drug )?allergic (?:reaction )?to\b|\ballerg(?:y|ies) to\b|\ballerg(?:y|ies|ic)\b/gi, " ")
    .replace(/\(([^)]*)\)/g, ", $1").replace(/\s+(?:with|causes?|caused|causing|gives?|gave|leading to|:)\s+/gi, ", ")
    .replace(/\s+/g, " ").replace(/(?:\s*,)+\s*/g, ", ").replace(/^[\s,.:-]+|[\s,.:-]+$/g, "");
  // "Medicine allergy" with no name keeps its words.
  if (key(bare).length < 3 || /^(?:known|drugs?|medicines?|foods?|yes|some|any|unknown|present|positive)(?: (?:drugs?|medicines?))?$/i.test(bare)) return text;
  const did = REACTIONS.filter(([, words, shown]) => find(said, words) && !shown.test(bare)).map(([name]) => name);
  return [bare[0].toUpperCase() + bare.slice(1), ...did].join(", ");
}

/** Days that are said without a number. */
const DAY_WORDS: [number[], string][] = [
  [[1], "kal|kal se|yesterday|last night|कल|यस्टरडे|लास्ट नाइट|nethu|nethula|netru|nettu|nethikku|நேத்து|நேத்துல|நேற்று"],
  [[1], "aaj|today|टुडे|since morning|this morning|subah se|आज|सुबह से|innaikku|kaalaila irundhu|இன்னைக்கு|இன்று|காலையில இருந்து"],
  [[2], "parso|parson|parsu|parsoon|day before yesterday|परसों|परसो|munthaanaal|munthanaal|mundhaneththu|முந்தாநாள்|முந்தா நாள்|முந்தாநேத்து"],
  [[7], "last week|pichhle hafte|pichle hafte|पिछले हफ्ते|pona vaaram|போன வாரம்"],
  [[30], "last month|pichhle mahine|pichle mahine|पिछले महीने|pona maasam|போன மாசம்|half an hour|half hour|0\\.5 (?:an )?(?:hour|ghanta|ghante|घंटा|घंटे|mani|மணி)"],
  [[2, 3], "couple of|a few|kuch din|कुछ दिन"],
];

/** "120 பை 80" and "130 by 84" are written 120/80 and 130/84, whatever became of them on the way. */
function bloodPressure(text: string, said: string): string {
  const pair = /(?<!\d)(\d{2,3})\s*(?:\/|by|upon|over|bata|बाय|बटा|पर|பை|பய்|க்கு)\s*(\d{2,3})(?!\d)/iu.exec(said);
  if (!pair || !/\bbp\b|blood pressure/i.test(text) || !/bp|blood pressure|बीपी|பிபி|pressure/i.test(said)) return text;
  const right = `${pair[1]}/${pair[2]}`;
  if (new RegExp(`(?<!\\d)${right}(?!\\d)`).test(text)) return text;
  // Only a number that no one can have is rewritten from the words. Any other difference is asked about below.
  return text.replace(/(\bBP\b|blood pressure)(\s*:?\s*)\d{2,}(?:\s*\/\s*\d+)?/i, (whole, name: string, gap: string) => (impossibleVital(whole) ? `${name}${gap}${right}` : whole));
}

/** What a living person can have, with room to spare. Beyond it, a number was misheard. */
const VITALS: [RegExp, string, number, number][] = [
  [/\b(?:pulse|hr|heart rate|pr)\b[\s:=-]*(?:is|was|of|at|now)?[\s:=-]*(\d{1,5})/i, "Pulse", 20, 300],
  [/\b(?:spo2|sp o2|oxygen|saturation|o2)\b[\s:=-]*(?:is|was|of|at|now)?[\s:=-]*(\d{1,5})/i, "SpO2", 40, 100],
  [/\b(?:rr|resp(?:iratory)? rate)\b[\s:=-]*(?:is|was|of|at|now)?[\s:=-]*(\d{1,5})/i, "Breathing rate", 4, 100],
  [/\b(?:sugar|rbs|fbs|ppbs|glucose|grbs)\b[\s:=-]*(?:is|was|of|at|now)?[\s:=-]*(\d{1,6})/i, "Sugar", 10, 1500],
  [/\b(?:temp|temperature)\b[\s:=-]*(?:is|was|of|at|now)?[\s:=-]*(\d{2,4}(?:\.\d+)?)/i, "Temperature", 30, 113],
];
export function impossibleVital(text: string): string | null {
  const bp = /\b(?:bp|blood pressure)\b[\s:=-]*(?:is|was|of|at|now)?[\s:=-]*(\d{2,5})(?:\s*\/\s*(\d{1,4}))?/i.exec(text);
  if (bp) {
    const [high, low] = [Number(bp[1]), bp[2] ? Number(bp[2]) : null];
    if (high < 40 || high > 300 || (low !== null && (low < 15 || low > 200 || low >= high))) return "Check the BP";
  }
  for (const [re, name, least, most] of VITALS) {
    const m = re.exec(text);
    if (m && (Number(m[1]) < least || Number(m[1]) > most)) return `Check the ${name === "SpO2" ? name : name.toLowerCase()}`;
  }
  return null;
}

const HOW_LONG = "kitne din|kitne dino|kab se|kitne time|how long|how many days|since when|कितने दिन|कितने दिनों|कब से|ethana naal|eththanai naal|evlo naal|eppo irundhu|எத்தனை நாள்|எவ்வளவு நாள்|எப்போ இருந்து";
/** A number in the clinical text that isn't in the quote, such as an invented duration. Returns what to do about it. */
function numbersMissing(text: string, said: string): string | null {
  const have = new Set(plain(said).split(" "));
  for (const m of text.matchAll(/\d+(?:\.\d+)?/g)) {
    const n = m[0];
    // "Plt 1.4 lakh" becomes 140000 when it is read as a number, though 1.4 is what was said.
    if (new RegExp(`(?<![\\d.])${n.replace(".", "\\.")}(?![\\d])`).test(said)) continue;
    if (have.has(String(Number(n)))) continue;
    if (DAY_WORDS.some(([days, words]) => days.includes(Number(n)) && find(plain(said), words))) continue;
    if (/week|month|year/i.test(text) || Number(n) > 1900) continue;
    if (plain(said).split(" ").some((w) => /^\d/.test(w) && [7, 30].some((k) => Number(w) * k === Number(n)))) continue;
    const unit = /^\s*(day|hour|minute|time)/i.exec(text.slice(m.index + n.length))?.[1].toLowerCase();
    return unit ? `Check the number of ${unit}s` : "Check the number";
  }
  return null;
}

/** "Right knee swelling" with "X-ray left knee" turns both amber. */
/** "Ear pain, left side" and drops for the right ear. Returns the question for the medicine's own side. */
export function sideDiffers(side: "left" | "right" | "both", part: "eye" | "ear", lines: FactLine[]): boolean {
  if (side === "both") return false;
  const about = lines.filter((l) => !/^no\b/i.test(l.text) && !/\b(?:normal|clear|fine)\b/i.test(l.text) && find(plain(l.text), part === "ear" ? "ear|ears|otitis|otalgia" : "eye|eyes|conjunctivitis"));
  const sides = about.map((l) => parseSide(l.text)).filter(Boolean);
  return sides.length > 0 && sides.every((x) => x !== "both" && x !== side);
}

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
      // "Right ear red, left ear normal" compares the two on purpose.
      if ([a, b].some((l) => /\b(?:normal|clear|fine|healthy|ok|okay|no|not)\b/i.test(l.text))) continue;
      if (a.state === "ok") a.state = "check";
const note = `Right or left ${x.part}?`;
      if (!a.note?.includes(note)) a.note = a.note ? `${a.note}. ${note}` : note;
    }
}
