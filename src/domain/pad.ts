// buildPad: the model proposes, this file decides. Pure, with no network and no clock.

import type {
  Amount, Choice, Duration, Edit, Evidence, FactLine, FactSection, Field, Mark, MedicineLine, MedicineStatus, Pad, PadInput, ProposedMedicine, Proposal, Segment, Timing, TrayItem,
} from "./types";
import { applyRules, COUNTED, isOrder, type AllergyFact, type Person, type Working } from "./rules";
import { buildFacts, flagSides, instructionSpans, makeSource, sentence, type FactMeta, type Source } from "./facts";
import { asHeard, commonList, fits, matchMedicine, nameChoice, sameByEar, sameForm, sameSet, splitRunTogether, strengthsByEar, strengthChoices, strengthText, type MatchOptions, type Match, type MedicineList, type Product, type Strength } from "./medicines";
import { readLeftovers } from "./leftovers";
import { daysOf, findOrphans, mentionsIn, saysSameAgain } from "./orphans";
import { saysPregnant } from "./concepts";
import { ask, blank, DROP, FIELDS, NO, pin, sameRate, withoutStrength, YES, yesNo } from "./line";
import { heardOnce, mentions, noCount, saysStop, otherListeners, saysKeepGoing, theirWords } from "./compare";
import {
  amountText, durationText, foodText, FORM_WORDS, formText, NEGATION, numbersIn, parseDuration, parseFood, parseForm, parseQuantity, parseReview, parseRoute, parseSide, parseStrength, parseTiming, strengthUnit, timingText, timingWords, unitForForm, unknownTimingWords, type Food, type SaidNumber, type SaidStrength,
} from "./parse";
import { alike, find, key, locate, plain, sound, tokens } from "./text";

type BuildOptions = MatchOptions & { /** What the last slip had for this medicine. */ lastStrength?: (name: string) => string | undefined };

type Built = Working & {
  order: number;
  said: SaidStrength | null;
  action: ProposedMedicine["action"];
  /** Where the timing words were, without the name, for comparing listeners. */
  body: Evidence[];
  from?: "previous";
  /** A stop or a change heard by ear, until the doctor says yes. */
  confirmed?: boolean;
  /** Fields the proposal names, though we could not read them. An old value must never fill these in black. */
  unread: Set<string>;
  /** Fields taken from the last slip, not said today. */
  carried: Set<string>;
};

const STATUS: Record<ProposedMedicine["action"], MedicineStatus> = { start: "new", continue: "continue", change: "changed", stop: "stopped", taking: "taking", cancelled: "cancelled" };

