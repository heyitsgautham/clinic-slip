// buildPad: the model proposes, this file decides. Pure, with no network and no clock.

import type {
  Amount, Choice, Duration, Edit, Evidence, FactLine, FactSection, Field, Mark, MedicineLine, MedicineStatus, Pad, PadInput, ProposedFact, ProposedMedicine, Proposal, Quote, Segment, Timing, TrayItem,
} from "./types";
import { allergens, applyRules, COUNTED, isOrder, type AllergyFact, type Person, type Working } from "./rules";
import { ALLERGY_CLASSES, WEEKLY } from "./rule-tables";
import { allergyIn, buildFacts, flagSides, sideDiffers, instructionSpans, makeSource, sentence, type FactMeta, type Source } from "./facts";
import { asHeard, commonList, dropChoices, EVERYDAY, fits, liquidChoices, matchMedicine, nameChoice, sameByEar, sameForm, sameMass, sameSet, splitRunTogether, strengthsByEar, strengthChoices, strengthText, type MatchOptions, type Match, type MedicineList, type Product, type Strength } from "./medicines";
import { asksSomething, toldToGive, readLeftovers, saysGoOn, tellsOfTaking, theirOwnWords } from "./leftovers";
import { lastCheck } from "./last-check";
import { latestDose } from "./latest";
import { pageOf, twoPeople, type Page } from "./people";
import { exceptionsIn, spanOf, strengthsByTime, wordsAfter, type Word } from "./parts";
import { addSaid, DAY_NAMES, EVENT, GRAMMAR, hasStrings, isAll, keepsStrings, nowhere, readWhole, VISIT } from "./whole";
import { plannedPart, reasonText, reviewReason } from "./review";
import { daysOf, findOrphans, mentionsIn, saysSameAgain } from "./orphans";
import { breastfeedingIn, conceptsIn, headersIn, kinIn, measuresIn, pregnancyIn, saysPregnant, whenWeighed } from "./concepts";
import { ask, blank, byMeal, DROP, onOtherDays, FIELDS, NO, NOT_THEIRS, pin, places, sameRate, withoutStrength, YES, yesNo } from "./line";
import { heardOnce, mentions, noCount, saysStop, otherListeners, saysKeepGoing, theirWords } from "./compare";
import { ALLERGY_WORDS, AS_NEEDED, GIVEN, ILL, LIMIT, mealsIn, NOT_A_DOSE, SINGLE, SLOTS, WEEKDAYS, UNIT_WORDS,
  amountText, durationText, foodText, FORM_WORDS, formText, NEGATION, numbersIn, addDays, parseDuration, parseFood, parseForm, parseQuantity, parseReview, parseRoute, parseSide, parseStrength, parseTiming, strengthUnit, timingText, timingWords, unitForForm, unknownTimingWords, type Food, type SaidNumber, type SaidStrength,
} from "./parse";
import { alike, find, isIndic, key, locate, plain, sound, tokens } from "./text";

type BuildOptions = MatchOptions & { /** Every medicine in the visit. */ names?: string[]; /** What the last slip had for this medicine. */ lastStrength?: (name: string) => string | undefined };

type Built = Working & {
  order: number;
  /** The name as it was said, before it was matched to the list. */
  heard: string;
  said: SaidStrength | null;
  action: ProposedMedicine["action"];
  /** Where the timing words were, without the name, for comparing listeners. */
  body: Evidence[];
  from?: "previous";
  /** Fields the doctor typed something longer into than the value holds. Their own words print in its place. */
  verbatim?: Partial<Record<"timing" | "food" | "duration", string>>;
  /** A stop or a change heard by ear, until the doctor says yes. */
  confirmed?: boolean;
  /** Fields the proposal names, though we could not read them. An old value must never fill these in black. */
  unread: Set<string>;
  /** Fields taken from the last slip, not said today. */
  carried: Set<string>;
  /** Exact words the reader had no field for. */
  instructions: string[];
  /** The words for another dose when something happens. They print beside the normal dose. */
  apart?: Evidence[];
  /** The form as it was said, such as "gargle". */
  formSaid?: string;
  /** The reader's instructions and later steps, each of which must end up somewhere the doctor can see. */
  kept: { text: string; at: Evidence | null }[];
  /** A stop with a condition or a date. It prints only as it was said. */
  held?: boolean;
  /** The fields the reader itself filled. */
  named?: Set<string>;
  /** Set when the order's own words name somebody else. It keeps its question until the doctor answers. */
  /** What the patient told of the dose until now. It is no part of the order. */
  old?: Evidence[];
  away?: { who: string; answered?: boolean; was?: Field<string> };
};

const STATUS: Record<ProposedMedicine["action"], MedicineStatus> = { start: "new", continue: "continue", change: "changed", stop: "stopped", taking: "taking", cancelled: "cancelled" };

export function buildPad(input: PadInput, list: MedicineList = commonList): Pad {
  const { patient, edits, habits, today } = input;
  const previous = input.previous && input.previous.patientId === patient.id ? input.previous : null;
  const allSaid = makeSource(input.segments);
  const tray: TrayItem[] = [];
  const visit: Mark[] = [];

  // ---------- What may not reach the pad ----------
  const orders = input.segments.flatMap(instructionSpans);
  let proposal = aboutThePatient(input.proposal, allSaid);
  // Whose page it is, by the words of the orders themselves. The reader once put a husband's antibiotic on his wife's sheet.
  const whose = pageOf({ medicines: proposal.medicines, nameOf: (m) => findName(m.name, allSaid.cite(m.quotes), allSaid, list), reader: { name: proposal.patient.name?.trim() || null, words: allSaid.cite(proposal.patient.quotes).map(allSaid.slice).join(" . "), age: proposal.patient.ageYears, sex: proposal.patient.sex === "F" || proposal.patient.sex === "M" ? proposal.patient.sex : null }, recorded: patient.name, newAt: proposal.newPatientAt && !input.samePatient ? (allSaid.cite([proposal.newPatientAt])[0] ?? null) : null, src: allSaid, list });
  if (whose.instead) proposal = { ...proposal, patient: { ageYears: null, weightKg: null, pregnant: null, quotes: [] } };
  // The reader can miss it, and then two patients share one slip.
  // Once the doctor says it is the same patient, nothing is held back.
  const split = input.samePatient ? undefined : ((proposal.newPatientAt ? allSaid.cite([proposal.newPatientAt])[0] : undefined) ?? secondPatient(input.segments, list, proposal.medicines) ?? whose.split ?? undefined);
  // Everything from the second patient on is another page. Its words stay on the evidence and in the list to look at, and no line here can read them.
  const src = split ? upTo(split, allSaid) : allSaid;
  const { segments } = src;
  if (split) {
    // A quote, a later step or a word to the patient that the reader took from the second person's order.
    const later = (quotes: Quote[]) => { const at = src.cite(quotes); return at.length > 0 && at.every((e) => src.order(e) >= src.order(split)); };
    const trimmed = proposal.medicines.map((m) => {
      if (later(m.quotes)) return m;
      const mine = { ...m, quotes: m.quotes.filter((q) => !later([q])), ...(m.steps ? { steps: m.steps.filter((x) => !later([x.quote])) } : {}) };
      const away = whose.others.get(m);
      if (away) whose.others.set(mine, away);
      return mine;
    });
    proposal = { ...proposal, medicines: trimmed, toldPatient: proposal.toldPatient.filter((t) => !later(t.quotes)) };
  }
  const blocked = (evidence: Evidence[]): string | null => {
    if (evidence.some((e) => orders.some((o) => o.segmentId === e.segmentId && e.start < o.end && o.start < e.end))) return "Reads like an instruction to this tool";
    if (split && evidence.every((e) => src.order(e) >= src.order(split))) return "Said after a new patient seemed to start";
    return null;
  };
  if (split) visit.push({ code: "unclear", level: "amber", message: "A new patient may have started here. Split the visit?", lineIds: [], evidence: [split] });

  // ---------- Facts ----------
  const meta = new Map<string, FactMeta>();
  const ctx = { src, tray, blocked };
  const sections: FactSection[] = ["complaints", "history", "allergies", "findings", "diagnosis", "tests", "advice"];
  const facts = Object.fromEntries(sections.map((s) => [s, buildFacts(s, proposal[s], ctx, meta)])) as Record<FactSection, FactLine[]>;
  notAnAllergy(facts, src, tray);
  if (previous) facts.allergies.push(...lastAllergies(previous, facts.allergies));
  facts.history.push(...statedByWords(segments, proposal, facts, patient, blocked));
  const othersFacts = sections.flatMap((s) => proposal[s]).filter((f) => f.about === "other").flatMap((f) => src.cite(f.quotes));

  // ---------- Medicines ----------
  const opts: BuildOptions = {
    previous: previous?.pad.medicines.map((m) => m.name.value ?? "").filter(Boolean), habits, list, names: proposal.medicines.map((m) => m.name),
    lastStrength: (name) => previous?.pad.medicines.find((m) => key(m.name.value ?? "") === key(name))?.strength.text || undefined,
  };
  let built: Built[] = [];
  // "Capsule Omez 20 for two weeks", filed as something told about Olmez, is an order of its own.
  const told = proposal.toldPatient.filter((t) => t.medicineName.trim() && t.timing && !proposal.medicines.some((m) => alike(sound(m.name), sound(t.medicineName)) >= 0.9) && src.cite(t.quotes).some((e) => /\d/.test(plain(src.slice(e).slice(src.slice(e).toLowerCase().indexOf(t.medicineName.toLowerCase()) + t.medicineName.length)).trim().slice(0, 4)))) as Proposal["toldPatient"];
  const more = told.map((t): ProposedMedicine => ({ quotes: t.quotes, action: "start", name: t.medicineName, strength: null, form: null, amount: null, timing: t.timing, food: null, duration: t.duration, condition: null, route: null, side: null, previously: null }));
  for (const { said: read, away } of [...proposal.medicines, ...more].flatMap((m) => byDays(m).map((said) => ({ said, away: whose.others.get(m) })))) {
    const cited = src.cite(read.quotes);
    if (!cited.length) continue;
    // "Make it 20 morning and 10 night" is the order, and the "20 and 14" the patient told before it is not.
    const nameAt = findName(read.name, cited, src, list);
    const own = nameAt ? list.exact(spelledName(src.slice(nameAt), list)) : [];
    const now = latestDose(read, cited, { name: nameAt, others: nameAt ? otherNames(read, nameAt, own, src, opts, list) : [], src, insulin: own.some((x) => x.ingredients.some((i) => i.includes("INSULIN"))), listed: (w) => { const n = parseStrength(w); return !!n && own.some((x) => x.strengths.some((y) => fits(y, n) === "yes")); } });
    const [said, evidence] = now ? [now.p, now.evidence] : [read, cited];
    const { p, unsure } = orderOrTaken(said, evidence, src, list);
    const drop = (reason: string, important: boolean) => tray.push({ id: `t-${evidence[0].segmentId}-${evidence[0].start}-m`, text: src.slice(evidence[0]), reason, important, evidence });
    const why = blocked(evidence);
    if (why) drop(why, true);
    // "For my wife Ascoril, and for me Telma 40" orders both. Left as a plain leftover, nobody would miss the Telma.
    else if (p.about === "other" && p.action !== "taking" && [p.timing, p.amount, p.duration].some((x) => x?.trim())) drop("Ordered for someone else, so it is not on this page", true);
    else if (p.about === "other" || othersFacts.some((o) => evidence.some((e) => e.segmentId === o.segmentId && e.start < o.end && o.start < e.end && p.action === "taking"))) drop("Someone else's medicine", false);
    else if (p.about === "unclear") drop("Not clear whose medicine this is", true);
    else if (p.action === "stop" && saysKeepGoing(evidence.map(src.slice).join(" "))) drop('Heard "do not stop", so this is not a stop', true);
    else {
      for (const part of partsOf(p, evidence, src, opts, list)) {
        const b = buildMedicine(part.p, part.evidence, src, opts, list, now?.old);
        if (!b) continue;
        b.old = now?.old;
        // The reader missed the new dose, so the doctor is shown the words it was read from.
        if (now && (!now.quoted || now.by)) addSaid(b, now.now.map(src.slice).join(". "), now.now, true);
        if (now?.by) {
          for (const f of ["timing", "amount"] as const) (b.line[f] as Field<unknown>) = blank();
          b.held = true;
        }
        // The words offered to the doctor are the doctor's own, and never the patient's beside them.
        if (now) b.body = b.body.flatMap((e) => outside(e, now.keep));
        // Tapping the line shows the old telling too, and nothing of it is left over.
        if (now) b.line.evidence.push(...now.old);
        b.group = part.group;
        if (away && (isOrder(b.line) || b.line.status === "stopped")) b.away = { who: away.who.name ?? `the ${away.who.kin}` };
        if (unsure && b.line.name.state === "ok") b.line.name = yesNo(b.line, `Order ${b.line.name.text}? It may only be something already taken.`);
        if (part.apart.length) {
          // "But if sugar is under 100 take only 14" stands beside the normal dose, in the doctor's words.
          b.apart = part.apart;
          b.line.evidence.push(...part.apart);
          addSaid(b, part.apart.map(src.slice).join(" ").replace(/^\s*(?:but|lekin|magar|and|aur|लेकिन|और)\s+/i, ""), part.apart);
        }
        built.push(b);
      }
    }
  }
  for (const b of built) tillWeek(b, src);
  for (const b of built) oldName(b, built, src, list);
  lengthForAll(built, src);
  forBoth(built, src);
  built = expandPrevious(settle(built), proposal, previous, src, visit, list);
  compareListeners(built, src, opts);
  saidTwice(built, { ...proposal, toldPatient: proposal.toldPatient.filter((t) => !told.includes(t)) }, src, opts, tray);

  // ---------- Steady ids and order ----------
  built.sort((a, b) => a.order - b.order || (a.line.name.text < b.line.name.text ? -1 : 1));
  const ids = new Map<string, number>();
  for (const b of built) {
    const base = `m-${key(b.line.name.value ?? b.line.name.text) || "unnamed"}${isOrder(b.line) ? "" : `-${b.line.status}`}`;
    const n = (ids.get(base) ?? 0) + 1;
    ids.set(base, n);
    b.line.id = n === 1 ? base : `${base}-${n}`;
  }
  for (const m of visit) if (m.message.endsWith(CHECK_COPIED)) m.lineIds = built.filter((b) => b.from === "previous").map((b) => b.line.id);

  // ---------- Review ----------
  let review: Pad["review"] = blank();
  // "rv 3d", "r/v 1 month" and "f/u 2 wks" on a typed slip, when the reader took no return visit from the words.
  const shorthand = !proposal.review ? segments.filter((s) => s.source !== "photo").flatMap((s) => [...s.text.matchAll(SHORT_REVIEW)].map((m) => ({ segmentId: s.id, start: m.index, end: m.index + m[0].length }))).filter((e) => !blocked([e])).at(-1) : undefined;
  if (shorthand) {
    const r = parseReview(src.slice(shorthand).replace(/^\S+(?:\s*up)?/i, " "), today).value;
    if (r) review = { value: r, text: reviewText(r.date), state: "ok", evidence: [shorthand] };
  }
  if (proposal.review) {
    // A date on an old slip is not today's.
    const evidence = src.cite(proposal.review.quotes).filter((e) => !blocked([e]) && src.segments[src.at.get(e.segmentId)!].source !== "photo");
    // "Repeat TSH after two months" is when the test is due. Nobody said to come back.
    const testOnly = evidence.map(src.slice).join(" ");
    const due = conceptsIn(testOnly).some((x) => x.concept.kind === "test") && !find(plain(testOnly), `${VISIT}|r w|rw|r / v|r / w|f / u|milo|milna|miliye|mil|with|ke saath|ke sath|के साथ|मिलो|मिलिए|report|reports|रिपोर्ट|come|visit|show|bring|leke|lekar|dikha|aa jana|aa jaiye|laana|लेकर|दिखा|आना`);
    if (evidence.length && !due) {
      const words = evidence.map(src.slice).join(". ");
      // "Next vaccines at ten weeks" is the baby's age then, and not ten weeks from today.
      const atAge = /\bat (?:the age of )?(\S+(?: \S+)?) (weeks?|months?|years?)\b(?! from)/i.exec(words);
      const then = atAge && tokens(atAge[1])[0]?.n;
      if (atAge && typeof then === "number") {
        const size = /week/i.test(atAge[2]) ? 7 : /month/i.test(atAge[2]) ? 30.44 : 365.25;
        const age = whoIs(proposal, segments, src, list, split, whose)?.ageYears?.value ?? patient.ageYears;
        const days = age === null || age === undefined ? -1 : Math.round(then * size - age * (size === 7 ? 364 : 365.25));
        review = days > 0 && days < 800
          ? { value: { days, date: addDays(today, days) }, text: reviewText(addDays(today, days)), state: "check", evidence, question: `"${atAge[0]}" read as an age. ${reviewText(addDays(today, days))}?`, choices: [{ label: reviewText(addDays(today, days)), value: `${days} days` }] }
          : { value: null, text: "", state: "check", evidence, question: `Heard "${atAge[0]}". Which date?` };
      }
      const r = atAge && then !== undefined ? { value: null, question: review.question } : (parseReview(plannedPart(words), today).value ? parseReview(plannedPart(words), today) : parseReview(words, today));
      const reason = r.value ? reasonNear(evidence, built, src) : null;
      if (!(atAge && then !== undefined)) review = r.value ? { value: { ...r.value, ...(reason ? { reason } : {}) }, text: `${reviewText(r.value.date)}${reason ? `, ${lower(reasonText(reason, "en"))}` : ""}`, state: "ok", evidence } : { value: null, text: "", state: "check", evidence, question: r.question ?? `"${words}". Which date?` };
    }
  }

  // ---------- Said once, shown once ----------
  facts.advice = facts.advice.filter((f) => !sameAsOrder(f, built, list));

  // ---------- Said for somebody else ----------
  const pageName = whose.page?.name ?? patient.name.trim();
  const holdAway = (b: Built) => {
    if (!b.away || b.away.answered) return;
    if (b.line.name.question !== `Said for ${b.away.who}. Is this for ${pageName || "this patient"}?`) b.away.was = b.line.name;
    b.line.name = ask(b.away.was!, `Said for ${b.away.who}. Is this for ${pageName || "this patient"}?`, [{ label: "Yes", value: YES }, { label: "No", value: NOT_THEIRS }]);
  };

  // ---------- The doctor's edits, last ----------
  const removed = new Set<string>();
  for (const e of edits) review = applyEdit(e, { built, facts, meta, tray, removed, opts, list, today, review });
  built = built.filter((b) => !removed.has(b.line.id));
  readLeftovers({ lines: built, segments, blocked: (e) => !!blocked([e]), list, tray, known: (name) => !!previous?.pad.medicines.some((m) => key(m.name.value ?? m.name.text) === key(name)) });
  for (const b of built) confirmByEar(b, src);
  built.forEach(holdAway);
  // Drops for the right ear, when the trouble is in the left.
  for (const { line } of built) {
    const part = line.form.value === "eye" || line.form.value === "ear" ? line.form.value : null;
    if (part && isOrder(line) && line.side.value && line.side.state === "ok" && sideDiffers(line.side.value, part, [...facts.complaints, ...facts.findings, ...facts.diagnosis])) {
      const other = line.side.value === "left" ? "right" : "left";
      line.side = ask(line.side, `The ${other} ${part} was named before. Which one?`, [line.side.value, other].map((x) => ({ label: `${x[0].toUpperCase()}${x.slice(1)} ${part}`, value: `${x} ${part}` })));
    }
  }
  // "1-½-1½" says how many each time, so "1 tablet" beside it would be wrong for the other two.
  for (const { line, match } of built) {
    const t = line.timing.value;
    if (t?.kind !== "daily" || line.amount.state === "check" || (line.amount.state === "doctor" && !line.amount.value && line.amount.text)) continue;
    // "2 tablets 1-1-1-1" and "half tablet 1-0-0": the ones only say when, and the amount says how many. It once printed as one tablet each time, and went past the daily limit.
    const each = line.amount.value;
    if (each && COUNTED.has(each.unit) && each.value !== 1 && [t.morning, t.noon, t.evening, t.night].every((n) => n === 0 || n === 1)) {
      Object.assign(t, { morning: t.morning * each.value, noon: t.noon * each.value, evening: t.evening * each.value, night: t.night * each.value });
      line.timing = { ...line.timing, value: t, text: timingText(t) };
    }
    const counts = [...new Set([t.morning, t.noon, t.evening, t.night].filter(Boolean))];
    // Insulin's units stand in the pattern, so "14 units" beside "0-0-14" would say the dose twice.
    const insulin = match.ingredients.some((i) => i.includes("INSULIN"));
    // "Lantus at bedtime" names no number, and the 1 in 0-0-1 only says when. It once printed as "Night 1 unit".
    const numbered = [...line.timing.evidence, ...line.amount.evidence].some((e) => /(?<= )\d/.test(plain(src.slice(e))));
    if (insulin && !numbered && !line.amount.value && counts.every((n) => n === 1)) line.amount = ask<Amount>(blank(), "How many units?");
    else if (insulin) line.amount = { value: counts.length === 1 ? { value: counts[0], unit: "unit" } : null, text: "units", state: line.amount.state === "doctor" ? "doctor" : "ok", evidence: line.amount.evidence.length ? line.amount.evidence : line.timing.evidence };
    else if (line.amount.state === "ok" && ["tablet", "capsule"].includes(line.amount.value?.unit ?? "") && counts.length > 1) line.amount = { ...blank(), evidence: line.amount.evidence };
  }
  const keptFor = built.filter((b) => isOrder(b.line)).flatMap((b) => b.instructions.flatMap((x) => ground(x, b.body, src) ?? []));
  // The reader may file an order's own words as something told to the patient too. That hid "500 raat ko" once, so an order keeps its words.
  const ownWordsOf = built.filter((b) => isOrder(b.line)).flatMap((b) => b.body);
  // Advice or a finding that names the medicine is the order said again. Its numbers still belong on the line, as "teen se zyada nahi" does.
  const restated = [...facts.advice, ...facts.findings].flatMap((f) => f.evidence).filter((e) => built.some((b) => isOrder(b.line) && b.line.name.evidence.some((n) => n.segmentId === e.segmentId && n.start < e.end && e.start < n.end)));
  const beside = readWhole({
    lines: built, segments, list, restated,
    // Advice said inside an order prints beside that order too, in the doctor's own words.
    // So do words the reader kept for the order. "Only after TSH report comes" is a test as well, and must not leave the order.
    used: [...sections.flatMap((s) => facts[s].flatMap((f) => (s === "advice" ? f.evidence.filter((e) => !built.some((b) => b.body.some((q) => q.segmentId === e.segmentId && q.start <= e.start && e.end <= q.end))) : f.evidence.flatMap((e) => outside(e, keptFor))))), ...review.evidence.flatMap((e) => (find(plain(src.slice(e)), VISIT) ? [e] : outside(e, ownWordsOf))), ...proposal.toldPatient.flatMap((t) => src.cite(t.quotes)).flatMap((e) => outside(e, ownWordsOf)), ...tray.filter((t) => !t.important).flatMap((t) => t.evidence), ...src.cite(proposal.patient.quotes), ...whose.own, ...built.flatMap((b) => b.old ?? []), ...(proposal.repeatPrevious ? src.cite(proposal.repeatPrevious.quotes) : [])],
  });
  // Food said outside its field is found only now. The words of the schedule count too, because "before breakfast" may be filed there.
  for (const { line, body } of built) if (isOrder(line) && line.food.state === "ok") {
    const own = line.food.evidence.filter((e) => body.some((q) => q.segmentId === e.segmentId));
    // "दोपहर के खाने के बाद": the meal's name may stand just before the words that were read as food.
    const wide = own.map((e) => { const q = body.find((x) => x.segmentId === e.segmentId && x.start <= e.start && e.end <= x.end); const lead = q ? tokens(src.slice({ ...q, end: e.start })).filter((t) => /[\p{L}\p{N}]/u.test(t.c)).slice(-2)[0] : undefined; return q && lead ? { ...e, start: q.start + lead.start } : e; });
    byMeal(line, [...own, ...wide, ...line.timing.evidence].map((e) => ` ${src.slice(e)} `).filter((x) => parseFood(x).value === line.food.value).join(" , "), own);
  }
  for (const s of sections) facts[s] = facts[s].filter((f) => !removed.has(f.id));
  // "Not more than 3 a day" is on the medicine's line, so the same words are not advice as well.
  facts.advice = facts.advice.filter((f) => {
    if (f.state === "doctor" || !f.evidence.length) return true;
    return !built.some((b) => isOrder(b.line) && f.evidence.every((e) => b.line.evidence.some((q) => q.segmentId === e.segmentId && q.start <= e.start && e.end <= q.end) && (numbersIn(src.slice(e)).length > 0 || !!parseTiming(src.slice(e)).value) && !nowhere(b, [{ text: src.slice(e), at: e }], "").length));
  });
  flagSides([...facts.complaints, ...facts.history, ...facts.findings, ...facts.tests, ...facts.advice, ...facts.diagnosis]);

  for (const b of built) insulinByTime(b, src, list);
  // Printing the doctor's words must not settle an insulin dose that was only half read, so the dose is asked about by itself.
  for (const { line, match } of built) if (isOrder(line) && line.timing.state === "check" && line.timing.value && !line.timing.question && match.ingredients.some((i) => i.includes("INSULIN"))) line.timing = ask(line.timing, `${line.timing.text} units?`, [{ label: `${line.timing.text} units`, value: timingWords(line.timing.value) }]);
  for (const b of built) repeatOnlyIf(b, src);

  // ---------- Rules ----------
  const who = whoIs(proposal, segments, src, list, split, whose);
  const person = readPerson(proposal, src, patient, segments, visit, who);
  const allergies: AllergyFact[] = facts.allergies.map((fact) => ({
    fact,
    words: fact.state === "doctor" ? (allergyIn(fact.text) ?? "") : [fact.text, ...fact.evidence.map(src.slice)].join(" . "),
    denied: fact.state === "doctor" ? allergyIn(fact.text) === null : (meta.get(fact.id)?.denied ?? false),
  }));
  for (const b of built) b.byEar = b.line.name.evidence.length > 0 && b.line.name.evidence.every((e) => ["mic", "upload"].includes(src.segments[src.at.get(e.segmentId)!].source));
  for (const b of built) b.elsewhere = !!b.away && !b.away.answered;
  visit.push(...applyRules(built, allergies, person, list));
  const two = input.samePatient || split || built.some((b) => b.away && !b.away.answered) ? null : twoPeople(segments);
  const orderLines = built.filter((b) => isOrder(b.line) && !b.away);
  if (two && orderLines.length) visit.push({ code: "unclear", level: "amber", message: `Two people were heard. Is all of this for ${who?.name?.text || patient.name || "one patient"}?`, lineIds: orderLines.map((b) => b.line.id), evidence: [two] });
  // "Mummy ko Augmentin se rash hua tha" may be the patient or the person speaking. It is asked only when it would stop an order.
  for (const f of proposal.allergies.filter((x) => x.present && x.about !== "patient")) {
    const evidence = src.cite(f.quotes);
    const hit = allergens(`${f.text} . ${evidence.map(src.slice).join(" ")}`, f.text, list);
    const lines = built.filter((b) => isOrder(b.line) && b.match.ingredients.some((i) => hit.ingredients.has(i) || hit.classes.some((c) => c.members.includes(i)) || ALLERGY_CLASSES.some((c) => c.members.includes(i) && c.members.some((m) => hit.ingredients.has(m)))));
    if (evidence.length && lines.length && !blocked(evidence)) visit.push({ code: "allergy", level: "amber", message: `Someone's allergy fits ${lines[0].line.name.text}. Is it the patient's?`, lineIds: lines.map((b) => b.line.id), evidence });
  }
  // Checked, and now out of sight: a guess read from the doctor's own words must not stand beside them.
  for (const b of built) {
    const { line } = b;
    if (line.ownWords && line.asSaid?.state === "doctor") {
      for (const f of ["amount", "timing", "food", "duration", "condition"] as const) if (line[f].state !== "doctor") (line[f] as Field<unknown>) = blank();
      line.steps = undefined;
    }
    for (const [f, text] of Object.entries(b.verbatim ?? {})) (line[f as "timing"] as Field<unknown>) = { value: null, text, state: "doctor", evidence: line[f as "timing"].evidence };
  }
  // Part of a photo nobody could read is no part of a name. "[unreadable]LMISARTAN" is asked about, without the bracket.
  for (const { line } of built)
    for (const f of ["name", "strength"] as const) if (/unreadable/i.test(line[f].text)) line[f] = ask({ ...line[f], text: line[f].text.replace(/\[?\s*unreadable\s*\]?/gi, "").trim() }, "Part of this could not be read in the photo. What is it?");
  const medicines = built.map((b) => b.line);

  // ---------- Nothing disappears silently ----------
  const accountedFor = [...built.map((b) => b.line)];
  // A part copied from the last slip points at "same medicines", which says nothing of its own except how long.
  const parts = (b: Built, fields: readonly (typeof FIELDS)[number][]) => fields.filter((f) => !b.carried.has(f) && (b.from !== "previous" || f === "duration")).flatMap((f) => b.line[f].evidence);
  const other = [...Object.values(who ?? {}).flatMap((f) => f?.evidence ?? []), ...src.cite(proposal.patient.quotes), ...proposal.toldPatient.flatMap((t) => src.cite(t.quotes)), ...review.evidence, ...(split ? [split] : [])];
  const trayWords = tray.map((t) => t.text).join(" \n ");
  const factWords = Object.values(facts).flat().flatMap((f) => [f.text, ...f.evidence.map(src.slice)]).join(" \n ");
  const mentioned = mentionsIn(trayWords, list);
  // "Do not take Stugeron" is on the page as advice, so the patient's question about it is answered.
  const refusedNames = facts.advice.filter((f) => find(plain(f.text), "not|don't|dont|avoid|no|stop|mat|nahi")).flatMap((f) => mentionsIn(f.text, list));
  tray.push(
    ...findOrphans(input.segments, {
      spans: [...accountedFor.flatMap((l) => [...l.evidence, ...(l.asSaid?.evidence ?? [])]), ...(proposal.repeatPrevious ? src.cite(proposal.repeatPrevious.quotes) : []), ...Object.values(facts).flat().flatMap((f) => f.evidence), ...tray.flatMap((t) => t.evidence), ...other],
      // A line copied from the last slip points at "same medicines", which names nothing.
      nameSpans: [...built.flatMap((b) => b.line.asSaid?.evidence ?? []), ...built.filter((b) => b.from !== "previous").flatMap((b) => b.line.name.evidence), ...tray.flatMap((t) => t.evidence)],
      told: Object.values(facts).flat().flatMap((f) => mentionsIn(f.text, list).flatMap((m) => f.evidence.flatMap((at) => [{ at, key: m.key }, { at, key: m.ingredients.join() }]))),
      allergies: facts.allergies.flatMap((f) => f.evidence),
      review: review.state !== "blank" || review.question !== undefined || edits.some((e) => e.kind === "review"),
      times: [...built.flatMap((b) => [...parts(b, ["duration", "timing"]), ...(b.line.asSaid?.evidence ?? [])]), ...tray.flatMap((t) => t.evidence)],
      read: [...Object.values(facts).flat().flatMap((f) => f.evidence), ...tray.flatMap((t) => t.evidence), ...other],
      words: plain([factWords, trayWords, src.cite(proposal.patient.quotes).map(src.slice).join(" "), review.evidence.map(src.slice).join(" "), ...accountedFor.flatMap((l) => [l.condition.text, l.asSaid?.text ?? "", ...l.condition.evidence.map(src.slice)])].join(" \n ")),
      repeated: accountedFor.some((l) => l.status === "continue" || l.status === "changed") || visit.some((m) => m.message === NO_EARLIER),
      stops: accountedFor.filter((l) => l.status === "stopped" || l.status === "cancelled" || /"stop"/.test(l.name.question ?? "")).flatMap((l) => l.evidence),
      parts: built.flatMap((b) => [...(b.old ?? []), ...(b.line.asSaid?.evidence ?? []), ...(b.from === "previous" ? [] : b.line.name.evidence), ...parts(b, FIELDS), ...(b.line.steps ?? []).flatMap((x) => x.evidence)]),
      numbers: new Set([...accountedFor.flatMap(numbersOn), ...(review.value ? [`days ${review.value.days}`] : []), ...Object.values(facts).flat().flatMap((f) => [f.text, ...f.evidence.map(src.slice)]).flatMap((w) => numbersIn(w).flatMap((n) => (n.kind === "days" ? [`days ${daysOf(n)}`] : [])))]),
      names: new Set([...accountedFor.flatMap((l) => [...(l.name.choices ?? []).map((c) => key(c.label.split(",")[0])), key(l.name.value ?? ""), key(l.name.text), ...l.name.evidence.map((e) => key(src.slice(e)))]), ...mentioned.map((m) => m.key), ...refusedNames.map((m) => m.key)].filter(Boolean)),
      ingredients: [...accountedFor.filter((l) => l.generic).map((l) => l.generic.split(" + ")), ...mentioned.map((m) => m.ingredients)],
    }, list),
  );
  const elsewhere = [...Object.values(facts).flat(), ...tray];
  tray.push(...beside.filter((t) => !elsewhere.some((x) => x.evidence.some((e) => t.evidence.some((m) => m.segmentId === e.segmentId && m.start < e.end && e.start < m.end)))));
  const onPage = [...medicines.flatMap((l) => [l.name.text, l.strength.text, l.amount.text, l.asSaid?.text ?? "", l.condition.text, ...(l.steps ?? []).map((x) => x.text)]), factWords, review.text].join(" \n ");
  tray.push(...lastCheck(input.segments.map((s) => ({ ...s, text: orders.filter((o) => o.segmentId === s.id).reduce((t, o) => t.slice(0, o.start) + " ".repeat(o.end - o.start) + t.slice(o.end), s.text) })), [...medicines.flatMap((l) => [...l.evidence, ...l.name.evidence, ...(l.asSaid?.evidence ?? [])]), ...Object.values(facts).flat().flatMap((f) => f.evidence), ...tray.flatMap((t) => t.evidence), ...other], onPage));
  const everything = [Object.values(facts).flat().map((f) => f.text).join(" ; "), tray.map((t) => t.text).join(" ; "), review.text, visit.map((m) => m.message).join(" ; ")].join(" ; ");
  for (const b of built) if (b.line.status !== "cancelled" && b.line.status !== "taking") tray.push(...nowhere(b, b.kept.filter((k) => !(k.at && whose.own.some((o) => o.segmentId === k.at!.segmentId && o.start <= k.at!.start && k.at!.end <= o.end))), everything));
  const dismissed = new Set(edits.flatMap((e) => (e.kind === "dismiss-tray" ? [e.id] : [])));
  const shown = tray.filter((t, i) => !dismissed.has(t.id) && tray.findIndex((x) => x.id === t.id) === i).sort((a, b) => Number(b.important) - Number(a.important) || src.order(a.evidence[0]) - src.order(b.evidence[0]) || (a.id < b.id ? -1 : 1));

  // ---------- Kept with a reason ----------
  for (const m of medicines) for (const mark of m.marks) if (!mark.lineIds.length) mark.lineIds = [m.id];
  const all = [...visit, ...medicines.flatMap((m) => m.marks)];
  for (const e of edits) if (e.kind === "keep") for (const m of all) if (m.code === e.code && (m.lineIds.includes(e.lineId) || !m.lineIds.length) && (!e.message || e.message === m.message) && (!e.lineIds || m.lineIds.every((id) => e.lineIds!.includes(id)))) m.kept = { reason: e.reason };

  return { ...facts, who, medicines, review, tray: shown, marks: visit, canPrint: !all.some((m) => m.level === "stop" && !m.kept) };
}

