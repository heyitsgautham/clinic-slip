// The short JSON the model writes, and the code that turns it into a Proposal.
// Short keys and left-out blanks matter here: every token the model writes is delay the doctor sees.
import { z } from "zod";
import type { MedicineAction, Proposal, ProposedFact, ProposedMedicine, Quote, Segment } from "@/domain/types";
import { ALLERGY_WORDS, NEGATION, parseDuration, parseReview, parseTiming, perDay } from "@/domain/parse";
import { find, plain } from "@/domain/text";
import { locate, locateMost, pattern, type Line, type Span } from "./locate";

/** "4|Dolo 650 teen baar": the line number, then the exact words. */
const quote = z.string();
const words = z.string().nullish();

/** Medicines and facts are asked for in two calls at once, so the doctor waits for the longer one, not both. */
export const orders = z.object({
  meds: z.array(
    z.object({
      /** "mention" is a medicine nobody ordered and the patient isn't taking. It gives the model somewhere to put a refused request. */
      act: z.enum(["start", "continue", "change", "stop", "taking", "cancelled", "other", "mention"]),
      by: z.enum(["doctor", "patient", "relative", "unclear"]),
      q: z.array(quote),
      name: z.string(),
      strength: words,
      form: words,
      amount: words,
      timing: words,
      food: words,
      duration: words,
      condition: words,
      route: words,
      side: words,
      was: words,
      undo: words,
      steps: z.array(z.object({ q: quote, amount: words, timing: words, duration: words })).nullish(),
    }),
  ),
  told: z.array(z.object({ q: quote, name: z.string(), timing: words, duration: words })).nullish(),
  repeat: z.object({ q: quote, except: z.array(z.string()).nullish() }).nullable(),
});

const fact = z.object({
  q: z.array(quote),
  t: z.string(),
  // Never left out: a "no" that goes missing turns into a symptom.
  absent: z.boolean(),
  who: z.enum(["patient", "other", "unclear"]).nullish(),
  by: z.enum(["doctor", "patient", "relative", "unclear"]),
});
const plan = z.object({ q: z.array(quote), t: z.string() });

/**
 * Every section has its own place and none may be left out. With one shared list, the model
 * sometimes stopped before the advice and the return visit, and nothing showed that they were missing.
 */
export const facts = z.object({
  /**
   * The number of this visit's last line. Asked first and always, so the model settles where the visit ends
   * before it lists anything. "Does a new patient start?" was missed half the time.
   */
  lastLine: z.number().int(),
  patient: z.object({ q: z.array(quote), age: z.number().nullish(), weight: z.number().nullish(), pregnant: z.boolean().nullish() }).nullable(),
  complaints: z.array(fact),
  history: z.array(fact),
  allergies: z.array(fact),
  findings: z.array(fact),
  diagnosis: z.array(fact),
  tests: z.array(plan),
  advice: z.array(plan),
  review: z.object({ q: quote, t: z.string() }).nullable(),
});

export type Orders = z.infer<typeof orders>;
export type Facts = z.infer<typeof facts>;
type WireMedicine = Orders["meds"][number];

export const emptyProposal = (): Proposal => ({
  complaints: [],
  history: [],
  allergies: [],
  findings: [],
  diagnosis: [],
  medicines: [],
  tests: [],
  advice: [],
  review: null,
  repeatPrevious: null,
  toldPatient: [],
  patient: { ageYears: null, weightKg: null, pregnant: null, quotes: [] },
  newPatientAt: null,
});

const DECISIONS: MedicineAction[] = ["start", "continue", "change", "stop"];

const letters = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, "");

/** Something the model said that isn't in the text. Counted in the evals, never shown as if it were true. */
export type Dropped = { what: string; words: string };