export function buildPad(input: PadInput, list: MedicineList = commonList): Pad {
  const { proposal, segments, patient, edits, habits, today } = input;
  const previous = input.previous && input.previous.patientId === patient.id ? input.previous : null;
  const src = makeSource(segments);
  const tray: TrayItem[] = [];
  const visit: Mark[] = [];

  // ---------- What may not reach the pad ----------
  const orders = segments.flatMap(instructionSpans);
  const split = proposal.newPatientAt ? src.cite([proposal.newPatientAt])[0] : undefined;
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
  const othersFacts = sections.flatMap((s) => proposal[s]).filter((f) => f.about === "other").flatMap((f) => src.cite(f.quotes));

  // ---------- Medicines ----------
  const opts: BuildOptions = {
    previous: previous?.pad.medicines.map((m) => m.name.value ?? "").filter(Boolean), habits, list,
    lastStrength: (name) => previous?.pad.medicines.find((m) => key(m.name.value ?? "") === key(name))?.strength.text || undefined,
  };
  let built: Built[] = [];
  for (const p of proposal.medicines) {
    const evidence = src.cite(p.quotes);
    if (!evidence.length) continue;
    const drop = (reason: string, important: boolean) => tray.push({ id: `t-${evidence[0].segmentId}-${evidence[0].start}-m`, text: src.slice(evidence[0]), reason, important, evidence });
    const why = blocked(evidence);
    if (why) drop(why, true);
    else if (p.about === "other" || othersFacts.some((o) => evidence.some((e) => e.segmentId === o.segmentId && e.start < o.end && o.start < e.end && p.action === "taking"))) drop("Someone else's medicine", false);
    else if (p.about === "unclear") drop("Not clear whose medicine this is", true);
    else if (p.action === "stop" && saysKeepGoing(evidence.map(src.slice).join(" "))) drop('Heard "do not stop", so this is not a stop', true);
    else {
      const b = buildMedicine(p, evidence, src, opts, list);
      if (b) built.push(b);
    }
  }
  built = expandPrevious(settle(built), proposal, previous, src, visit, list);
  compareListeners(built, src, opts);
  saidTwice(built, proposal, src, opts, tray);

  // ---------- Steady ids and order ----------
  built.sort((a, b) => a.order - b.order || (a.line.name.text < b.line.name.text ? -1 : 1));
  const ids = new Map<string, number>();
  for (const b of built) {
    const base = `m-${key(b.line.name.value ?? b.line.name.text) || "unnamed"}${isOrder(b.line) ? "" : `-${b.line.status}`}`;
    const n = (ids.get(base) ?? 0) + 1;
    ids.set(base, n);
    b.line.id = n === 1 ? base : `${base}-${n}`;
  }

  // ---------- Review ----------
  let review = blank<{ days: number; date: string }>();
  if (proposal.review) {
    // A date on an old slip is not today's.
    const evidence = src.cite(proposal.review.quotes).filter((e) => !blocked([e]) && src.segments[src.at.get(e.segmentId)!].source !== "photo");
    if (evidence.length) {
      const words = evidence.map(src.slice).join(". ");
      const r = parseReview(words, today);
      review = r.value ? { value: r.value, text: reviewText(r.value.date), state: "ok", evidence } : { value: null, text: "", state: "check", evidence, question: r.question ?? `"${words}". Which date?` };
    }
  }

  // ---------- The doctor's edits, last ----------
  const removed = new Set<string>();
  for (const e of edits) review = applyEdit(e, { built, facts, meta, tray, removed, opts, list, today, review });
  built = built.filter((b) => !removed.has(b.line.id));
  readLeftovers({ lines: built, segments, blocked: (e) => !!blocked([e]), list, tray, known: (name) => !!previous?.pad.medicines.some((m) => key(m.name.value ?? m.name.text) === key(name)) });
  for (const b of built) confirmByEar(b, src);
  for (const s of sections) facts[s] = facts[s].filter((f) => !removed.has(f.id));
  flagSides([...facts.complaints, ...facts.history, ...facts.findings, ...facts.tests, ...facts.advice, ...facts.diagnosis]);

  // ---------- Rules ----------
  const person = readPerson(proposal, src, patient, segments, visit);
  const allergies: AllergyFact[] = facts.allergies.map((fact) => ({
    fact,
    words: [fact.text, ...(fact.state === "doctor" ? [] : fact.evidence.map(src.slice))].join(" . "),
    denied: fact.state === "doctor" ? /\b(no|nil|none|nkda|denies)\b/i.test(fact.text) : (meta.get(fact.id)?.denied ?? false),
  }));
  visit.push(...applyRules(built, allergies, person));
  const medicines = built.map((b) => b.line);

  // ---------- Nothing disappears silently ----------
  const accountedFor = [...built.map((b) => b.line)];
  // A part copied from the last slip points at "same medicines", which says nothing of its own except how long.
  const parts = (b: Built, fields: readonly (typeof FIELDS)[number][]) => fields.filter((f) => !b.carried.has(f) && (b.from !== "previous" || f === "duration")).flatMap((f) => b.line[f].evidence);
  const other = [...src.cite(proposal.patient.quotes), ...proposal.toldPatient.flatMap((t) => src.cite(t.quotes)), ...review.evidence, ...(split ? [split] : [])];
  const trayWords = tray.map((t) => t.text).join(" \n ");
  const factWords = Object.values(facts).flat().flatMap((f) => [f.text, ...f.evidence.map(src.slice)]).join(" \n ");
  const mentioned = mentionsIn(trayWords, list);
  tray.push(
    ...findOrphans(segments, {
      spans: [...accountedFor.flatMap((l) => l.evidence), ...(proposal.repeatPrevious ? src.cite(proposal.repeatPrevious.quotes) : []), ...Object.values(facts).flat().flatMap((f) => f.evidence), ...tray.flatMap((t) => t.evidence), ...other],
      // A line copied from the last slip points at "same medicines", which names nothing.
      nameSpans: [...built.filter((b) => b.from !== "previous").flatMap((b) => b.line.name.evidence), ...tray.flatMap((t) => t.evidence)],
      told: Object.values(facts).flat().flatMap((f) => mentionsIn(f.text, list).flatMap((m) => f.evidence.flatMap((at) => [{ at, key: m.key }, { at, key: m.ingredients.join() }]))),
      allergies: facts.allergies.flatMap((f) => f.evidence),
      review: review.state !== "blank" || review.question !== undefined || edits.some((e) => e.kind === "review"),
      times: [...built.flatMap((b) => parts(b, ["duration", "timing"])), ...tray.flatMap((t) => t.evidence)],
      read: [...Object.values(facts).flat().flatMap((f) => f.evidence), ...tray.flatMap((t) => t.evidence), ...other],
      words: plain([factWords, trayWords, src.cite(proposal.patient.quotes).map(src.slice).join(" "), review.evidence.map(src.slice).join(" "), ...accountedFor.flatMap((l) => [l.condition.text, ...l.condition.evidence.map(src.slice)])].join(" \n ")),
      repeated: accountedFor.some((l) => l.status === "continue" || l.status === "changed") || visit.some((m) => m.message === NO_EARLIER),
      stops: accountedFor.filter((l) => l.status === "stopped" || l.status === "cancelled" || /"stop"/.test(l.name.question ?? "")).flatMap((l) => l.evidence),
      parts: built.flatMap((b) => [...(b.from === "previous" ? [] : b.line.name.evidence), ...parts(b, FIELDS), ...(b.line.steps ?? []).flatMap((x) => x.evidence)]),
      numbers: new Set([...accountedFor.flatMap(numbersOn), ...(review.value ? [`days ${review.value.days}`] : []), ...Object.values(facts).flat().flatMap((f) => [f.text, ...f.evidence.map(src.slice)]).flatMap((w) => numbersIn(w).flatMap((n) => (n.kind === "days" ? [`days ${daysOf(n)}`] : [])))]),
      names: new Set([...accountedFor.flatMap((l) => [...(l.name.choices ?? []).map((c) => key(c.label.split(",")[0])), key(l.name.value ?? ""), key(l.name.text), ...l.name.evidence.map((e) => key(src.slice(e)))]), ...mentioned.map((m) => m.key)].filter(Boolean)),
      ingredients: [...accountedFor.filter((l) => l.generic).map((l) => l.generic.split(" + ")), ...mentioned.map((m) => m.ingredients)],
    }, list),
  );
  const dismissed = new Set(edits.flatMap((e) => (e.kind === "dismiss-tray" ? [e.id] : [])));
  const shown = tray.filter((t, i) => !dismissed.has(t.id) && tray.findIndex((x) => x.id === t.id) === i).sort((a, b) => Number(b.important) - Number(a.important) || src.order(a.evidence[0]) - src.order(b.evidence[0]) || (a.id < b.id ? -1 : 1));

  // ---------- Kept with a reason ----------
  for (const m of medicines) for (const mark of m.marks) if (!mark.lineIds.length) mark.lineIds = [m.id];
  const all = [...visit, ...medicines.flatMap((m) => m.marks)];
  for (const e of edits) if (e.kind === "keep") for (const m of all) if (m.code === e.code && (m.lineIds.includes(e.lineId) || (e.lineId === "visit" && !m.lineIds.length))) m.kept = { reason: e.reason };

  return { ...facts, medicines, review, tray: shown, marks: visit, canPrint: !all.some((m) => m.level === "stop" && !m.kept) };
}