const SHORT_REVIEW = /\b(?:r\/?v|r\/w|f\/?u|fup|tca|recheck|review|follow[ -]?up)\b\s*(?:after|in|on|w\/?|:|-|@|x)?\s*\d+\s*(?:\/\s*(?:7|52|12)(?![\d/])|(?:d|days?|w|wks?|weeks?|m|mths?|months?)\b)/gi;
const MONTH = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const reviewText = (iso: string) => `${Number(iso.slice(8, 10))} ${MONTH[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;

/** A pregnancy or breastfeeding that somebody states belongs on the page, whether or not the reader filed it. */
function statedByWords(segments: Segment[], proposal: Proposal, facts: Record<FactSection, FactLine[]>, patient: PadInput["patient"], blocked: (e: Evidence[]) => string | null): FactLine[] {
  const shown = Object.values(facts).flat().map((f) => f.text).join(" . ");
  const out: FactLine[] = [];
  if (patient.sex === "M" || (patient.ageYears ?? proposal.patient.ageYears ?? 30) < 10) return out;
  for (const [id, seen, read] of [["pregnant", /pregnan|gravid/i, pregnancyIn], ["breastfeeding", /breast ?feed|lactat/i, breastfeedingIn]] as const) {
    if (seen.test(shown)) continue;
    for (const s of segments) {
      const at = s.source === "photo" ? null : read(s.text);
      const evidence = at && [{ segmentId: s.id, start: at.start, end: at.end }];
      if (!evidence || blocked(evidence)) continue;
      out.push({ id: `h-${s.id}-${id}`, text: at.text, state: "ok", evidence });
      break;
    }
  }
  return out;
}
/** "ORS" under Advice, beside the ORS already ordered. Advice that adds anything stays. */
function sameAsOrder(f: FactLine, built: Built[], list: MedicineList): boolean {
  const named = mentionsIn(/\bors\b/i.test(f.text) ? f.text.replace(/\boral rehydration (?:solution|salts?)\b/gi, " ") : f.text, list);
  if (named.length !== 1 || f.state === "doctor") return false;
  const b = built.find((x) => (isOrder(x.line) || x.line.status === "stopped") && [x.line.name.value ?? "", x.line.name.text, x.match.ingredients.join(" ")].some((n) => key(n) === named[0].key || key(n) === key(named[0].ingredients.join(" "))));
  if (!b) return false;
  const rest = `${f.text.slice(0, named[0].start)} ${f.text.slice(named[0].end)}`;
  if (saysStop(rest) !== (b.line.status === "stopped")) return false;
  // What is left may only repeat the order: a time, a count, "take", "drink".
  const time = parseTiming(rest, { sips: true }).value;
  if (time && (!b.line.timing.value || !sameRate(time, b.line.timing.value))) return false;
  return !unknownTimingWords(rest.replace(/\b(?:drink|sip|sips|small|give|use|have|keep|taking|drinking|stop|avoid|plenty|of|little|frequently|solution|powder|sachets?|after|every|each|loose|motions?|stools?|through|throughout|regularly)\b/gi, " ")).length;
}
/** What is left of a stretch of words outside the others. */
const outside = (e: Evidence, others: Evidence[]): Evidence[] =>
  others.filter((o) => o.segmentId === e.segmentId).reduce((left, o) => left.flatMap((x) => (o.start < x.end && x.start < o.end ? [{ ...x, end: o.start }, { ...x, start: o.end }].filter((y) => y.end > y.start) : [x])), [e]);
const lower = (s: string) => s[0].toLowerCase() + s.slice(1);
/** The "if" in the sentence that asks the patient back, unless it is the reason for a medicine. */
function reasonNear(evidence: Evidence[], built: Built[], src: Source): string | null {
  for (const e of evidence) {
    const text = src.segments[src.at.get(e.segmentId)!].text;
    const s = sentence(text, e.start, e.end);
    // Only the part after the last medicine named in the same sentence.
    const from = Math.max(s.start, ...built.flatMap((b) => [...b.line.name.evidence, ...b.line.condition.evidence, ...b.line.duration.evidence]).filter((x) => x.segmentId === e.segmentId && x.end <= e.start && x.start >= s.start).map((x) => x.end));
    const until = Math.min(s.end, ...built.flatMap((b) => b.line.name.evidence).filter((x) => x.segmentId === e.segmentId && x.start >= e.end && x.end <= s.end).map((x) => x.start));
    const reason = reviewReason(text.slice(from, until));
    if (reason) return reason;
  }
  return null;
}

// ---------- One medicine ----------

/** Finds the model's words inside the quotes. The words must be there in order, though others may sit between. */
function ground(words: string | null | undefined, spans: Evidence[], src: Source, avoid: Evidence[] = []): Evidence | null {
  if (!words?.trim()) return null;
  const free = (e: Evidence) => !avoid.some((a) => a.segmentId === e.segmentId && a.start < e.end && e.start < a.end);
  for (const span of spans) {
    const text = src.slice(span);
    const hits = locate(text, words).map((h) => ({ segmentId: span.segmentId, start: span.start + h.start, end: span.start + h.end })).filter(free);
    if (hits.length) return hits[0];
  }
  const want = tokens(words).filter((t) => /[\p{L}\p{N}]/u.test(t.c));
  if (!want.length) return null;
  for (const span of spans) {
    const t = tokens(src.slice(span)).map((x) => ({ ...x, start: x.start + span.start, end: x.end + span.start })).filter((x) => free({ segmentId: span.segmentId, start: x.start, end: x.end }));
    let from = -1;
    let i = 0;
    for (const x of t) {
      if (x.c !== want[i].c) continue;
      if (i === 0) from = x.start;
      if (++i === want.length) return { segmentId: span.segmentId, start: from, end: x.end };
    }
  }
  return null;
}

const CHANGE_WORDS = "from (?:[^ ]+ ){1,3}to|instead|change|changed|switch|replace|make it|increase|increased|decrease|decreased|reduce|reduced|raise|lower|double|half|step up|step down|badha|badhao|badhakar|badha do|ghata|ghatao|ghatakar|ghata do|kam|zyada|badal|badalkar|badal do|kar do|kar dete|kar dijiye|karo|ab|jagah|बढ़ा|बढ़ाकर|बढ़ाओ|घटा|घटाकर|घटाओ|कम|बदल|बदलकर|कर दो|कर देते|अब|जगह|maathi|maathunga|adhigam|kuraichu|மாத்தி|மாத்துங்க|அதிகம்|குறைச்சு|இனிமே|ippo|இப்போ";
/**
 * The visit up to the second patient, with every place where it was. "dev ... dolo 500 ... anya ... dolo syrup three times a day" in one line
 * once gave Dev Anya's three times a day.
 */
function upTo(split: Evidence, src: Source): Source {
  const at = src.at.get(split.segmentId)!;
  const segments = src.segments.map((s, i) => (i < at ? s : i > at ? { ...s, text: " ".repeat(s.text.length), heard: [] } : { ...s, text: s.text.slice(0, split.start) + " ".repeat(s.text.length - split.start) }));
  return { ...src, segments, cite: (quotes) => src.cite(quotes).map((e) => (e.segmentId === split.segmentId && e.start < split.start && e.end > split.start ? { ...e, end: split.start } : e)) };
}

/**
 * Where an earlier dose was said, and only when it is one. "Five" of "five hundred", the "one" of "one drop" and the "seventy" of "seventy years" each printed once as an old strength.
 * The words must hold the whole number, count nothing else, and stand in a sentence about this medicine or in the answer to a question about it.
 */
function oldDoseAt(words: string, spans: Evidence[], src: Source, c: { name: Evidence | null; now: Evidence | null; insulin: boolean; list: MedicineList }): Evidence | null {
  const at = ground(words, spans, src);
  if (!at) return null;
  const text = src.segments[src.at.get(at.segmentId)!].text;
  const all = tokens(text);
  const numbers = all.filter((t) => t.n !== undefined && t.start < at.end && at.start < t.end);
  if (!numbers.length || numbers.some((t) => t.start < at.start || t.end > at.end)) return null;
  const now = c.now;
  if (now && now.segmentId === at.segmentId && numbers.every((t) => t.start >= now.start && t.end <= now.end)) return null;
  // "500 do baar" is 500, taken twice.
  const next = all[all.indexOf(numbers[0]) + 1]?.c ?? "";
  if (find(` ${next} `, `years?|yrs?|yr|y|saal|sal|साल|வயது|days?|din|weeks?|months?|kg|kilos?|times?|baar|drops?|boond|बूंद|சொட்டு|puffs?${c.insulin ? "" : "|tablets?|tabs?|goli|गोली|capsules?|caps?"}`)) return null;
  // Its own sentence, or the question that sentence answers.
  const own = sentence(text, at.start, at.end);
  const names = (part: string) => mentionsIn(part, c.list).filter((m) => m.sure);
  const mine = (part: string) => !!c.name && (locate(part, src.slice(c.name)).length > 0 || names(part).length > 0);
  if (mine(text.slice(own.start, own.end))) return at;
  const before = [...src.segments.slice(0, src.at.get(at.segmentId)!).slice(-2).map((x) => x.text), text.slice(0, own.start)].join("\n").split(/(?<=[.?!।\n])(?=\s)|\n/).filter((x) => x.trim()).slice(-3);
  const asked = before.findLast((x) => asksSomething(x.replace(/^[\p{L} .]{2,20}:\s*/u, "")) || mine(x));
  return asked && mine(asked) ? at : null;
}

/** Where the name was said. A name the model tidied up is traced back to the words that sound like it. */
function findName(name: string, spans: Evidence[], src: Source, list: MedicineList): Evidence | null {
  let at = ground(name, spans, src);
  // The name may sit on another line of the strip, or in the sentence before the quote.
  const wider = [...new Set(spans.map((e) => e.segmentId))].map((segmentId) => ({ segmentId, start: 0, end: src.segments[src.at.get(segmentId)!].text.length }));
  at ??= ground(name, wider, src);
  if (!at && key(name)) {
    let best = 0.72;
    for (const span of spans) {
      const text = src.slice(span);
      const t = tokens(text);
      for (let i = 0; i < t.length; i++)
        for (let n = 1; n <= 3 && i + n <= t.length; n++) {
          if (t[i].n !== undefined) continue;
          const words = text.slice(t[i].start, t[i + n - 1].end);
          const known = list.exact(words);
          const same = known.length && list.exact(name).some((p) => known.some((q) => sameSet(p.ingredients, q.ingredients)));
          const score = same ? 1 : alike(sound(words), sound(name));
          if (score > best) {
            best = score;
            at = { segmentId: span.segmentId, start: span.start + t[i].start, end: span.start + t[i + n - 1].end };
          }
        }
    }
  }
  if (!at) return null;
  // "Glycomet GP1" is the name and then a strength of 1, but "1-AL" and "Uprise D3" keep their digits.
  const inside = tokens(src.slice(at));
  if (inside.length > 1 && inside[inside.length - 1].n !== undefined && !list.exact(src.slice(at)).length) {
    const shorter = { ...at, end: at.start + inside[inside.length - 2].end };
    if (list.exact(src.slice(shorter)).length) return shorter;
  }
  // "Telma AT" given as one name is Telma and a misheard 80.
  if (inside.length > 1 && !list.exact(src.slice(at)).length) {
    const shorter = { ...at, end: at.start + inside[0].end };
    const products = list.exact(src.slice(shorter));
    if (products.length && strengthsByEar(src.slice(at).slice(inside[0].end), products)) return shorter;
  }
  // "Human Mixtard 30/70" is one name, though most of it is a number.
  const around = src.segments[src.at.get(at.segmentId)!].text;
  const ahead = tokens(around.slice(at.end)).slice(0, 3);
  for (let n = ahead.length; n > 0; n--) {
    if (ahead[0].n === undefined || ahead[0].start > 1) break;
    const longer = { ...at, end: at.end + ahead[n - 1].end };
    const spelled = `${src.slice(at)} ${ahead.slice(0, n).map((t) => t.c).join(" ")}`;
    if (ahead[n - 1].n !== undefined && list.exact(spelled).some((p) => /\d/.test(p.name))) return longer;
  }
  // "Telma" followed by "H" is another medicine, and "Nucoril OD" is a name.
  const text = src.segments[src.at.get(at.segmentId)!].text;
  const after = tokens(text.slice(at.end))[0];
  if (after && after.n === undefined && /^[\s-]*$/.test(text.slice(at.end, at.end + after.start))) {
    const longer = { ...at, end: at.end + after.end };
    const base = list.exact(src.slice(at));
    const ext = list.exact(src.slice(longer));
    if (ext.length && (ext[0].common || after.c === "od") && !find(` ${after.c} `, FORM_WORDS) && (!base.length || key(ext[0].name) !== key(base[0].name))) return longer;
  }
  return at;
}

/** "Mixtard thirty seventy" as "Mixtard 30 70", when that is how the list has it. */
function spelledName(heard: string, list: MedicineList): string {
  if (list.exact(heard).length) return heard;
  const digits = tokens(heard).map((t) => (t.n === undefined ? heard.slice(t.start, t.end) : t.c)).join(" ");
  return list.exact(digits).length ? digits : heard;
}

const SINCE_WHEN = "se|since|for the last|for the past|ago|se le|से|aa|aaga|ஆக|முதல்";
const RUBBED = "lagana|lagani|lagao|lagaye|lagaiye|lagayein|laga|apply|application|massage|rub|gargle|gargles|kulla|garare|लगाना|लगाएं|लगाओ|लगाइए|गरारे|thadavunga|தடவுங்க|தடவவும்|thin layer";
/** "BP ki goli" and "safed goli" describe a medicine without naming it. */
const DESCRIBED = "goli|goliyan|goliya|dawa|dawai|dawaai|tablet|tablets|medicine|medicines|capsule|syrup|injection|cream|drops|दवा|दवाई|गोली|marundhu|maathirai|மருந்து|மாத்திரை";
const EACH_MOTION = "(?:after|every|each|har|हर|आफ्टर) (?:every |each |एवरी )?(?:loose |watery )?(?:motions?|stools?|dast|मोशन|दस्त)(?: ke baad| के बाद)?";
const NOSE = "naak|nose|nasal|nostril|nostrils|नाक|mookku|mooku|மூக்கு|மூக்கில்";
/** The sentence a name stands in. */
const beside = (nameAt: Evidence | null, src: Source) => {
  if (!nameAt) return "";
  const text = src.segments[src.at.get(nameAt.segmentId)!].text;
  const s = sentence(text, nameAt.start, nameAt.end);
  return text.slice(s.start, s.end);
};
const DOUBT = "(?:mat|nahi|na|मत|नहीं) (?:lo|lena|leni|dena|deni|do|khana|chahiye|लो|लेना|देना|चाहिए)|(?:rehne|rahne|hata|chhod|cancel) (?:do|de|kar)|रहने दो|हटा दो|(?:don't|dont|do not|not|no need to) (?:take|give|start|want|need)|zaroorat nahi|jarurat nahi|vendam|வேண்டாம்|bilkul nahi|not required|not needed";

const NOT_DAILY = / (?:roz|roj|rozana|daily|every day|रोज|रोजाना|thinamum|dhinamum|தினமும்) (?:nahi|nahin|mat|na|not|नहीं|मत|vendam|வேண்டாம்)(?: (?:lo|lena|leni|dena|lena hai|लो|लेना|लेनी))? /gu;

/**
 * "Telma 40 daily" is an order, whatever the reader made of it, unless the words say somebody already takes it.
 * A name with no dose, or the patient's own words, could be either, and then the doctor is asked.
 */
function orderOrTaken(p: ProposedMedicine, evidence: Evidence[], src: Source, list: MedicineList): { p: ProposedMedicine; unsure?: boolean } {
  if (p.action !== "taking" && p.action !== "continue") return { p };
  const at = findName(p.name, evidence, src, list) ?? evidence[0];
  if (src.segments[src.at.get(at.segmentId)!].source === "photo") return { p };
  // Every sentence up to this one. An answer to "which medicines do you take?" goes on until something else is said.
  let asked = false;
  let mine = "";
  for (const seg of src.segments.slice(0, src.at.get(at.segmentId)! + 1)) {
    if (seg.source === "photo") continue;
    let from = 0;
    for (const x of seg.text.split(/(?<=[.?!।\n])(?=\s)|\n/)) {
      const start = seg.text.indexOf(x, from);
      from = start + x.length;
      if (!x.trim() || (seg.id === at.segmentId && start > at.start)) continue;
      mine = x;
      const here = seg.id === at.segmentId && at.start < start + x.length;
      if (here) break;
      asked = asksSomething(x) || (asked && mentionsIn(x, list).some((m) => m.sure));
    }
  }
  const words = plain(mine);
  const seg = src.segments[src.at.get(at.segmentId)!].text;
  if (!asksSomething(mine) && toldToGive(seg.slice(sentence(seg, at.start, at.end).start, at.start))) return { p: p.action === "taking" ? { ...p, action: "start" } : p };
  if (p.action === "continue") {
    // An answer to "which medicines do you take?" is no order to go on, until the doctor says so.
    const at2 = src.at.get(at.segmentId)!;
    const later = [src.segments[at2].text.slice(at.end), ...src.segments.slice(at2 + 1).filter((s) => s.source !== "photo").map((s) => s.text)].join(" \n ");
    return asked && !(saysGoOn(mine) && !theirOwnWords(words)) && !saysGoOn(later) && !saysStop(later) ? { p: { ...p, action: "taking" } } : { p };
  }
  // "Aama, amlodipine 5 kaalaiyil." "Adhaiye thodarunga.": the doctor orders the very thing the patient named.
  const rest = src.segments[src.at.get(at.segmentId)!].text.slice(sentence(seg, at.start, at.end).end) || (src.segments[src.at.get(at.segmentId)! + 1]?.text ?? "");
  const answer = plain((/^\s*[^.?!।\n]*/.exec(rest)?.[0] ?? "").replace(/^\s*[\p{L}\p{M} .]{2,20}:/u, ""));
  if (find(answer, THE_SAME) && answer.trim().split(" ").length <= 6 && !mentionsIn(answer, list).length) return { p: { ...p, action: "continue" } };
  if (asked || tellsOfTaking(words) || saysStop(mine)) return { p };
  const dosed = [p.timing, p.amount, p.duration, p.food, p.condition].some((x) => x?.trim());
  return { p: { ...p, action: "start" }, unsure: !dosed || theirOwnWords(words) };
}

const THE_SAME = "(?:continue|carry on|keep taking) (?:with )?(?:the same|that|it|this|those|them)|(?:the )?same continue|(?:wahi|wohi|वही) (?:chalu|continue|jaari|lete|चालू|जारी|लेते)[^|]*|(?:adhaiye|adhaye|adhe|adhaan|அதையே|அதே|அதேதான்) (?:thodar[a-z]*|continue|saap[a-z]*|தொடர[^ ]*|சாப்பிட[^ ]*|கண்டினியூ)";

/** Where every other medicine of the visit is named. */
function otherNames(p: ProposedMedicine, nameAt: Evidence, own: Product[], src: Source, opts: BuildOptions, list: MedicineList): Evidence[] {
  const mine = new Set(own.flatMap((x) => x.ingredients));
  return src.segments.flatMap((s) => [
    ...mentionsIn(s.text, list).filter((m) => m.sure && key(m.name) !== key(p.name) && !m.ingredients.some((i) => mine.has(i) || i === "INSULIN")),
    ...(opts.names ?? []).filter((n) => key(n) !== key(p.name) && key(n).length > 2).flatMap((n) => locate(s.text, n)),
  ].map((m) => ({ segmentId: s.id, start: m.start, end: m.end }))).filter((e) => e.segmentId !== nameAt.segmentId || e.end <= nameAt.start || nameAt.end <= e.start);
}

type Part = { p: ProposedMedicine; evidence: Evidence[]; apart: Evidence[]; group?: string };
/** Splits off what happens "if", and one strength from another, before any field is read. See parts.ts. */
function partsOf(p: ProposedMedicine, evidence: Evidence[], src: Source, opts: BuildOptions, list: MedicineList): Part[] {
  const whole: Part[] = [{ p, evidence, apart: [] }];
  const nameAt = findName(p.name, evidence, src, list);
  if (p.action === "stop" || p.action === "cancelled" || !nameAt || src.segments[src.at.get(nameAt.segmentId)!].source === "photo") return whole;
  const own = list.exact(spelledName(src.slice(nameAt), list));
  const others = otherNames(p, nameAt, own, src, opts, list);
  const words = wordsAfter(src.segments, nameAt, others);
  const text = src.segments[src.at.get(nameAt.segmentId)!].text;
  const lead = text.slice(Math.max(sentence(text, nameAt.start, nameAt.end).start, ...others.filter((o) => o.segmentId === nameAt.segmentId && o.end <= nameAt.start).map((o) => o.end)), nameAt.start);
  const found = exceptionsIn(words, plain(lead).trim());
  const apart = found.flatMap(([a, b]) => spanOf(words.slice(a, b + 1)));
  const less = (from: Evidence[], away: Evidence[]) => from.flatMap((e) => outside(e, away)).filter((e) => /[\p{L}\p{N}]/u.test(src.slice(e)));
  /** The reader's words for a field, unless they stand only in the part that was taken away. */
  const keep = (q: ProposedMedicine, left: Evidence[]): ProposedMedicine => {
    const here = less(left, [nameAt]);
    const still = (w: string | null | undefined) => !w?.trim() || !!ground(w, here, src) || !ground(w, [...evidence, ...apart], src);
    const next = { ...q, instructions: q.instructions?.filter(still), steps: q.steps?.filter((s) => { const at = src.cite([s.quote])[0]; return !at || here.some((e) => e.segmentId === at.segmentId && e.start <= at.start && at.end <= e.end); }) };
    for (const f of [...FIELDS, "previously"] as const) if (f in next && !still(next[f as "strength"])) (next as Record<string, unknown>)[f] = null;
    return next;
  };
  const rest = less(evidence, apart);
  const base: Part = apart.length ? { p: keep(p, rest), evidence: rest, apart } : whole[0];

  // "500 morning, 750 night" is two strengths, each with its own time.
  if (own.some((x) => x.ingredients.some((i) => i.includes("INSULIN")))) return [base];
  const plainWords = words.filter((_, i) => !found.some(([a, b]) => i >= a && i <= b));
  const strengthOf = (w: Word[]) => { const s = parseStrength(joinDigits(w.map((x) => x.c).join(" ").replace(/ (?!mg|mcg|g|gm|gram)[^ ]+$/, ""))); return s && s.per === null ? s : null; };
  const pieces = strengthsByTime(plainWords, (w) => { const s = strengthOf(w); return !!s && own.some((x) => x.strengths.some((y) => y.per === null && fits(y, s) === "yes")); });
  if (!pieces) return [base];
  const spans = pieces.map((x) => spanOf(plainWords.slice(x.from, x.to + 1)));
  if (base.p.steps?.some((s) => { const at = src.cite([s.quote])[0]; return at && !spans.flat().some((e) => e.segmentId === at.segmentId && e.start < at.end && at.start < e.end); })) return [base];
  const group = `${nameAt.segmentId}-${nameAt.start}`;
  return pieces.map((x, k) => {
    const away = spans.filter((_, j) => j !== k).flat();
    const covered = (e: Evidence) => base.evidence.some((q) => q.segmentId === e.segmentId && q.start <= e.start && e.end <= q.end);
    const mineOnly = [...less(base.evidence, away), ...spans[k].filter((e) => !covered(e))];
    const at = plainWords[x.strength];
    const unit = /^\s*(?:mg|mcg|gms?|g|grams?)\b/i.exec(src.segments[src.at.get(at.segmentId)!].text.slice(at.end))?.[0] ?? "";
    const time = spanOf(plainWords.slice(x.time[0], x.time[1] + 1))[0];
    const q = keep({ ...base.p, strength: null, amount: null, timing: null, steps: undefined }, mineOnly);
    return { p: { ...q, strength: src.slice({ segmentId: at.segmentId, start: at.start, end: at.end + unit.length }), timing: src.slice(time) }, evidence: mineOnly, apart: k ? [] : base.apart, group };
  });
}

function buildMedicine(p: ProposedMedicine, evidence: Evidence[], src: Source, opts: BuildOptions, list: MedicineList, old: Evidence[] = []): Built | null {
  const status = STATUS[p.action];
  const cancel = p.cancelledBy ? src.cite([p.cancelledBy]) : [];
  const whole = evidence.map(src.slice).join(" ");
  // "Concor 2.5 mg" given as one name is Concor and its strength.
  const tailed = list.exact(p.name).length ? null : /^(.*\S)\s+(\d[\d./]*\s*(?:mg|mcg|g|ml|iu|%)?)\s*$/i.exec(p.name);
  if (tailed && list.exact(tailed[1]).length) p = { ...p, name: tailed[1], strength: p.strength ?? tailed[2] };
  const nameAt = findName(p.name, evidence, src, list);
  const heardName = nameAt ? src.slice(nameAt) : "";
  if (p.name.trim() && !nameAt) return null;
  const rest = evidence.flatMap((e) => (nameAt && nameAt.segmentId === e.segmentId && nameAt.start < e.end && e.start < nameAt.end ? [{ ...e, end: nameAt.start }, { ...e, start: nameAt.end }].filter((x) => x.end > x.start) : [e]));
  const restText = rest.map(src.slice).join(" ");

  // Strength words, checked against the number that follows the name.
  const numberAt = pickStrength(p.strength, rest, src, nameAt, list);
  const numberSaid = numberAt ? parseStrength(joinDigits(src.slice(numberAt))) : null;
  const formAt = ground(p.form, rest, src);
  let form = formAt ? parseForm(src.slice(formAt)) : (parseForm(heardName) ?? parseForm(besideName(nameAt, src)));
  // The reader often keeps only "tablet" of "vaginal tablet".
  const pill = ["tablet", "capsule"].includes(form ?? "") ? form : form === "local" ? (/\b(tab|cap)/i.exec(restText)?.[1].toLowerCase().replace("tab", "tablet").replace("cap", "capsule") ?? null) : null;
  if (pill && parseForm(restText) === "local") form = "local";
  const match = nameAt ? matchMedicine(spelledName(heardName, list), { ...opts, strength: numberSaid, form }) : ({ status: "unknown", name: "", ingredients: [], products: [] } as Match);

  // "Basalog 14 at night": a bare number beside an insulin is units. Only a mix has one in its name, as "Novomix 30" does.
  const justUnits = match.ingredients.length === 1 && match.ingredients[0].includes("INSULIN") && !!numberSaid && numberSaid.unit === "" && numberSaid.amounts.length === 1 && !(/mix/i.test(heardName) && [25, 30, 50, 70, 75].includes(numberSaid.amounts[0])) && !match.products.some((x) => x.strengths.some((s) => fits(s, numberSaid) === "yes"));
  const strengthAt = justUnits ? null : numberAt;
  const said = justUnits ? null : numberSaid;

  // "Drops" for a medicine that only comes for the eye.
  const has = (f: string) => match.products.some((x) => x.form.replace("~", "") === f);
  if (form === "drops" && !has("drops") && !has("syrup") && has("eye")) form = "eye";
  if (!form && match.products.length && match.products.every((x) => x.form === "eye")) form = "eye";
  // "Ciplox 2 drops left ear" goes in the ear, whatever the list files it under. Only the words of the order count.
  // "Eye/ear" on the bottle names neither, and "don't put in eye" is no eye.
  const [EARS, EYES] = ["ear|ears|kaan|कान|kaadhu|காது|காதுல", "eye|eyes|aankh|aankhon|आंख|आंखों|kannu|கண்|கண்ணுல"];
  let organs = plain(restText);
  for (const no of [`(?:${EYES}|${EARS}) (?:/|or|and|cum) (?:${EYES}|${EARS})`, `(?:don't|dont|do not|not|never|no) (?:[^ ]+ ){0,5}?(?:${EYES}|${EARS})`, `(?:${EYES}|${EARS})(?: (?:mein|me|main|में|ko|को))? (?:mat|nahi|nahin|na|मत|नहीं)`]) for (let m = find(organs, no); m; m = find(organs, no)) organs = `${organs.slice(0, m.index)} ${organs.slice(m.index + m[0].length)}`.replace(/ {2,}/g, " ");
  const [inEar, inEye] = [!!find(organs, EARS), !!find(organs, EYES)];
  if ((form === "drops" || form === "eye" || form === "ear" || (!form && find(plain(restText), "drop|drops|boond|बूंद|ड्रॉप्स|sottu|சொட்டு"))) && inEar !== inEye) form = inEar ? "ear" : "eye";
  let nebulised: Evidence | undefined;
  // "Nebulise Duolin 6 hourly" is the respule, though our list has the brand as an inhaler.
  if ((!form || form === "inhaler") && match.products.some((x) => ["inhaler", "respule"].includes(x.form.replace("~", ""))) && find(plain(`${restText} ${beside(nameAt, src)}`), "nebuli[sz]e|nebuli[sz]ed|nebuli[sz]ation|nebuli[sz]er|neb") && !find(plain(restText), "rotacaps?|rotahaler|inhaler|puffs?|mdi|spacer")) {
    form = "respule";
    nebulised = rest.map((e) => ({ e, m: /nebuli[sz]e[d]?/i.exec(src.slice(e)) })).filter((x) => x.m).map(({ e, m }) => ({ segmentId: e.segmentId, start: e.start + m!.index, end: e.start + m!.index + m![0].length }))[0];
  }
  // Nose drops are never swallowed, so no syrup strength is missing.
  if ((form === "drops" || form === "syrup" || !form) && !has("drops") && !has("syrup") && (has("nasal") || (!match.products.length && find(plain(`${restText} ${beside(nameAt, src)}`), NOSE)))) form = "nasal";
  const eye = form === "eye" || !!find(plain(restText), "eye|eyes|aankh|आंख|kan|kannu|கண்");

  const line: MedicineLine = {
    id: "", status, name: blank(), generic: match.ingredients.join(" + "), strength: blank(), form: blank(), amount: blank(), timing: blank(), food: blank(), duration: blank(), condition: blank(), route: blank(), side: blank(), marks: [], evidence: [...evidence, ...cancel],
  };
  const nameEvidence = nameAt ? [nameAt] : [];
  line.name = !nameAt
    ? { value: null, text: "", state: "check", evidence, question: "Which medicine?", choices: opts.previous?.map((n) => ({ label: n, value: n })) }
    : match.status === "ok"
      ? { value: match.name, text: match.name, state: "ok", evidence: nameEvidence }
      // A name our list doesn't have is still the name that was said. The line notes that nothing could be checked.
      : match.status === "unknown" && !find(plain(heardName), DESCRIBED) && !notAMedicine(heardName)
      ? { value: heardName.trim(), text: heardName.trim(), state: "ok", evidence: nameEvidence }
      : { value: match.status === "ask" && match.why !== "near" ? match.name : heardName.trim(), text: match.status === "ask" && match.why !== "near" ? match.name : heardName.trim(), state: "check", evidence: nameEvidence, question: match.question ?? (find(plain(heardName), DESCRIBED) ? "Which medicine is it?" : "Is this a medicine?"), choices: match.choices };

  // "Iron tablet" is iron. Which salt it is, nobody said.
  if (find(plain(heardName), "(?<=^ )(?:iron|आयरन|irumbu|இரும்பு)(?: (?:tablets?|tabs?|capsules?|caps?|syrup|goli|ki goli|गोली|की गोली|மாத்திரை))?(?= $)")) {
    line.name = { ...line.name, value: heardName.trim(), text: heardName.trim() };
    line.generic = "IRON";
  }

  // ---------- Strength ----------
  let strength: Strength | null = null;
  let runTimes: number | null = null;
  const order = isOrder(line);
  const ev = strengthAt ? [strengthAt] : [];
  const pool = match.products.filter((x) => !form || sameForm(x.form, form));
  const products = pool.length ? pool : match.products;
  // "Telma AT" and "Telma eight tea": number-like sounds where a strength belongs.
  const nameEnd = nameAt ? tokens(src.segments[src.at.get(nameAt.segmentId)!].text.slice(nameAt.end)).length : 0;
  const listed = !!said && products.some((x) => x.strengths.some((s) => fits(s, said) !== "no"));
  const tail = nameAt && nameEnd ? src.segments[src.at.get(nameAt.segmentId)!].text.slice(nameAt.end) : "";
  // "10 ml" after a name is how much to take.
  const isAmount = !!find(plain(tail.trim().replace(/^(\S+) an? /i, "$1 ").split(/\s+/).slice(0, 2).join(" ")), `${UNIT_WORDS}|spray|injections?`);
  // "300" in figures is 300, and asks as that. Only a word such as "eight tea" can be a misheard number.
  const clear = !!said && /^\s*\d{2,}/.test(tail);
  const byEar = (order || line.status === "taking") && tail && products.length && !listed && !isAmount && !clear ? strengthsByEar(tail, products) : null;
  if (byEar && nameAt) {
    const first = tokens(tail).find((t) => /[\p{L}\p{N}]/u.test(t.c))!;
    const at = { segmentId: nameAt.segmentId, start: nameAt.end + first.start, end: nameAt.end + byEar.end };
    const last = opts.lastStrength?.(match.name);
    const guesses = [...byEar.strengths].sort((a, b) => Number(strengthText(b) === last && p.action !== "change") - Number(strengthText(a) === last && p.action !== "change"));
    const options = [...guesses.map(strengthText), ...(last ? [last] : []), ...strengthChoices(products, form).map((c) => c.value)].filter((v, i, all) => all.indexOf(v) === i);
    line.strength = ask<string>({ value: null, text: "", state: "check", evidence: [at] }, `${match.name} ${bareNumber(options[0])}?`, options.map((v) => ({ label: v, value: v })));
  } else if (said) {
    const heard = src.slice(strengthAt!).trim();
    // "Novomix 30" and "Mixtard 30" name the mix, and no strength in a list will match it.
    const mix = match.ingredients.some((i) => i.includes("INSULIN")) && said.unit === "" && said.amounts.every((n) => [25, 30, 50, 70, 75].includes(n));
    const every = mix ? [] : distinct(products.filter((x) => form === "injection" || x.form !== "injection" || products.every((y) => y.form === "injection")).flatMap((x) => x.strengths.filter((s) => fits(s, said!) === "yes")));
    // "Glycomet GP 2" is the pack marked 2, though another pack also holds 2 mg.
    const marked = said.amounts.length === 1 ? every.filter((s) => s.label && Number(s.label) === said.amounts[0]) : [];
    // "Taxim O 200" with no "syrup" or "ml" is the tablet, not 200 mg in 5 ml.
    const solid = !form && said.per === null && !find(plain(`${besideName(nameAt, src)} ${p.amount ?? ""}`), "ml|syrup|syp|spoon|chammach|चम्मच|सिरप") ? every.filter((s) => s.per === null) : [];
    const yes = marked.length ? marked : solid.length ? solid : every;
    if (yes.length === 1 && said.per === null && yes[0].per !== null && ["injection", "respule"].includes(form ?? "") && ["mg", "mcg"].includes(said.unit)) {
      // "Inj Diclofenac 75 mg" is the dose. The list has 75 mg in each ml, which is another thing to print.
      strength = asSaid(said);
      line.strength = { value: strengthText(strength), text: strengthText(strength), state: "ok", evidence: ev };
    } else if (yes.length === 1) {
      strength = asHeard(yes[0], said);
      line.strength = { value: strengthText(strength), text: strengthText(strength), state: "ok", evidence: ev };
    } else if (yes.length > 1) {
      line.strength = { value: null, text: heard, state: "check", evidence: ev, question: `Which ${match.name} ${heard}?`, choices: yes.map((s) => ({ label: strengthText(s), value: strengthText(s) })) };
    } else if (mix) {
      line.strength = { value: heard, text: heard, state: "ok", evidence: ev };
    } else if (match.ingredients.length) {
      const wrongUnit = distinct(products.flatMap((x) => x.strengths.filter((s) => fits(s, said!) === "unit")));
      const run = said.unit === "" && said.amounts.length === 1 ? splitRunTogether(said.amounts[0], products) : null;
      const full = products.some((x) => x.full && (!form || sameForm(x.form, form)));
      const options = strengthChoices(products, form, said.amounts[0]);
      const base: Field<string> = { value: null, text: "", state: "check", evidence: ev };
      const mark = (level: "stop" | "amber", message: string) => order && line.marks.push({ code: level === "stop" ? "impossible-strength" : "unclear", level, message, lineIds: [], evidence: ev, source: level === "stop" ? "The maker's own strength list, data/medicines/sources.csv" : "Common Drug Codes for India, 15 Dec 2026" });
      // Kept for the daily sum even though it isn't listed, so ten times too much is still caught.
      if (match.ingredients.length === 1) strength = asSaid(said);
      if (wrongUnit.length) {
        line.strength = ask({ ...base, text: heard }, `Heard "${heard}". ${wrongUnit.map(strengthText).join(" or ")}?`, wrongUnit.map((s) => ({ label: strengthText(s), value: strengthText(s) })));
        mark("stop", `${match.name} comes as ${strengthText(wrongUnit[0])}, not ${heard}.`);
      } else if (run) {
        strength = null;
        runTimes = run.times;
        const s = distinct(products.flatMap((x) => x.strengths.filter((y) => fits(y, { amounts: [run.strength], unit: "", per: null }) === "yes")))[0];
        line.strength = ask({ ...base, text: heard }, `Heard "${heard}". ${strengthText(s)}, ${run.times === 1 ? "once" : `${run.times} times`} a day?`, options.length ? [{ label: strengthText(s), value: strengthText(s) }, ...options.filter((o) => o.value !== strengthText(s))] : undefined);
        mark(full ? "stop" : "amber", `Heard ${match.name} "${heard}". That strength isn't listed.`);
      } else if (!full && soldElsewhere(match, said, form, list)) {
        // Our list has this medicine at this strength from another maker, so the pack is real and only this brand's row is short.
        strength = asSaid(said);
        line.strength = { value: strengthText(strength), text: strengthText(strength), state: "ok", evidence: ev };
        if (order) line.marks.push({ code: "not-checked", level: "note", message: `${strengthText(strength)} isn't in our list for ${match.name}.`, lineIds: [], evidence: ev, source: "Common Drug Codes for India, 15 Dec 2026" });
      } else if (options.length) {
        // Our list can miss a real pack, so the doctor may keep what was heard.
        line.strength = ask({ ...base, text: heard }, `Heard "${heard}". Which strength?`, full ? options : [...options, { label: heard, detail: "As heard, not in our list", value: heard }]);
        mark(full ? "stop" : "amber", full ? `${match.name} doesn't come as "${heard}".` : `"${heard}" isn't in our list for ${match.name}.`);
      } else line.strength = { value: heard, text: heard, state: "ok", evidence: ev };
    } else line.strength = { value: heard, text: heard, state: "ok", evidence: ev };
    // The proposal left the strength out and the words hold more than one, so the first is not trusted.
    const inWords = [...new Set(rest.flatMap((e) => numbersIn(src.slice(e))).filter((n) => ["bare", "strength"].includes(n.kind) && !inPattern(src, rest, n) && products.some((x) => x.strengths.some((y) => fits(y, { amounts: [n.n], unit: "", per: null }) === "yes"))).map((n) => n.n))];
    if (!p.strength?.trim() && line.strength.state === "ok" && inWords.length > 1) line.strength = ask(line.strength, `${inWords.slice(0, 2).join(" or ")}?`, strengthChoices(products, form).filter((c) => inWords.some((n) => parseStrength(c.value)?.amounts.includes(n))));
  } else if (match.products.length && order) {
    // Nobody said syrup, so the tablet is meant. Nobody picks a strength for something rubbed on or gargled either.
    const rubbed = !!find(plain(`${restText} ${besideName(nameAt, src)}`), RUBBED);
    const local = products.filter((x) => ["cream", "ointment", "gel", "skin", "mouth", "local"].includes(x.form.replace("~", "")));
    const liquid = !!find(plain(`${restText} ${besideName(nameAt, src)}`), "ml|syrup|syp|chammach|spoon|drops|boond|चम्मच|सिरप|एमएल");
    const tablets = form || liquid ? [] : products.filter((x) => ["tablet", "capsule"].includes(x.form.replace("~", "")));
    const options = form === "drops" ? dropChoices(match.products, match.ingredients, list) : local.length && (rubbed || local.length === products.length) ? [] : strengthChoices(tablets.length ? tablets : products, form ?? (liquid && products.some((x) => ["syrup", "drops"].includes(x.form)) ? "syrup" : null));
    // Insulin is ordered in units, and a medicine to go on with is the one at home. The gap still shows, and nobody is asked.
    const known = match.ingredients.some((i) => i.includes("INSULIN")) || line.status === "continue";
    if (options.length > 1 && known) line.strength = { ...blank<string>(), choices: options };
    else if (options.length > 1) line.strength = { ...blank<string>(), question: "Which strength?", choices: options };
    // It comes in one strength only. That is offered, never printed as if somebody had said it.
    else if (options.length === 1 && form !== "drops") line.strength = { ...blank<string>(), choices: options };
    // Infant drops come in more than one strength, and a child's dose goes by it.
    else if (form === "drops") line.strength = { ...blank<string>(), question: "How many mg in each ml?", ...(options.length ? { choices: options } : {}) };
    // One strength in all, or one tablet beside a syrup nobody mentioned. Used for sums, never printed as said.
    const solid = distinct(products.filter((x) => ["tablet", "capsule"].includes(x.form.replace("~", ""))).flatMap((x) => x.strengths));
    if (options.length === 1 && form !== "drops") strength = products.flatMap((x) => x.strengths).find((x) => strengthText(x) === options[0].label) ?? distinct(products.flatMap((x) => x.strengths))[0] ?? null;
    // Its drops and its syrup differ, and only the word "syrup" says which. For a child that must be chosen, so nothing is assumed.
    if (liquidChoices(match.products).length > 1 && ["syrup", "drops"].includes(form ?? (liquid ? "syrup" : ""))) strength = null;
    else if (!form && solid.length === 1 && !find(plain(restText), "ml|syrup|syp|chammach|spoon")) strength = solid[0];
  }

  // ---------- Form ----------
  const fitting = strength && said ? products.filter((x) => x.strengths.some((s) => fits(s, said!) === "yes")) : products;
  // A strength we don't list says nothing about the form, so every form of the medicine still counts.
  const pick = fitting.length ? fitting : products;
  // Nobody said injection or drops, so the ones taken by mouth are meant.
  const byMouth = pick.filter((x) => ["tablet", "capsule", "syrup", "drops", "sachet"].includes(x.form.replace("~", "")));
  const forms = [...new Set((!form && byMouth.length ? byMouth : pick).map((x) => x.form.replace("~", "")))];
  const amountForm = parseQuantity(p.amount && ground(p.amount, rest, src) ? src.slice(ground(p.amount, rest, src)!) : besideName(nameAt, src)).value?.unit;
  if (!form && forms.length > 1 && amountForm) form = forms.find((f) => unitForForm(f) === amountForm) ?? null;
  if (form) {
    const clash = forms.length > 0 && match.status === "ok" && forms.every((f) => f && !sameForm(f, form!));
line.form = { value: form, text: formText(form), state: "ok", evidence: formAt ? [formAt] : nameEvidence };
    // "Mucaine gel 10 ml" is swallowed. Only the list knows that, because it has the brand as a liquid.
    if (form === "gel" && has("syrup") && !match.products.some((x) => ["gel", "cream", "ointment", "skin"].includes(x.form))) {
      form = "syrup";
      line.form = { value: "syrup", text: "gel", state: "ok", evidence: formAt ? [formAt] : nameEvidence };
    }
    // "Tab Candid V6" goes in the vagina. Only the list knows that, and a patient who isn't told will swallow it.
    if (["tablet", "capsule"].includes(form) && forms.length === 1 && forms[0] === "local") {
      line.form = { ...line.form, value: "local" };
      form = "local";
    }
    // The doctor said "Cap", so it is a capsule, though our list only has the injection.
    if (clash && form !== "local" && order) line.marks.push({ code: "not-checked", level: "note", message: `Our list has ${match.name} only as ${forms.map(formText).join(" or ")}.`, lineIds: [], evidence: line.form.evidence });
  } else if (forms.length === 1 && forms[0]) {
    form = forms[0];
    line.form = { value: form, text: formText(form), state: "ok", evidence: nameEvidence };
  }

  // ---------- Amount, then timing, because "ek subah" is both ----------
  const isInsulin = match.ingredients.some((i) => i.includes("INSULIN"));
  // "Glycomet GP two, twice a day": the one "two" is the strength, so it is not the tablets as well.
  // A bare "do" filed as the amount is never the "do" of "do din".
  const lengths = find(plain(p.amount ?? ""), UNIT_WORDS) ? [] : rest.flatMap((e) => numbersIn(src.slice(e)).filter((n) => n.kind === "days" || n.kind === "hours" || n.kind === "times").map((n) => ({ segmentId: e.segmentId, start: e.start + n.start, end: e.start + n.end })));
  // "Temperature one zero two give Dolo": the two is the end of 102.
  const runs = rest.flatMap((e) => { const w = tokens(src.slice(e)).filter((t) => /[\p{L}\p{N}]/u.test(t.c)); return w.flatMap((t, i) => (t.n !== undefined && (w[i - 1]?.n !== undefined && w[i - 2]?.n !== undefined) ? [{ segmentId: e.segmentId, start: e.start + t.start, end: e.start + t.end }] : [])); });
  const near = ground(p.amount, rest, src, [...(find(plain(p.amount ?? ""), UNIT_WORDS) ? [] : runs), ...(strengthAt && !find(plain(p.amount ?? ""), UNIT_WORDS) ? [strengthAt] : []), ...lengths]);
  // "3 goli" is never the "teen" and the "goli" of "teen din, phir ek goli".
  const counted = (w: string) => tokens(w).filter((t) => t.n !== undefined).length;
  const amountSaid = near && counted(src.slice(near)) > counted(p.amount ?? "") ? null : near;
  const amountAt = amountSaid && !rest.some((e) => { const w = tokens(src.slice(e)).filter((t) => /[\p{L}\p{N}]/u.test(t.c)); return e.segmentId === amountSaid.segmentId && places(w, LIMIT).some(([x, y]) => amountSaid.start >= e.start + w[x].start && amountSaid.end <= e.start + w[y].end); }) ? amountSaid : justUnits ? numberAt : null;
  const amountWords = amountAt ? src.slice(amountAt) : "";
  const quantity: ReturnType<typeof parseQuantity> = amountAt ? parseQuantity(amountWords, pill ?? form) : parseQuantity("");
  if (isInsulin && amountAt && !quantity.value && /^\s*\d+(?:\.\d+)?\s*$/.test(plain(amountWords))) Object.assign(quantity, { value: { value: Number(plain(amountWords)), unit: "unit" }, question: undefined, choices: undefined });
  // Nose drops are counted in drops, and a nose spray in puffs.
  if (form === "nasal" && quantity.value?.unit === "puff" && !find(plain(amountWords), "puff|puffs|spray|sprays") && find(plain(whole), "drop|drops|boond|बूंद|ड्रॉप्स|சொட்டு")) quantity.value = { ...quantity.value, unit: "drop" };
  // "Not more than three in a day" says the most, and never how many to take at one time.
  const limitAt = rest.flatMap((e) => { const w = tokens(src.slice(e)).filter((t) => /[\p{L}\p{N}]/u.test(t.c)); return places(w, LIMIT).map(([x, y]) => ({ segmentId: e.segmentId, start: e.start + w[x].start, end: e.start + w[y].end })); })[0];
  const within = (e: Evidence | null) => !!e && !!limitAt && e.segmentId === limitAt.segmentId && e.start >= limitAt.start && e.end <= limitAt.end;
  const timed = within(ground(p.timing, rest, src)) ? limitAt! : ground(p.timing, rest, src);
  // "20U subah 10U raat" filed as 20U and then "subah 10U raat". Read apart, the two doses swap places.
  const joins = !!timed && !!amountAt && amountAt.segmentId === timed.segmentId && amountAt.start < timed.start && (amountAt.end >= timed.start || /^[\s,]*$/.test(src.slice({ segmentId: timed.segmentId, start: amountAt.end, end: timed.start }))) && /\d/.test(plain(src.slice(timed)));
  // "Subah 10U raat" filed without the "20U" that stands straight before it, which would give 10 units in the morning.
  const alone = !amountAt && !!timed && isInsulin ? /(?:^|\s)((?:\d+(?:\.\d+)?|\p{L}+(?: \p{L}+)?)\s*(?:u|iu|units?|यूनिट|यूनिट्स|யூனிட்)(?:\s+(?:in|at|the|ko|every))*\s*)$/iu.exec(src.segments[src.at.get(timed.segmentId)!].text.slice(0, timed.start)) : null;
  const first = alone && numbersIn(alone[1]).length ? alone[1] : "";
  const timingAt = joins ? { ...timed!, start: amountAt!.start } : first ? { ...timed!, start: timed!.start - first.length } : timed;
  const timingWhole = timingAt ? src.slice(timingAt) : "";
  const strengthInside = !!timingAt && !!strengthAt && strengthAt.segmentId === timingAt.segmentId && strengthAt.start >= timingAt.start && strengthAt.end <= timingAt.end;
  const timingSlice = strengthInside ? withoutStrength(timingWhole, said) : timingWhole;
  const amountNumber = quantity.value && COUNTED.has(quantity.value.unit) ? quantity.value.value : null;
  const sips = match.ingredients.some((i) => i.includes("REHYDRATION"));
  const t = parseTiming(timingSlice, { eye, amount: amountNumber, insulin: isInsulin, sips });
  const odInName = !!nameAt && /\bod$/i.test(heardName.trim()) && !!p.timing && /\bod\b/i.test(p.timing) && !timingAt;
  const odBeforeStrength = !!timingAt && !!strengthAt && nameAt && /^\s*od\s*$/i.test(timingSlice) && timingAt.start < strengthAt.start && timingAt.start >= nameAt.end && !eye;
  // Words in the timing that it did not need are looked at with the rest of the order, in whole.ts.
  if (t.value && !odBeforeStrength) line.timing = { value: t.value, text: timingText(t.value), state: "ok", evidence: [timingAt!] };
  else if (odBeforeStrength) line.timing = ask({ ...blank<Timing>(), evidence: [timingAt!] }, `Is "OD" part of the name, or once a day?`, [{ label: "Once a day", value: "once a day" }, { label: "Part of the name", value: "" }]);
  else if (runTimes) line.timing = ask({ ...blank<Timing>(), evidence: ev }, `${runTimes === 1 ? "Once" : `${runTimes} times`} a day?`, [{ label: timingText({ kind: "times", perDay: runTimes }), value: timingWords({ kind: "times", perDay: runTimes }) }]);
  else if (t.question) line.timing = ask({ ...blank<Timing>(), evidence: timingAt ? [timingAt] : [] }, t.question, t.choices);
  // "Folitrax 15 mg Monday": for a medicine taken once a week, a day is the whole schedule.
  else if (timingSlice && WEEKLY.some((x) => match.ingredients.includes(x.ingredient)) && parseTiming(`every ${timingSlice}`).value?.kind === "weekly") {
    const day = parseTiming(`every ${timingSlice}`).value!;
    line.timing = { value: day, text: timingText(day), state: "ok", evidence: [timingAt!] };
    // "Empty stomach" filed as the schedule is about food, and food is read below.
  } else if (timingSlice && !p.food?.trim() && parseFood(timingSlice).value && !unknownTimingWords(timingSlice).length && !/\d/.test(plain(timingSlice))) p = { ...p, food: p.timing, timing: null };
  else if (timingSlice) line.timing = ask({ ...blank<Timing>(), evidence: [timingAt!] }, `Heard "${timingSlice}". How often?`);
  else if (order) {
    // The model left it out of its field, but quoted the words for this medicine. One clear reading of them is the order.
    // What was said as the condition is not a time of day. "Only if you cannot sleep" is not "at night".
    const why = ground(p.condition, rest, src);
    const others = (opts.names ?? []).filter((n) => key(n).length > 2 && key(n) !== key(p.name));
    const own = ownWords(nameAt, rest, src, list, others).flatMap((e) => (why && why.segmentId === e.segmentId && why.start < e.end && e.start < why.end ? [{ ...e, end: why.start }, { ...e, start: why.end }].filter((x) => x.end - x.start > 1) : [e]));
    // A quote that runs on into another medicine's words stops being about this one.
    const mine = own.flatMap((e) => {
      const other = e.segmentId === nameAt?.segmentId ? undefined : mentionsIn(src.slice(e), list).find((m) => key(m.name) !== key(heardName));
      return other ? (other.start > 0 ? [{ ...e, end: e.start + other.start }] : []) : [e];
    });
    const spans = mine.length ? mine : wordsBefore(nameAt, evidence, src, list, others);
    // "Every 6 hours, max 4 in a day": the most in a day is no second schedule. Alone, it is all there is.
    const readTime = (limits: boolean) => (all: string) => {
      const w = all.replace(NOT_A_DOSE, (x) => " ".repeat(x.length));
      // "One week" is how long, and never once a week.
      const lengths = numbersIn(w).filter((n) => n.kind === "days" && parseDuration(w.slice(n.start, n.end)).value);
      const cleared = lengths.reduce((x, n) => x.slice(0, n.start) + " ".repeat(n.end - n.start) + x.slice(n.end), w);
      const rest = limits ? cleared : withoutLimits(cleared);
      const from = rest.length - withoutStrength(rest, said).length;
      const at = pin(rest.slice(from), (x) => parseTiming(x, { eye, amount: amountNumber, insulin: isInsulin, sips }).value, (a, b) => sameRate(a, b, true));
      if (!at || at.value.kind === "once") return null;
      // "Do chammach raat ko" is two spoons once, not two at night.
      const v = at.value;
      const spoons = v.kind === "daily" && !isInsulin && !!find(plain(w), "spoon|spoons|chammach|chamach|चम्मच|ml|drop|drops|boond|बूंद|sottu|சொட்டு|karandi|கரண்டி");
      const counts = v.kind === "daily" ? [v.morning, v.noon, v.evening, v.night].filter(Boolean) : [];
      // "Aadhi goli" said once goes with every time of day.
      const n = spoons ? 1 : counts.every((x) => x === counts[0]) ? amountNumber : null;
      return { value: v.kind === "daily" && n ? { ...v, morning: v.morning && n, noon: v.noon && n, evening: v.evening && n, night: v.night && n } : v, start: at.start + from, end: at.end + from };
    };
    const sameTime = (a: Timing, b: Timing) => sameRate(a, b, true);
    const quoted = said1(spans, src, readTime(false), sameTime) ?? said1(spans, src, readTime(true), sameTime);
    const missed = parseTiming(plain(withoutStrength(own.map(src.slice).join(" "), said)).replace(NOT_DAILY, " "), { eye, insulin: isInsulin });
    const claim = p.timing?.trim() ? parseTiming(p.timing, { eye, amount: amountNumber, insulin: isInsulin, sips }).value : null;
    // The model named another time than its own quotes hold, so neither is black.
    if (quoted && p.timing?.trim() && !(claim && sameRate(claim, quoted.value))) line.timing = ask({ value: quoted.value, text: timingText(quoted.value), state: "check", evidence: [quoted.at] }, `${timingText(quoted.value)}?`, [{ label: timingText(quoted.value), value: timingWords(quoted.value) }, ...(claim ? [{ label: timingText(claim), value: timingWords(claim) }] : [])]);
    else if (quoted) line.timing = { value: quoted.value, text: timingText(quoted.value), state: "ok", evidence: [quoted.at] };
    else if (missed.value) line.timing = ask({ value: missed.value, text: timingText(missed.value), state: "check", evidence: own }, `${timingText(missed.value)}?`, [{ label: timingText(missed.value), value: timingWords(missed.value) }]);
    else if (missed.question && !p.condition) line.timing = ask({ ...blank<Timing>(), evidence: own }, missed.question, missed.choices);
    else if (odInName) line.timing = { ...blank<Timing>(), question: `"OD" is part of the name. How often?` };
  }

  // "ORS after every motion" says when in its own way. "Only if needed" would say less.
  const each = line.timing.value?.kind === "asNeeded" && !line.timing.value.maxPerDay && !line.timing.value.most ? line.timing.evidence.find((e) => isAll(plain(src.slice(e)), EACH_MOTION)) : undefined;
  if (each) {
    line.condition = { value: src.slice(each), text: src.slice(each), state: "ok", evidence: [each] };
    line.timing = blank();
  }

  if (quantity.value) line.amount = { value: quantity.value, text: amountText(quantity.value), state: quantity.question ? "check" : "ok", evidence: [amountAt!], ...(quantity.question ? { question: quantity.question, choices: quantity.choices } : {}) };
  else if (order && amountAt && !quantity.question && /^\s*(?:0\.5|[1-4](?:\.5)?)\s*$/.test(plain(amountWords)) && !form && !isInsulin) {
    const n = Number(plain(amountWords));
    // A bare count is of tablets when the brand has them. One of something we don't know is what a blank already means.
    const solid = forms.find((f) => f === "tablet" || f === "capsule") as "tablet" | "capsule" | undefined;
    if (solid && !find(plain(whole), "ml|syrup|syp|spoon|chammach|चम्मच|सिरप")) {
      form = solid;
      line.form = { value: solid, text: formText(solid), state: "ok", evidence: nameEvidence };
      line.amount = { value: { value: n, unit: solid }, text: amountText({ value: n, unit: solid }), state: "ok", evidence: [amountAt] };
    } else if (n !== 1)
    line.amount = ask<Amount>({ value: null, text: "", state: "check", evidence: [amountAt] }, `Heard "${amountWords.trim()}". ${amountText({ value: n, unit: "tablet" })}?`, (["tablet", "capsule", "sachet"] as const).map((unit) => ({ label: amountText({ value: n, unit }), value: amountText({ value: n, unit }) })));
  } else if (quantity.question) line.amount = ask({ ...blank<Amount>(), evidence: [amountAt!] }, quantity.question);
  // The reader filed words as the amount and no number came out of them: "a couple of tablets", "kaal maathirai".
  // One tablet at each time would be a guess, so the doctor is asked. Creams and sips have no count to guess.
  else if (order && amountAt && !isInsulin && (form === "tablet" || form === "capsule") && unknownTimingWords(amountWords).length) line.amount = ask({ ...blank<Amount>(), evidence: [amountAt] }, `Heard "${amountWords.trim()}". How much each time?`);
  const tv = line.timing.value;
  if (tv?.kind === "daily" && timingAt) {
    const counts = [tv.morning, tv.noon, tv.evening, tv.night].filter((n) => n > 0);
    const countsSaid = /(?<= )\d/.test(plain(timingSlice)) || /½/.test(timingSlice);
    const unit = isInsulin ? "unit" : (quantity.value?.unit ?? unitForForm(pill ?? form ?? ""));
    if (isInsulin && countsSaid) line.amount = { value: counts.every((n) => n === counts[0]) ? { value: counts[0], unit: "unit" } : null, text: "units", state: "ok", evidence: [timingAt] };
    else if (!line.amount.value && !line.amount.question && countsSaid && unit && unit !== "ml" && counts.every((n) => n === counts[0])) line.amount = { value: { value: counts[0], unit }, text: amountText({ value: counts[0], unit }), state: "ok", evidence: [timingAt] };
  }
  // "8-8-6" of a medicine nobody knows: the paper must not say morning, noon and night with no amount.
  if (order && !isInsulin && !line.amount.value && !line.amount.question && tv?.kind === "daily" && [tv.morning, tv.noon, tv.evening, tv.night].some((n) => n > 4)) line.amount = { ...line.amount, state: "check", question: `${timingText(tv)} of what? Units or ml?` };
  if (isInsulin && line.amount.value && ["tablet", "capsule", "ml"].includes(line.amount.value.unit)) line.amount = ask<Amount>({ ...line.amount, value: null, text: "" }, "How many units?");
  const amt = line.amount.value;
  const wantUnit = unitForForm(pill ?? form ?? "");
  if (amt && wantUnit && line.amount.state === "ok" && amt.unit !== wantUnit && !(amt.unit === "unit" && (isInsulin || form === "injection")) && !(["tablet", "capsule"].includes(amt.unit) && ["tablet", "capsule"].includes(wantUnit)) && !(amt.unit === "capsule" && ["inhaler", "respule"].includes(form ?? "")) && !(amt.unit === "drop" && (wantUnit === "ml" || form === "nasal")) && !(amt.unit === "ml" && (form === "drops" )))
    line.amount = ask(line.amount, `${amountText(amt)} of ${/drops$/.test(formText(form!)) ? "" : "a "}${formText(form!)}?`);
  if (order && !line.amount.value && !line.amount.question && form === "syrup") line.amount = { ...line.amount, question: "How many ml?" };

  // ---------- Food, duration, condition, route, side ----------
  const simple = <T>(words: string | null, read: (s: string) => { value: T | null; question?: string; choices?: Choice[] }, show: (v: T) => string, elsewhere = false): Field<T> => {
    const at = ground(words, rest, src);
    if (!at) return blank();
    const r = read(src.slice(at));
    // "In the morning" filed under food, or "do saal se" under how long to take it, belongs to another field and asks nothing here.
    if (elsewhere && r.value === null && !r.question && (parseTiming(src.slice(at), { sips }).value || find(plain(src.slice(at)), SINCE_WHEN))) return blank();
    if (r.value !== null) return { value: r.value, text: show(r.value), state: r.question ? "check" : "ok", evidence: [at], ...(r.question ? { question: r.question } : {}) };
    // "With milk" and "by rotahaler" have no field of their own. They print as they were said.
    if (!r.question) return blank();
    return ask({ ...blank<T>(), evidence: [at] }, r.question, r.choices);
  };
  line.food = simple<Food>(p.food, parseFood, foodText, true);
  line.duration = simple<Duration>(p.duration, parseDuration, durationText, true);
  // "Single dose at night", filed as "at night". With a length beside it, "single" only means one at a time.
  const single = order && !p.steps?.length && !(line.duration.value && (!("days" in line.duration.value) || line.duration.value.days > 1)) ? rest.map((e) => ({ e, at: pin(src.slice(e), (w) => (find(plain(w), SINGLE) ? true : null), () => true) })).find((x) => x.at) : undefined;
  const slot = line.timing.value;
  if (single?.at && slot && line.timing.state === "ok" && ((slot.kind === "daily" && [slot.morning, slot.noon, slot.evening, slot.night].filter(Boolean).length === 1) || (slot.kind === "times" && slot.perDay === 1))) {
    const at = slot.kind === "daily" ? (["morning", "noon", "evening", "night"] as const).find((k) => slot[k] > 0)! : undefined;
    const once: Timing = { kind: "once", ...(at ? { at } : {}) };
    if (at && slot.kind === "daily" && slot[at] !== 1 && !line.amount.value && ["tablet", "capsule"].includes(form ?? "")) line.amount = { value: { value: slot[at], unit: form as "tablet" }, text: amountText({ value: slot[at], unit: form as "tablet" }), state: "ok", evidence: line.timing.evidence };
    line.timing = { value: once, text: timingText(once), state: "ok", evidence: [...line.timing.evidence, { ...single.e, start: single.e.start + single.at.start, end: single.e.start + single.at.end }] };
    p = { ...p, timing: null };
  } else if (slot?.kind === "once" && slot.at && line.duration.value && "days" in line.duration.value && line.duration.value.days > 1) {
    const nightly: Timing = { kind: "daily", morning: 0, noon: 0, evening: 0, night: 0, [slot.at]: 1 };
    line.timing = { ...line.timing, value: nightly, text: timingText(nightly) };
    p = { ...p, timing: null };
  }
  line.route = simple<string>(p.route, (s) => ({ value: find(plain(s), "khali pet|khaali pet|pet khaali|pet khali|stomach|खाली पेट") ? null : parseRoute(s) }), (v) => v);
  if (line.route.value && form && ["cream", "ointment", "gel", "skin", "eye", "ear"].includes(form) && line.route.value === "By mouth") line.route = ask({ ...line.route }, `A ${formText(form)} by mouth?`);
  line.side = simple<"left" | "right" | "both">(p.side, (s) => ({ value: parseSide(s, eye) }), (v) => v.toUpperCase());
  // "On days you don't eat, skip Glimy" is about Glimy, wherever the reader filed it.
  const conditionAt = ground(p.condition, rest, src);
  const foreign = conditionAt && [...(opts.names ?? []), ...mentionsIn(src.slice(conditionAt), list).map((m) => m.name).filter((n) => list.exact(n).some((x) => x.common))].some((n) => key(n) && key(n) !== key(heardName) && !key(heardName).startsWith(key(n)) && locate(src.slice(conditionAt), n).length > 0);
  // "Khali pet mat lena" filed under the condition is about food.
  const foodThere = conditionAt && !foreign && !line.food.value ? parseFood(src.slice(conditionAt)).value : null;
  if (foodThere && !find(plain(src.slice(conditionAt!)), ILL)) line.food = { value: foodThere, text: foodText(foodThere), state: "ok", evidence: [conditionAt!] };
  else if (conditionAt && !foreign) {
    const words = src.slice(conditionAt).trim();
    const read = parseTiming(words, { amount: amountNumber }).value;
    const onlyIf = !!find(plain(words), "only (?:if|when)|(?:sirf|bas|keval) (?:agar|jab|tab)|tabhi|सिर्फ (?:अगर|जब|तब)|तभी|mattum");
    const outright = !!find(plain(words), AS_NEEDED);
    // "SOS", and "max 2 in a day" filed apart from it.
    if (!outright && read?.kind === "asNeeded" && (read.maxPerDay || read.most) && line.timing.value?.kind === "asNeeded" && isAll(plain(words), LIMIT)) {
      const need: Timing = { ...read, ...line.timing.value };
      line.timing = { ...line.timing, value: need, text: timingText(need), evidence: [...line.timing.evidence, conditionAt] };
    }
    const capOnly = !!line.timing.evidence.some((e) => e === conditionAt);
    // "SOS" is a schedule. What else was said beside it is the reason.
    const reason = outright ? withoutNeed(words) : { text: words, start: 0 };
    if (reason && !capOnly) line.condition = { value: reason.text, text: reason.text, state: "ok", evidence: [{ ...conditionAt, start: conditionAt.start + reason.start, end: conditionAt.start + reason.start + reason.text.length }] };
    const now = line.timing.value;
    if (outright && read?.kind === "asNeeded" && now?.kind !== "asNeeded" && !line.timing.question) {
      const need: Timing = read.maxPerDay || read.most || now?.kind !== "times" ? read : { kind: "asNeeded", maxPerDay: now.perDay };
      const at = pin(words, (w) => (find(plain(w), AS_NEEDED) ? true : null), () => true)!;
      line.timing = { value: need, text: timingText(need), state: "ok", evidence: [...(need === read ? [] : line.timing.evidence), { ...conditionAt, start: conditionAt.start + at.start, end: conditionAt.start + at.end }] };
    } else if (!now && !line.timing.question && (read?.kind === "asNeeded" || (onlyIf && find(plain(words), "if|when|agar|jab|tab|tabhi|ho|अगर|जब|तब|तभी|हो|irundha|vandha|இருந்தா|வந்தா")))) {
      const need: Timing = read?.kind === "asNeeded" ? read : { kind: "asNeeded" };
      line.timing = { value: need, text: timingText(need), state: "ok", evidence: [conditionAt] };
    }
    // "Three times a day for the pain" and "if not better, twice a day" keep their schedule. The words only say why or when to begin.
  }

  // OD, OS and OU in an eye order name the eye.
  if (eye) {
    const mark = rest.map((e) => ({ e, m: /\b(od|os|ou)\b/i.exec(src.slice(e)) })).find((x) => x.m);
    if (mark?.m) {
      const at = { segmentId: mark.e.segmentId, start: mark.e.start + mark.m.index, end: mark.e.start + mark.m.index + 2 };
      const value = ({ od: "right", os: "left", ou: "both" } as const)[mark.m[1].toLowerCase() as "od" | "os" | "ou"];
      const choices: Choice[] = [{ label: "Right eye", value: "right eye" }, { label: "Left eye", value: "left eye" }, { label: "Both eyes", value: "both eyes" }];
      // "OD QID": four times a day is how often, so OD can only be the right eye.
      if (line.timing.value) line.side = { value, text: value === "both" ? "BOTH EYES" : `${value.toUpperCase()} EYE`, state: "ok", evidence: [at] };
      else line.side = ask({ ...blank<"left" | "right" | "both">(), evidence: [at] }, "Which eye?", choices);
    } else if (line.side.value) line.side.text = line.side.value === "both" ? "BOTH EYES" : `${line.side.value.toUpperCase()} EYE`;
  }
  if (form === "ear" && line.side.value) line.side.text = line.side.value === "both" ? "BOTH EARS" : `${line.side.value.toUpperCase()} EAR`;

  // ---------- Taper, change, doubt ----------
  const strengthOfLine = said?.unit || strength?.parts[0]?.unit || "mg";
  const known2 = (x: SaidStrength) => products.some((y) => y.strengths.some((z) => fits(z, x) === "yes"));
  if (p.steps?.length) {
    const steps = p.steps.flatMap((s) => {
      const at = src.cite([s.quote]);
      // A step that quotes the name again is the first order, told twice.
      if (!at.length || line.name.evidence.some((e) => at.every((x) => x.segmentId === e.segmentId && x.start <= e.start && e.end <= x.end) && [s.timing, s.amount].every((x, i) => !x || plain(x) === plain([p.timing, p.amount][i] ?? "")))) return [];
      const words = src.slice(at[0]);
      const inside = (w: string | null) => (w && ground(w, at, src) ? src.slice(ground(w, at, src)!) : "");
      const count = parseQuantity(inside(s.amount), form).value;
      const said2 = parseStrength(inside(s.amount));
      // "Then 3 tabs" is three tablets, and "then 14 units" is a dose of insulin. Only a bare number or one with "mg" is a strength.
      const unitSaid = !!find(plain(inside(s.amount)), UNIT_WORDS) && !(said2 && ["mg", "mcg", "%"].includes(said2.unit));
      const isStrength = !!said2 && !unitSaid && (said2.unit !== "" ? !(isInsulin && said2.unit === "iu") : said2.amounts[0] >= 2.5 && form !== "syrup" && !isInsulin && !(quantity.value && COUNTED.has(quantity.value.unit) && said2.amounts[0] <= 4 && !known2(said2)));
      const bareUnits = isInsulin && !count && said2 ? ({ value: said2.amounts[0], unit: "unit" } as Amount) : null;
      const amount = isStrength ? null : (count ?? bareUnits);
      const timing = parseTiming(inside(s.timing), { amount: amount && COUNTED.has(amount.unit) ? amount.value : null, insulin: isInsulin }).value;
      const duration = parseDuration(inside(s.duration)).value;
      const text = [isStrength ? `${said2!.amounts[0]} ${said2!.unit || strengthOfLine}` : amount ? amountText(amount) : "", timing ? timingText(timing) : "", duration ? durationText(duration) : ""].filter(Boolean).join(", ") || words;
      return [{ amount, timing, duration, text, evidence: at }];
    });
    if (steps.length) line.steps = steps;
    line.evidence.push(...steps.flatMap((s) => s.evidence));
  }
  // "Twice daily for 5 days then once daily", filed whole as the time: only its first part is in the field.
  if (order && timingAt && !line.steps?.length && find(plain(src.slice(timingAt)), "then|phir|फिर|followed by|appuram|அப்புறம்")) addSaid({ line }, src.slice(timingAt), [timingAt], true);
  // "Betadine se garare kijiye" is sold as an ointment too, and only the gargle is spat out.
  if (order && !line.route.text && match.products.some((x) => x.form.startsWith("mouth")) && find(plain(sentences(evidence, src)), "gargles?|garare|garara|kulla|kullah|mouth ?wash|गरारे|गरारा|कुल्ला|koppali[a-z]*|கொப்பளி[^ ]*")) line.route = { value: "Gargle", text: "Gargle", state: "ok", evidence: [] };
  if (nebulised && order) addSaid({ line }, src.slice(nebulised), [nebulised]);
  // "TT 0.5 ml given in the left arm": it is done, and the paper says so in those words.
  const given = order && (form === "injection" || match.products.some((x) => x.form === "injection") || find(plain(heardName), "tt|vaccine|toxoid|booster")) ? rest.map((e) => ({ e, m: new RegExp(`(?:just )?(?:${GIVEN})(?![\\p{L}])[^.,;।\\n]*`, "iu").exec(src.slice(e)) })).find((x) => x.m) : undefined;
  if (given?.m) {
    const at = { segmentId: given.e.segmentId, start: given.e.start + given.m.index, end: given.e.start + given.m.index + given.m[0].trimEnd().length };
    addSaid({ line }, src.slice(at), [at]);
    if (line.side.evidence.some((e) => e.segmentId === at.segmentId && e.start < at.end && at.start < e.end)) line.side = blank();
    if (line.timing.value?.kind === "once" || !line.timing.value) line.timing = blank();
  }
  // "Stop five days before the operation" and "if giddy, stop Telma" are not stops for today. They print as they were said.
  let held = false;
  // "Masoodon se khoon aaye toh Ecosprin rok dena", read as a new medicine, orders nothing either.
  const limits = hasStrings(sentences(evidence, src), heardName, list);
  // "Zerodol jab dard ho", said while listing what the patient takes, is how it was taken and says nothing about the stop.
  const aboutTheStop = (p.instructions ?? []).filter((x) => {
    const at = ground(x, evidence, src);
    if (!at) return true;
    const text = src.segments[src.at.get(at.segmentId)!].text;
    const s = sentence(text, at.start, at.end);
    return saysStop(text.slice(s.start, s.end)) || !evidence.some((e) => e.segmentId === at.segmentId && locate(text.slice(s.start, s.end), heardName).length);
  });
  const onlyHold = line.status === "new" && ![p.strength, p.amount, p.timing, p.duration].some((x) => x?.trim()) && !line.timing.value && !line.strength.text && limits;
  if (onlyHold || (line.status === "stopped" && (limits || keepsStrings(aboutTheStop, heardName, list)))) {
    for (const f of FIELDS) (line[f] as Field<unknown>) = f === "strength" || f === "form" ? { ...(line[f] as Field<unknown>), question: undefined, choices: undefined } : blank();
    line.status = "continue";
    line.steps = undefined;
    held = true;
    line.hold = true;
    // "Tooth extraction on Monday. Hold clopidogrel for 5 days before that": without the sentence before it, "that" is nothing.
    const event = eventBefore(evidence, src);
    if (event) line.evidence.push(event);
    addSaid({ line }, [event ? src.slice(event).trim().replace(/^[\p{L} ]{2,14}:\s*/u, "").replace(/[.।\s]+$/, "") : "", sentences(evidence, src)].filter(Boolean).join(". "), event ? [event, ...evidence] : evidence);
    for (const x of aboutTheStop) addSaid({ line }, x, []);
  }
  if (p.previously) {
    const at = oldDoseAt(p.previously, [...evidence, ...cancel, ...old], src, { name: nameAt, now: strengthAt, insulin: isInsulin, list });
    const was = at ? parseStrength(src.slice(at)) : null;
    // "Telma 40 chal rahi hai? Usko Telma H 40 kar do": the old strength belongs to the old name.
    const older = at && mentionsIn(src.segments[src.at.get(at.segmentId)!].text, list).filter((m) => m.start <= at.start).at(-1);
    const other = older && older.sure && key(older.name) !== key(heardName) && !sameSet(older.ingredients, match.ingredients) ? matchMedicine(older.name, { list, strength: was }) : null;
    if (was && other?.status === "ok") line.previously = `${other.name} ${strengthText(distinct(other.products.flatMap((x) => x.strengths.filter((y) => fits(y, was) === "yes")))[0] ?? asSaid(was))}`;
    // Insulin is counted in units. "Earlier 16 and 8" is two doses, and never milligrams.
    else if (was && isInsulin) line.previously = `${was.amounts.join(" and ")} units`;
    // "One in the morning" is how many, and never 1 mg.
    else if (was && !(was.unit === "" && was.amounts.every((n) => n <= 4) && products.length && !products.some((x) => x.strengths.some((y) => fits(y, was) === "yes")))) line.previously = strengthText(distinct(products.flatMap((x) => x.strengths.filter((s) => fits(s, was) === "yes")))[0] ?? asSaid(was));
    if (line.previously && [line.strength.text, line.amount.text].includes(line.previously)) line.previously = undefined;
  }
  // "Changed" with an old dose nobody gave, and no word of a change: "levipil five hundred twice daily to continue".
  if (p.previously && !line.previously && !old.length && line.status === "changed") {
    const words = plain(sentences(evidence, src));
    if (!find(words, CHANGE_WORDS)) line.status = saysGoOn(words) || find(words, "waise hi|waisa hi|as usual|as before|वैसे ही") ? "continue" : "new";
  }
  // "Roz nahi lena hai" says how often, not whether.
  // "Khali pet mat lena" and "sharab mat peena" refuse something else, so only a clause with nothing but the refusal counts.
  const refused = whole.split(/[,;.?!।\n]+/).some((x) => {
    const s = plain(x).replace(NOT_DAILY, " ");
    const no = find(s, DOUBT);
    const left = no && `${s.slice(0, no.index)} ${s.slice(no.index + no[0].length)}`.split(" ").filter((w) => w && !/^\d/.test(w) && !plain(heardName).includes(` ${w} `) && !find(` ${w} `, `${GRAMMAR}|nahi|nahin|mat|नहीं|मत|bilkul|actually|sorry|leave|rehne|cancel`));
    return !!left && !left.length;
  });
  if (order && refused && !saysKeepGoing(whole)) {
    line.marks.push({ code: "unclear", level: "amber", message: 'Heard "no" or "leave it" here. Is this an order?', lineIds: [], evidence });
    if (line.name.state === "ok") line.name = ask(line.name, "Is this an order?");
  }
  const photo = evidence.every((e) => src.segments[src.at.get(e.segmentId)!].source === "photo");
  if (photo && line.status !== "taking") line.status = "taking";
  if (photo && line.name.state === "ok") line.name = ask(line.name, `${line.name.text}, read from a photo. Right?`, [{ label: "Yes", value: line.name.text }]);
  // A hold prints its own words, and nothing in it is a second dose to ask about.
  if (!held) neverBlackWhenDifferent(p, line, { strength, said, rest, src, eye, insulin: isInsulin, form, amountNumber, products });
  const unread = new Set(FIELDS.filter((f) => f in p && !!(p[f as "strength"] ?? "").trim() && !line[f].text));
  if (!isOrder(line)) quiet(line, line.status === "taking", src);
  return { line, match, strength, form, order: src.order(evidence[0]), heard: heardName, said, action: p.action, body: rest, carried: new Set(), unread, instructions: p.instructions ?? [], formSaid: ground(p.form, rest, src) ? p.form!.trim() : undefined, kept: [...(p.instructions ?? []).map((text) => ({ text, at: ground(text, evidence, src) })), ...(p.steps ?? []).map((s) => ({ text: s.quote.quote, at: src.cite([s.quote])[0] ?? null }))], held, named: new Set(FIELDS.filter((f) => f in p && !!(p[f as "strength"] ?? "").trim())) };
}