export function toProposal(reply: Orders & Facts, lines: Line[]): { proposal: Proposal; dropped: Dropped[] } {
  const proposal = emptyProposal();
  const dropped: Dropped[] = [];
  const texts = new Map(lines.map((l) => [l.segment.id, l.segment]));

  const slice = (s: Span): Quote => ({ segmentId: s.segmentId, quote: texts.get(s.segmentId)!.text.slice(s.start, s.end), start: s.start });

  const cite = (raw: string): Span | null => {
    const m = /^\s*(\d+)\s*\|(?:\s*\[(?:photo|doctor)\])?([\s\S]*)$/.exec(raw);
    const [words, no] = m ? [m[2], Number(m[1])] : [raw];
    const hit = locate(words, lines, no) ?? locateMost(words, lines, no);
    if (!hit) dropped.push({ what: "quote", words: raw });
    return hit;
  };
  const segmentAt = new Map(lines.map((l) => [l.segment.id, l.no]));
  const lineOf = (s: Span) => lines.find((l) => s.segmentId === l.segment.id && s.start >= l.start && s.start < l.start + l.text.length);
  const whole = (l: Line): Span => ({ segmentId: l.segment.id, start: l.start, end: l.start + l.text.length });
  /** Whether the quote already shows the timing and duration it is evidence for. */
  const hasBoth = (s: Span, ...parts: (string | null)[]) => parts.every((p) => !p || slice(s).quote.includes(p));
  const inOrder = (a: Span, b: Span) => segmentAt.get(a.segmentId)! - segmentAt.get(b.segmentId)! || a.start - b.start;

  // Another patient's words never reach this page, whatever the model did with them.
  // A visit can't be over before the doctor has decided anything, and a new one opens with a greeting or a question.
  // Without both, a wrong guess would cut off the rest of the plan.
  const decided = reply.meds.some((m) => (DECISIONS as string[]).includes(m.act) && m.q.some((q) => Number(/^\s*(\d+)\s*\|/.exec(q)?.[1] ?? Infinity) <= reply.lastLine));
  const closed = decided || !!returnVisit(lines.filter((l) => l.no <= reply.lastLine));
  const opens = lines.filter((l) => l.no > reply.lastLine && l.no <= reply.lastLine + 2).some((l) => OPENING.test(l.text));
  const after = (closed && opens ? lines.find((l) => l.no === reply.lastLine + 1) : undefined) ?? nextPatient(lines);
  const next = after ? whole(after) : null;
  if (next) proposal.newPatientAt = slice(next);
  const findAll = (raw: string[]) => raw.map(cite).filter((s) => s !== null && !(next && inOrder(s, next) >= 0)) as Span[];

  const repeated = reply.repeat ? cite(reply.repeat.q) : null;

  const medicines = reply.meds.map(toMedicine).filter((m) => m !== null);
  const said = (m: ProposedMedicine) => letters(`${m.name} ${m.strength ?? ""}`);
  for (const [i, m] of medicines.entries()) {
    const earlier = medicines.slice(0, i);
    // "I take Telma 40" and "keep taking it" are one line, and the doctor's decision is the one that counts.
    if (m.action === "taking" && medicines.some((o) => o !== m && DECISIONS.includes(o.action) && letters(o.name) === letters(m.name))) continue;
    // The same order said again is the doctor telling the patient, so code compares the two instead of printing both.
    const first = m.action === "start" && earlier.find((o) => o.action === "start" && said(o) === said(m) && !o.steps && !m.steps);
    if (first) {
      if (m.timing || m.duration) proposal.toldPatient.push({ quotes: m.quotes, medicineName: m.name, timing: m.timing, duration: m.duration });
      continue;
    }
    proposal.medicines.push(m);
  }
  // "Keep taking the BP medicines" about ones named in this visit is a line for each of those, not the last prescription again.
  const group = repeated && slice(repeated).quote;
  const named =
    repeated &&
    !SAME_AS_LAST.test(group!) &&
    medicines.some((m) => m.action === "continue" && !letters(group!).includes(letters(m.name)) && m.quotes.some((q) => q.segmentId === repeated.segmentId && q.start! < repeated.end && repeated.start < q.start! + q.quote.length));
  if (repeated && !named) proposal.repeatPrevious = { quotes: [slice(repeated)], exceptNames: reply.repeat?.except ?? [] };

  function toMedicine(m: WireMedicine): ProposedMedicine | null {
    const spans = findAll(m.q);
    if (!spans.length) return null;

    /**
     * A field must be in the order's own words, or at least on the same line, which then joins the evidence.
     * Only a name may come from further away. A number from another line could belong to another medicine.
     */
    const place = (value: string | null | undefined, what: string): Span | null => {
      if (!value?.trim()) return null;
      const inside = spans.map((s) => locateIn(value, s, texts)).find((s) => s !== null);
      if (inside) return inside;
      // The model often skips a number in the middle: "roz raat ko" for "roz ek raat ko", "Augmentin Duo" for "Augmentin 625 Duo".
      const loose = (what === "timing" || what === "name") && spans.map((s) => locateIn(value, s, texts, 1)).find((s) => s !== null);
      if (loose) return loose;
      // A strip prints the name, the ingredient and the strength on lines of their own.
      const near = (l: Line, s: Span) => l === lineOf(s) || (l.segment.source === "photo" && l.segment.id === s.segmentId && Math.abs(l.no - (lineOf(s)?.no ?? -9)) <= 2);
      const own = lines.filter((l) => spans.some((s) => near(l, s)));
      const outside = own.map((l) => lineSpan(value, l)).find((s) => s !== null) ?? (what === "name" ? locate(value, lines, own[0]?.no) : null);
      if (outside) spans.push(outside);
      else dropped.push({ what, words: value });
      return outside;
    };
    const field = (value: string | null | undefined, what: string) => {
      const at = place(value, what);
      return at && slice(at).quote;
    };

    const named = place(m.name, "name");
    if (!named) return null;
    const order = [...spans].sort(inOrder)[0];
    const tidy = tidyName(named, place(m.strength, "strength"), place(m.timing, "timing"), texts);
    const { name, strength } = tidy;
    let { timing } = tidy;
    const fields = {
      strength,
      form: field(m.form, "form"),
      amount: field(m.amount, "amount"),
      timing,
      food: field(m.food, "food"),
      duration: field(m.duration, "duration"),
      condition: field(m.condition, "condition"),
      route: field(m.route, "route"),
      side: field(m.side, "side"),
      previously: field(m.was, "previously"),
    };
    const steps = (m.steps ?? []).flatMap((s) => {
      const span = cite(s.q);
      if (!span) return [];
      const part = (v: string | null | undefined) => {
        const hit = v?.trim() ? locateIn(v, span, texts) : null;
        return hit && slice(hit).quote;
      };
      const step = { amount: part(s.amount), timing: part(s.timing), duration: part(s.duration), quote: slice(span) };
      // "Then stop" is the end of the course, not a step in it.
      return step.amount || step.timing ? [step] : [];
    });

    if (m.act === "mention") return null;
    if (m.act === "start" && !steps.length) {
      // "BD for seven days", then to the patient "for five days". Models like to keep the later one, which hides the slip.
      const said = { timing: earlierWords(slice(order).quote, timing, readTiming), duration: earlierWords(slice(order).quote, fields.duration, readDuration) };
      const later = spans.find((s) => s !== order && [said.timing && timing, said.duration && fields.duration].some((w) => w && locateIn(w, s, texts)));
      if (later && !CORRECTION.test(between(order, later))) {
        proposal.toldPatient.push({ quotes: [slice(later)], medicineName: name, timing: said.timing && timing, duration: said.duration && fields.duration });
        timing = fields.timing = said.timing ?? timing;
        fields.duration = said.duration ?? fields.duration;
      }
    }
    let action: MedicineAction = m.act === "other" ? "taking" : m.act;
    // Two rules the model doesn't get to break: only a doctor orders, and a photo never does.
    const photoOnly = spans.every((s) => texts.get(s.segmentId)!.source === "photo");
    const notDoctor = m.by === "patient" || m.by === "relative";
    if ((DECISIONS.includes(action) || action === "cancelled") && (photoOnly || notDoctor)) action = "taking";

    const undo = m.undo ? cite(m.undo) : null;
    return {
      quotes: spans.sort(inOrder).map(slice),
      action,
      name,
      ...(m.act === "other" ? { about: "other" as const } : {}),
      ...fields,
      ...(steps.length ? { steps } : {}),
      ...(undo ? { cancelledBy: slice(undo) } : {}),
    };
  }

  /** Everything said after the order up to the end of the line that seems to change it. */
  function between(order: Span, later: Span): string {
    const from = lines.findIndex((l) => l === lineOf(order));
    const to = lines.findIndex((l) => l === lineOf(later));
    return lines.slice(from, to + 1).map((l, i) => (i === 0 ? l.text.slice(order.end - l.start) : l.text)).join("\n");
  }

  const overlaps = (a: Quote, b: Quote) => a.segmentId === b.segmentId && a.start! < b.start! + b.quote.length && b.start! < a.start! + a.quote.length;
  const current = proposal.medicines.filter((m) => m.action === "taking" || m.action === "continue" || m.action === "change");

  for (const section of ["complaints", "history", "allergies", "findings", "diagnosis"] as const) {
    for (const f of reply[section]) {
      const spans = findAll(f.q);
      if (!spans.length || !f.t.trim()) continue;
      // Only the doctor examines and diagnoses. The same words from a patient are part of their story.
      const doctorOnly = section === "findings" || section === "diagnosis";
      const photoOnly = spans.every((s) => texts.get(s.segmentId)!.source === "photo");
      const quotes = spans.map(slice);
      // "On Telma 40" is already a medicine line.
      if (section === "history" && /^(on|taking|takes|currently)\b/i.test(f.t.trim()) && current.some((m) => m.quotes.some((q) => quotes.some((x) => overlaps(q, x))))) continue;
      const fact: ProposedFact = { quotes, text: f.t.trim(), present: !f.absent, about: f.who ?? "patient", saidBy: f.by };
      // The wife says sulfa gave a rash, the husband says no. That is a question for the doctor, never "no allergy".
      const reaction = section === "allergies" && f.absent && quotes.find((q) => saysReaction(q, lines));
      if (reaction) Object.assign(fact, { text: reaction.quote, present: true, about: "unclear" });
      // The tray shows the first quote, which should be what was claimed and not the question before it.
      if (fact.about === "unclear") fact.quotes = [...quotes].sort((a, b) => Number(!saysReaction(a, lines)) - Number(!saysReaction(b, lines)));
      proposal[doctorOnly && (f.by === "patient" || f.by === "relative" || photoOnly) ? "history" : section].push(fact);
    }
  }
  for (const section of ["tests", "advice"] as const) {
    for (const f of reply[section]) {
      const quotes = findAll(f.q).map(slice);
      if (!quotes.length || !f.t.trim()) continue;
      // "Keep taking the BP medicines" and "stop Brufen" are already medicine lines too.
      const lineFor = (action: MedicineAction) => proposal.medicines.filter((m) => m.action === action).flatMap((m) => m.quotes);
      const kept = [...lineFor("continue"), ...(repeated ? [slice(repeated)] : [])];
      const repeats = (words: RegExp, said: Quote[]) => words.test(f.t) && quotes.every((x) => said.some((q) => overlaps(q, x)));
      if (section === "advice" && (repeats(KEEP_TAKING, kept) || repeats(STOP_TAKING, lineFor("stop")))) continue;
      proposal[section].push({ quotes, text: f.t.trim(), present: true, about: "patient", saidBy: "doctor" });
    }
  }

  for (const t of reply.told ?? []) {
    const [span] = findAll([t.q]);
    if (!span) continue;
    const line = lineOf(span);
    const part = (v: string | null | undefined) => {
      const hit = v?.trim() ? (locateIn(v, span, texts) ?? locateIn(v, span, texts, 1) ?? (line && lineSpan(v, line))) : null;
      return hit ? slice(hit).quote : null;
    };
    const timing = part(t.timing);
    const duration = part(t.duration);
    if (timing || duration) proposal.toldPatient.push({ quotes: [slice(line && !hasBoth(span, timing, duration) ? whole(line) : span)], medicineName: t.name, timing, duration });
  }

  if (reply.review) {
    const [span] = findAll([reply.review.q]);
    // "Telma 80, one month" is how long to take it. A return visit needs words about coming back.
    const line = span && lineOf(span);
    const inOrderWords = span && proposal.medicines.some((m) => m.quotes.some((q) => overlaps(q, slice(span))));
    const comesBack = span && (COME_BACK.test(slice(span).quote) || (!inOrderWords && !!line && COME_BACK.test(line.text)));
    if (comesBack) proposal.review = { quotes: [slice(span)], text: reply.review.t.trim() };
    else if (span) dropped.push({ what: "return visit", words: reply.review.q });
  }
  proposal.review ??= returnVisit(next ? lines.filter((l) => inOrder({ segmentId: l.segment.id, start: l.start, end: l.start }, next) < 0) : lines);
  if (reply.patient) {
    const quotes = findAll(reply.patient.q).map(slice);
    if (quotes.length) {
      const said = quotes.map((q) => q.quote).join(" ");
      proposal.patient = {
        ageYears: numberSaid(reply.patient.age, said, 12),
        weightKg: numberSaid(reply.patient.weight, said, 1),
        pregnant: reply.patient.pregnant ?? null,
        quotes,
      };
    }
  }
  return { proposal, dropped };
}