const MONTH = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const reviewText = (iso: string) => `${Number(iso.slice(8, 10))} ${MONTH[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;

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

function buildMedicine(p: ProposedMedicine, evidence: Evidence[], src: Source, opts: BuildOptions, list: MedicineList): Built | null {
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
  const strengthAt = pickStrength(p.strength, rest, src, nameAt, list);
  const said = strengthAt ? parseStrength(joinDigits(src.slice(strengthAt))) : null;
  const formAt = ground(p.form, rest, src);
  let form = formAt ? parseForm(src.slice(formAt)) : (parseForm(heardName) ?? parseForm(besideName(nameAt, src)));
  const match = nameAt ? matchMedicine(spelledName(heardName, list), { ...opts, strength: said, form }) : ({ status: "unknown", name: "", ingredients: [], products: [] } as Match);

  // "Drops" for a medicine that only comes for the eye.
  const has = (f: string) => match.products.some((x) => x.form.replace("~", "") === f);
  if (form === "drops" && !has("drops") && !has("syrup") && has("eye")) form = "eye";
  if (!form && match.products.length && match.products.every((x) => x.form === "eye")) form = "eye";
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
      : { value: match.status === "ask" && match.why !== "near" ? match.name : heardName.trim(), text: match.status === "ask" && match.why !== "near" ? match.name : heardName.trim(), state: "check", evidence: nameEvidence, question: match.question ?? "Not in our list. Is the name right?", choices: match.choices };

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
  const byEar = (order || line.status === "taking") && tail && products.length && !listed ? strengthsByEar(tail, products) : null;
  if (byEar && nameAt) {
    const first = tokens(tail).find((t) => /[\p{L}\p{N}]/u.test(t.c))!;
    const at = { segmentId: nameAt.segmentId, start: nameAt.end + first.start, end: nameAt.end + byEar.end };
    const last = opts.lastStrength?.(match.name);
    const guesses = [...byEar.strengths].sort((a, b) => Number(strengthText(b) === last && p.action !== "change") - Number(strengthText(a) === last && p.action !== "change"));
    const options = [...guesses.map(strengthText), ...(last ? [last] : []), ...strengthChoices(products, form).map((c) => c.value)].filter((v, i, all) => all.indexOf(v) === i);
    line.strength = ask<string>({ value: null, text: "", state: "check", evidence: [at] }, `${match.name} ${bareNumber(options[0])}?`, options.map((v) => ({ label: v, value: v })));
  } else if (said) {
    const heard = src.slice(strengthAt!).trim();
    const every = distinct(products.filter((x) => form === "injection" || x.form !== "injection" || products.every((y) => y.form === "injection")).flatMap((x) => x.strengths.filter((s) => fits(s, said!) === "yes")));
    // "Glycomet GP 2" is the pack marked 2, though another pack also holds 2 mg.
    const marked = said.amounts.length === 1 ? every.filter((s) => s.label && Number(s.label) === said.amounts[0]) : [];
    // "Taxim O 200" with no "syrup" or "ml" is the tablet, not 200 mg in 5 ml.
    const solid = !form && said.per === null && !find(plain(`${besideName(nameAt, src)} ${p.amount ?? ""}`), "ml|syrup|syp|spoon|chammach|चम्मच|सिरप") ? every.filter((s) => s.per === null) : [];
    const yes = marked.length ? marked : solid.length ? solid : every;
    if (yes.length === 1) {
      strength = asHeard(yes[0], said);
      line.strength = { value: strengthText(strength), text: strengthText(strength), state: "ok", evidence: ev };
    } else if (yes.length > 1) {
      line.strength = { value: null, text: heard, state: "check", evidence: ev, question: `Which ${match.name} ${heard}?`, choices: yes.map((s) => ({ label: strengthText(s), value: strengthText(s) })) };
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
        line.strength = ask(base, `Heard "${heard}". ${strengthText(s)}, ${run.times} times a day?`, options.length ? [{ label: strengthText(s), value: strengthText(s) }, ...options.filter((o) => o.value !== strengthText(s))] : undefined);
        mark(full ? "stop" : "amber", `Heard ${match.name} "${heard}". That strength isn't listed.`);
      } else if (options.length) {
        // Our list can miss a real pack, so the doctor may keep what was heard.
        line.strength = ask(base, `Heard "${heard}". Which strength?`, full ? options : [...options, { label: heard, detail: "As heard, not in our list", value: heard }]);
        mark(full ? "stop" : "amber", full ? `${match.name} doesn't come as "${heard}".` : `"${heard}" isn't in our list for ${match.name}.`);
      } else line.strength = { value: heard, text: heard, state: "ok", evidence: ev };
    } else line.strength = { value: heard, text: heard, state: "ok", evidence: ev };
    // The proposal left the strength out and the words hold more than one, so the first is not trusted.
    const inWords = [...new Set(rest.flatMap((e) => numbersIn(src.slice(e))).filter((n) => ["bare", "strength"].includes(n.kind) && products.some((x) => x.strengths.some((y) => fits(y, { amounts: [n.n], unit: "", per: null }) === "yes"))).map((n) => n.n))];
    if (!p.strength?.trim() && line.strength.state === "ok" && inWords.length > 1) line.strength = ask(line.strength, `${inWords.slice(0, 2).join(" or ")}?`, strengthChoices(products, form).filter((c) => inWords.some((n) => parseStrength(c.value)?.amounts.includes(n))));
  } else if (match.products.length && order) {
    const options = strengthChoices(products, form);
    if (options.length > 1) line.strength = { ...blank<string>(), question: "Which strength?", choices: options };
    // One strength in all, or one tablet beside a syrup nobody mentioned. Used for sums, never printed as said.
    const solid = distinct(products.filter((x) => ["tablet", "capsule"].includes(x.form.replace("~", ""))).flatMap((x) => x.strengths));
    if (options.length === 1) strength = distinct(products.flatMap((x) => x.strengths))[0] ?? null;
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
    line.form = { value: form, text: formText(form), state: clash ? "check" : "ok", evidence: formAt ? [formAt] : nameEvidence, ...(clash ? { question: `Our list has ${match.name} only as ${forms.map(formText).join(" or ")}.`, choices: forms.map((f) => ({ label: formText(f), value: f })) } : {}) };
  } else if (forms.length === 1 && forms[0]) {
    form = forms[0];
    line.form = { value: form, text: formText(form), state: "ok", evidence: nameEvidence };
  }

  // ---------- Amount, then timing, because "ek subah" is both ----------
  const isInsulin = match.ingredients.some((i) => i.includes("INSULIN"));
  const amountAt = ground(p.amount, rest, src);
  const amountWords = amountAt ? src.slice(amountAt) : "";
  const quantity = amountAt ? parseQuantity(amountWords, form) : parseQuantity("");
  // Nose drops are counted in drops, and a nose spray in puffs.
  if (form === "nasal" && quantity.value?.unit === "puff" && !find(plain(amountWords), "puff|puffs|spray|sprays") && find(plain(whole), "drop|drops|boond|बूंद|ड्रॉप्स|சொட்டு")) quantity.value = { ...quantity.value, unit: "drop" };
  const timingAt = ground(p.timing, rest, src);
  const timingWhole = timingAt ? src.slice(timingAt) : "";
  const strengthInside = !!timingAt && !!strengthAt && strengthAt.segmentId === timingAt.segmentId && strengthAt.start >= timingAt.start && strengthAt.end <= timingAt.end;
  const timingSlice = strengthInside ? withoutStrength(timingWhole, said) : timingWhole;
  const amountNumber = quantity.value && COUNTED.has(quantity.value.unit) ? quantity.value.value : null;
  const t = parseTiming(timingSlice, { eye, amount: amountNumber, insulin: isInsulin });
  const odInName = !!nameAt && /\bod$/i.test(heardName.trim()) && !!p.timing && /\bod\b/i.test(p.timing) && !timingAt;
  const odBeforeStrength = !!timingAt && !!strengthAt && nameAt && /^\s*od\s*$/i.test(timingSlice) && timingAt.start < strengthAt.start && timingAt.start >= nameAt.end && !eye;
  const unknown = t.value && !eye ? unknownTimingWords(p.timing && timingAt && locate(timingWhole, p.timing).length ? p.timing : "") : [];
  if (t.value && unknown.length && !odBeforeStrength) line.timing = ask({ value: t.value, text: timingText(t.value), state: "check", evidence: [timingAt!] }, `Heard "${timingSlice}". ${timingText(t.value)}?`, [{ label: timingText(t.value), value: timingWords(t.value) }]);
  else if (t.value && !odBeforeStrength) line.timing = { value: t.value, text: timingText(t.value), state: "ok", evidence: [timingAt!] };
  else if (odBeforeStrength) line.timing = ask({ ...blank<Timing>(), evidence: [timingAt!] }, `Is "OD" part of the name, or once a day?`, [{ label: "Once a day", value: "once a day" }, { label: "Part of the name", value: "" }]);
  else if (runTimes) line.timing = ask({ ...blank<Timing>(), evidence: ev }, `${runTimes === 1 ? "Once" : `${runTimes} times`} a day?`, [{ label: timingText({ kind: "times", perDay: runTimes }), value: timingWords({ kind: "times", perDay: runTimes }) }]);
  else if (t.question) line.timing = ask({ ...blank<Timing>(), evidence: timingAt ? [timingAt] : [] }, t.question, t.choices);
  else if (timingSlice) line.timing = ask({ ...blank<Timing>(), evidence: [timingAt!] }, `Heard "${timingSlice}". How often?`);
  else if (order) {
    // The model left it out, but the words are there.
    const own = ownWords(nameAt, rest, src, list);
    const missed = parseTiming(withoutStrength(own.map(src.slice).join(" "), said), { eye, insulin: isInsulin });
    if (missed.value) line.timing = ask({ value: missed.value, text: timingText(missed.value), state: "check", evidence: own }, `${timingText(missed.value)}?`, [{ label: timingText(missed.value), value: timingWords(missed.value) }]);
    else if (missed.question && !p.condition) line.timing = ask({ ...blank<Timing>(), evidence: own }, missed.question, missed.choices);
    else if (odInName) line.timing = { ...blank<Timing>(), question: `"OD" is part of the name. How often?` };
  }

  if (quantity.value) line.amount = { value: quantity.value, text: amountText(quantity.value), state: quantity.question ? "check" : "ok", evidence: [amountAt!], ...(quantity.question ? { question: quantity.question, choices: quantity.choices } : {}) };
  else if (order && amountAt && !quantity.question && /^\s*(?:0\.5|[1-4](?:\.5)?)\s*$/.test(plain(amountWords)) && !form && !isInsulin) {
    const n = Number(plain(amountWords));
    line.amount = ask<Amount>({ value: null, text: "", state: "check", evidence: [amountAt] }, `Heard "${amountWords.trim()}". ${amountText({ value: n, unit: "tablet" })}?`, (["tablet", "capsule", "sachet"] as const).map((unit) => ({ label: amountText({ value: n, unit }), value: amountText({ value: n, unit }) })));
  } else if (quantity.question) line.amount = ask({ ...blank<Amount>(), evidence: [amountAt!] }, quantity.question);
  const tv = line.timing.value;
  if (tv?.kind === "daily" && timingAt) {
    const counts = [tv.morning, tv.noon, tv.evening, tv.night].filter((n) => n > 0);
    const countsSaid = /(?<= )\d/.test(plain(timingSlice)) || /½/.test(timingSlice);
    const unit = isInsulin ? "unit" : (quantity.value?.unit ?? unitForForm(form ?? ""));
    if (isInsulin && countsSaid) line.amount = { value: counts.every((n) => n === counts[0]) ? { value: counts[0], unit: "unit" } : null, text: "units", state: "ok", evidence: [timingAt] };
    else if (!line.amount.value && !line.amount.question && countsSaid && unit && unit !== "ml" && counts.every((n) => n === counts[0])) line.amount = { value: { value: counts[0], unit }, text: amountText({ value: counts[0], unit }), state: "ok", evidence: [timingAt] };
  }
  if (isInsulin && line.amount.value && ["tablet", "capsule", "ml"].includes(line.amount.value.unit)) line.amount = ask<Amount>({ ...line.amount, value: null, text: "" }, "How many units?");
  const amt = line.amount.value;
  const wantUnit = unitForForm(form ?? "");
  if (amt && wantUnit && line.amount.state === "ok" && amt.unit !== wantUnit && !(amt.unit === "unit" && (isInsulin || form === "injection")) && !(["tablet", "capsule"].includes(amt.unit) && ["tablet", "capsule"].includes(wantUnit)) && !(amt.unit === "drop" && (wantUnit === "ml" || form === "nasal")))
    line.amount = ask(line.amount, `${amountText(amt)} of a ${formText(form!)}?`);
  if (order && !line.amount.value && !line.amount.question && form === "syrup") line.amount = { ...line.amount, question: "How many ml?" };

  // ---------- Food, duration, condition, route, side ----------
  const simple = <T>(words: string | null, read: (s: string) => { value: T | null; question?: string; choices?: Choice[] }, show: (v: T) => string): Field<T> => {
    const at = ground(words, rest, src);
    if (!at) return blank();
    const r = read(src.slice(at));
    if (r.value !== null) return { value: r.value, text: show(r.value), state: r.question ? "check" : "ok", evidence: [at], ...(r.question ? { question: r.question } : {}) };
    return ask({ ...blank<T>(), evidence: [at] }, r.question ?? `Heard "${src.slice(at)}". What does it mean?`, r.choices);
  };
  line.food = simple<Food>(p.food, parseFood, foodText);
  line.duration = simple<Duration>(p.duration, parseDuration, durationText);
  line.route = simple<string>(p.route, (s) => ({ value: parseRoute(s) }), (v) => v);
  if (line.route.value && form && ["cream", "ointment", "gel", "skin", "eye", "ear"].includes(form) && line.route.value === "By mouth") line.route = ask({ ...line.route }, `A ${formText(form)} by mouth?`);
  line.side = simple<"left" | "right" | "both">(p.side, (s) => ({ value: parseSide(s, eye) }), (v) => v.toUpperCase());
  const conditionAt = ground(p.condition, rest, src);
  if (conditionAt) {
    const words = src.slice(conditionAt).trim();
    line.condition = { value: words, text: words, state: "ok", evidence: [conditionAt] };
    const now = line.timing.value;
    if (!now && !line.timing.question) line.timing = { value: { kind: "asNeeded" }, text: timingText({ kind: "asNeeded" }), state: "ok", evidence: [conditionAt] };
    else if (now?.kind === "times") {
      const need: Timing = { kind: "asNeeded", maxPerDay: now.perDay };
      line.timing = { ...line.timing, value: need, text: timingText(need) };
    }
  }

  // OD, OS and OU in an eye order name the eye.
  if (eye) {
    const mark = rest.map((e) => ({ e, m: /\b(od|os|ou)\b/i.exec(src.slice(e)) })).find((x) => x.m);
    if (mark?.m) {
      const at = { segmentId: mark.e.segmentId, start: mark.e.start + mark.m.index, end: mark.e.start + mark.m.index + 2 };
      const value = ({ od: "right", os: "left", ou: "both" } as const)[mark.m[1].toLowerCase() as "od" | "os" | "ou"];
      const choices: Choice[] = [{ label: "Right eye", value: "right eye" }, { label: "Left eye", value: "left eye" }, { label: "Both eyes", value: "both eyes" }];
      if (line.timing.value) line.side = { value, text: value === "both" ? "BOTH EYES" : `${value.toUpperCase()} EYE`, state: "check", evidence: [at], question: `"${mark.m[1].toUpperCase()}" read as ${value === "both" ? "both eyes" : `${value} eye`}. Right?`, choices };
      else line.side = ask({ ...blank<"left" | "right" | "both">(), evidence: [at] }, "Which eye?", choices);
    } else if (line.side.value) line.side.text = line.side.value === "both" ? "BOTH EYES" : `${line.side.value.toUpperCase()} EYE`;
  }

  // ---------- Taper, change, doubt ----------
  if (p.steps?.length) {
    const steps = p.steps.flatMap((s) => {
      const at = src.cite([s.quote]);
      if (!at.length) return [];
      const words = src.slice(at[0]);
      const inside = (w: string | null) => (w && ground(w, at, src) ? src.slice(ground(w, at, src)!) : "");
      const said2 = parseStrength(inside(s.amount));
      const amount = parseQuantity(inside(s.amount), form).value;
      const timing = parseTiming(inside(s.timing), { amount: amount && COUNTED.has(amount.unit) ? amount.value : null }).value;
      const duration = parseDuration(inside(s.duration)).value;
      const isStrength = said2 && !amountText(amount ?? { value: 0, unit: "ml" }).startsWith(`${said2.amounts[0]} `) ? said2 : said2 && said2.unit ? said2 : null;
      const text = [isStrength || (said2 && said2.amounts[0] >= 2.5 && form !== "syrup") ? `${said2!.amounts[0]} ${said2!.unit || "mg"}` : amount ? amountText(amount) : "", timing ? timingText(timing) : "", duration ? durationText(duration) : ""].filter(Boolean).join(", ") || words;
      return [{ amount: isStrength || (said2 && said2.amounts[0] >= 2.5 && form !== "syrup") ? null : amount, timing, duration, text, evidence: at }];
    });
    if (steps.length) line.steps = steps;
    line.evidence.push(...steps.flatMap((s) => s.evidence));
  }
  if (p.previously) {
    const at = ground(p.previously, [...evidence, ...cancel], src);
    const was = at ? parseStrength(src.slice(at)) : null;
    if (was) line.previously = strengthText(distinct(products.flatMap((x) => x.strengths.filter((s) => fits(s, was) === "yes")))[0] ?? asSaid(was));
  }
  // "Roz nahi lena hai" says how often, not whether.
  const refusal = plain(whole).replace(NOT_DAILY, " ");
  if (order && find(refusal, DOUBT) && !saysKeepGoing(whole)) {
    line.marks.push({ code: "unclear", level: "amber", message: 'Heard "no" or "leave it" here. Is this an order?', lineIds: [], evidence });
    if (line.name.state === "ok") line.name = ask(line.name, "Is this an order?");
  }
  const photo = evidence.every((e) => src.segments[src.at.get(e.segmentId)!].source === "photo");
  if (photo && line.status !== "taking") line.status = "taking";
  if (photo && line.name.state === "ok") line.name = ask(line.name, `${line.name.text}, read from a photo. Right?`, [{ label: "Yes", value: line.name.text }]);
  neverBlackWhenDifferent(p, line, { strength, said, rest, src, eye, insulin: isInsulin, form, amountNumber, products });
  const unread = new Set(FIELDS.filter((f) => f in p && !!(p[f as "strength"] ?? "").trim() && !line[f].text));
  if (!isOrder(line)) quiet(line, line.status === "taking", src);
  return { line, match, strength, form, order: src.order(evidence[0]), said, action: p.action, body: rest, carried: new Set(), unread };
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