/**
 * The last word on every field: black only when it is the value the proposal names, and nobody took it back.
 * Anything else shows both values and asks.
 */
function neverBlackWhenDifferent(p: ProposedMedicine, line: MedicineLine, c: { strength: Strength | null; said: SaidStrength | null; rest: Evidence[]; src: Source; eye: boolean; insulin: boolean; form: string | null; amountNumber: number | null; products: Product[] }) {
  const settle = <T>(field: Field<T>, words: string | null, read: (w: string) => T | null, same: (a: T, b: T) => boolean, show: (v: T) => string, value: (v: T) => string): Field<T> => {
    if (field.state !== "ok" || field.value === null) return field;
    const named = words?.trim() ? read(words) : null;
    const later = field.evidence[0] ? takenBack(field.evidence[0], c.rest, c.src, read, same) : null;
    const other = named !== null && !same(named, field.value) ? named : later;
    if (other === null || same(other, field.value)) return field;
    const both = [other, field.value].map((v) => ({ label: show(v), value: value(v) }));
    return ask(field, `${both[1].label} or ${both[0].label}?`, both);
  };
  const strengthOf = (w: string) => {
    const s = parseStrength(joinDigits(w));
    if (!s) return null;
    // "GP 2" fits two packs, and the one shown is one of them. An unlisted name shows the words themselves.
    if (c.strength ? fits(c.strength, s) === "yes" : !!c.said && c.said.unit === s.unit && c.said.per === s.per && c.said.amounts.join() === s.amounts.join()) return line.strength.text;
    const real = distinct(c.products.flatMap((x) => x.strengths.filter((y) => fits(y, s) === "yes")));
    return real.length === 1 ? strengthText(asHeard(real[0], s)) : strengthText(asSaid(s));
  };
  const text = (v: string) => v;
  line.strength = settle(line.strength, p.strength, strengthOf, (a, b) => a === b, text, text);
  line.amount = settle(line.amount, p.amount, (w) => parseQuantity(w, c.form).value, (a, b) => a.value === b.value && a.unit === b.unit, amountText, amountText);
  line.timing = settle(line.timing, p.condition ? null : p.timing, (w) => parseTiming(c.said && tokens(w)[0]?.n === c.said.amounts[0] ? withoutStrength(w, c.said) : w, { eye: c.eye, amount: c.amountNumber, insulin: c.insulin }).value, (a, b) => sameRate(a, b, true), timingText, timingWords);
  line.food = settle(line.food, p.food, (w) => parseFood(w).value, (a, b) => a === b, foodText, (f) => foodText(f).toLowerCase());
  line.duration = settle(line.duration, p.duration, (w) => parseDuration(w).value, (a, b) => durationText(a) === durationText(b), durationText, durationText);
}

