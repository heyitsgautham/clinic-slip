// The five stops and the amber marks. Each mark names its source, says what was heard and never what to give.

import type { Amount, Evidence, FactLine, Mark, MedicineLine, Timing } from "./types";
import type { Match, Strength } from "./medicines";
import { INGREDIENT_ALIASES, strengthChoices } from "./medicines";
import { mentionsIn } from "./orphans";
import { find, plain } from "./text";
import { perDay } from "./parse";
import { ALLERGY_CLASSES, CHILD, CHILD_AGE, CHILD_WEIGHT, LIMITS, LIST_SOURCE, NAME_CLASH_SOURCE, PENICILLIN_CEPHALOSPORIN, PREGNANCY, SHORT_COURSE_DAYS, VITAMIN_D_HIGH_IU, VITAMIN_D_UPPER, WEEKLY } from "./rule-tables";

export type Working = {
  line: MedicineLine;
  match: Match;
  /** The strength used for sums. It may be one that isn't in our list. */
  strength: Strength | null;
  form: string | null;
};
export type AllergyFact = { fact: FactLine; words: string; denied: boolean };
export type Person = { ageYears: number | null; weightKg: number | null; pregnant: boolean; childWords: boolean };

const ACTIVE = new Set(["new", "continue", "changed"]);
export const isOrder = (l: MedicineLine) => ACTIVE.has(l.status);
export const COUNTED = new Set<Amount["unit"]>(["tablet", "capsule", "unit"]);
const SYSTEMIC = new Set(["tablet", "capsule", "syrup", "drops", "sachet", "injection", ""]);
const systemic = (w: Working) => SYSTEMIC.has((w.form ?? "").replace("~", ""));
const nice = (s: string) => s[0].toUpperCase() + s.slice(1).toLowerCase();
const count = (n: number) => Number(n.toPrecision(4)).toLocaleString("en-US", { maximumFractionDigits: 2 });
const times = (n: number) => (n === 1 ? "once a day" : n === 2 ? "twice a day" : `${Number.isInteger(n) ? n : n.toFixed(1)} times a day`);
const label = (w: Working) => w.line.name.text || "This medicine";

export const isChild = (p: Person) => (p.ageYears !== null ? p.ageYears < CHILD_AGE : p.weightKg !== null ? p.weightKg < CHILD_WEIGHT : p.childWords);

/** Units taken in a day at the most, and in one go. Null when the words don't say. */
export function unitsTaken(timing: Timing | null, amount: Amount | null): { day: number; dose: number } | null {
  if (!timing) return null;
  if (timing.kind === "daily") {
    // Tablets and insulin units are counted in the slots. Liquids and puffs have one amount for every slot.
    const slots = [timing.morning, timing.noon, timing.evening, timing.night];
    const each = amount && !COUNTED.has(amount.unit) ? amount.value : 1;
    return { day: slots.reduce((a, b) => a + b, 0) * each, dose: Math.max(...slots) * each };
  }
  // The most in any one day. A weekly or monthly dose still counts in full on its own day.
  const rate = ["weekly", "alternate", "spaced"].includes(timing.kind) ? 1 : perDay(timing);
  if (!rate) return null;
  const each = amount?.value ?? 1;
  return { day: rate * each, dose: each };
}

/** mg of each ingredient in one unit, or in one ml for a liquid. */
function perUnit(w: Working): { ingredient: string; mg: number }[] {
  const s = w.strength;
  if (!s || s.parts.length !== w.line.generic.split(" + ").length) return [];
  return w.line.generic.split(" + ").flatMap((ingredient, i) => {
    const p = s.parts[i];
    return p.unit === "mg" || p.unit === "mcg" ? [{ ingredient, mg: p.value / (s.per ?? 1) }] : [];
  });
}

/** Not dosed by weight. */
const NO_WEIGHT = /REHYDRATION|PROBIOTIC|BACILLUS|SACCHAROMYCES|VITAMIN|B COMPLEX|MINERALS|CALCIUM|CALCIFEROL|DIASTASE|PEPSIN|SIMETICONE|HYDROXIDE/;

type Taken = { ingredient: string; day: number; dose: number };
export function taken(w: Working): Taken[] | null {
  const parts = perUnit(w);
  if (!parts.length) return null;
  const liquid = w.strength?.per !== null && w.strength?.per !== undefined;
  const amount = w.line.amount.value;
  if (liquid && amount?.unit !== "ml") return null;
  const steps = (w.line.steps ?? []).map((s) => unitsTaken(s.timing ?? w.line.timing.value, s.amount ?? amount)).filter((u) => u !== null);
  const all = [unitsTaken(w.line.timing.value, amount), ...steps].filter((u) => u !== null);
  if (!all.length) return null;
  const top = all.reduce((a, b) => (b.day > a.day ? b : a));
  return parts.map((p) => ({ ingredient: p.ingredient, day: p.mg * top.day, dose: p.mg * top.dose }));
}

