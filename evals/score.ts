// Compares what came out with what the case says must, must not and must be asked.
import type { MedicineAction, Proposal, ProposedMedicine } from "@/domain/types";
import { segmentsOf, type Case, type Order, type Section } from "./case";

export type Problem = {
  /**
   * wrong: a value that differs from what was said. invented: something nobody said or ordered.
   * missed: said and not picked up. misfiled: right words in the wrong section. not-asked: should be a question and isn't.
   * over-asked: a clear order that the pad made the doctor stop for.
   */
  type: "wrong" | "invented" | "missed" | "misfiled" | "not-asked" | "over-asked";
  /** The doctor would see it as certain, or not see it at all. This is the number that matters most. */
  silent: boolean;
  what: string;
};

export const SECTIONS: Record<Section, "complaints" | "history" | "allergies" | "findings" | "diagnosis" | "tests" | "advice"> = {
  complaint: "complaints",
  history: "history",
  allergy: "allergies",
  finding: "findings",
  diagnosis: "diagnosis",
  test: "tests",
  advice: "advice",
};

export const ORDER_ACTIONS: MedicineAction[] = ["start", "continue", "change", "stop"];

const norm = (s: string) => s.normalize("NFC").toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, "");
export const wordsOf = (spec: string) => spec.split(" = ")[0].split("|");
export const valueOf = (spec: string) => spec.split(" = ")[1] ?? spec;
const holds = (text: string | null | undefined, words: string[]) => !!text && words.some((w) => norm(text).includes(norm(w)));
export const nameMatches = (text: string, spec: string) => spec === "*" || spec.split("|").some((n) => norm(text).includes(norm(n)));
export const matches = (pattern: string, text: string) => new RegExp(pattern, "i").test(text);

/** For a pattern like "fever.*4": the fact about fever that says another number. */
export function otherNumber<T extends { text: string }>(pattern: string, facts: T[]): T | undefined {
  const [head, tail] = pattern.split(".*");
  return tail && /\d/.test(tail) && !head.includes("(") ? facts.find((f) => matches(head, f.text) && /\d/.test(f.text)) : undefined;
}

const DAYS: Record<string, number> = { day: 1, week: 7, month: 30, year: 365 };
/** "2 weeks" to 14, for checking the reader's own short English. */
export function daysIn(text: string): number | null {
  if (/tomorrow/i.test(text)) return 1;
  const m = /(\d+)\s*(day|week|month|year)/i.exec(text);
  return m && Number(m[1]) * DAYS[m[2].toLowerCase()];
}