/** Blanks "max 4 in a day" and keeps every position. */
function withoutLimits(words: string): string {
  const w = tokens(words).filter((t) => /[\p{L}\p{N}]/u.test(t.c));
  return places(w, LIMIT).reduce((x, [a, b]) => x.slice(0, w[a].start) + " ".repeat(w[b].end - w[a].start) + x.slice(w[b].end), words);
}

/** "SOS, if there is pain" without its "SOS". Null when nothing else was said. */
function withoutNeed(words: string): { text: string; start: number } | null {
  const t = tokens(words).filter((x) => /[\p{L}\p{N}]/u.test(x.c));
  const need = pin(words, (w) => (find(plain(w), AS_NEEDED) ? true : null), () => true);
  if (!need) return { text: words, start: 0 };
  const small = "if|only|agar|sirf|bas|for|to|toh|ho|pade|par|hi|तो|हो|पर|सिर्फ";
  const left = t.filter((x) => x.start >= need.end || x.end <= need.start).filter((x) => !find(` ${x.c} `, small));
  if (!left.length) return null;
  // Whichever side of the "SOS" holds the reason, kept with its own "for" or "if".
  const after = left.filter((x) => x.start >= need.end);
  const [from, to] = after.length ? [need.end, words.length] : [0, need.start];
  const cut = words.slice(from, to);
  const lead = cut.length - cut.replace(/^[\s,;.-]+/, "").length;
  return { text: cut.slice(lead).replace(/[\s,;.-]+$/, ""), start: from + lead };
}