/** "80 mg" as "80", because that is how it is said. */
const bareNumber = (s: string) => s.replace(/ mg$/, "");
const distinct = (all: Strength[]) => all.filter((s, i) => all.findIndex((x) => strengthText({ ...x, label: "" }) === strengthText({ ...s, label: "" })) === i);
const asSaid = (s: SaidStrength): Strength => ({ label: "", parts: s.amounts.map((n) => (s.unit === "mcg" ? { value: n / 1000, unit: "mcg" } : { value: n, unit: s.unit === "" ? "mg" : s.unit })), per: s.per });

/** The words after the name that belong to this medicine, stopping at the next one named. */
function ownWords(nameAt: Evidence | null, rest: Evidence[], src: Source, list: MedicineList): Evidence[] {
  if (!nameAt) return rest;
  const next = mentionsIn(src.segments[src.at.get(nameAt.segmentId)!].text, list).find((m) => m.start >= nameAt.end)?.start ?? Infinity;
  return rest.flatMap((e) => {
    if (e.segmentId !== nameAt.segmentId) return [e];
    const cut = { ...e, start: Math.max(e.start, nameAt.end), end: Math.min(e.end, next) };
    return cut.end > cut.start ? [cut] : [];
  });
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

  // The proposal's own words come first, in every quote, so a correction said later is never missed.
  if (words)
    for (const r of read) {
      const exact = ground(words, [r.span], src);
      const parsed = exact ? parseStrength(src.slice(exact)) : null;
      if (exact && parsed && (parsed.amounts.length > 1 || parsed.per !== null || parsed.unit !== "" || [...r.usable, ...r.right].some((n) => r.span.start + n.start === exact.start))) return exact;
      const n = want && [...r.usable, ...r.right].find((x) => x.n === want.amounts[0] && (!want.unit || x.unit === "" ? !want.unit || x.kind === "strength" : (strengthUnit(x.unit)?.unit ?? "") === want.unit));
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

/** One order said twice is one line. "Keep taking" picks up what the patient said about it. */
function settle(built: Built[]): Built[] {
  const out: Built[] = [];
  for (const b of [...built].sort((x, y) => x.order - y.order)) {
    const twin = out.find((o) => sameMedicine(o, b) && (o.line.status === b.line.status || (isOrder(o.line) && isOrder(b.line))));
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
    if (refused?.no) visit.push({ code: "unclear", level: "amber", message: `Heard "${src.slice(refused.e).slice(refused.no.start, refused.no.end)}". Check the medicines copied from before.`, lineIds: [], evidence: [{ ...refused.e, start: refused.e.start + refused.no.start, end: refused.e.start + refused.no.end }] });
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
        b = { line, match: matchMedicine(nameFor(m), { list }), strength: strengthOf(m, list), form: m.form.value, order: src.order(said[0]) + i / 1000, said: null, action: "continue", body: [], from: "previous", carried: new Set(), unread: new Set() };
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
      if (sameRate(line.timing.value, t2)) line.saidTwice = true;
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

function readPerson(proposal: Proposal, src: Source, patient: PadInput["patient"], segments: Segment[], visit: Mark[]): Person {
  const evidence = src.cite(proposal.patient.quotes);
  const words = evidence.map(src.slice).join(" . ");
  const nums = numbersIn(words).map((n) => n.n);
  const backed = (n: number | null) => (n !== null && (nums.includes(n) || nums.some((x) => Math.abs(x / 12 - n) < 0.09)) ? n : null);
  const age = backed(proposal.patient.ageYears);
  const kg = backed(proposal.patient.weightKg);
  if (age !== null && patient.ageYears !== null && Math.abs(age - patient.ageYears) >= 1) visit.push({ code: "unclear", level: "amber", message: `Age heard as ${age}, recorded as ${patient.ageYears}.`, lineIds: [], evidence });
  if (kg !== null && patient.weightKg !== null && Math.abs(kg - patient.weightKg) >= 1) visit.push({ code: "unclear", level: "amber", message: `Weight heard as ${kg} kg, recorded as ${patient.weightKg} kg.`, lineIds: [], evidence });
  const all = segments.map((s) => plain(s.text)).join(" ");
  return {
    ageYears: patient.ageYears ?? age,
    weightKg: patient.weightKg ?? kg,
    // The reader can miss it, and only the label's warning depends on this.
    pregnant: (proposal.patient.pregnant === true && evidence.length > 0 && !find(plain(words), NEGATION)) || (proposal.patient.pregnant === null && patient.sex !== "M" && segments.some((s) => s.source !== "photo" && saysPregnant(s.text))),
    childWords: !!find(all, "bachcha|bachche|bachchi|baccha|bacche|bacchi|baby|child|toddler|infant|बच्चा|बच्चे|बच्ची|kuzhandhai|kulandhai|kuzhandai|குழந்தை|குழந்தைக்கு"),
  };
}

// ---------- Edits ----------

type EditContext = { built: Built[]; facts: Record<FactSection, FactLine[]>; meta: Map<string, FactMeta>; tray: TrayItem[]; removed: Set<string>; opts: MatchOptions; list: MedicineList; today: string; review: Pad["review"] };

function applyEdit(e: Edit, c: EditContext): Pad["review"] {
  switch (e.kind) {
    case "remove":
      c.removed.add(e.lineId);
      break;
    case "review": {
      const r = e.text.trim() ? parseReview(e.text, c.today).value : null;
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
      if (b) editField(b, e.field, e.text.trim(), c);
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
  const done = <T>(value: T | null, shown: string): Field<T> => ({ value, text: shown, state: text ? "doctor" : "blank", evidence: [] });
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
      if (b.said && b.match.products.length && line.strength.state !== "doctor") {
        b.strength = b.match.products.flatMap((p) => p.strengths).find((s) => fits(s, b.said!) === "yes") ?? null;
        if (b.strength) {
          line.strength = { value: strengthText(b.strength), text: strengthText(b.strength), state: line.strength.state === "check" && !line.strength.text ? "ok" : line.strength.state, evidence: line.strength.evidence };
          clear("impossible-strength");
        }
      }
      if (!line.form.value && b.match.products.length) {
        const forms = [...new Set(b.match.products.filter((p) => !b.strength || p.strengths.some((s) => strengthText(s) === strengthText(b.strength!))).map((p) => p.form.replace("~", "")))];
        if (forms.length === 1) line.form = { value: forms[0], text: formText(forms[0]), state: "ok", evidence: line.name.evidence };
        b.form = line.form.value;
      }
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
      if (a.value && COUNTED.has(a.value.unit) && t?.kind === "daily") {
        const each = a.value.value;
        const on = (n: number) => (n > 0 ? each : 0);
        const next: Timing = { kind: "daily", morning: on(t.morning), noon: on(t.noon), evening: on(t.evening), night: on(t.night) };
        line.timing = { ...line.timing, value: next, text: timingText(next) };
      }
      break;
    }
    case "timing": {
      const t = parseTiming(text, { eye, amount: line.amount.value && COUNTED.has(line.amount.value.unit) ? line.amount.value.value : null });
      line.timing = done(t.value, t.value ? timingText(t.value) : text);
      clear("said-twice-differs", "listeners-differ");
      break;
    }
    case "food": {
      const f = parseFood(text);
      line.food = done(f.value, f.value ? foodText(f.value) : text);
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

/** "dolo 650 tds 3d after food", typed as one line. Only what is typed is filled in. */
function typedMedicine(id: string, text: string, c: EditContext): Built {
  const segment: Segment = { id: "typed", source: "text", startMs: 0, endMs: 0, text, heard: [] };
  const src = makeSource([segment]);
  const t = tokens(text);
  const known = mentionsIn(text, c.list)[0];
  const lead = t.filter((x) => find(` ${x.c} `, FORM_WORDS)).map((x) => x.end)[0] ?? 0;
  const firstNumber = t.find((x) => x.n !== undefined && x.start > 0)?.start ?? text.length;
  const name = known ? text.slice(known.start, known.end) : text.slice(lead < firstNumber ? lead : 0, firstNumber).trim() || text;
  const p: ProposedMedicine = { quotes: [{ segmentId: "typed", quote: text }], action: "start", name, strength: null, form: null, amount: null, timing: null, food: null, duration: null, condition: null, route: null, side: null, previously: null };
  const whole: Evidence = { segmentId: "typed", start: 0, end: text.length };
  const b = buildMedicine(p, [whole], src, { ...c.opts, previous: undefined }, c.list)!;
  const after = withoutStrength(text.slice((known?.end ?? name.length) || 0), b.said);
  const amount = parseQuantity(after.replace(/\b\d+(\.\d+)?\s*(mg|mcg|gm?)\b/gi, " "));
  const timing = parseTiming(after, { eye: b.form === "eye", amount: amount.value && COUNTED.has(amount.value.unit) ? amount.value.value : null }).value;
  const food = parseFood(after).value;
  const duration = parseDuration(after).value;
  const mine = <T>(f: Field<T>): Field<T> => ({ ...f, evidence: [], ...(f.text && f.state === "ok" ? { state: "doctor" as const } : {}) });
  b.line.timing = timing ? { value: timing, text: timingText(timing), state: "doctor", evidence: [] } : mine(b.line.timing);
  if (amount.value) b.line.amount = { value: amount.value, text: amountText(amount.value), state: amount.question ? "check" : "doctor", evidence: [], question: amount.question, choices: amount.choices };
  if (food) b.line.food = { value: food, text: foodText(food), state: "doctor", evidence: [] };
  if (duration) b.line.duration = { value: duration, text: durationText(duration), state: "doctor", evidence: [] };
  for (const f of ["name", "strength", "form", "condition", "route", "side", "amount", "food", "duration"] as const) (b.line[f] as Field<unknown>) = mine(b.line[f] as Field<unknown>);
  Object.assign(b.line, { id, evidence: [] });
  for (const m of b.line.marks) m.evidence = [];
  b.order = Number.MAX_SAFE_INTEGER;
  b.from = "previous";
  return b;
}