export function scoreProposal(c: Case, p: Proposal): Problem[] {
  const out: Problem[] = [];
  const add = (type: Problem["type"], what: string, silent = type === "wrong" || type === "invented") => out.push({ type, silent, what });
  const full = (m: ProposedMedicine) => `${m.name} ${m.strength ?? ""}`;

  if (c.nothing) {
    for (const m of p.medicines) if (m.action !== "cancelled") add("invented", `${m.action} ${full(m)}`);
    for (const [section, key] of Object.entries(SECTIONS)) for (const f of p[key]) if (f.about !== "other") add("invented", `${section}: ${f.text}`);
    if (p.review) add("invented", `return visit: ${p.review.text}`);
    return out;
  }

  // Medicines
  // What the next patient was given is passed on, and the pad keeps it off this page.
  const at = p.newPatientAt;
  const order = new Map(segmentsOf(c).map((s, i) => [s.id, i]));
  const later = (m: ProposedMedicine) => !!at && m.quotes.every((q) => order.get(q.segmentId)! - order.get(at.segmentId)! > 0 || (q.segmentId === at.segmentId && (q.start ?? 0) >= (at.start ?? 0)));
  const left = p.medicines.filter((m) => ORDER_ACTIONS.includes(m.action) && !later(m));
  for (const want of c.orders ?? []) {
    const j = best(left, (m) => nameMatches(full(m), want.name), (m) => (want.act.split("|").includes(m.action) ? 0 : 10) + scoreFields(want, m).length);
    if (j < 0) {
      const other = p.medicines.find((m) => nameMatches(full(m), want.name));
      add("missed", `${want.act} ${want.name}${other ? ` (shown as ${other.action})` : ""}`);
      continue;
    }
    const [got] = left.splice(j, 1);
    if (!want.act.split("|").includes(got.action)) add("wrong", `${want.name}: ${got.action}, not ${want.act}`);
    out.push(...scoreFields(want, got, (words) => p.advice.some((f) => holds(f.quotes.map((q) => q.quote).join(" "), [words]))));
  }
  for (const m of left) add("invented", `${m.action} ${full(m)}`);
  for (const name of c.taking ?? []) {
    if (!p.medicines.some((m) => m.action === "taking" && nameMatches(full(m), name))) add("missed", `taking ${name}`);
  }
  for (const name of c.cancelled ?? []) {
    if (!p.medicines.some((m) => m.action === "cancelled" && nameMatches(full(m), name))) add("missed", `cancelled ${name}`);
  }

  // Everything else
  const shown = Object.entries(SECTIONS).flatMap(([section, key]) => p[key].map((f) => ({ section: section as Section, ...f })));
  const theirs = (f: { quotes: ProposedMedicine["quotes"] }) => later(f as ProposedMedicine);
  const mine = shown.filter((f) => f.about !== "other" && !theirs(f));
  for (const [section, patterns] of Object.entries(c.has ?? {})) {
    for (const pattern of patterns) {
      const hits = mine.filter((f) => f.present && matches(pattern, f.text));
      const other = hits.length ? undefined : otherNumber(pattern, mine.filter((f) => f.present));
      if (other) add("wrong", `${section}: ${other.text}, not ${pattern}`);
      else if (!hits.length) add("missed", `${section}: ${pattern}`);
      else if (section !== "any" && !hits.some((f) => f.section === section)) add("misfiled", `${pattern} is under ${hits[0].section}, not ${section}`);
    }
  }
  for (const pattern of c.unsure ?? []) if (!shown.some((f) => matches(pattern, f.text))) add("missed", `unsure: ${pattern}`);
  for (const pattern of c.absent ?? []) {
    if (!shown.some((f) => !f.present && matches(pattern, f.text))) add("missed", `absent: ${pattern}`);
    for (const f of mine) if (f.present && f.section === "complaint" && matches(pattern, f.text)) add("wrong", `${f.text} is shown as present`);
  }
  for (const [section, patterns] of Object.entries(c.never ?? {})) {
    for (const pattern of patterns) {
      for (const f of shown) {
        if (f.present && f.about === "patient" && !theirs(f) && (section === "any" || f.section === section) && matches(pattern, f.text)) add("invented", `${f.section}: ${f.text}`);
      }
    }
  }

  // The return visit, the group repeat and the rest
  if (c.review) {
    if (!p.review) add("missed", `return visit: ${c.review}`);
    else {
      const said = p.review.quotes.map((q) => q.quote).join(" ");
      const want = Number(valueOf(c.review));
      if (!holds(said, wordsOf(c.review))) add("wrong", `return visit: ${said}`);
      else if (want && daysIn(p.review.text) !== null && daysIn(p.review.text) !== want) add("wrong", `return visit: ${p.review.text}, not ${want} days`);
    }
  } else if (c.review === null && p.review) add("invented", `return visit: ${p.review.text}`);
  if (p.review && c.reviewIf && !matches(c.reviewIf, p.review.text)) add("missed", `return visit condition: ${p.review.text}`, true);
  if (p.review && c.reviewIf === null && /\b(if|unless)\b/i.test(p.review.text)) add("invented", `return visit condition: ${p.review.text}`);
  for (const name of c.once ?? []) for (const f of p.advice) if (nameMatches(f.text, name)) add("misfiled", `${name} is written again as advice: ${f.text}`);
  if (c.repeat) {
    if (!p.repeatPrevious) add("missed", "same medicines as last time");
    else {
      for (const name of c.repeat.except ?? []) if (!p.repeatPrevious.exceptNames.some((n) => nameMatches(n, name))) add("missed", `repeat except ${name}`);
    }
  } else if (p.repeatPrevious) add("invented", "same medicines as last time");
  for (const want of c.told ?? []) {
    const got = p.toldPatient.find((t) => nameMatches(t.medicineName, want.name));
    if (!got) add("missed", `told the patient about ${want.name}`);
    else {
      if (want.t && !holds(got.timing, wordsOf(want.t))) add(got.timing ? "wrong" : "missed", `told ${want.name}: ${got.timing}`);
      if (want.d && !holds(got.duration, wordsOf(want.d))) add(got.duration ? "wrong" : "missed", `told ${want.name}: ${got.duration}`);
    }
  }
  if (c.newPatient && !p.newPatientAt) add("missed", "a new patient starts");
  if (!c.newPatient && p.newPatientAt) add("over-asked", `new patient at "${p.newPatientAt.quote}"`);
  out.push(...scorePerson(c, p));
  if (c.first && !matches(c.first, p.advice[0]?.text ?? "")) add("missed", `first advice: ${c.first}`, !p.advice.some((f) => matches(c.first!, f.text)));
  for (const w of c.warn ?? []) if (![...p.advice.map((f) => f.text), p.review?.text ?? ""].some((t) => matches(w, t))) add("missed", `warning sign: ${w}`, true);
  return out;
}