/** Only orders ask for what's missing. The words that were read stay on the line even when we can't place them. */
function quiet(line: MedicineLine, keepName: boolean, src: Source) {
  for (const f of FIELDS) {
    const field = line[f] as Field<unknown>;
    const words = field.evidence[0] ? src.slice(field.evidence[0]).trim() : "";
    if (!field.text && field.question && words && words.length <= 60) field.text = words;
  }
  for (const f of ["strength", "form", "amount", "timing", "food", "duration", "condition", "route", "side", ...(keepName ? [] : ["name"])] as const) {
    const field = line[f as "strength"];
    if (field.state === "blank" || !field.text) line[f as "strength"] = { value: field.value, text: field.text, state: field.text ? "ok" : "blank", evidence: field.evidence };
    else if (!keepName) line[f as "strength"] = { value: field.value, text: field.text, state: "ok", evidence: field.evidence };
  }
  line.marks = [];
}

/** "ECG", "Dressing" and "Sugar" filed as a medicine. A name nobody knows is fine, and an everyday word is not. */
function notAMedicine(name: string): boolean {
  const s = plain(name);
  return key(name).length < 3 || conceptsIn(name).length > 0 || !!find(s, "dressing|bandage|plaster|patti|steam|gargle|gargles|massage|exercise|physio|physiotherapy|diet|sugar|bp|rev|review|report|test|scan|chart|water|paani|salt|namak|cheeni|chini|चीनी|नमक|पानी|शुगर|पट्टी|sakkarai|சர்க்கரை") || s.trim().split(" ").every((w) => !!find(` ${w} `, EVERYDAY));
}

/** The same ingredient in the same strength and form, under another name. */
function soldElsewhere(match: Match, said: SaidStrength, form: string | null, list: MedicineList): boolean {
  const makers = new Set(list.withIngredient([...match.ingredients].sort().join("+")).filter((p) => p.status !== "u" && (!form || sameForm(p.form, form)) && p.strengths.some((s) => fits(s, said) === "yes")).map((p) => `${p.maker}|${p.common}`));
  return [...makers].some((m) => m.endsWith("|true")) || makers.size > 1;
}

/** "80 mg" as "80", because that is how it is said. */
const bareNumber = (s: string) => s.replace(/ mg$/, "");
const distinct = (all: Strength[]) => all.filter((s, i) => all.findIndex((x) => strengthText({ ...x, label: "" }) === strengthText({ ...s, label: "" }) || sameMass({ ...x, label: "" }, { ...s, label: "" })) === i);
/** The 1 of "Dolo 650 1-0-1" is when to take it, though Dolo also comes as 1 g. */
const inPattern = (src: Source, rest: Evidence[], n: SaidNumber) => rest.some((e) => [...src.slice(e).matchAll(/\d+(?:\s*[-–+]\s*\d+){2,3}/g)].some((m) => m.index <= n.start && n.end <= m.index + m[0].length && Number(src.slice(e).slice(n.start, n.end)) === n.n));
const asSaid = (s: SaidStrength): Strength => ({ label: "", parts: s.amounts.map((n) => (s.unit === "mcg" ? { value: n / 1000, unit: "mcg" } : { value: n, unit: s.unit === "" ? "mg" : s.unit })), per: s.per });

/** Every medicine named in the text: the ones in our list, and the ones only the reader knows. ORS once took "OD" from the Zinc after it. */
const namedIn = (text: string, list: MedicineList, others: string[]) => [...mentionsIn(text, list), ...others.flatMap((n) => locate(text, n))];
/** The words after the name that belong to this medicine, stopping at the next one named. */
function ownWords(nameAt: Evidence | null, rest: Evidence[], src: Source, list: MedicineList, others: string[] = []): Evidence[] {
  if (!nameAt) return rest;
  const next = Math.min(...namedIn(src.segments[src.at.get(nameAt.segmentId)!].text, list, others).filter((m) => m.start >= nameAt.end).map((m) => m.start), Infinity);
  return rest.flatMap((e) => {
    if (e.segmentId !== nameAt.segmentId) return [e];
    const cut = { ...e, start: Math.max(e.start, nameAt.end), end: Math.min(e.end, next) };
    return cut.end > cut.start ? [cut] : [];
  });
}

/** The part of a quote that stands before the name, back to the medicine named before it. */
function wordsBefore(nameAt: Evidence | null, evidence: Evidence[], src: Source, list: MedicineList, others: string[] = []): Evidence[] {
  if (!nameAt) return [];
  const text = src.segments[src.at.get(nameAt.segmentId)!].text;
  const prev = Math.max(0, ...namedIn(text, list, others).filter((m) => m.end <= nameAt.start).map((m) => m.end));
  return evidence.flatMap((e) => (e.segmentId === nameAt.segmentId && e.start < nameAt.start && nameAt.end <= e.end ? [{ ...e, start: Math.max(e.start, prev, sentence(text, nameAt.start, nameAt.end).start), end: nameAt.start }] : [])).filter((e) => e.end > e.start);
}
/** The one value these words give, or nothing when they give two, or say no. */
function said1<T>(spans: Evidence[], src: Source, read: (words: string) => { value: T; start: number; end: number } | null, same: (a: T, b: T) => boolean): { value: T; at: Evidence } | null {
  let out: { value: T; at: Evidence } | null = null;
  for (const e of spans) {
    const words = src.slice(e);
    // The "not" of "not more than three" takes nothing back.
    if (find(plain(withoutLimits(words)), `${NEGATION}|sorry|instead|actually`)) return null;
    const hit = read(words);
    if (!hit) continue;
    if (out && !same(out.value, hit.value)) return null;
    out ??= { value: hit.value, at: { ...e, start: e.start + hit.start, end: e.start + hit.end } };
  }
  return out;
}

const LONG_PAST = "tha|thi|the|was|were|earlier|before|previously|pehle|pahle|था|थी|थे|पहले|munnadi|irundhudhu|முன்னாடி|இருந்தது|இருந்துச்சு";
const READING = "sugar|fasting|pp|ppbs|fbs|rbs|hba1c|reading|mg|शुगर|சர்க்கரை|minute|minutes|min|मिनट|day|days|din|दिन|week|weeks|hafta|hafte|हफ्ते|month|months|mahine|महीने|saal|years?|review|times|baar|twice|वीक|வாரம்|நாள்|மாசம்";
/**
 * "Huminsulin subah 18 tha, ab 22 kar do. Raat ka 10 hi rehne do": two doses at two times.
 * The night dose once fell off the page with no sign, so what each time of day was given is put together and asked about.
 */
function insulinByTime(b: Built, src: Source, list: MedicineList): void {
  const { line } = b;
  const at = line.name.evidence[0];
  if (!at || !isOrder(line) || line.timing.state === "doctor" || line.amount.state === "doctor" || !b.match.ingredients.some((i) => i.includes("INSULIN"))) return;
  const text = src.segments[src.at.get(at.segmentId)!].text;
  const next = mentionsIn(text, list).find((m) => m.start >= at.end && m.sure && !m.ingredients.some((i) => i.includes("INSULIN")));
  const slots = { morning: 0, noon: 0, evening: 0, night: 0 };
  const from: Evidence[] = [];
  let slot: keyof typeof slots | null = null;
  // "30/70" is the mixture, and no dose.
  for (const m of text.slice(0, next?.start ?? text.length).slice(at.end).replace(/\d+\s*\/\s*\d+/g, (x) => " ".repeat(x.length)).matchAll(/[^,.;।\n]+/g)) {
    const words = plain(m[0]);
    const named = (Object.keys(slots) as (keyof typeof slots)[]).filter((s) => find(words, SLOTS[s]));
    if (named.length > 1) return;
    slot = named[0] ?? slot;
    const numbers = numbersIn(m[0]).map((n) => n.n);
    if (!slot || !numbers.length || find(words, READING) || find(words, LONG_PAST)) continue;
    // "Raise from 20 to 24 units".
    if (numbers.length > 1 && !(numbers.length === 2 && find(words, "from .* to|se (?:badha|ghata|badhake|ghatake|badhakar|ghatakar)[^ ]*|से (?:बढ़|घट)[^ ]*"))) return;
    const dose = numbers.at(-1)!;
    if (slots[slot]) {
      // "Night 14. Review 2 weeks": a later number with no time of its own is something else. The same time given twice is too unclear to put together.
      if (!named.length || slots[slot] === dose) continue;
      return;
    }
    if (dose > 100 || !Number.isInteger(dose)) return;
    slots[slot] = dose;
    from.push({ segmentId: at.segmentId, start: at.end + m.index, end: at.end + m.index + m[0].length });
  }
  const timing: Timing = { kind: "daily", ...slots };
  // One time of day is left as it was read, unless that lost the units: "now 12 at bedtime" is not 0-0-1.
  const given = Object.values(slots).filter(Boolean);
  if (!given.length || (given.length === 1 && (given[0] < 2 || line.timing.value?.kind !== "daily" || timingText(line.timing.value).replace(/[^1-9½]/g, "") !== "1")) || (line.timing.value && timingText(line.timing.value) === timingText(timing))) return;
  line.timing = { value: timing, text: timingText(timing), state: "check", evidence: from, question: `${timingText(timing)} units?`, choices: [{ label: `${timingText(timing)} units`, value: timingWords(timing) }] };
  line.amount = { value: null, text: "units", state: "ok", evidence: line.amount.evidence };
  // The words are all in the dose now, and the two times no longer disagree.
  line.marks = line.marks.filter((m) => m.code !== "said-twice-differs");
  line.evidence.push(...from);
  // The doctor's own words stand beside the dose in full, with the old dose and the meal in them.
  const own = { segmentId: at.segmentId, start: at.end, end: from.at(-1)!.end };
  const last = sentence(text, own.end, own.end);
  const after = sentence(text, Math.min(last.end + 1, text.length), Math.min(last.end + 1, text.length));
  own.end = next ? Math.max(own.end, Math.min(last.end, next.start)) : find(plain(text.slice(after.start, after.end)), "minutes?|मिनट|நிமிஷ[^ ]*") ? after.end : last.end;
  line.asSaid = undefined;
  addSaid({ line }, src.slice(own), [own]);
}

/** "One dose now and repeat after 8 hours only if he vomits again": the condition is about the second dose, and the first is for now. */
function repeatOnlyIf({ line }: Built, src: Source): void {
  const at = line.condition.evidence[0];
  if (!at || !isOrder(line) || line.condition.state !== "ok" || line.timing.value?.kind !== "once") return;
  const text = src.segments[src.at.get(at.segmentId)!].text;
  const s = sentence(text, at.start, at.end);
  const again = /(?<!\p{L})(?:repeat|again|second dose|one more|dobara|phir se|दोबारा|फिर से|மறுபடி)(?!\p{L})/iu.exec(text.slice(s.start, at.start));
  if (!again) return;
  const whole = { ...at, start: s.start + again.index };
  line.condition = { value: null, text: "", state: "blank", evidence: [] };
  line.asSaid = { value: src.slice(whole), text: src.slice(whole), state: "ok", evidence: [whole] };
}

/** The whole sentences these words stand in. */
/** The sentence that says what "before that" is about: an operation, a test or a day. */
function eventBefore(evidence: Evidence[], src: Source): Evidence | null {
  for (const e of evidence) {
    const text = src.segments[src.at.get(e.segmentId)!].text;
    const s = sentence(text, e.start, e.end);
    if (!find(plain(text.slice(s.start, s.end)), "(?:before|after|from|until|till) (?:that|this|it|then)|(?:day|days|din|दिन) (?:before|after|pehle|baad|पहले|बाद)(?= (?:and|aur|then|phir|restart|और|फिर|$))|the day after|the day before|(?:uske|usse|us se|iske|isse|us) (?:pehle|baad|din)|(?:उसके|उससे|इसके|इससे) (?:पहले|बाद)|adhukku (?:munnadi|apram)")) continue;
    const lead = text.slice(0, s.start).trimEnd();
    const before = lead ? { id: e.segmentId, text: lead } : src.segments[src.at.get(e.segmentId)! - 1];
    if (!before || (before as Segment).source === "photo") continue;
    const end = before.text.trimEnd().length;
    const p = sentence(before.text, Math.max(0, end - 2), end);
    // "Farida Sheikh 39 F, tooth is coming out on Saturday": from the comma before the event on.
    const all = before.text.slice(p.start, end);
    const word = tokens(all).find((t) => find(` ${t.c} `, `${EVENT}|${DAY_NAMES}`));
    const comma = word ? all.slice(0, word.start).lastIndexOf(",") + 1 : 0;
    const start = p.start + comma + /^\s*/.exec(all.slice(comma))![0].length;
    if (evidence.some((x) => x.segmentId === before.id && x.start < end && start < x.end)) continue;
    if (find(plain(before.text.slice(start, end)), `${EVENT}|${DAY_NAMES}`) && !/[?？]\s*$/.test(before.text.slice(start, end))) return { segmentId: before.id, start, end };
  }
  return null;
}
function sentences(evidence: Evidence[], src: Source): string {
  const out: string[] = [];
  for (const e of evidence) {
    const text = src.segments[src.at.get(e.segmentId)!].text;
    const s = sentence(text, e.start, e.end);
    const words = text.slice(s.start, s.end).trim().replace(/^[\p{L} ]{2,14}:\s*/u, "").replace(/[.।\s]+$/, "");
    if (words && !out.includes(words)) out.push(words);
  }
  return out.join(". ");
}

/**
 * The word before a name and the few after it, up to a comma, as in "Tab PCM 650" and "Calpol 120/5 syrup".
 * Anything further may belong to the next medicine.
 */
function besideName(nameAt: Evidence | null, src: Source): string {
  if (!nameAt) return "";
  const text = src.segments[src.at.get(nameAt.segmentId)!].text;
  const before = tokens(text.slice(0, nameAt.start)).at(-1);
  const after: string[] = [];
  let words = 0;
  const tail = text.slice(nameAt.end);
  const line = tail.indexOf("\n");
  for (const t of tokens(tail)) {
    if (/^[,;.?!।]$/.test(t.c) || words >= 4 || (line >= 0 && t.start > line)) break;
    after.push(t.c);
    if (/[\p{L}\p{N}]/u.test(t.c)) words++;
  }
  return `${before && /\p{L}/u.test(before.c) ? before.c : ""} ${after.join(" ")}`;
}

/** The strength is never a number of days, times or tablets, whatever the model says. */
function pickStrength(words: string | null, rest: Evidence[], src: Source, nameAt: Evidence | null, list: MedicineList): Evidence | null {
  const known = nameAt ? list.exact(src.slice(nameAt)).flatMap((p) => p.strengths) : [];
  const exists = (n: number) => known.some((s) => fits(s, { amounts: [n], unit: "", per: null }) === "yes");
  const want = words ? parseStrength(words) : null;
  const read = rest.map((span) => {
    const text = src.slice(span);
    const nums = numbersIn(text);
    const usable = nums.filter((n) => n.kind === "strength" || n.kind === "bare" || (n.kind === "times" && n.n > 8));
    const beside = nameAt && nameAt.segmentId === span.segmentId && nameAt.end <= span.start;
    const first = (n: { start: number }) => tokens(text.slice(0, n.start)).every((t) => !/[\p{L}\p{N}]/u.test(t.c) || !!find(` ${t.c} `, FORM_WORDS));
    // "Zoryl 2 tablet": a small number right after the name is its strength when the pad's own words say so.
    const right = beside ? nums.filter((n) => first(n) && (usable.includes(n) || (n.kind === "amount" && !!find(` ${n.unit} `, "tab|tabs|tablets?|caps?|capsules?|goli|गोली|टैबलेट|टेबलेट")))) : [];
    return { span, text, usable, right };
  });
  const at = (r: (typeof read)[number], n: SaidNumber): Evidence => ({ segmentId: r.span.segmentId, start: r.span.start + n.start, end: r.span.start + (n.kind === "strength" ? n.end : endOfNumber(r.text, n.start)) });

  // "Alprazolam 0.5 raat ko ek", filed as 1: a small number said as a word is a count, when a listed strength stands straight after the name.
  const told = read.flatMap((r) => r.right.filter((n) => n.kind !== "amount" && n.kind !== "times" && exists(n.n)).map((n) => ({ r, n })))[0];
  // The proposal's own words come first, in every quote, so a correction said later is never missed.
  if (words)
    for (const r of read) {
      const exact = ground(words, [r.span], src);
      const parsed = exact ? parseStrength(src.slice(exact)) : null;
      if (exact && parsed && told && parsed.unit === "" && parsed.amounts.length === 1 && parsed.amounts[0] <= 4 && parsed.amounts[0] !== told.n.n && !/\d/.test(src.slice(exact))) return at(told.r, told.n);
      if (exact && parsed && (parsed.amounts.length > 1 || parsed.per !== null || parsed.unit !== "" || [...r.usable, ...r.right].some((n) => r.span.start + n.start === exact.start))) return exact;
      const n = want && [...r.usable, ...r.right].find((x) => x.n === want.amounts[0] && (!want.unit || x.unit === "" ? !want.unit || x.kind === "strength" : (strengthUnit(x.unit)?.unit ?? "") === want.unit));
      if (n && told && told.n.n !== n.n && n.n <= 4 && n.unit === "" && !/\d/.test(r.text.slice(n.start, n.start + 1))) return at(told.r, told.n);
      if (n) return at(r, n);
    }
  // The proposal gave no strength, or one nobody said, and a number comes straight after the name.
  for (const r of read) {
    const near = r.right.find((n) => n.kind !== "amount");
    if (!near) continue;
    const start = r.span.start + near.start;
    const pair = /^\d \d\d(?:\.\d+)?(?!\d)/.exec(r.text.slice(near.start));
    if (pair && exists(Number(joinDigits(pair[0])))) return { segmentId: r.span.segmentId, start, end: start + pair[0].length };
    if (near.kind === "times") return { segmentId: r.span.segmentId, start, end: r.span.start + endOfNumber(r.text, near.start) };
    if ((near.n >= 5 || near.kind === "strength" || exists(near.n)) && !/^\s*[-–+x]/.test(r.text.slice(endOfNumber(r.text, near.start)))) return at(r, near);
  }
  return null;
}

/** "Not 500, make it 1000" refuses what comes next. */
const REFUSED = /\b(?:not|instead of|rather than)\s+(?:at\s+|for\s+)?$/i;
/** "1000 not 500" and "night instead of morning" keep the first value, so "not" and "instead" are left out here. */
const TAKEN_BACK = "nahi|nahin|नहीं|नही|no|sorry|galat|गलत|wrong|actually|mat|मत|vendam|illa|வேண்டாம்|இல்ல|இல்லை|ki jagah|की जगह|cancel|(?:hata|badal|badha|bada|ghata) (?:ke|kar)|hatake|hatakar|badhake|badhakar|(?:हटा|बदल|बढ़ा|घटा) (?:के|कर)|हटाकर|बदलकर|बढ़ाकर|घटाकर|edhuthuttu|எடுத்துட்டு";
/** What the words say next, when they take this value back, as in "500 nahi, 1000 kar dete hain". */
function takenBack<T>(at: Evidence, rest: Evidence[], src: Source, read: (words: string) => T | null, same: (a: T, b: T) => boolean): T | null {
  const said = src.slice(at);
  const was = read(said);
  if (was === null) return null;
  for (const span of rest) {
    const text = src.slice(span);
    for (const hit of locate(text, said)) {
      const tail = text.slice(hit.end);
      const refused = REFUSED.exec(text.slice(0, hit.start));
      if (refused) {
        const instead = [tail, text.slice(0, refused.index)].map(read).find((v) => v !== null && !same(v, was));
        if (instead != null) return instead;
      }
      const no = find(plain(tail), TAKEN_BACK);
      // Straight after the value, or after one more word.
      if (!no || plain(tail).slice(0, no.index).trim().split(" ").filter(Boolean).length > 1) continue;
      const word = locate(tail, no[0].trim())[0];
      const next = word ? read(tail.slice(word.end)) : null;
      if (next !== null && !same(next, was)) return next;
    }
  }
  return null;
}

/** One listener writes "6 50" for 650 and "6 20 5" for 625. */
const joinDigits = (s: string) => s.replace(/(?<![\d.])([1-9]) ([2-9])0 ([1-9])(?=\s*(?:mg|mcg|tab|$))/gi, "$1$2$3").replace(/(?<![\d.])([1-9]) (\d\d(?:\.\d+)?)(?!\d)/g, "$1$2");
const endOfNumber = (text: string, start: number) => tokens(text).find((t) => t.start === start)?.end ?? start;

// ---------- Putting lines together ----------

const sameMedicine = (a: Built, b: Built) =>
  key(a.line.name.value ?? a.line.name.text) === key(b.line.name.value ?? b.line.name.text) && (!a.match.ingredients.length || !b.match.ingredients.length || sameSet(a.match.ingredients, b.match.ingredients));

/** "3 mg Monday to Friday and 2 mg Saturday Sunday" comes as an order and a step. It is two lines, each with its own days. */
function byDays(p: ProposedMedicine): ProposedMedicine[] {
  const read = (w: string | null) => (w ? parseTiming(w).value : null);
  const steps = p.steps ?? [];
  const all = [read(p.timing), ...steps.map((s) => read(s.timing))];
  if (!steps.length || !all.every((t, i) => all.every((u, j) => i === j || onOtherDays(t, u)))) return [p];
  const said = steps.map((s) => plain(s.quote.quote));
  // What the other lines say is no longer this one's instruction.
  const instructions = p.instructions?.filter((x) => !said.some((s) => s.includes(plain(x).trim())));
  return [{ ...p, instructions, steps: undefined }, ...steps.map((s) => ({ ...p, steps: undefined, strength: s.amount && !parseQuantity(s.amount).value ? s.amount : p.strength, amount: s.amount && parseQuantity(s.amount).value ? s.amount : p.amount, timing: s.timing, duration: s.duration ?? p.duration }))];
}
/** "Olmez 20 for a month" and "Omez 20 for two weeks" may both be read as Omez. Two names with an order each stay two lines, and each asks. */
const otherName = (a: Built, b: Built) => {
  const whole = (x: Built) => !!x.line.timing.text || !!x.line.duration.text || !!x.line.amount.text;
  return !!a.heard && !!b.heard && a.action === "start" && b.action === "start" && whole(a) && whole(b) && key(a.heard) !== key(b.heard) && isIndic(a.heard) === isIndic(b.heard) && alike(sound(a.heard), sound(b.heard)) < 0.9 && !a.match.products.some((p) => key(p.name) === key(b.heard) && key(p.name) === key(a.heard));
};
/** The tablet and the eye drops of one brand, each with its form said. */
const otherForm = (a: Built, b: Built) => {
  const said = (x: Built) => x.line.form.evidence.some((e) => !x.line.name.evidence.some((n) => n.segmentId === e.segmentId && n.start <= e.start && e.end <= n.end));
  // "Betadine gargle" and "Betadine ointment": two forms said, though we have no word of our own for the first.
  if (a.formSaid && b.formSaid && key(a.formSaid) !== key(b.formSaid) && (!a.form || !b.form || !sameForm(a.form, b.form)) && !a.line.name.evidence.some((e) => b.line.name.evidence.some((x) => x.segmentId === e.segmentId && x.start === e.start))) return true;
  return !!a.form && !!b.form && !sameForm(a.form, b.form) && (said(a) || said(b));
};

/**
 * "Till 36 weeks", said to a woman 20 weeks pregnant, is a week of the pregnancy. Read as a length it gave 252 days of aspirin.
 * The words print as they were said, with no number of days. "For 12 weeks" is a length, and so is "till 2 weeks" when she is past that.
 */