const lineSpan = (value: string, line: Line) => {
  const hit = locate(value, [line]);
  return hit && hit.start >= line.start && hit.end <= line.start + line.text.length ? hit : null;
};

/**
 * Models split "Telma 40", "Septran DS" and "Nucoril OD 5" differently from one run to the next.
 * This settles it by where the words sit, so the same order always reads the same way.
 */
function tidyName(name: Span, strength: Span | null, timing: Span | null, texts: Map<string, Segment>) {
  const text = texts.get(name.segmentId)!.text;
  const words = (s: Span | null) => s && texts.get(s.segmentId)!.text.slice(s.start, s.end);
  const follows = (a: Span, b: Span | null) => !!b && a.segmentId === b.segmentId && b.start >= a.end && /^[\s-]*$/.test(text.slice(a.end, b.start));
  let whole = name;
  // "Septran" with strength "DS": letters after a brand are part of its name.
  if (strength && follows(whole, strength) && /^[a-z]{1,5}\d?$/i.test(words(strength)!) && !NUMBER_WORD.test(words(strength)!)) {
    whole = { ...whole, end: strength.end };
    strength = null;
  }
  // "Nucoril OD 5": a code between the brand and its number is usually part of the name, so the timing is left to ask.
  if (timing && strength && follows(whole, timing) && follows(timing, strength) && /^(od|bd)$/i.test(words(timing)!)) {
    whole = { ...whole, end: timing.end };
    timing = null;
  }
  // "Telma 40" as the name: the number at the end is the strength. "Vitamin B 12" is not.
  const tail = !strength && /^(.*\p{L}.*?)\s+(\d+(?:\.\d+)?\s*(?:mg|mcg|g|iu|k|%)?)$/iu.exec(words(whole)!);
  if (tail && !/\bvitamin\b|\bb$/i.test(tail[1])) return { name: tail[1], strength: tail[2], timing: words(timing) };
  return { name: words(whole)!, strength: words(strength), timing: words(timing) };
}