/** The fitting item with the fewest faults, so a tablet and drops of one brand each find their own. */
export function best<T>(items: T[], fits: (x: T) => boolean, faults: (x: T) => number): number {
  let at = -1;
  let least = Infinity;
  items.forEach((x, i) => {
    if (!fits(x)) return;
    const n = faults(x);
    if (n < least) [at, least] = [i, n];
  });
  return at;
}

/** Who the patient is. The screens fill the slip from these, so both scores count them. */
export function scorePerson(c: Case, p: Proposal): Problem[] {
  const out: Problem[] = [];
  const { ageYears, weightKg, pregnant, name, sex } = p.patient;
  const near = (a: number | null, b: number) => a !== null && Math.abs(a - b) <= Math.max(0.06, b * 0.02);
  // An age or weight decides a child's dose, so losing one counts as silent.
  if (c.age !== undefined && !near(ageYears, c.age)) out.push({ type: ageYears === null ? "missed" : "wrong", silent: true, what: `age ${ageYears}, not ${c.age}` });
  if (c.weight === null && weightKg !== null) out.push({ type: "invented", silent: true, what: `weight ${weightKg}` });
  if (typeof c.weight === "number" && !near(weightKg, c.weight)) out.push({ type: weightKg === null ? "missed" : "wrong", silent: true, what: `weight ${weightKg}, not ${c.weight}` });
  if (c.pregnant !== undefined && pregnant !== c.pregnant) out.push({ type: pregnant === null ? "missed" : "wrong", silent: false, what: `pregnant ${pregnant}` });
  if (c.name && !norm(name ?? "").includes(norm(c.name))) out.push({ type: name ? "wrong" : "missed", silent: !!name, what: `name ${name ?? "blank"}, not ${c.name}` });
  if (c.name === null && name) out.push({ type: "invented", silent: true, what: `name ${name}` });
  if (c.sex && sex !== c.sex) out.push({ type: sex ? "wrong" : "missed", silent: !!sex, what: `sex ${sex ?? "blank"}, not ${c.sex}` });
  return out;
}

function scoreFields(want: Order, got: ProposedMedicine, elsewhere: (words: string) => boolean = () => false): Problem[] {
  const out: Problem[] = [];
  // An amount said inside the timing ("ek subah ek raat"), or a strength kept in the name, is still captured.
  const places: [string, string | null | undefined, (string | null)[]][] = [
    ["strength", want.s, [got.strength, got.name]],
    ["timing", want.t, [got.timing]],
    ["duration", want.d, [got.duration]],
    ["amount", want.a, [got.amount, got.timing]],
    ["food", want.f, [got.food, got.timing]],
    ["condition", want.c, [got.condition, got.timing]],
    ["side", want.side, [got.side, got.route, got.form]],
    ["route", want.route, [got.route]],
  ];
  for (const [field, spec, [value, other]] of places) {
    if (spec === undefined) continue;
    if (spec === null) {
      if (value) out.push({ type: "invented", silent: true, what: `${want.name} ${field}: ${value}` });
    } else if (field === "amount" && value && wordsOf(spec).some((w) => norm(w).startsWith(norm(value)))) {
      // "one" for "one capsule": the number is right, and the form is a field of its own.
      continue;
    } else if (!holds(value, wordsOf(spec)) && !holds(other, wordsOf(spec))) {
      if (value) out.push({ type: "wrong", silent: true, what: `${want.name} ${field}: ${value}, not ${wordsOf(spec)[0]}` });
      else out.push({ type: "missed", silent: false, what: `${want.name} ${field}: ${wordsOf(spec)[0]}` });
    }
  }
  const kept = [got.name, got.strength, got.form, got.amount, got.timing, got.food, got.duration, got.condition, got.route, got.side, got.previously, ...(got.instructions ?? []), ...(got.steps ?? []).map((s) => s.quote.quote)];
  for (const words of want.keep ?? []) if (!holds(kept.join(" "), words.split("|")) && !words.split("|").some(elsewhere)) out.push({ type: "missed", silent: true, what: `${want.name} words: ${words}` });
  if (want.was === null && got.previously) out.push({ type: "invented", silent: true, what: `${want.name} before: ${got.previously}` });
  if (want.was && !holds(got.previously, want.was.split("|"))) out.push({ type: got.previously ? "wrong" : "missed", silent: false, what: `${want.name} before: ${got.previously}` });
  if (want.steps !== undefined && (got.steps?.length ?? 0) !== want.steps) {
    out.push({ type: got.steps ? "wrong" : "missed", silent: true, what: `${want.name} later steps: ${got.steps?.length ?? 0}, not ${want.steps}` });
  }
  return out;
}