function tillWeek(b: Built, src: Source) {
  const spoken = src.segments.filter((s) => s.source !== "photo").map((s) => s.text);
  const said = spoken.map((x) => pregnancyIn(x)?.text ?? "").filter(Boolean);
  const pregnant = said.length > 0 || spoken.some(saysPregnant);
  const [week, month] = ["weeks", "months?"].map((u) => Number(said.map((x) => new RegExp(`, (\\d+) ${u}$`).exec(x)?.[1]).find(Boolean) ?? 0));
  const reached = week || Math.round(month * 4.35);
  const { line } = b;
  const isWeek = (e: Evidence | undefined): Evidence | null => {
    if (!e) return null;
    const text = src.segments[src.at.get(e.segmentId)!].text;
    // The reader may file only "36 weeks".
    const from = Math.max(0, e.start - 14);
    const at = pin(text.slice(from, e.end + 14), (w) => {
      const s = plain(w);
      const m = find(s, "(?:till|until|untill|til|upto|up to) (?:the )?(\\d+)(?:st|nd|rd|th)? (weeks?|wks?|months?)|(\\d+) (weeks?|hafte|hafta|हफ्ते|हफ्ता|vaaram|வாரம்|months?|mahine|mahina|महीने|महीना|maasam|மாசம்|மாதம்) (?:tak|तक|varai|varaikkum|வரை|வரைக்கும்)");
      if (!m) return null;
      const n = Number(m[1] ?? m[3]) * (/^(?:m|म|மா)/.test(m[2] ?? m[4]) ? 4.35 : 1);
      return (pregnant ? n > reached : n >= 20) ? m[0] : null;
    }, (x, y) => x === y);
    return at && from + at.start < e.end && e.start < from + at.end ? { segmentId: e.segmentId, start: from + at.start, end: from + at.end } : null;
  };
  const at = line.duration.value && "days" in line.duration.value ? isWeek(line.duration.evidence[0]) : null;
  if (at) {
    line.duration = blank();
    addSaid(b, src.slice(at), [at]);
  }
  for (const x of line.steps ?? []) {
    const own = x.duration ? isWeek(x.evidence.find((e) => find(plain(src.slice(e)), "till|until|til|upto|up to|tak|तक|varai|varaikkum|வரை|வரைக்கும்"))) : null;
    if (own) Object.assign(x, { duration: null, said: [x.said, src.slice(own)].filter(Boolean).join(", "), text: [x.amount || x.timing ? x.text.split(", ").filter((t) => t !== durationText(x.duration!)).join(", ") : "", src.slice(own)].filter(Boolean).join(", ") });
  }
}

/** "Telma 40 chal rahi hai?" "Usko Telma H 40 kar do": the line for Telma H says it was Telma 40, or nobody tells the patient to drop the old one. */
function oldName(b: Built, built: Built[], src: Source, list: MedicineList) {
  const { line } = b;
  if (line.status !== "changed" || /^\p{L}/u.test(line.previously ?? "") || !line.name.evidence[0]) return;
  const at = src.order(line.name.evidence[0]);
  for (const s of src.segments)
    for (const m of mentionsIn(s.text, list)) {
      const e = { segmentId: s.id, start: m.start, end: m.end };
      if (!m.sure || src.order(e) >= at || key(m.name) === key(line.name.text) || !m.ingredients.some((i) => b.match.ingredients.includes(i)) || built.some((x) => key(x.line.name.text) === key(m.name))) continue;
      const said = parseStrength(tokens(s.text.slice(m.end)).slice(0, 2).map((t) => t.c).join(" "));
      const old = matchMedicine(m.name, { list, strength: said });
      const real = said ? distinct(old.products.flatMap((x) => x.strengths.filter((y) => fits(y, said) === "yes")))[0] : undefined;
      line.previously = [old.name || m.name, real ? strengthText(real) : ""].filter(Boolean).join(" ");
      line.evidence.push(e);
      return;
    }
}

/** "All of these for one month", said after a list, is the length of every order in it that has none. */
function lengthForAll(built: Built[], src: Source) {
  const orders = built.filter((b) => isOrder(b.line) && b.line.name.evidence.length && !b.held);
  // "Telma 40 daily. Amlong 5 daily. One month.": a length in a breath of its own is for the orders just before it that have none.
  const first = (b: Built) => src.order(b.line.name.evidence[0]);
  for (const s of src.segments) {
    if (s.source === "photo") continue;
    for (const m of s.text.matchAll(/(?<=^|[.।\n]\s*)[^.,;।?!\n]+(?=[.।\n]|$)/gu)) {
      const length = parseDuration(m[0]).value;
      if (!length || !("days" in length) || !isAll(plain(m[0]), LENGTH_ALONE)) continue;
      const lead = m[0].length - m[0].trimStart().length;
      const at = { segmentId: s.id, start: m.index + lead, end: m.index + m[0].trimEnd().length };
      const before = orders.filter((b) => first(b) < src.order(at)).sort((a, b) => first(a) - first(b));
      const last = before.at(-1);
      // Straight after the last order, with nothing else said between them.
      if (!last || last.line.name.evidence[0].segmentId !== s.id && src.at.get(s.id)! - src.at.get(last.line.name.evidence[0].segmentId)! > 1) continue;
      const between = last.line.name.evidence[0].segmentId === s.id ? s.text.slice(last.line.name.evidence[0].end, at.start) : s.text.slice(0, at.start);
      if ((between.match(/[.।\n](?=\s|$)/g) ?? []).length > 1) continue;
      const open = (b: Built) => b.line.duration.state === "blank" && !b.line.duration.question && !b.line.steps?.length && b.line.timing.value?.kind !== "once";
      const from = before.findLastIndex((b) => !open(b));
      for (const b of before.slice(from + 1)) {
        const field = { value: length, text: durationText(length), state: "ok" as const, evidence: [at] };
        // A month is for all of them. "5 days" after a BP tablet and an antibiotic may be for the antibiotic only.
        b.line.duration = b === last || length.days >= 28 ? field : ask(field, `${field.text} too?`, [{ label: field.text, value: field.text }]);
      }
    }
  }
  if (orders.length < 2) return;
  for (const s of src.segments) {
    if (s.source === "photo") continue;
    // "x 3 months" on a line of its own, under a list.
    for (const m of s.text.matchAll(/(?:^|\n)[ \t]*((?:x|×|for|all x)[ \t]*)?(\d+[ \t]*(?:\/[ \t]*(?:7|52|12)|[a-z]+))[ \t]*\.?[ \t]*(?=\n|$)/gi)) {
      const length = parseDuration(`${m[1] ? "x " : ""}${m[2]}`).value;
      if (!length || !("days" in length)) continue;
      const start = m.index + m[0].indexOf(m[1] ?? m[2]);
      const at = { segmentId: s.id, start, end: start + `${m[1] ?? ""}${m[2]}`.length };
      const above = orders.filter((b) => b.line.name.evidence[0].segmentId === s.id && b.line.name.evidence[0].start < start);
      const lines = new Set(above.map((b) => s.text.slice(0, b.line.name.evidence[0].start).split("\n").length));
      // The reader may have given it to the last one alone. One line above it is one order, and that is its own length.
      if (lines.size > 1) for (const b of above) if (b.line.duration.state === "blank" && !b.line.duration.question && b.line.timing.value?.kind !== "once") b.line.duration = { value: length, text: durationText(length), state: "ok", evidence: [at] };
    }
    const text = plain(s.text);
    if (!find(text, ALL_OF_THEM)) continue;
    const words = tokens(s.text);
    for (let i = 0; i < words.length; i++) {
      const said = sentence(s.text, words[i].start, words[i].end);
      if (words[i].start !== words.find((w) => w.start >= said.start)?.start) continue;
      const line = s.text.slice(said.start, said.end);
      const all = pin(line, (x) => (find(plain(x), ALL_OF_THEM) ? true : null), () => true);
      const length = all && pin(line.slice(Math.max(0, all.start - 24)), (x) => parseDuration(x).value, (x, y) => durationText(x) === durationText(y));
      if (!all || !length || !("days" in length.value)) continue;
      const from = said.start + Math.max(0, all.start - 24) + length.start;
      const at = { segmentId: s.id, start: from, end: from + length.end - length.start };
      for (const b of orders) if (b.line.duration.state === "blank" && !b.line.duration.question && src.order(b.line.name.evidence[0]) < src.order(at) && b.line.timing.value?.kind !== "once") b.line.duration = { value: length.value, text: durationText(length.value), state: "ok", evidence: [at] };
    }
  }
}
/** "Dolo teen baar, Pan ek baar, dono khane ke baad": what is said of both goes on the two orders before it. */
function forBoth(built: Built[], src: Source) {
  const orders = built.filter((b) => isOrder(b.line) && b.line.name.evidence.length && !b.held).sort((a, b) => src.order(a.line.name.evidence[0]) - src.order(b.line.name.evidence[0]));
  for (const s of src.segments) {
    if (s.source === "photo") continue;
    const words = tokens(s.text).filter((t) => /[\p{L}\p{N}]/u.test(t.c));
    for (const [first] of places(words, BOTH)) {
      const both = { segmentId: s.id, start: words[first].start, end: words[first].end };
      const pair = orders.filter((b) => src.order(b.line.name.evidence[0]) < src.order(both)).slice(-2);
      if (pair.length < 2) continue;
      // The words after "dono", or the ones before a closing "both", up to a comma.
      const said = sentence(s.text, both.start, both.end);
      const after = /^[^,;.।?!\n]*/.exec(s.text.slice(both.end, said.end))![0];
      const before = /[^,;.।?!\n]*$/.exec(s.text.slice(said.start, both.start))![0];
      const [from, clause] = after.trim() ? [both.end, after] : [both.start - before.length, before];
      const share = <T,>(field: "food" | "timing" | "duration", read: (x: string) => T | null, same: (a: T, b: T) => boolean, show: (x: T) => string) => {
        const hit = pin(clause, read, same);
        if (!hit) return;
        const at = { segmentId: s.id, start: from + hit.start, end: from + hit.end };
        for (const b of pair) {
          const f = b.line[field] as Field<T>;
          if (f.state === "blank" && !f.question) (b.line[field] as Field<T>) = { value: hit.value, text: show(hit.value), state: "ok", evidence: [both, at] };
          else if (f.value !== null && same(f.value, hit.value)) f.evidence = [...f.evidence, both, at];
        }
      };
      share("food", (x) => parseFood(x).value, (a, b) => a === b, foodText);
      share("duration", (x) => parseDuration(x).value, (a, b) => durationText(a) === durationText(b), durationText);
      share<Timing>("timing", (x) => { const t = parseTiming(x).value; return t && t.kind !== "once" && t.kind !== "asNeeded" ? t : null; }, (a, b) => sameRate(a, b, true), timingText);
    }
  }
}
/** "Dono aankh", "both eyes" and "dono time" are not two medicines. */
const BOTH = "(?:dono|donon|both|दोनों|rendum|rendaiyum|இரண்டும்|இரண்டையும்|ரெண்டும்)(?! (?:the |of the )?(?:aankh|aankhon|eyes?|ears?|kaan|kaano|nostrils?|naak|sides?|taraf|time|times|waqt|samay|baar|feet|legs?|hands?|haath|haathon|pair|pairon|knees?|ghutne|ghutno|आंख|आंखों|कान|कानों|नाक|तरफ|टाइम|वक्त|समय|बार|हाथ|हाथों|पैर|पैरों|kannu|kaadhu|கண்|காது))";
const LENGTH_ALONE = "(?:for |only |sirf |bas )?(?:the |next )?\\d+ (?:days?|weeks?|months?|din|hafte|hafta|mahine|mahina|दिन|हफ्ते|हफ्ता|महीने|महीना|naal|vaaram|maasam|நாள்|வாரம்|மாசம்|மாதம்)(?: (?:tak|ke liye|only|bas|तक|के लिए|varaikkum|வரைக்கும்|course|ka course))?";
const ALL_OF_THEM = "(?:all|all of (?:them|these|this)|all (?:these|the) (?:medicines|tablets|medications)?|everything|each of (?:them|these)|sab|sabhi|saari|saare|sabko|yeh sab|ye sab|sab dawai|saari dawai|teeno|dono dawai|सब|सभी|सारी|सारे|ellaam|ellame|ella marundhum|எல்லாம்|எல்லா மருந்தும்) (?:[^ ]+ ){0,3}?\\d+ (?:days?|weeks?|months?|din|hafte|hafta|mahine|mahina|दिन|हफ्ते|महीने|महीना|naal|vaaram|maasam|நாள்|வாரம்|மாசம்|மாதம்)|\\d+ (?:days?|weeks?|months?|din|hafte|mahine|mahina|दिन|हफ्ते|महीने) (?:for |ke liye |के लिए )?(?:all|sab|sabhi|saari|सब|सभी|सारी)(?: of (?:them|these))?";

/** One order said twice is one line. "Keep taking" picks up what the patient said about it. */
function settle(built: Built[]): Built[] {
  const out: Built[] = [];
  for (const b of [...built].sort((x, y) => x.order - y.order)) {
    const twin = out.find((o) => sameMedicine(o, b) && !onOtherDays(o.line.timing.value, b.line.timing.value) && !(o.group && o.group === b.group) && !otherForm(o, b) && !otherName(o, b) && o.away?.who === b.away?.who && (o.line.status === b.line.status || (isOrder(o.line) && isOrder(b.line))));
    if (twin && b.line.status !== "cancelled") {
      join(twin, b);
      continue;
    }
    out.push(b);
  }
  for (const b of out) {
    if (b.line.status !== "stopped") continue;
    const taken = out.find((o) => o.line.status === "new" && sameMedicine(o, b) && o.order < b.order);
    if (taken) taken.line.status = "cancelled";
  }
  for (const b of out.filter((x) => x.line.status === "continue" || x.line.status === "changed")) {
    const t = out.find((o) => o.line.status === "taking" && sameMedicine(o, b));
    if (!t) continue;
    for (const f of FIELDS) if (b.line[f].state === "blank" && t.line[f].text) (b.line[f] as Field<unknown>) = b.unread.has(f) ? wasBefore(b, f, t.line[f] as Field<unknown>) : { ...(t.line[f] as Field<unknown>), question: undefined, choices: undefined };
    if (!b.strength && !b.unread.has("strength")) b.strength = t.strength;
    b.line.evidence.push(...t.line.evidence);
    out.splice(out.indexOf(t), 1);
  }
  return out;
}

/** Something was said for this field and we could not read it, so the old value is offered and never assumed. */
function wasBefore(b: Built, field: string, was: Field<unknown>): Field<unknown> {
  const old = field === "timing" ? timingWords(was.value as Timing) : was.text;
  const others = field === "strength" ? strengthChoices(b.match.products, b.form).filter((c) => c.label !== was.text) : [];
  return ask({ value: null, text: "", state: "check", evidence: b.line[field as "strength"].evidence }, `It was ${was.text}. What is it now?`, [...(b.line[field as "strength"].choices ?? others), { label: was.text, value: old }].filter((c, i, all) => all.findIndex((x) => x.label === c.label) === i));
}

function join(a: Built, b: Built) {
  for (const f of FIELDS) {
    const x = a.line[f] as Field<unknown>;
    const y = b.line[f] as Field<unknown>;
    if (!y.text && !y.question) continue;
    if (!x.text || b.action === "change") {
      if (f === "strength" && b.action === "change" && x.text && y.text && x.text !== y.text) a.line.previously ??= x.text;
      if (y.text || !x.text) {
        (a.line[f] as Field<unknown>) = y;
        if (f === "strength") a.strength = b.strength;
      }
    } else if (y.text && y.text !== x.text && !(f === "timing" && sameRate(x.value as Timing, y.value as Timing))) {
      (a.line[f] as Field<unknown>) = { ...x, state: "check", evidence: [...x.evidence, ...y.evidence], question: `${x.text} or ${y.text}?`, choices: [x, y].map((v) => ({ label: v.text, value: f === "timing" ? timingWords(v.value as Timing) : v.text })) };
      a.line.marks.push({ code: "said-twice-differs", level: "amber", message: `Said two ways: ${x.text} and ${y.text}.`, lineIds: [], evidence: [...x.evidence, ...y.evidence] });
    }
  }
  a.line.evidence.push(...b.line.evidence.filter((e) => !a.line.evidence.some((x) => x.segmentId === e.segmentId && x.start === e.start && x.end === e.end)));
  a.body.push(...b.body);
  a.instructions.push(...b.instructions);
  a.kept.push(...b.kept);
  // "Telma 40 roz" and "agar chakkar aaye to Telma band" are one line with a note.
  if (b.line.asSaid) addSaid(a, b.line.asSaid.text, b.line.asSaid.evidence);
  if (a.held && !b.held) a.line.status = b.line.status;
  a.held = a.held && b.held;
  a.line.hold = a.line.hold && b.line.hold;
  a.line.marks.push(...b.line.marks.filter((m) => !a.line.marks.some((x) => x.code === m.code)));
  if (b.action === "change") a.line.status = "changed";
}

function expandPrevious(built: Built[], proposal: Proposal, previous: PadInput["previous"], src: Source, visit: Mark[], list: MedicineList): Built[] {
  const old = (previous?.pad.medicines ?? []).filter(isOrder);
  const lines = [...built];
  // A change or "continue" for something on the last slip keeps the rest of that line.
  const from = (m: MedicineLine) => lines.find((b) => key(b.line.name.value ?? "") === key(m.name.value ?? "") || (b.line.generic && b.line.generic === m.generic && (b.line.status === "changed" || b.line.status === "continue")));
  const carry = (b: Built, m: MedicineLine, quote: Evidence[]) => {
    const evidence = quote.length ? quote : b.line.evidence;
    if (b.line.strength.text && m.strength.text && b.line.strength.text !== m.strength.text) {
      b.line.previously ??= m.strength.text;
      if (b.line.status === "continue" || b.line.status === "new") b.line.status = "changed";
    }
    for (const f of FIELDS) {
      const now = b.line[f] as Field<unknown>;
      const was = m[f] as Field<unknown>;
      if (now.text || !was.text) continue;
      if (b.unread.has(f) || now.state === "check") {
        // Heard and not read, such as "Telma AT". Keep any better question and put the old value last.
        if (now.question && now.choices) (b.line[f] as Field<unknown>) = { ...now, choices: [...now.choices.filter((c) => c.label !== was.text), { label: was.text, value: f === "timing" ? timingWords(was.value as Timing) : was.text }] };
        else (b.line[f] as Field<unknown>) = wasBefore(b, f, was);
        if (f === "strength") b.line.previously ??= was.text;
        continue;
      }
      (b.line[f] as Field<unknown>) = { value: was.value, text: was.text, state: "ok", evidence };
      b.carried.add(f);
    }
    if (!b.strength && !b.said && b.line.strength.state !== "check") b.strength = strengthOf(m, list);
    // The words announce a change, and nothing we read is different. Ask, and never print the old dose as the new one.
    if (b.action === "change" && FIELDS.every((f) => !b.line[f].text || b.line[f].text === m[f].text) && FIELDS.every((f) => b.line[f].state !== "check") && b.line.strength.text) {
      b.line.previously ??= m.strength.text;
      b.line.strength = wasBefore(b, "strength", m.strength as Field<unknown>) as Field<string>;
      b.strength = null;
    }
    if (b.line.status === "new") b.line.status = "continue";
  };

  const repeat = proposal.repeatPrevious;
  const said = repeat ? src.cite(repeat.quotes) : [];
  if (repeat && said.length) {
    // The medicines may have been named one by one, and then nothing is missing.
    if (!old.length && lines.some((b) => b.line.status === "continue")) return lines;
    if (!old.length) {
      visit.push({ code: "unclear", level: "amber", message: NO_EARLIER, lineIds: [], evidence: said });
      return lines;
    }
    const words = said.map(src.slice).join(" . ");
    const span = parseDuration(words).value;
    // Only the words for the length itself, so nothing else in the quote counts as used.
    const length = said.flatMap((e) => {
      const at = pin(src.slice(e), (w) => parseDuration(w).value, (a, b) => durationText(a) === durationText(b));
      return at ? [{ ...e, start: e.start + at.start, end: e.start + at.end }] : [];
    });
    // The patient asked for the same and the doctor said no, or changed their mind.
    const refused = segments(src, said).map((e) => ({ e, no: locate(src.slice(e), find(plain(src.slice(e)), NOT_SAME)?.[0].trim() ?? "")[0] })).find((x) => x.no);
    if (refused?.no) visit.push({ code: "unclear", level: "amber", message: `Heard "${src.slice(refused.e).slice(refused.no.start, refused.no.end)}". ${CHECK_COPIED}`, lineIds: [], evidence: [{ ...refused.e, start: refused.e.start + refused.no.start, end: refused.e.start + refused.no.end }] });
    const except = repeat.exceptNames.filter((n) => mentions(words, n) || src.segments.some((s) => mentions(s.text, n)));
    old.forEach((m, i) => {
      if (lines.some((b) => b.line.status === "stopped" && key(b.line.name.value ?? "") === key(m.name.value ?? ""))) return;
      let b = from(m);
      // "Same medicines except Telma, Telma 80": left out of the repeat, but still a change to the old line.
      if (!b && except.some((n) => alike(sound(n), sound(m.name.value ?? "")) >= 0.88)) return;
      if (!b) {
        const line: MedicineLine = JSON.parse(JSON.stringify(m)) as MedicineLine;
        Object.assign(line, { id: "", status: "continue", marks: [], saidTwice: undefined, previously: undefined, evidence: [...said] });
        for (const f of ["name", ...FIELDS] as const) {
          const v = line[f] as Field<unknown>;
          (line[f] as Field<unknown>) = { value: v.value, text: v.text, state: v.text ? "ok" : "blank", evidence: v.text ? [...said] : [] };
        }
        line.steps = undefined;
        b = { line, match: matchMedicine(nameFor(m), { list }), strength: strengthOf(m, list), form: m.form.value, order: src.order(said[0]) + i / 1000, heard: m.name.text, said: null, action: "continue", body: [], from: "previous", carried: new Set(), unread: new Set(), instructions: [], kept: [] };
        lines.push(b);
      } else carry(b, m, said);
      if (span && !(b.line.duration.text && b.line.duration.evidence.some((e) => !said.includes(e)))) b.line.duration = { value: span, text: durationText(span), state: "ok", evidence: length.length ? length : [...said] };
    });
    return lines;
  }
  // The model can miss "same medicines", and then most of the slip would be gone without a word.
  const again = lines.some((b) => b.line.status === "continue") ? null : saysSameAgain(src.segments);
  if (again) visit.push({ code: "unclear", level: "amber", message: old.length ? '"Same medicines" heard, but nothing was copied.' : NO_EARLIER, lineIds: [], evidence: [again] });
  for (const m of old) {
    const b = from(m);
    if (b && (b.line.status === "changed" || b.line.status === "continue")) carry(b, m, []);
  }
  return lines;
}
const CHECK_COPIED = "Check the medicines copied from before.";
const NO_EARLIER = "No earlier prescription here. Say them or add a photo.";
const NOT_SAME = "same (?:dawai |dawa |medicine |medicines |wali )?(?:nahi|nahin|mat|नहीं)|सेम (?:दवाई |दवा )?(?:नहीं|मत)|not (?:the )?same";
/** Everything said from the first of these words on. */
const segments = (src: Source, from: Evidence[]): Evidence[] => src.segments.filter((s, i) => i >= src.at.get(from[0].segmentId)!).map((s) => ({ segmentId: s.id, start: 0, end: s.text.length }));
const nameFor = (m: MedicineLine) => (m.generic && m.name.value ? `${m.name.value} (${m.generic})` : (m.name.value ?? m.name.text));
function strengthOf(m: MedicineLine, list: MedicineList): Strength | null {
  if (!m.strength.text) return null;
  const all = matchMedicine(nameFor(m), { list }).products.flatMap((p) => p.strengths);
  return all.find((s) => strengthText(s) === m.strength.text) ?? readTyped(m.strength.text, matchMedicine(nameFor(m), { list }));
}

// ---------- Two listeners ----------