/** "Same", "the rest", "the old ones": these point at the last prescription even when some medicines were named today. */
const SAME_AS_LAST = /(?<!\p{L})(same|baa?ki|wahi|purani|previous|last|all|sab|cst|pichhl\p{L}*)(?!\p{L})|बाकी|वही|पुरानी|पिछल|அதே|பழைய/iu;
const KEEP_TAKING = /\b(continu|keep|same|carry on)/i;
const STOP_TAKING = /^(stop|hold|avoid|discontinue|do not take|don't take)\b/i;

/** Words about coming back, in the three languages. Without one, a length of time belongs to a medicine. */
const COME_BACK =
  /(?<!\p{L})(baad|bad|after|review|rev|r\/?w|follow|f\/?u|come|back|see|visit|return|again|meet|call|phone|within|next|tomorrow|kal|agl[aei]|aa+na|aa?iye(?:ga)?|aa?yiye|aao|aaja\p{L}*|jaana|lekar|leke|la+na|dikh\p{L}*|mil(?:na|te|iye|o|enge)|kaliche?u|kazhichu|vaa?nga|varanum)(?!\p{L})|बाद|आना|आइए|आइये|आओ|आ जा|दिखा|मिल|लेके|लेकर|कल|अगले|கழி|வாங்க|வரணும்|பிறகு|பார்க்க/iu;

/** Someone states a reaction, without a "no" and not as a question. */
function saysReaction(q: Quote, lines: Line[]): boolean {
  const after = lines.find((l) => l.segment.id === q.segmentId)!.segment.text.slice(q.start! + q.quote.length);
  const words = plain(q.quote);
  return !/\?/.test(q.quote) && !/^\s*\?/.test(after) && !!find(words, ALLERGY_WORDS) && !find(words, NEGATION);
}

const COMING = /(?<!\p{L})(aa+na|aa?iye(?:ga)?|aa?yiye|aao|aa jaana|dikhana|dikhaiye(?:ga)?|dikha dena|mil(?:na|te|iye|o)|come back|review|follow.?up|r\/?w|see (?:you|me)|lao|vaa?nga|varanum)(?!\p{L})|आना|आइए|आइये|आओ|आ जा|दिखा|मिल|வாங்க|வரணும்/iu;
const AFTER = /(?<!\p{L})(baad|bad|after|in|within|mein|kazhichu|kaliche?u|r\/?w|review)(?!\p{L})|बाद|में|கழி/iu;

/**
 * The model sometimes leaves the return visit out, mostly when the same words also ask for a test, and then nothing shows it.
 * So code looks too: the last sentence with a time, "after" and a word for coming. Never a question, never a photo.
 */
function returnVisit(lines: Line[]): Proposal["review"] {
  for (const line of [...lines].reverse()) {
    if (line.segment.source === "photo") continue;
    for (const s of [...line.text.matchAll(/[^.?!।]+(?:\.(?=\d)[^.?!।]*)*[.?!।]?/gu)].reverse()) {
      const words = s[0].trim();
      if (words.endsWith("?") || !COMING.test(words) || !AFTER.test(words) || !parseReview(words, "2026-01-01").value) continue;
      const start = line.start + s.index + (s[0].length - s[0].trimStart().length);
      return { quotes: [{ segmentId: line.segment.id, quote: words, start }], text: "" };
    }
  }
  return null;
}

const CALLED_IN = /(?<!\p{L})(next (?:patient|please)|token (?:number|no)|(?:aaiye|aao|come|come in),? (?:baithiye|baitho|sit)|naam (?:kya|bata\p{L}*)|naam\s*\?|your name)|आइए,? बैठिए|नाम (?:क्या|बताइए)|உங்க பேர்/iu;

/** Looser, and only used when the model also says the visit ended here. */
const OPENING =
  /(?<!\p{L})(next|token|namaste|namaskar|vanakkam|hello|hi|good (?:morning|afternoon|evening)|aaiye|aao|baith\p{L}*|come|sit|seat|naam|name|kya (?:hua|takleef|problem|dikkat)|bata\p{L}*|bol(?:o|iye)|what (?:brings|happened|is)|sollunga|vaanga|enna)(?!\p{L})|नमस्ते|आइए|बैठिए|बताइए|बोलिए|नाम|क्या हुआ|வணக்கம்|வாங்க|சொல்லுங்க/iu;

/** Someone is called in, seated or asked their name after this visit already had its return date. */
function nextPatient(lines: Line[]): Line | undefined {
  const i = lines.findIndex((l, n) => n > 0 && CALLED_IN.test(l.text) && returnVisit(lines.slice(0, n)));
  return lines[i];
}

/** Words that make a later value a correction and not a slip. */
const CORRECTION = /(?<!\p{L})(no|not|sorry|instead|actually|change|make it|cancel|i mean|scratch|nahi|nahin|matlab|galti|badal\p{L}*|kar (?:do|dete|dijiye|de)|illa|illai|venda|vendam)(?!\p{L})|नहीं|मत|बदल|कर दो|இல்ல|வேண்டாம்/iu;

const readTiming = (words: string) => {
  const t = parseTiming(words).value;
  return t && (perDay(t)?.toString() ?? t.kind);
};
const readDuration = (words: string) => {
  const d = parseDuration(words).value;
  return d && ("days" in d ? String(d.days) : "ongoing");
};

/** The order's own words for a value, when the order gave a different one from `later`. Null when they agree or it gave none. */
function earlierWords(order: string, later: string | null, read: (words: string) => string | null): string | null {
  if (!later || pattern(later)?.test(order)) return null;
  const said = read(order);
  if (!said || !read(later) || said === read(later)) return null;
  const words = [...order.matchAll(/\S+/g)];
  for (let size = 1; size <= words.length; size++) {
    for (let i = 0; i + size <= words.length; i++) {
      const last = words[i + size - 1];
      const part = order.slice(words[i].index, last.index + last[0].length);
      if (read(part) === said) return part.replace(/[,.;]+$/, "");
    }
  }
  return null;
}

const NUMBER_WORD = /^(one|two|three|four|five|six|seven|eight|nine|ten|forty|fifty|sixty|half|ek|do|teen|char|chaar|paanch|panch|che|chhe|saat|aath|nau|das|dus|bees|tees|pachas|sau|dedh|dhai)$/i;

/** Finds words inside one span only. */
function locateIn(value: string, span: Span, texts: Map<string, Segment>, gap = 0): Span | null {
  const segment = texts.get(span.segmentId)!;
  const text = segment.text.slice(span.start, span.end);
  const hit = locate(value, [{ no: 1, segment: { ...segment, text }, start: 0, text }], undefined, gap);
  return hit && { segmentId: span.segmentId, start: span.start + hit.start, end: span.start + hit.end };
}

/** When the words hold digits, the model's number must be one of them. An age may be in months. */
function numberSaid(value: number | null | undefined, said: string, perUnit: number): number | null {
  if (value == null || !(value > 0)) return null;
  const digits = said.match(/\d+(?:\.\d+)?/g)?.map(Number);
  if (!digits) return value;
  return digits.some((d) => Math.abs(d - value) < 0.05 || Math.abs(d / perUnit - value) < 0.05) ? value : null;
}