/** What an allergy covers: named classes, and the ingredients of any medicine it names. */
export function allergens(words: string): { ingredients: Set<string>; classes: typeof ALLERGY_CLASSES } {
  const s = plain(words);
  const ingredients = new Set<string>();
  const classes = ALLERGY_CLASSES.filter((c) => find(s, c.heard));
  for (const m of mentionsIn(words)) for (const i of m.ingredients) ingredients.add(i);
  for (const word of s.trim().split(" ")) {
    const alias = INGREDIENT_ALIASES[word];
    if (alias && word !== "penicillin") for (const i of alias.split("+")) ingredients.add(i);
  }
  return { ingredients, classes };
}

export function applyRules(work: Working[], allergies: AllergyFact[], person: Person): Mark[] {
  const visit: Mark[] = [];
  const orders = work.filter((w) => isOrder(w.line));
  const put = (w: Working, m: Omit<Mark, "lineIds" | "evidence"> & { evidence?: Evidence[] }) => w.line.marks.push({ ...m, lineIds: [w.line.id], evidence: m.evidence ?? w.line.evidence });
  const child = isChild(person);
  const generic = (w: Working) => (w.line.generic ? w.line.generic.split(" + ") : []);

  for (const w of orders) {
    const { match, line } = w;
    const first = generic(w)[0];
    const uncertain = line.name.state === "check" && !first;

    // Stop 2: one name, two medicines.
    if (match.why === "clash" && line.name.state !== "doctor") put(w, { code: "two-medicines", level: "stop", message: `${match.name} is sold as different medicines. Which one?`, source: `${LIST_SOURCE}. ${NAME_CLASH_SOURCE}`, evidence: line.name.evidence });
    else if (match.status === "unknown" && line.name.text) put(w, { code: "not-in-list", level: "amber", message: "Not in our list. Strength, dose and allergy not checked.", source: LIST_SOURCE, evidence: line.name.evidence });
    else if (match.why === "unconfirmed" && line.name.state !== "doctor") put(w, { code: "not-checked", level: "amber", message: "We could not confirm what is in this.", source: LIST_SOURCE, evidence: line.name.evidence });

    // Stop 1: allergy.
    for (const a of allergies) {
      if (a.denied) continue;
      const hit = allergens(a.words);
      const evidence = [...a.fact.evidence, ...line.name.evidence];
      const same = generic(w).find((i) => hit.ingredients.has(i));
      const related = same ? undefined : ALLERGY_CLASSES.flatMap((c) => generic(w).filter((i) => c.members.includes(i)).map((i) => ({ c, i }))).find(({ c }) => hit.classes.includes(c) || c.members.some((m) => hit.ingredients.has(m)));
      const cousin = hit.classes.some((c) => c.name === "penicillin") || ALLERGY_CLASSES[0].members.some((m) => hit.ingredients.has(m));
      if (same) put(w, { code: "allergy", level: "stop", message: `Allergy recorded. ${label(w)} contains ${same.toLowerCase()}.`, source: "Same ingredient, by the medicine list", evidence });
      else if (related) put(w, { code: "allergy", level: "stop", message: `Allergy recorded. ${label(w)} contains ${related.i.toLowerCase()}, a close relative.`, source: related.c.source, evidence });
      else if (cousin && generic(w).some((i) => ALLERGY_CLASSES[1].members.includes(i))) put(w, { code: "allergy", level: "amber", message: "Penicillin allergy recorded. This is a cephalosporin.", source: PENICILLIN_CEPHALOSPORIN, evidence });
      else if (uncertain || !first) put(w, { code: "not-checked", level: "amber", message: "Allergy recorded, but this medicine could not be checked.", source: LIST_SOURCE, evidence });
      if (same || related) break;
    }

    // Stop 4: weekly medicine, daily order.
    const t = line.timing.value;
    const form = (w.form ?? "").replace("~", "");
    const weekly = WEEKLY.find((x) => generic(w).includes(x.ingredient) && x.applies(perUnit(w).find((p) => p.ingredient === x.ingredient)?.mg ?? null, form));
    if (weekly) {
      // Three times a week is too often. Once in 15 days is not.
      const tooOften = [t, ...(line.steps ?? []).map((s) => s.timing)].some((x) => x && x.kind !== "weekly" && x.kind !== "once" && !(x.kind === "spaced" && x.times / x.days <= 1 / 7 + 1e-9));
      if (tooOften) put(w, { code: "weekly-as-daily", level: "stop", message: `${nice(weekly.ingredient)} is usually once a week. This is more often.`, source: weekly.source, evidence: line.timing.evidence.length ? line.timing.evidence : line.evidence });
      if (!t && line.timing.state !== "doctor") Object.assign(line.timing, { question: "Once a week? Which day?", choices: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"].map((d) => ({ label: d, value: `once a week on ${d}` })) });
    }
    const vitaminD = generic(w).indexOf("CHOLECALCIFEROL");
    const units = vitaminD >= 0 ? (w.strength?.parts[vitaminD]?.value ?? 0) : 0;
    const each = t ? (perDay(t) ?? 0) : 0;
    if (t && t.kind !== "once" && units >= VITAMIN_D_HIGH_IU && each >= 1)
      put(w, { code: "dose-too-high", level: "stop", message: `Vitamin D ${count(units)} IU, not weekly. Daily upper limit is 4,000.`, source: VITAMIN_D_UPPER, evidence: line.timing.evidence });
    else if (t && t.kind !== "once" && units >= VITAMIN_D_HIGH_IU && each > 1 / 7 + 1e-9)
      put(w, { code: "unusual", level: "amber", message: `Vitamin D ${count(units)} IU, more often than weekly.`, source: VITAMIN_D_UPPER, evidence: line.timing.evidence });

    // Amber: more often, or for less time, than the label says.
    const limit = generic(w).map((i) => LIMITS.get(i)).find((l) => l && t && ["daily", "times", "every"].includes(t.kind) && (perDay(t) ?? 0) > l.maxTimes);
    if (limit && t && systemic(w)) {
      put(w, { code: "unusual", level: "amber", message: `${nice(limit.ingredient)} is usually ${times(limit.maxTimes)}. Heard ${times(perDay(t)!)}.`, source: `${limit.source}: "${limit.quote}"`, evidence: line.timing.evidence });
      if (line.timing.state === "ok") line.timing.state = "check";
    }
    const long = generic(w).map((i) => LIMITS.get(i)).find((l) => l?.longTerm);
    const d = line.duration.value;
    if (long && d && "days" in d && d.days < SHORT_COURSE_DAYS && line.status === "new" && systemic(w)) {
      put(w, { code: "unusual", level: "amber", message: `${nice(long.ingredient)} is usually long term. Heard ${d.days} days.`, source: `${long.source}. Reviewed list in data/clinical-review.md`, evidence: line.duration.evidence });
      if (line.duration.state === "ok") line.duration.state = "check";
    }

    // Amber: pregnancy.
    if (person.pregnant) {
      const p = PREGNANCY.find((x) => generic(w).some((i) => x.members.includes(i)));
      if (p) put(w, { code: "unusual", level: "amber", message: `Pregnancy noted. The label warns about ${generic(w).find((i) => p.members.includes(i))!.toLowerCase()}.`, source: p.source });
    }

    // Stop 5: a child's syrup with no strength, and dose by weight.
    if (child && systemic(w)) {
      const liquid = form === "syrup" || form === "drops" || line.amount.value?.unit === "ml";
      const options = strengthChoices(match.products, liquid ? "syrup" : w.form);
      if (liquid && !w.strength && (options.length > 1 || !match.products.length || line.name.state === "check"))
        put(w, { code: "child-dose", level: "stop", message: "Child's syrup strength not chosen.", source: "Dose by weight needs mg in each ml", evidence: line.evidence });
      if (person.weightKg !== null) childDose(w, person.weightKg, put);
    }

    // Say plainly when the total could not be worked out.
    if (first && systemic(w) && !line.marks.some((m) => m.code === "not-checked")) {
      const known = generic(w).some((i) => (child ? CHILD.some((c) => c.ingredient === i) : LIMITS.has(i)));
      if (!known) put(w, { code: "not-checked", level: "note", message: child ? "Child's dose not checked. No limit on file." : "Daily total not checked. No limit on file." });
      else if (!taken(w)) put(w, { code: "not-checked", level: "note", message: "Daily total not checked. Strength, amount or timing missing." });
    }
  }

  // Stop 5: no weight at all.
  const byWeight = orders.filter((w) => systemic(w) && !(generic(w).length && generic(w).every((i) => NO_WEIGHT.test(i))));
  if (child && person.weightKg === null && byWeight.length)
    visit.push({ code: "child-dose", level: "stop", message: "Child's weight not recorded. Dose can't be checked.", lineIds: byWeight.map((w) => w.line.id), evidence: byWeight.flatMap((w) => w.line.name.evidence), source: "Children's doses go by weight. Indian Academy of Pediatrics, Fever: Friend or Foe" });
  if (person.ageYears !== null && person.ageYears >= CHILD_AGE && person.ageYears < 18 && orders.length)
    visit.push({ code: "not-checked", level: "note", message: "Under 18. Checked against adult limits only.", lineIds: orders.map((w) => w.line.id), evidence: [] });

  // Stop 3: the same ingredient summed across lines and combinations.
  const sums = new Map<string, { total: number; lines: Working[]; complete: boolean }>();
  for (const w of orders.filter(systemic))
    for (const x of taken(w) ?? []) {
      const s = sums.get(x.ingredient) ?? { total: 0, lines: [], complete: true };
      s.total += x.day;
      s.lines.push(w);
      sums.set(x.ingredient, s);
    }
  const stopped = new Set<string>();
  for (const [ingredient, s] of sums) {
    const limit = LIMITS.get(ingredient);
    if (!limit) continue;
    const over = s.total > limit.stopDay * 1.0001 ? "stop" : s.total > limit.maxDay * 1.0001 ? "amber" : null;
    if (!over) continue;
    const small = limit.maxDay < 1;
    const show = (mg: number) => (small ? `${count(mg * 1000)} mcg` : `${count(mg)} mg`);
    const mark: Mark = {
      code: over === "stop" ? "dose-too-high" : "unusual", level: over,
      message: `${nice(ingredient)} totals ${show(s.total)} a day. Usual maximum ${show(limit.maxDay)}.`,
      lineIds: s.lines.map((w) => w.line.id), evidence: s.lines.flatMap((w) => w.line.evidence), source: `${limit.source}: "${limit.quote}"${limit.highest ? `. Highest published dose, ${show(limit.highest.mg)}: ${limit.highest.source}` : ""}`,
    };
    if (over === "stop") stopped.add(ingredient);
    if (s.lines.length === 1) {
      if (!s.lines[0].line.marks.some((m) => m.code === "dose-too-high" || m.code === "impossible-strength")) s.lines[0].line.marks.push(mark);
    } else visit.push(mark);
  }

  // Amber: the same ingredient in two lines, counting what the patient already takes.
  const present = work.filter((w) => (isOrder(w.line) || w.line.status === "taking") && systemic(w));
  const seen = new Map<string, Working[]>();
  for (const w of present) for (const i of generic(w)) seen.set(i, [...(seen.get(i) ?? []), w]);
  const said = new Set<string>();
  for (const [ingredient, lines] of seen) {
    if (lines.length < 2 || stopped.has(ingredient) || !lines.some((w) => isOrder(w.line)) || /VITAMIN|FOLIC|COMPLEX|MINERALS|ZINC/.test(ingredient)) continue;
    const id = lines.map((w) => w.line.id).join("|");
    if (said.has(id)) continue;
    said.add(id);
    visit.push({ code: "same-ingredient", level: "amber", message: `${lines.slice(0, 3).map(label).join(" and ")} both contain ${ingredient.toLowerCase()}.`.replace("both contain", lines.length > 2 ? "all contain" : "both contain"), lineIds: lines.map((w) => w.line.id), evidence: lines.flatMap((w) => w.line.name.evidence), source: LIST_SOURCE });
  }
  return visit;
}

function childDose(w: Working, kg: number, put: (w: Working, m: Omit<Mark, "lineIds" | "evidence">) => void) {
  for (const x of taken(w) ?? []) {
    const c = CHILD.find((r) => r.ingredient === x.ingredient);
    if (!c) continue;
    const dose = c.dose ? x.dose / kg / c.dose : 0;
    const day = x.day / kg / c.day;
    if (Math.max(dose, day) <= 1.001) continue;
    const stop = (c.stopDose !== undefined && x.dose / kg > c.stopDose * 1.001) || x.day / kg > c.stopDay * 1.001;
    const byDose = dose >= day;
    const shown = byDose ? `${count(Math.round(x.dose / kg))} mg/kg a dose. Usual maximum ${c.dose}` : `${count(Math.round(x.day / kg))} mg/kg a day. Usual maximum ${c.day}`;
    put(w, { code: stop ? "dose-too-high" : "unusual", level: stop ? "stop" : "amber", message: `${nice(x.ingredient)} is ${shown}.`, source: c.source });
    return;
  }
}