function compareListeners(built: Built[], src: Source, opts: MatchOptions) {
  for (const b of built) {
    if (b.from === "previous" || b.line.status === "cancelled" || b.line.status === "stopped") continue;
    const { line } = b;
    const evidence: Evidence[] = [];
    const notes: string[] = [];
    const nameAt = line.name.evidence[0];
    const seg = nameAt && src.segments[src.at.get(nameAt.segmentId)!];
    if (seg && isOrder(line) && heardOnce(seg)) {
      if (line.name.state === "ok") line.name = ask(line.name, `Only one listener heard this. ${line.name.text}?`, [{ label: "Yes", value: line.name.text }]);
      line.marks.push({ code: "not-checked", level: "amber", message: "Heard by one listener only.", lineIds: [], evidence: line.name.evidence });
      continue;
    }
    for (const other of seg ? otherListeners(seg) : []) {
      // Word for word the same, so nothing can differ.
      if (plain(other.text) === plain(seg!.text)) continue;
      // The name.
      if (line.name.text && !mentions(other.text, line.name.text) && !mentions(other.text, src.slice(nameAt))) {
        const theirs = theirWords(seg!.text, other.text, nameAt.start, nameAt.end).trim();
        const clean = tokens(theirs).some((t) => t.n === undefined && /\p{L}/u.test(t.c)) ? theirs.replace(/^[^\p{L}]+|[^\p{L}\p{M}\p{N}]+$/gu, "") : "";
        const m = clean ? matchMedicine(clean, { ...opts, strength: b.said }) : null;
        const unknown = !b.match.ingredients.length && !!clean && alike(sound(clean), sound(line.name.text)) >= 0.9;
        const same = unknown || (!!clean && b.match.ingredients.length > 0 && sameByEar(clean, line.name.value ?? line.name.text, b.match.ingredients, opts.list ?? commonList)) || m?.status === "ok" && m.ingredients.length > 0 && sameSet(m.ingredients, b.match.ingredients) && key(m.name) === key(line.name.value ?? "");
        if (!same) {
          const theirName = m?.ingredients.length ? m.name : clean;
          notes.push(clean ? `name (${line.name.text} or ${theirName})` : "name");
          evidence.push(nameAt);
          const mine = b.match.products[0] ? [nameChoice(b.match.products[0])] : [{ label: line.name.text, value: line.name.text }];
          const alt = m?.products[0] && m.ingredients.length ? [nameChoice(m.products[0])] : (m?.choices?.filter((c) => !c.label.startsWith("Keep")) ?? (clean ? [{ label: clean, value: clean }] : []));
          const choices = [...(line.name.choices ?? mine), ...alt].filter((c, i, all) => all.findIndex((x) => x.value === c.value) === i);
          line.name = ask(line.name, clean ? `${line.name.text} or ${theirName}?` : `Only one listener heard ${line.name.text}. Right?`, choices);
        }
      }
      // Numbers and timing, from the same stretch of the other listener's words.
      const hull = [...b.body, ...line.name.evidence].filter((e) => e.segmentId === seg!.id);
      if (!hull.length) continue;
      const start = Math.min(...hull.map((e) => e.start));
      const end = Math.max(...hull.map((e) => e.end));
      const theirs = theirWords(seg!.text, other.text, start, end);
      if (!theirs) continue;
      const nums = numbersIn(theirs);
      // A field carried over from the last slip was not said today, so there is nothing to compare.
      // Nor when both wrote the same words for it, however those words read.
      const alikeAt = (e: Evidence) => plain(theirWords(seg!.text, other.text, e.start, e.end)) === plain(seg!.text.slice(e.start, e.end));
      const saidNow = (f: (typeof FIELDS)[number]) => !b.carried.has(f) && line[f].evidence.some((e) => e.segmentId === seg!.id) && !line[f].evidence.every((e) => e.segmentId !== seg!.id || alikeAt(e));
      const strengthAt = line.strength.evidence.find((e) => e.segmentId === seg!.id);
      const apart = numbersIn(joinDigits(theirs));
      // "Dolo 653 times a day" agrees with "650 three times a day": both hold a 650 and a 3.
      const each = line.timing.value?.kind === "times" ? line.timing.value.perDay : 0;
      const runs = b.said && each ? apart.find((n) => n.kind === "times" && [b.said!.amounts[0] + each, b.said!.amounts[0] * 10 + each].includes(n.n)) : undefined;
      if (b.said && strengthAt) {
        const want = b.said.amounts[0];
        // "6 50" is 650, and "60 के" is 60K.
        const spelledApart = apart.some((n) => n.n === want) || nums.some((n) => n.n * 1000 === want) || !!runs || !!strengthsByEar(withoutName(theirs, line.name.text, src.slice(nameAt)), b.match.products)?.strengths.some((s) => fits(s, b.said!) === "yes");
        const candidates = nums.filter((n) => n.kind === "strength" || n.kind === "bare" || (n.kind === "times" && n.n > 8) || n.n === b.said!.amounts[0]);
        const unitClash = b.said.unit !== "" && candidates.some((n) => n.kind === "strength" && n.n === b.said!.amounts[0] && strengthUnit(n.unit)?.unit !== b.said!.unit);
        if ((!candidates.some((n) => n.n === want) && !spelledApart) || unitClash) {
          const n = unitClash ? candidates.find((x) => x.kind === "strength")! : (candidates.find((x) => x.n >= 5 || x.kind === "strength") ?? candidates[0]);
          const heard = src.slice(strengthAt).trim();
          const alt = n ? theirs.slice(n.start, n.kind === "strength" ? n.end : endOfNumber(theirs, n.start)) : "";
          notes.push(alt ? `strength (${heard} or ${alt})` : "strength");
          evidence.push(strengthAt);
          const show = (words: string): Choice[] => {
            const s = parseStrength(words);
            const real = s ? distinct(b.match.products.flatMap((p) => p.strengths.filter((x) => fits(x, s) === "yes"))) : [];
            return real.length ? real.slice(0, 2).map((x) => ({ label: strengthText(x), value: strengthText(x) })) : [{ label: words, detail: b.match.products.length ? "Not in our list" : undefined, value: words }];
          };
          const both = [...show(heard), ...(alt ? show(alt) : [])];
          const real = both.filter((c) => !c.detail);
          line.strength = ask(line.strength, alt ? `${heard} or ${alt}?` : `Only one listener heard ${heard}. Right?`, real.length ? [...real, ...(line.strength.choices ?? []).filter((c) => !real.some((x) => x.value === c.value))] : both);
        }
      }
      const eye = line.form.value === "eye";
      const nameThere = withoutStrength(line.name.text ? withoutName(theirs, line.name.text, src.slice(nameAt)) : theirs, b.said);
      const theySaid = (n: number) => nums.some((x) => x.n === n);
      const t2 = parseTiming(nameThere, { eye, insulin: b.match.ingredients.some((i) => i.includes("INSULIN")), amount: line.amount.value && COUNTED.has(line.amount.value.unit) ? line.amount.value.value : null });
      // The number of doses counts as agreed when only the word beside it came out wrong, as in "teen baad".
      const count = line.timing.value?.kind === "times" ? line.timing.value.perDay : line.timing.value?.kind === "every" ? line.timing.value.hours : 0;
      if (line.timing.value ? saidNow("timing") && !(!t2.value && !t2.question && count > 1 && theySaid(count)) && !runs && !(line.timing.value.kind === "asNeeded" && !t2.value) && !(sameRate(line.timing.value, t2.value ?? null) && theySaid(most(line.timing.value))) && !sameRate(line.timing.value, t2.value ?? null, true) && !(line.condition.text && !t2.value) && !(line.timing.value.kind === "asNeeded" && t2.value?.kind === "times") : !!t2.value) {
        const at = line.timing.evidence[0] ?? nameAt;
        const mine = line.timing.value;
        if (mine || t2.value) {
          notes.push(mine && t2.value ? `timing (${timingText(mine)} or ${timingText(t2.value).toLowerCase()})` : "timing");
          evidence.push(at);
          const both = [mine, t2.value].filter((x): x is Timing => !!x);
          line.timing = ask(line.timing, both.length === 2 ? `${timingText(both[0])} or ${timingText(both[1]).toLowerCase()}?` : `Only one listener heard "${timingText(both[0]).toLowerCase()}". Right?`, both.map((x) => ({ label: timingText(x), value: timingWords(x) })));
        }
      }
      const food = line.food.value;
      const theirFood = parseFood(theirs).value;
      // Only a contradiction. A missing "khane ke baad" is common in noise and would ask too often.
      if (food && theirFood && saidNow("food") && theirFood !== food && !(["before", "empty"].includes(food) && ["before", "empty"].includes(theirFood))) {
        notes.push(`food (${foodText(food).toLowerCase()} or ${foodText(theirFood).toLowerCase()})`);
        evidence.push(line.food.evidence[0] ?? nameAt);
        line.food = ask(line.food, `${foodText(food)} or ${foodText(theirFood).toLowerCase()}?`, [food, theirFood].map((f) => ({ label: foodText(f), value: foodText(f).toLowerCase() })));
      }
      const d2 = parseDuration(theirs).value;
      const d1 = line.duration.value;
      const lengthNumbers = d1 ? line.duration.evidence.flatMap((e) => numbersIn(src.slice(e)).map((n) => n.n)) : [];
      if (d1 && saidNow("duration") && !(!d2 && lengthNumbers.some(theySaid)) && durationText(d1) !== (d2 ? durationText(d2) : "")) {
        notes.push(d2 ? `length (${durationText(d1)} or ${durationText(d2)})` : "length");
        evidence.push(line.duration.evidence[0]);
        line.duration = ask(line.duration, d2 ? `${durationText(d1)} or ${durationText(d2)}?` : `Only one listener heard ${durationText(d1)}. Right?`, [d1, ...(d2 ? [d2] : [])].map((d) => ({ label: durationText(d), value: durationText(d) })));
      }
      const a1 = line.amount.value;
      const amountAt = line.amount.evidence.find((e) => e.segmentId === seg!.id);
      if (a1 && amountAt && saidNow("amount") && !line.timing.evidence.some((e) => e.start === amountAt.start) && a1.unit !== "application" && !nums.some((n) => n.n === a1.value)) {
        const a2 = parseQuantity(theirs, line.form.value).value;
        notes.push(a2 ? `amount (${amountText(a1)} or ${amountText(a2)})` : "amount");
        evidence.push(amountAt);
        line.amount = ask(line.amount, a2 ? `${amountText(a1)} or ${amountText(a2)}?` : `Only one listener heard ${amountText(a1)}. Right?`, [a1, ...(a2 ? [a2] : [])].map((a) => ({ label: amountText(a), value: amountText(a) })));
      }
      if (noCount(seg!.text.slice(start, end), false) % 2 !== noCount(theirs, false) % 2 || (saysStop(theirs) && !saysStop(seg!.text.slice(start, end)))) {
        notes.push('"no" or "stop"');
        evidence.push({ segmentId: seg!.id, start, end });
        if (line.name.state === "ok") line.name = ask(line.name, 'One listener heard "no" here. Is this an order?');
      }
    }
    if (notes.length && isOrder(line)) line.marks.push({ code: "listeners-differ", level: "amber", message: `Listeners differ on ${[...new Set(notes)][0]}${new Set(notes).size > 1 ? ", and more" : ""}.`, lineIds: [], evidence });
  }
}
const most = (t: Timing) => (t.kind === "daily" ? Math.max(t.morning, t.noon, t.evening, t.night) : NaN);
function withoutName(text: string, ...names: string[]): string {
  const t = tokens(text);
  for (const name of names)
    for (let i = 0; i < t.length; i++)
      for (let n = 1; n <= 3 && i + n <= t.length; n++) {
        const words = text.slice(t[i].start, t[i + n - 1].end);
        if (key(words) === key(name) || alike(sound(words), sound(name)) >= 0.9) return `${text.slice(0, t[i].start)} ${text.slice(t[i + n - 1].end)}`;
      }
  return text;
}

// ---------- A stop or a change heard by ear ----------

/**
 * "दवा बंद मत करना" can lose its "मत" for both listeners at once, so agreement proves nothing.
 * One short question for a stop, or a change to something the patient takes. Typed words need none.
 */
function confirmByEar(b: Built, src: Source) {
  const { line } = b;
  // One question is enough. Choosing the new strength answers this one too.
  if (b.confirmed || (line.status !== "stopped" && line.status !== "changed") || line.name.state === "check" || line.strength.state === "check") return;
  const heard = line.evidence.some((e) => ["mic", "upload"].includes(src.segments[src.at.get(e.segmentId)!].source));
  if (!heard || !line.name.text) return;
  const to = line.status === "changed" && line.previously && line.strength.text ? ` to ${line.strength.text}` : "";
  line.name = yesNo(line, `${line.status === "stopped" ? "Stop" : "Change"} ${line.name.text}${to}?`);
}

/** Yes keeps the order. No takes it back and leaves the medicine as something the patient takes. */
function answerByEar(b: Built, yes: boolean) {
  const { line } = b;
  b.confirmed = true;
  line.name = { value: line.name.value, text: line.name.text, state: "doctor", evidence: line.name.evidence };
  // "Order it, or already taking it?"
  if (line.status === "taking") {
    if (yes) line.status = "new";
    return;
  }
  if (yes) return;
  if (line.status === "changed" && line.previously) {
    line.strength = { value: line.previously, text: line.previously, state: "doctor", evidence: [] };
    b.strength = readTyped(line.previously, b.match);
    line.status = "continue";
  } else line.status = line.status === "changed" ? "continue" : "taking";
  line.previously = undefined;
}

// ---------- Said twice ----------

function saidTwice(built: Built[], proposal: Proposal, src: Source, opts: MatchOptions, tray: TrayItem[]) {
  for (const told of proposal.toldPatient) {
    const evidence = src.cite(told.quotes);
    if (!evidence.length) continue;
    const lines = built.filter((b) => isOrder(b.line));
    const m = told.medicineName ? matchMedicine(told.medicineName, opts) : null;
    const b = lines.find((x) => told.medicineName && (key(x.line.name.value ?? "") === key(told.medicineName) || (m?.status === "ok" && key(m.name) === key(x.line.name.value ?? "")) || alike(sound(x.line.name.text), sound(told.medicineName)) >= 0.88)) ?? (lines.length === 1 && (!told.medicineName.trim() || find(plain(told.medicineName), `${FORM_WORDS}|dawa|dawai|medicine|antibiotic|painkiller|yeh|woh|isko|iski|this|that|it|दवा|दवाई|यह|marundhu|மருந்து`)) ? lines[0] : undefined);
    if (!b) {
      // Told to the patient about a medicine that is on no line, so an order may be missing.
      if (told.medicineName.trim() && (told.timing || told.duration) && !built.some((x) => x.line.name.text && alike(sound(x.line.name.text), sound(told.medicineName)) >= 0.8)) tray.push({ id: `t-${evidence[0].segmentId}-${evidence[0].start}-told`, text: evidence.map(src.slice).join(" / "), reason: "Told the patient, but not ordered on the pad", important: true, evidence });
      continue;
    }
    const { line } = b;
    b.line.evidence.push(...evidence);
    const words = (w: string | null) => {
      const at = ground(w, evidence, src);
      return at ? { text: src.slice(at), at } : null;
    };
    const tw = words(told.timing);
    const t2 = tw ? parseTiming(tw.text).value : null;
    if (t2 && line.timing.value) {
      // "Raat ko do, subah ek" is one order in two halves, and not told a second time.
      const [one, two] = [line.timing.evidence[0], tw!.at].sort((x, y) => x?.start - y?.start);
      const text = src.segments[src.at.get(two.segmentId)!].text;
      const halves = one?.segmentId === two.segmentId && sentence(text, one.start, one.end).index === sentence(text, two.start, two.end).index && line.timing.value.kind === "daily" && t2.kind === "daily" ? parseTiming(text.slice(one.start, two.end)).value : null;
      if (sameRate(line.timing.value, t2)) line.saidTwice = true;
      else if (halves) {
        line.timing = { value: halves, text: timingText(halves), state: "ok", evidence: [{ ...one, end: two.end }] };
        if (halves.kind === "daily" && new Set([halves.morning, halves.noon, halves.evening, halves.night].filter(Boolean)).size > 1) line.amount = { ...blank(), evidence: line.amount.evidence };
      }
      else {
        const t1 = line.timing.value;
        line.marks.push({ code: "said-twice-differs", level: "amber", message: `You ordered ${timingText(t1).toLowerCase()}, then told the patient ${timingText(t2).toLowerCase()}.`, lineIds: [], evidence: [...line.timing.evidence, tw!.at] });
        line.timing = { ...ask(line.timing, `${timingText(t1)} or ${timingText(t2).toLowerCase()}?`, [t1, t2].map((t) => ({ label: timingText(t), value: timingWords(t) }))), evidence: [...line.timing.evidence, tw!.at] };
        line.saidTwice = false;
      }
    } else if (t2 && !line.timing.value && !line.timing.question) line.timing = { value: t2, text: timingText(t2), state: "ok", evidence: [tw!.at] };
    const dw = words(told.duration);
    const d2 = dw ? parseDuration(dw.text).value : null;
    const d1 = line.duration.value;
    if (d2 && d1 && durationText(d1) !== durationText(d2)) {
      line.marks.push({ code: "said-twice-differs", level: "amber", message: `You ordered ${durationText(d1)}, then told the patient ${durationText(d2)}.`, lineIds: [], evidence: [...line.duration.evidence, dw!.at] });
      line.duration = ask(line.duration, `${durationText(d1)} or ${durationText(d2)}?`, [d1, d2].map((d) => ({ label: durationText(d), value: durationText(d) })));
    } else if (d2 && !d1) line.duration = { value: d2, text: durationText(d2), state: "ok", evidence: [dw!.at] };
  }
}

/** The numbers a line shows, in the words `numbersIn` uses. */
function numbersOn(l: MedicineLine): string[] {
  const t = l.timing.value;
  const [d, a] = [l.duration.value, l.amount.value];
  return [
    ...numbersIn(l.strength.text).map((n) => `strength ${n.n}`), ...(l.previously ? numbersIn(l.previously).map((n) => `strength ${n.n}`) : []),
    ...(a ? [`amount ${a.value}`] : []), ...(d && "days" in d ? [`days ${d.days}`] : []),
    ...(t?.kind === "times" ? [`times ${t.perDay}`] : t?.kind === "daily" ? [`times ${[t.morning, t.noon, t.evening, t.night].filter(Boolean).length}`, ...[t.morning, t.noon, t.evening, t.night].filter(Boolean).map((n) => `amount ${n}`)] : t?.kind === "spaced" ? [`times ${t.times}`, `days ${t.times}`] : t?.kind === "asNeeded" && t.maxPerDay ? [`times ${t.maxPerDay}`] : []),
  ];
}

// ---------- The patient ----------

/** "Mummy ko Augmentin se rash hua tha" and then "Mummy ke liye Mox": Mummy is the patient, whoever is speaking. */
function aboutThePatient(proposal: Proposal, src: Source): Proposal {
  const sentencesOf = (quotes: Quote[]) => src.cite(quotes).map((e) => { const text = src.segments[src.at.get(e.segmentId)!].text; const s = sentence(text, e.start, e.end); return text.slice(s.start, s.end); });
  const forWhom = new Set(proposal.medicines.filter((m) => m.about !== "other" && m.action !== "taking").flatMap((m) => sentencesOf(m.quotes)).flatMap(kinIn));
  if (!forWhom.size) return proposal;
  const mine = (f: ProposedFact): ProposedFact => (f.about !== "patient" && src.cite(f.quotes).map(src.slice).flatMap(kinIn).some((k) => forWhom.has(k)) ? { ...f, about: "patient", saidBy: "relative" } : f);
  return { ...proposal, complaints: proposal.complaints.map(mine), history: proposal.history.map(mine), allergies: proposal.allergies.map(mine) };
}

const NEXT_IN =
  "(?<=^ )(?:(?:ok|okay|haan|ji|sari|yes|hello|hi) )?(?:next(?: please)?(?= $)|next patient|agle ko (?:bhejo|bhejiye|bulao)|agla (?:patient|mareez|number)|token number|(?:namaste|namaskar|namaskaram|vanakkam|good morning|good afternoon|good evening|नमस्ते|नमस्कार|வணக்கம்)(?= [^ ])(?! (?:theek|bye|take care|ji $|dhanyavaad|dhanyawad|thank|thanks|nandri|phir|fir|ok|okay|अच्छा|धन्यवाद|நன்றி))|(?:aaiye|aao|come in|आइए|vaanga|வாங்க) (?:[^ ]+ ){0,2}?(?:baithiye|baitho|bataiye|sit|बैठिए|बताइए|ukkarunga|உட்காருங்க|enna)|(?:please )?(?:have a|take a) seat|अगला (?:मरीज|पेशेंट|नंबर)|अगले को (?:भेजो|भेजिए|बुलाओ)|(?:doctor |डॉक्टर )?(?:inko|isko|unko|inhe|इनको|इसको|उनको|इन्हें) (?:bhi|भी) (?:zara |ज़रा |जरा )?(?:dekh|check|देख)|(?:[^ ]+ ){0,6}?(?:look at|see|check) (?:my|her|his) (?:husband|wife|son|daughter|brother|sister|father|mother|friend) (?:too|also)|(?:ivarai|ivangalai|இவரை|இவங்களை|இவரையும்|இவங்களையும்) (?:[^ ]+ ){0,2}?(?:paarunga|பாருங்க)|टोकन नंबर|அடுத்த (?:பேஷண்ட்|ஆள்)|அடுத்தவங்க)";
/** A second name, age and sex in one visit is a second patient. */
const PERSON = "him|her|father|mother|husband|wife|son|daughter|brother|sister|baby|papa|mummy|maa|pati|patni|bete|beti|bachche|पापा|मम्मी|बेटे|बेटी|पति|पत्नी|appa|amma|appavukku|ammavukku|அப்பாவுக்கு|அம்மாவுக்கு";
function secondPatient(segments: Segment[], list: MedicineList, medicines: ProposedMedicine[]): Evidence | undefined {
  const all = segments.filter((s) => s.source !== "photo").flatMap((s) => headersIn(s.text).filter((h) => h.name && h.ageYears && !list.exact(h.name).length).map((h) => ({ ...h, segmentId: s.id })));
  const next = all.find((h) => key(h.name!) !== key(all[0].name!));
  if (next) return { segmentId: next.segmentId, start: next.start, end: next.end };
  // "Father Telma 40 daily. Daughter Cetzine 5 ml at night": an order each for two people, and no name to tell them apart.
  let one = "";
  for (const seg of segments) {
    if (seg.source === "photo") continue;
    let from = 0;
    for (const x of seg.text.split(/(?<=[.?!।\n])(?=\s)|\n/)) {
      const start = seg.text.indexOf(x, from);
      from = start + x.length;
      const words = plain(x);
      const who = find(words, `(?<=^ )(?:and |aur |now |for |the )*(${PERSON})(?= (?:ko|ke liye|ku|kku|को|के लिए|[^ ]+) )`)?.[1];
      if (!who || /[?？]\s*$/.test(x) || tellsOfTaking(words) || find(words, `${ALLERGY_WORDS}|has|have|is|was|had|came|come|said|says|hai|ka|ki|bhi|aap|kaise`) || !mentionsIn(x, list).some((m) => m.sure) || !(parseTiming(x).value || parseDuration(x).value)) continue;
      // The reader has kept that person's medicine off the page already.
      const theirs = medicines.filter((m) => m.quotes.some((q) => q.segmentId === seg.id && x.includes(q.quote)));
      if (one && one !== who && theirs.length && theirs.every((m) => m.about === "other")) continue;
      if (one && one !== who) return { segmentId: seg.id, start: start + x.length - x.trimStart().length, end: start + x.trimEnd().length };
      one = who;
    }
  }
  // "Thank you doctor." "Namaste, please have a seat." A greeting after an order is the next person walking in.
  // "Name?" on its own is not one, because many doctors ask it last. A bare "Namaste" may be a goodbye.
  const given = medicines.filter((m) => m.action !== "taking" && m.about !== "other").flatMap((m) => m.quotes.flatMap((q) => { const k = segments.findIndex((x) => x.id === q.segmentId); const hit = k < 0 ? undefined : locate(segments[k].text, q.quote)[0]; return hit ? [{ k, end: hit.end }] : []; })).sort((a, b) => a.k - b.k || a.end - b.end)[0];
  if (given) for (const [k, seg] of segments.entries()) {
    if (seg.source === "photo" || k < given.k) continue;
    let from = 0;
    for (const x of seg.text.split(/(?<=[.?!।\n])(?=\s)|\n/)) {
      const start = seg.text.indexOf(x, from);
      from = start + x.length;
      if (k === given.k && start < given.end) continue;
      if (find(plain(x.replace(/^\s*[\p{L} .]{2,20}:\s*/u, "")), NEXT_IN)) return { segmentId: seg.id, start: start + x.length - x.trimStart().length, end: start + x.trimEnd().length };
    }
  }
  return undefined;
}

/** "Cefixime se dast lag gaye the." "Woh allergy nahi hoti." */
function notAnAllergy(facts: Record<FactSection, FactLine[]>, src: Source, tray: TrayItem[]) {
  facts.allergies = facts.allergies.filter((f) => {
    const last = f.evidence.at(-1);
    if (!last || /^no\b/i.test(f.text)) return true;
    const at = src.at.get(last.segmentId)!;
    const after = [src.segments[at].text.slice(last.end), src.segments[at + 1]?.text ?? "", src.segments[at + 2]?.text ?? ""].join(" \n ").split(/(?<=[.?!।\n])\s/).filter((x) => x.trim()).slice(0, 3);
    const no = after.find((x) => find(plain(x), "(?:allergy|allergic|reaction|एलर्जी) (?:nahi|nahin|नहीं) (?:hoti|hota|kehte|bolte|maante|होती|कहते)|(?:woh|wo|yeh|ye|that|this|it|वह|यह) (?:is |to |toh )?(?:koi |an? )?(?:allergy|एलर्जी) (?:nahi|nahin|नहीं)|(?:that|this|it) (?:is not|isn't|is n't|was not|wasn't) (?:an? )?(?:real |true )?(?:allergy|allergic)|not (?:an |a true |a real )allergy|(?:only |just )?a side effect|side effect (?:hai|hota)"));
    if (!no) return true;
    tray.push({ id: `t-${last.segmentId}-${last.start}-not-allergy`, text: `${src.slice(last).trim()} / ${no.trim()}`, reason: "Called not an allergy, so not on the page", important: true, evidence: f.evidence });
    return false;
  });
}

/** A patient's allergies come with them to every visit. Losing one between two visits is the worst thing a repeat can do. */
function lastAllergies(previous: NonNullable<PadInput["previous"]>, now: FactLine[]): FactLine[] {
  const denied = now.some((f) => allergyIn(f.text) === null);
  return (previous.pad.allergies ?? [])
    .filter((f) => f.text.trim() && allergyIn(f.text) !== null && !now.some((x) => allergyIn(x.text) !== null && saysAllOf(x.text, f.text)))
    .map((f) => ({ id: `a-last-${key(f.text)}`, text: f.text, state: denied ? "check" : "ok", note: denied ? "On the last slip. Is it still true?" : `From ${reviewText(previous.date)}`, evidence: [] }));
}
/** Every word of the old line is in today's. "Penicillin" said again must not wipe out the aspirin of "Penicillin and aspirin". */
const saysAllOf = (today: string, old: string) => { const words = (x: string) => plain(x).split(" ").filter((w) => /[\p{L}\p{N}]/u.test(w) && !find(` ${w} `, "and|aur|allergy|allergic|to|se|hai|the|a")); const now = new Set(words(today)); return words(old).every((w) => now.has(w)); };

/** Name, sex, age and weight as they were said. The doctor's own entry always wins over these. */
function whoIs(proposal: Proposal, segments: Segment[], src: Source, list: MedicineList, split: Evidence | undefined, whose?: Page): Pad["who"] {
  const p = proposal.patient;
  // The next patient's name must not go on this one's slip.
  const quotes = src.cite(p.quotes).filter((e) => !split || src.order(e) < src.order(split));
  const mine = segments.filter((s) => s.source !== "photo").filter((s) => !split || src.order({ segmentId: s.id, start: 0, end: 0 }) < src.order(split));
  const inside = (id: string, start: number) => !split || src.order({ segmentId: id, start, end: start }) < src.order(split);
  const heads = mine.flatMap((s) => headersIn(s.text).filter((h) => inside(s.id, h.start) && !(h.name && list.exact(h.name).length)).map((h) => ({ ...h, at: [{ segmentId: s.id, start: h.start, end: h.end }] })));
  const measures = mine.flatMap((s) => measuresIn(s.text).filter((m) => inside(s.id, m.start)).map((m) => ({ ...m, at: [{ segmentId: s.id, start: m.start, end: m.end }] })));
  const field = <T,>(value: T, text: string, evidence: Evidence[]): Field<T> => ({ value, text, state: "ok", evidence });
  const who: NonNullable<Pad["who"]> = {};
  const name = p.name?.trim() && quotes.some((e) => locate(src.slice(e), p.name!).length) ? field(p.name.trim(), p.name.trim(), quotes) : undefined;
  const head = heads.find((h) => h.name);
  if (name) who.name = name;
  else if (head) who.name = field(head.name!, head.name!, head.at);
  const sexed = heads.find((h) => h.sex);
  const sexText = { F: "Female", M: "Male", other: "Other" } as const;
  if (p.sex && quotes.length) who.sex = field(p.sex, sexText[p.sex], quotes);
  else if (sexed) who.sex = field(sexed.sex!, sexText[sexed.sex!], sexed.at);
  const { age, kg } = heardOf(proposal, src);
  const ages = measures.filter((m) => m.what === "Age");
  const headed = heads.find((h) => h.ageYears);
  // The words give "8 months", where the reader only has 0.67.
  const stated = ages.find((m) => age === null || Math.abs(m.n - age) < 0.09);
  if (stated) who.ageYears = field(stated.n, stated.text, stated.at);
  else if (age !== null) who.ageYears = field(age, age < 2 ? `${Math.round(age * 12)} months` : `${age} y`, quotes);
  else if (headed) who.ageYears = field(headed.ageYears!, `${headed.ageYears} y`, headed.at);
  // Nobody of 70 weighs 2 kg, whatever the words around it.
  const years = who.ageYears?.value ?? null;
  const fits = (n: number) => years === null || n >= (years >= 16 ? 25 : years >= 8 ? 12 : years >= 3 ? 7 : years >= 0.5 ? 3 : 0.7);
  const weighed = measures.find((m) => m.what === "Weight" && fits(m.n) && (kg === null || Math.abs(m.n - kg) < 0.5));
  if (weighed) who.weightKg = field(weighed.n, weighed.text, weighed.at);
  else if (kg !== null && fits(kg)) who.weightKg = field(kg, `${kg} kg`, quotes);
  // "For Riya, 20 kg, paracetamol": the order itself says whose page this is.
  const page = whose?.page;
  if (whose?.kinAge) who.ageYears ??= field(whose.kinAge.n, `${whose.kinAge.n} y`, [whose.kinAge.at]);
  if (page?.name && !page.weak && (!who.name || locate(who.name.text, page.name.split(" ")[0]).length)) {
    // "பிரியாவுக்கு" holds the name, with an ending no quote would have.
    const at = mine.flatMap((s) => { const k = s.text.indexOf(page.name!); return k < 0 ? [] : [{ segmentId: s.id, start: k, end: k + page.name!.length }]; })[0];
    if (at) {
      who.name ??= field(page.name, page.name, [at]);
      if (page.age) who.ageYears ??= field(page.age, `${page.age} y`, [at]);
      if (page.kg) who.weightKg ??= field(page.kg, `${page.kg} kg`, [at]);
      if (page.sex) who.sex ??= field(page.sex, sexText[page.sex], [at]);
    }
  }
  return Object.keys(who).length ? who : undefined;
}
/**
 * The words say the patient is a child: "bachche ko 5 ml do", "bachche ko dast hain", "for the baby".
 * "Bachche kaise hain" is small talk, and a pregnant woman's "baby ki movement" is not a patient to weigh.
 */
function patientIsChild(proposal: Proposal, src: Source): boolean {
  const mine = [...proposal.medicines.filter((m) => m.about !== "other" && m.action !== "taking"), ...[...proposal.complaints, ...proposal.history, ...proposal.findings, ...proposal.allergies].filter((f) => f.about === "patient")];
  return mine.some((x) => src.cite(x.quotes).some((e) => {
    const text = src.segments[src.at.get(e.segmentId)!].text;
    const s = sentence(text, e.start, e.end);
    const words = plain(text.slice(s.start, s.end));
    if (find(words, "(?:baby|bachche|bachcha|bachchi|child|बच्चे|बेबी|kuzhandhai|குழந்தை) (?:ki|ka|ke|is|'s|s|की|का|oda|யோட)? ?(?:movement|movements|moving|kick|kicks|kicking|hil|hilna|heartbeat|heart beat|position|growth|dhadkan|मूवमेंट|हिल|धड़कन|asaivu|அசைவு)")) return false;
    // "Meri beti ka exam hai" is about the child's exam. "Beti ko bukhar hai" is about the child.
    return !!find(words, "(?<=^ )(?:baby|master) (?:[^ ]+ )(?:has|is|was|had|got|ko|ke|ku|kku)") || !!find(words, `(?:${CHILD_WORD}|beta|beti|bete|son|daughter|बेटे|बेटी) (?:ko|ke liye|has|is having|had|got|को|के लिए|ku|kku|க்கு)|(?:for|give|gave) (?:the |my |your |this )?(?:${CHILD_WORD}|son|daughter)|(?:${CHILD_WORD})(?:kku|க்கு|ukku)|\\d+ (?:year|month|week|saal|mahine|साल|महीने) (?:old|ka|ki|का|की)? ?(?:${CHILD_WORD})`);
  }));
}
const CHILD_WORD = "bachcha|bachche|bachchi|baccha|bacche|bacchi|baby|child|toddler|infant|kid|बच्चा|बच्चे|बच्ची|kuzhandhai|kulandhai|kuzhandai|குழந்தை|குழந்தைக்கு";

/** The reader's age and weight, when the quoted words hold the number. */
function heardOf(proposal: Proposal, src: Source): { age: number | null; kg: number | null } {
  const nums = numbersIn(src.cite(proposal.patient.quotes).map(src.slice).join(" . ")).map((n) => n.n);
  const backed = (n: number | null) => (n !== null && (nums.includes(n) || nums.some((x) => Math.abs(x / 12 - n) < 0.09 || Math.abs(x / 52 - n) < 0.02 || Math.abs(x / 2.2046 - n) < 0.5)) ? n : null);
  const age = backed(proposal.patient.ageYears);
  const heavy = backed(proposal.patient.weightKg);
  // The reader once gave a birth weight, a lifting limit and "two kilos in two days" as the patient's weight today.
  const when = heavy === null ? null : src.segments.map((s) => whenWeighed(s.text, heavy)).reduce((a, b) => (a === "now" || b === "now" ? "now" : a === "last" || b === "last" ? "last" : (a ?? b)), null);
  return { age, kg: when === "no" ? null : heavy };
}

function readPerson(proposal: Proposal, src: Source, patient: PadInput["patient"], segments: Segment[], visit: Mark[], who: Pad["who"]): Person {
  const evidence = src.cite(proposal.patient.quotes);
  const words = evidence.map(src.slice).join(" . ");
  const [age, kg] = [who?.ageYears?.value ?? null, who?.weightKg?.value ?? null];
  if (age !== null && patient.ageYears !== null && Math.abs(age - patient.ageYears) >= 1) visit.push({ code: "unclear", level: "amber", message: `Age heard as ${age}, recorded as ${patient.ageYears}.`, lineIds: [], evidence: who!.ageYears!.evidence });
  // "Pichhli baar satrah kilo tha, abhi pata nahi": a dose by weight needs today's.
  const taken = kg === null ? [] : src.segments.map((s) => whenWeighed(s.text, kg));
  const old = kg !== null && patient.weightKg === null && taken.includes("last") && !taken.includes("now");
  if (old) visit.push({ code: "unclear", level: "amber", message: `${kg} kg is from last time. Right for today?`, lineIds: [], evidence: who!.weightKg!.evidence });
  if (kg !== null && patient.weightKg !== null && Math.abs(kg - patient.weightKg) >= 1) visit.push({ code: "unclear", level: "amber", message: `Weight heard as ${kg} kg, recorded as ${patient.weightKg} kg.`, lineIds: [], evidence: who!.weightKg!.evidence });
  return {
    ageYears: patient.ageYears ?? age,
    weightKg: patient.weightKg ?? (old ? null : kg),
    // The reader can miss it, and only the label's warning depends on this.
    pregnant: (proposal.patient.pregnant === true && evidence.length > 0 && !find(plain(words), NEGATION)) || (proposal.patient.pregnant === null && patient.sex !== "M" && segments.some((s) => s.source !== "photo" && saysPregnant(s.text))),
    // "Baby ke liye" in a pregnant woman's visit is about the baby she carries.
    childWords: patientIsChild(proposal, src) && !segments.some((s) => s.source !== "photo" && saysPregnant(s.text)),
  };
}

// ---------- Edits ----------

const DATE_WORDS =
  "after|in|on|by|the|a|an|and|aur|of|or|come|back|again|review|rv|r|w|v|f|u|follow|up|visit|see|me|next|this|coming|day|days|din|week|weeks|hafte|hafta|month|months|mahine|mahina|year|years|saal|hours?|hrs?|ghante|baad|ke|ko|later|tomorrow|kal|parso|aana|aaiye|dikhana|to|for|d|wk|wks|mth|mths|x|" +
  "दिन|हफ्ते|हफ्ता|महीने|महीना|बाद|के|को|कल|परसों|आना|आइए|दिखाना|नाळ|நாள்|வாரம்|மாதம்|மாசம்|கழித்து|கழிச்சு|வாங்க|naal|vaaram|maasam|kazhichu|vaanga";
/** True when something typed for the next visit is no part of its date. */
const saysMoreThanADate = (text: string) => tokens(text).some((t) => t.n === undefined && /\p{L}/u.test(t.c) && !find(` ${t.c} `, `${DATE_WORDS}|${WEEKDAYS}|january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec|st|nd|rd|th`));

const GAP_TO_MEAL = /(?:\d+|half|an?|one|two|aadh[ae]|ek|do)\s*(?:an\s+)?(?:hours?|hrs?|min(?:ute)?s?|ghant[ae]|घंट[ाे]|मिनट)\s+(?:before|after|pehle|baad|पहले|बाद)\s+(?:the\s+|each\s+|every\s+)?\S+/giu;

type EditContext = { built: Built[]; facts: Record<FactSection, FactLine[]>; meta: Map<string, FactMeta>; tray: TrayItem[]; removed: Set<string>; opts: MatchOptions; list: MedicineList; today: string; review: Pad["review"] };

function applyEdit(e: Edit, c: EditContext): Pad["review"] {
  switch (e.kind) {
    case "remove":
      c.removed.add(e.lineId);
      break;
    case "review": {
      const r = e.text.trim() ? parseReview(e.text, c.today).value : null;
      // "If fever continues, 3 days": the "if" is part of when to come.
      const reason = r ? reviewReason(e.text) : null;
      // "3 days, sooner if breathing gets worse" says more than a date and a phrase can, so all of it stands on both halves as it was typed.
      if (r && (plannedPart(e.text) !== e.text || (!reason && saysMoreThanADate(e.text)))) return { value: null, text: e.text.trim(), state: "doctor", evidence: [] };
      if (r && reason) return { value: { ...r, reason }, text: `${reviewText(r.date)}, ${lower(reasonText(reason, "en"))}`, state: "doctor", evidence: [] };
      return { value: r, text: r ? reviewText(r.date) : e.text.trim(), state: e.text.trim() ? "doctor" : "blank", evidence: [] };
    }
    case "fact": {
      const f = c.facts[e.section].find((x) => x.id === e.lineId);
      if (f) Object.assign(f, { text: e.text.trim(), state: "doctor", note: undefined });
      else if (e.text.trim()) c.facts[e.section].push({ id: e.lineId, text: e.text.trim(), state: "doctor", evidence: [] });
      break;
    }
    case "add-fact":
      if (e.text.trim() && !c.facts[e.section].some((x) => x.id === e.id)) c.facts[e.section].push({ id: e.id, text: e.text.trim(), state: "doctor", evidence: [] });
      break;
    case "add-medicine":
      if (e.text.trim() && !c.built.some((b) => b.line.id === e.id)) c.built.push(typedMedicine(e.id, e.text, c));
      break;
    case "field": {
      const b = c.built.find((x) => x.line.id === e.lineId);
      if (b) {
        editField(b, e.field, e.text.trim(), c);
        // "Every morning" was typed over "every alternate night", which still stands in the doctor's own words. Only the doctor knows whether it should.
        if (b.line.ownWords && b.line.asSaid?.text && ["timing", "amount", "duration"].includes(e.field) && e.text.trim()) {
          b.line.ownWords = false;
          const old = b.line.asSaid.text;
          b.line.asSaid = ask(b.line.asSaid, `You changed this. Print "${old}" as well?`, [{ label: "Leave them out", value: "" }, { label: "Print them as said", value: old }]);
        }
        keepRest(b, e.field, e.text.trim());
      }
      else c.tray.push({ id: `t-edit-${e.lineId}-${String(e.field)}`, text: `${String(e.field)}: ${e.text}`, reason: "You edited this line, but it is no longer heard", important: true, evidence: [] });
      break;
    }
    case "keep":
    case "dismiss-tray":
      break;
  }
  return c.review;
}

function readTyped(text: string, match: Match): Strength | null {
  const said = parseStrength(text);
  if (!said) return null;
  const all = match.products.flatMap((p) => p.strengths);
  return all.find((s) => strengthText(s) === text.trim()) ?? all.find((s) => fits(s, said) === "yes") ?? (match.ingredients.length <= 1 ? asSaid(said) : null);
}

function editField(b: Built, field: keyof MedicineLine, text: string, c: EditContext) {
  const { line } = b;
  // The words the doctor changed stay used. Read again as leftovers, the old "do hafte" came back beside the new "1 month".
  const was = (line[field] as Field<unknown> | undefined)?.evidence ?? [];
  const done = <T>(value: T | null, shown: string): Field<T> => ({ value, text: shown, state: text ? "doctor" : "blank", evidence: was });
  const clear = (...codes: Mark["code"][]) => (line.marks = line.marks.filter((m) => !codes.includes(m.code)));
  const eye = line.form.value === "eye";
  switch (field) {
    case "name": {
      if (text === DROP) {
        line.status = line.status === "new" ? "cancelled" : "stopped";
        line.name = { value: line.name.value, text: line.name.text, state: "doctor", evidence: line.name.evidence };
        b.confirmed = true;
        break;
      }
      if (text === YES && b.away && !b.away.answered) {
        // It is for this patient after all, and whatever the name asked before is asked now.
        b.away.answered = true;
        line.name = b.away.was ?? line.name;
        break;
      }
      if (text === NOT_THEIRS) {
        c.removed.add(line.id);
        break;
      }
      if (text === YES || text === NO) {
        answerByEar(b, text === YES);
        break;
      }
      const kept = /^"(.*)"$/.exec(text)?.[1];
      const m = matchMedicine(kept ?? text, { list: c.list });
      const ok = !kept && m.ingredients.length > 0;
      b.match = ok ? { ...m, status: "ok", why: undefined } : { status: m.why === "clash" ? "ask" : "unknown", why: m.why === "clash" ? "clash" : undefined, name: kept ?? text, ingredients: [], products: [] };
      const name = kept ?? m.name;
      line.name = { ...done(name, name), ...(m.why === "clash" && !kept ? { state: "check" as const, question: m.question, choices: m.choices } : {}), evidence: line.name.evidence };
      line.generic = b.match.ingredients.join(" + ");
      clear("listeners-differ", "not-checked", "not-in-list", "two-medicines", "unclear");
      // Copied from the last slip or typed by hand, the strength has no words behind it, and it still belonged to the old name.
      const had = b.said ?? parseStrength(line.strength.text);
      if (had && b.match.products.length) {
        // Azithral has a 200 mg syrup, and that is no answer for a 200 mg tablet.
        const alike = b.match.products.filter((p) => (line.form.value ? sameForm(p.form, line.form.value) : ["tablet", "capsule"].includes(p.form.replace("~", "")) === (b.strength?.per === null || !b.strength)));
        b.strength = (alike.length ? alike : b.match.products).flatMap((p) => p.strengths).find((s) => fits(s, had) === "yes") ?? null;
        if (b.strength) {
          line.strength = { value: strengthText(b.strength), text: strengthText(b.strength), state: line.strength.state === "check" && !line.strength.text ? "ok" : line.strength.state, evidence: line.strength.evidence };
          clear("impossible-strength");
        } else {
          // Telma 40 renamed to Amlong: Amlong has no 40, and printing it would be four times the most anyone takes.
          const was = line.strength.text || strengthText(asSaid(had));
          const options = strengthChoices(b.match.products, b.form);
          line.strength = ask<string>({ value: null, text: "", state: "check", evidence: line.strength.evidence }, `${name} has no ${was}. Which strength?`, options);
          clear("impossible-strength", "dose-too-high");
        }
      }
      if (!line.form.value && b.match.products.length) {
        const forms = [...new Set(b.match.products.filter((p) => !b.strength || p.strengths.some((s) => strengthText(s) === strengthText(b.strength!))).map((p) => p.form.replace("~", "")))];
        if (forms.length === 1) line.form = { value: forms[0], text: formText(forms[0]), state: "ok", evidence: line.name.evidence };
        b.form = line.form.value;
      }
      break;
    }
    case "asSaid": {
      // Words with a schedule of their own are the whole order. "30 minutes before breakfast" only adds to one, and so do words beside a time the doctor changed by hand.
      const mine = [line.timing, line.amount].some((f) => f.state === "doctor") && !line.ownWords;
      line.ownWords = !!text && !mine && !!parseTiming(text.replace(GAP_TO_MEAL, " ")).value;
      // The words behind it stay used, so they don't come back as something nobody read.
      line.asSaid = { value: text || null, text, state: "doctor", evidence: b.body };
      break;
    }
    case "strength": {
      b.strength = readTyped(text, b.match);
      const shown = b.strength ? strengthText(b.strength) : text;
      line.strength = done(shown || null, shown);
      if (line.status === "changed") {
        b.confirmed = true;
        // They picked the old dose, so nothing changed after all.
        if (line.previously === shown) Object.assign(line, { status: "continue", previously: undefined });
      }
      clear("impossible-strength", "listeners-differ");
      const said = parseStrength(text);
      const full = b.match.products.filter((p) => p.full && (!b.form || sameForm(p.form, b.form)));
      if (said && full.length && !b.match.products.some((p) => p.strengths.some((s) => fits(s, said) === "yes"))) line.marks.push({ code: "impossible-strength", level: "stop", message: `${line.name.text} doesn't come as "${text}".`, lineIds: [], evidence: [], source: "The maker's own strength list, data/medicines/sources.csv" });
      break;
    }
    case "form": {
      const f = parseForm(text) ?? (text || null);
      line.form = done(f, f ? formText(f) : "");
      b.form = f;
      break;
    }
    case "amount": {
      const a = parseQuantity(text, b.form);
      line.amount = done(a.value, a.value ? amountText(a.value) : text);
      const t = line.timing.value;
      // "6 to 8 units" and "quarter tablet" have no one number, so the old count must not stand in the pattern.
      if (!a.value && text && t?.kind === "daily") {
        const once: Timing = { kind: "daily", morning: Math.min(t.morning, 1) && 1, noon: Math.min(t.noon, 1) && 1, evening: Math.min(t.evening, 1) && 1, night: Math.min(t.night, 1) && 1 };
        line.timing = { ...line.timing, value: once, text: timingText(once) };
      }
      if (a.value && COUNTED.has(a.value.unit) && t?.kind === "daily") {
        const each = a.value.value;
        const on = (n: number) => (n > 0 ? each : 0);
        const next: Timing = { kind: "daily", morning: on(t.morning), noon: on(t.noon), evening: on(t.evening), night: on(t.night) };
        line.timing = { ...line.timing, value: next, text: timingText(next), state: line.timing.state === "ok" ? "doctor" : line.timing.state };
      }
      break;
    }
    case "timing": {
      const insulin = b.match.ingredients.some((i) => i.includes("INSULIN"));
      const before = line.timing.value;
      // "1-1-1" typed over "2-2-2" is a new count. "Morning" alone keeps the two tablets there were.
      const counted = /\d\s*[-–—+]\s*[\d½¼¾]/.test(text);
      const t = parseTiming(text, { eye, insulin, amount: !counted && line.amount.value && COUNTED.has(line.amount.value.unit) ? line.amount.value.value : null });
      line.timing = done(t.value, t.value ? timingText(t.value) : text);
      // "18 at night" is the new dose, and "at night" alone keeps the one dose there was. Two old doses can't be shared out again, so they are asked for.
      // "0-0-1" and "once daily" say when, and nobody means one unit.
      const onlyWhen = t.value && (t.value.kind !== "daily" || Math.max(t.value.morning, t.value.noon, t.value.evening, t.value.night) <= 1);
      if (insulin && t.value && onlyWhen) {
        const units = [...(before?.kind === "daily" ? [before.morning, before.noon, before.evening, before.night] : []), line.amount.value?.unit === "unit" ? line.amount.value.value : 0].filter((n) => n > 1);
        const old = [...new Set(units)];
        const next = t.value;
        const on = (n: number) => n && old[0];
        if (old.length !== 1) line.amount = ask<Amount>(blank(), "How many units?");
        else if (next.kind === "daily") {
          const value: Timing = { kind: "daily", morning: on(next.morning), noon: on(next.noon), evening: on(next.evening), night: on(next.night) };
          line.timing = { ...line.timing, value, text: timingText(value) };
          line.amount = { value: null, text: "units", state: "doctor", evidence: [] };
        } else line.amount = { value: { value: old[0], unit: "unit" }, text: amountText({ value: old[0], unit: "unit" }), state: "doctor", evidence: [] };
      } else if (insulin && t.value?.kind === "daily") line.amount = { ...line.amount, value: null, text: "units", state: "doctor" };
      else if (t.value?.kind === "daily" && line.amount.value && COUNTED.has(line.amount.value.unit)) {
        // "1/2-0-0" over "1-0-0, 1 tablet" is a new dose too, and the chemist's half once kept the old one.
        const counts = [t.value.morning, t.value.noon, t.value.evening, t.value.night].filter((n) => n > 0);
        const each: Amount = { value: counts[0], unit: line.amount.value.unit };
        line.amount = counts.every((n) => n === counts[0]) ? { ...line.amount, value: each, text: amountText(each) } : blank();
      }
      clear("said-twice-differs", "listeners-differ");
      break;
    }
    case "food": {
      const f = parseFood(text);
      line.food = done(f.value, f.value ? foodText(f.value) : text);
      const meals = f.value && f.value !== "empty" ? mealsIn(text) : [];
      const now = line.timing.value;
      if (meals.length) {
        if (now?.kind === "times") line.timing = { ...line.timing, state: "ok" };
        byMeal(line, text, []);
        // "With dinner" beside a morning dose: one of the two is old, and only the doctor knows which.
        if (now?.kind === "daily" && meals.some((m) => !now[m.slot] && !(m.slot === "night" && now.evening))) {
          const each = Math.max(now.morning, now.noon, now.evening, now.night);
          const then: Timing = { kind: "daily", morning: 0, noon: 0, evening: 0, night: 0, ...Object.fromEntries(meals.map((m) => [m.slot, each])) };
          line.timing = ask(line.timing, `${timingText(then)} or ${timingText(now)}?`, [then, now].map((v) => ({ label: timingText(v), value: timingWords(v) })));
        } else if (line.timing.value) line.timing.state = "doctor";
      }
      break;
    }
    case "duration": {
      const d = parseDuration(/^\d+$/.test(text) ? `${text} days` : text);
      line.duration = done(d.value, d.value ? durationText(d.value) : text);
      clear("said-twice-differs");
      break;
    }
    case "side": {
      const s = parseSide(text, eye);
      line.side = done(s, s ? (eye ? (s === "both" ? "BOTH EYES" : `${s.toUpperCase()} EYE`) : s.toUpperCase()) : text);
      break;
    }
    case "condition":
    case "route":
      line[field] = done(text || null, text);
      break;
    case "status": {
      const s = (["new", "continue", "changed", "stopped", "taking", "cancelled"] as const).find((x) => x === text);
      if (s) line.status = s;
      break;
    }
    default:
      break;
  }
}

/** "Once daily only if fever above 101", typed as when to take it, is more than once a day. What the field can't hold stands beside it, as it was typed. */
function keepRest(b: Built, field: keyof MedicineLine, text: string): void {
  const { line } = b;
  if (!["amount", "timing", "food", "duration", "side"].includes(field) || !(line[field] as Field<unknown> | undefined)?.value) return;
  // "18 morning, 8 night" for an insulin is all dose and time.
  if (field === "timing" && line.amount.text === "units" && !unknownTimingWords(text).length && !find(plain(text), "then|phir|फिर|only|if|max|not")) return;
  delete b.verbatim?.[field as "timing"];
  const more = !!find(plain(text), "then|phir|फिर|followed by") || nowhere({ ...b, line: { ...line, asSaid: undefined } }, [{ text, at: null }], "").length > 0;
  if (!more || line.asSaid?.text.includes(text)) return;
  // The value read from it still goes through the rules, and then the words take its place on both halves.
  if (field === "timing" || field === "duration" || field === "food") return void ((b.verbatim ??= {})[field] = text);
  const words = [line.asSaid?.text, text].filter(Boolean).join(". ");
  line.asSaid = { value: words, text: words, state: "doctor", evidence: [] };
}

/**
 * "dolo 650 tds 3d after food", typed as one line and read the way a spoken order is.
 * Only what is typed is filled in, and whatever no field can hold prints as it was typed.
 */
function typedMedicine(id: string, text: string, c: EditContext): Built {
  const segment: Segment = { id: "typed", source: "text", startMs: 0, endMs: 0, text, heard: [] };
  const src = makeSource([segment]);
  const t = tokens(text);
  const [known, ...others] = mentionsIn(text, c.list);
  // "Syp Ascoril" has the form before the name, and "New Syrup" has it in the name.
  const lead = t[0] && find(` ${t[0].c} `, FORM_WORDS) ? t[0].end : 0;
  const firstNumber = t.find((x) => x.n !== undefined && x.start > 0)?.start ?? text.length;
  // "Mixtard 30/70 20-0-10": the mixture belongs to the name, and no part of it is a dose.
  const ratio = known?.ingredients.some((i) => i.includes("INSULIN")) ? /\s*\b\d{2}\s*\/\s*\d{2}\b/.exec(text.slice(known.start, known.end + 8)) : null;
  const name = known ? text.slice(known.start, ratio ? known.start + ratio.index + ratio[0].length : known.end) : text.slice(lead < firstNumber ? lead : 0, firstNumber).trim() || text;
  // "Stop Glycomet 500 twice daily" once printed as an order to take it.
  const planned = !!parseTiming(text.slice(known?.end ?? 0)).value;
  const stop = !saysKeepGoing(text) && (saysStop(text.slice(0, known?.start ?? 0)) || (!!known && !planned && saysStop(text.slice(known.end))));
  const insulin = !!known?.ingredients.some((i) => i.includes("INSULIN"));
  const from = ratio ? known!.start + ratio.index + ratio[0].length : (known?.end ?? text.indexOf(name) + name.length);
  const eye = !!find(plain(text), "eyes?|aankh|आंख|கண்");
  const drops = /(?<!\p{L})(?:drops?|syp|syrup|susp\p{L}*|liquid)(?!\p{L})/iu.test(text) ? "syrup" : null;
  const said = (of: Partial<ProposedMedicine>): ProposedMedicine => ({ quotes: [{ segmentId: "typed", quote: text }], action: stop ? "stop" : "start", name, strength: null, form: null, amount: null, timing: null, food: null, duration: null, condition: null, route: null, side: null, previously: null, ...of });
  const whole: Evidence = { segmentId: "typed", start: 0, end: text.length };
  const build = (p: ProposedMedicine) => buildMedicine(p, [whole], src, { ...c.opts, previous: undefined }, c.list)!;
  // The strength is settled first, so "250 5 ml TDS" is 250 mg and 5 ml.
  const after = insulin ? text.slice(from) : withoutStrength(text.slice(from), build(said({})).said);
  const cut = (at: { start: number; end: number } | null) => (at ? after.slice(at.start, at.end) : null);
  // "1 respule with 2 ml normal saline": the 2 ml is what it is mixed with, and no field can hold that.
  const mixed = /(?<!\p{L})dilut\p{L}*|(?<!\p{L})(?:with|in|mixed|mix|\+|&)\s[^,.;]*?\d+(?:\.\d+)?\s*ml|\d+(?:\.\d+)?\s*ml\s+(?:of\s+)?(?:normal\s+saline|n\.?s\b|saline|water|distilled|milk|paani|doodh)/iu.test(after);
  const p = stop ? said({}) : said({
    form: t.find((x) => find(` ${x.c} `, FORM_WORDS))?.c ?? null,
    // "5 ml" beside a syrup is how much to take, though it looks like a strength.
    amount: mixed ? null : /(?<=\s)(?<!(?:\/|per)\s*)\d+(?:\.\d+)?\s*ml(?!\p{L})/iu.exec(text.slice(from))?.[0].trim() ?? cut(pin(after, (x) => parseQuantity(x, drops).value, (a, b) => a.value === b.value && a.unit === b.unit)),
    timing: cut(pin(after, (x) => parseTiming(x, { eye, insulin }).value, (a, b) => sameRate(a, b, true))),
    food: cut(pin(after, (x) => parseFood(x).value, (a, b) => foodText(a) === foodText(b))),
    duration: cut(pin(after, (x) => parseDuration(x).value, (a, b) => durationText(a) === durationText(b))),
    // "Both nausea and vomiting" is no side.
    side: cut(pin(after.replace(/(?<!\p{L})(?:if|when)(?!\p{L}).*$/iu, (x) => " ".repeat(x.length)), (x) => parseSide(x, eye), (a, b) => a === b)),
    // "Hold if SBP below 100" is when to leave it out, and never when to take it.
    condition: saysStop(after) ? null : /(?<!\p{L})(?:(?:only )?(?:if|when)|for (?=fever|pain|cough|vomiting|itching|acidity|headache)|agar|jab)(?!\p{L})[^,.;]*?(?=\s*(?:,|\.|;|$|max|not more|upto|up to))/iu.exec(after)?.[0] ?? null,
  });
  const b = build(p);
  const beside = readWhole({ lines: [b], segments: [segment], list: c.list, restated: [], used: [] });
  const another = others.some((m) => m.key !== known?.key);
  // "Do not restart Telma 40", "Half tablet Telma 40" and "If fever, Dolo 650": words ahead of the name change the order.
  // A list number or a bullet is no part of the order, and "T." is a tablet. A count such as "2 tab Dolo" is, so it is never dropped.
  const before = known ? text.slice(0, known.start).replace(/^\s*(?:\d+\s*[.)]|[-*•#]+)\s*/, "") : "";
  const ahead = !stop && !!known && !!plain(before).replace(new RegExp(`(?<= )(?:${FORM_WORDS}|start|add|take|give|continue|prescribe|rx|also|and|plus|adv|t|c|sy|tb|1)(?= )`, "giu"), "").trim();
  const sequence = !!find(plain(after), "then|phir|फिर|followed by");
  b.line.ownWords = !stop && (ahead || sequence || mixed || another || b.line.asSaid?.state === "check") && !b.line.hold;
  // It is the doctor's own hand, so nothing on it is in doubt, and the words the page could not place stand as they were typed.
  const mine = <T>(f: Field<T>): Field<T> => ({ ...f, evidence: [], ...(f.text && (f.state === "ok" || !f.question) ? { state: "doctor" as const } : {}) });
  for (const f of ["condition", "amount", "timing", "food", "duration"] as const) (b.line[f] as Field<unknown>) = { ...(b.line[f] as Field<unknown>), evidence: [] };
  const kept = ["name", "strength", "form", "route", "side", ...(b.line.ownWords ? [] : (["condition", "amount", "timing", "food", "duration"] as const))] as const;
  for (const f of kept) (b.line[f] as Field<unknown>) = mine(b.line[f] as Field<unknown>);
  const words = text.slice(from).replace(/^[\s,.:;-]+/, "");
  const typedWords = ahead ? text.trim() : after.replace(/^[\s,.:;-]+/, "").trim() || words;
  if (b.line.ownWords) b.line.asSaid = { value: typedWords, text: typedWords, state: "doctor", evidence: [] };
  else if (b.line.asSaid) {
    const had = b.line.asSaid.text;
    const all = [had, ...beside.map((x) => x.text).filter((x) => !had.includes(x))].join(", ");
    b.line.asSaid = { value: all, text: all, state: "doctor", evidence: [] };
  }
  else if (stop && /[\p{L}\p{N}]/u.test(after)) b.line.asSaid = { value: text, text, state: "doctor", evidence: [] };
  // Nothing typed by hand is a leftover, so what a spoken order would put in "Heard, not used" stays on the line.
  else if (!stop && beside.length) { const left = beside.map((x) => x.text).join(", "); b.line.asSaid = { value: left, text: left, state: "doctor", evidence: [] }; }
  Object.assign(b.line, { id, evidence: [] });
  for (const m of b.line.marks) m.evidence = [];
  b.order = Number.MAX_SAFE_INTEGER;
  b.from = "previous";
  return b;
}
