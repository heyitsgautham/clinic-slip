// The five stops and the amber marks. Each mark names its source, says what was heard and never what to give.

import type { Amount, Evidence, FactLine, Mark, MedicineLine, Timing } from "./types";
import type { Match, MedicineList, Strength } from "./medicines";
import { commonList, dropChoices, INGREDIENT_ALIASES, liquidChoices, matchMedicine, strengthChoices, strengthText } from "./medicines";
import { allergyIn } from "./facts";
import { mentionsIn } from "./orphans";
import { find, plain, tokens } from "./text";
import { onOtherDays } from "./line";
import { perDay, timingText, timingWords } from "./parse";
import { ALLERGY_CLASSES, CHILD, CHILD_AGE, CHILD_WEIGHT, LIMITS, LIST_SOURCE, LOADING, NAME_CLASH_SOURCE, PAIRS, PENICILLIN_CEPHALOSPORIN, PREGNANCY, VITAMIN_D_HIGH_IU, VITAMIN_D_UPPER, WEEKLY } from "./rule-tables";

export type Working = {
  line: MedicineLine;
  match: Match;
  /** The strength used for sums. It may be one that isn't in our list. */
  strength: Strength | null;
  form: string | null;
  /** Shared by the lines of one order with two strengths at two times. */
  group?: string;
  /** Said for somebody else, so it never adds to this patient's day. */
  elsewhere?: boolean;
  /** The name came through the microphone or a recording, and nobody typed it. */
  byEar?: boolean;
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
  // "2 capsules, not more than 4 in a day" is 4 at the most, whatever the number of times.
  if (timing.kind === "asNeeded" && timing.most) {
    const each = amount?.value ?? Math.min(1, timing.most.value);
    const times = timing.maxPerDay ? timing.maxPerDay * each : Infinity;
    const solid = (u: Amount["unit"]) => (u === "capsule" ? "tablet" : u);
    return !amount || solid(amount.unit) === solid(timing.most.unit) ? { day: Math.min(times, Math.max(timing.most.value, each)), dose: each } : null;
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
/** `later` leaves out the first schedule, for the days after a single dose. */
export function taken(w: Working, later = false): Taken[] | null {
  const parts = perUnit(w);
  if (!parts.length) return null;
  const liquid = w.strength?.per !== null && w.strength?.per !== undefined;
  const amount = w.line.amount.value;
  if (liquid && amount?.unit !== "ml") return null;
  // "Then 75 mg" after a 300 mg tablet is a quarter of what the first line's strength would count.
  const share = (text: string) => { const m = parts.length === 1 ? /^([\d.]+) (mg|mcg)\b/.exec(text) : null; return m ? (Number(m[1]) / (m[2] === "mcg" ? 1000 : 1)) / parts[0].mg : 1; };
  const steps = (w.line.steps ?? []).map((s) => { const u = unitsTaken(s.timing ?? w.line.timing.value, s.amount ?? amount); return u && { day: u.day * share(s.text), dose: u.dose * share(s.text) }; }).filter((u) => u !== null);
  const all = [later ? null : unitsTaken(w.line.timing.value, amount), ...steps].filter((u) => u !== null);
  if (!all.length) return null;
  const top = all.reduce((a, b) => (b.day > a.day ? b : a));
  return parts.map((p) => ({ ingredient: p.ingredient, day: p.mg * top.day, dose: p.mg * top.dose }));
}

/** Words that say what an allergy did, or that name something nobody prescribes. */
const NOT_A_MEDICINE = "allergy|allergic|allergies|rash|rashes|itching|itch|swelling|hives|reaction|anaphylaxis|breathing|breathless|vomiting|nausea|severe|mild|skin|face|lips|since|childhood|years?|ago|last|time|food|dust|pollen|smoke|mite|mites|cat|dog|peanuts?|nuts?|eggs?|milk|fish|prawns?|shrimp|seafood|shellfish|wheat|gluten|soy|soya|latex|perfume|soap|brinjal|mushroom|dhool|doodh|anda|machli|moongfali|धूल|दूध|अंडा|मछली|मूंगफली|தூசி|பால்|முட்டை|மீன்|to|and|or|the|a|an|of|with|from|gives|gave|causes?|caused|after|taking|tablets?|tab|injection|inj|medicines?|known|drugs?|se|ko|hai|thi|tha|aur|nahi";
/** The medicines an allergy line names, however short or ordinary the name is. "Mox" and "Pan" are everyday words elsewhere, and never here. */
function namedIn(line: string, list: MedicineList): string[] {
  const t = tokens(line).filter((x) => /[\p{L}]/u.test(x.c));
  return t.flatMap((_, i) =>
    [3, 2, 1].flatMap((n) => {
      const run = t.slice(i, i + n);
      if (run.length < n || run.some((x) => find(` ${x.c} `, NOT_A_MEDICINE))) return [];
      const words = line.slice(run[0].start, run[n - 1].end);
      const exact = commonList.exact(words).length ? commonList.exact(words) : list.exact(words);
      if (exact.length) return exact.flatMap((p) => p.ingredients);
      if (n > 1 || words.length < 5) return [];
      // "Amoxcillin", spelled in a hurry. On an order the nearest name is asked about, and here it is taken, because a stop too many is the safe mistake.
      const near = matchMedicine(words, { list });
      return near.ingredients.length ? near.ingredients : near.why === "near" ? (near.choices ?? []).flatMap((x) => list.exact(x.label).flatMap((p) => p.ingredients)) : [];
    }),
  );
}

/** What an allergy covers: named classes, and the ingredients of any medicine it names. `line` is the allergy as it was written down. */
export function allergens(words: string, line = "", list: MedicineList = commonList): { ingredients: Set<string>; classes: typeof ALLERGY_CLASSES } {
  const s = plain(words);
  const ingredients = new Set<string>(namedIn(line, list));
  const classes = ALLERGY_CLASSES.filter((c) => find(s, c.heard));
  for (const m of mentionsIn(words, list)) for (const i of m.ingredients) ingredients.add(i);
  for (const word of s.trim().split(" ")) {
    const alias = INGREDIENT_ALIASES[word];
    if (alias && word !== "penicillin") for (const i of alias.split("+")) ingredients.add(i);
  }
  return { ingredients, classes };
}

export function applyRules(work: Working[], allergies: AllergyFact[], person: Person, list: MedicineList = commonList): Mark[] {
  const visit: Mark[] = [];
  const orders = work.filter((w) => isOrder(w.line));
  const known = allergies.filter((a) => !a.denied).map((a) => ({ fact: a.fact, ...allergens(a.words, allergyIn(a.fact.text) ?? a.fact.text, list) }));
  // An allergy we can't place was checked against nothing, and silence would look like a clean check.
  for (const a of known)
    if (orders.length && !a.ingredients.size && !a.classes.length && tokens(a.fact.text).some((t) => /[\p{L}]/u.test(t.c) && !find(` ${t.c} `, NOT_A_MEDICINE)))
      visit.push({ code: "not-checked", level: "amber", message: `Allergy "${a.fact.text}" fits no medicine we know, so nothing was checked against it.`, lineIds: [], evidence: a.fact.evidence });
  // Dust and peanuts are never on a prescription, so they leave no medicine in doubt.
  const against = known.filter((a) => a.ingredients.size || a.classes.length || tokens(a.fact.text).some((t) => /[\p{L}]/u.test(t.c) && !find(` ${t.c} `, NOT_A_MEDICINE)));
  const put = (w: Working, m: Omit<Mark, "lineIds" | "evidence"> & { evidence?: Evidence[] }) => w.line.marks.push({ ...m, lineIds: [w.line.id], evidence: m.evidence ?? w.line.evidence });
  const child = isChild(person);
  const generic = (w: Working) => (w.line.generic ? w.line.generic.split(" + ") : []);

  for (const w of orders) {
    const { match, line } = w;
    const first = generic(w)[0];
    const uncertain = line.name.state === "check" && !first;

    // Stop 2: one name, two medicines.
    if (match.why === "clash" && line.name.state !== "doctor") put(w, { code: "two-medicines", level: "stop", message: `${match.name} is sold as different medicines. Which one?`, source: `${LIST_SOURCE}. ${NAME_CLASH_SOURCE}`, evidence: line.name.evidence });
    else if (match.status === "unknown" && line.name.text && line.name.state !== "doctor" && w.byEar) {
      // Typed, it is what the doctor wrote. Heard, it may be another name.
      put(w, { code: "not-in-list", level: "amber", message: "Not in our list, so not checked. Heard right?", source: LIST_SOURCE, evidence: line.name.evidence });
      if (!line.name.question) line.name = { ...line.name, state: "check", question: `${line.name.text}?`, choices: [{ label: `Keep "${line.name.text}"`, detail: "Not in our list", value: line.name.text }] };
    } else if (match.status === "unknown" && line.name.text) put(w, { code: "not-in-list", level: "note", message: "Not in our list. Strength, dose and allergy not checked.", source: LIST_SOURCE, evidence: line.name.evidence });
    else if (match.why === "unconfirmed" && line.name.state !== "doctor") put(w, { code: "not-checked", level: "note", message: "We could not confirm what is in this.", source: LIST_SOURCE, evidence: line.name.evidence });

    // Stop 1: allergy.
    for (const a of against) {
      const hit = a;
      const evidence = [...a.fact.evidence, ...line.name.evidence];
      const same = generic(w).find((i) => hit.ingredients.has(i));
      const related = same ? undefined : ALLERGY_CLASSES.flatMap((c) => generic(w).filter((i) => c.members.includes(i)).map((i) => ({ c, i }))).find(({ c }) => hit.classes.includes(c) || c.members.some((m) => hit.ingredients.has(m)));
      const cousin = hit.classes.some((c) => c.name === "penicillin") || ALLERGY_CLASSES[0].members.some((m) => hit.ingredients.has(m));
      if (same) put(w, { code: "allergy", level: "stop", message: `Allergy recorded. ${label(w)} contains ${same.toLowerCase()}.`, source: "Same ingredient, by the medicine list", evidence });
      else if (related) put(w, { code: "allergy", level: "stop", message: `Allergy recorded. ${label(w)} contains ${related.i.toLowerCase()}, a close relative.`, source: related.c.source, evidence });
      else if (cousin && generic(w).some((i) => ALLERGY_CLASSES[1].members.includes(i))) put(w, { code: "allergy", level: "amber", message: "Penicillin allergy recorded. This is a cephalosporin.", source: PENICILLIN_CEPHALOSPORIN, evidence });
      else if (uncertain || !first || match.why === "unconfirmed") { if (!line.marks.some((m) => m.level === "amber" && m.code === "not-checked")) put(w, { code: "not-checked", level: "amber", message: "Allergy recorded, but this medicine could not be checked.", source: LIST_SOURCE, evidence }); }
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

    // Amber: three or more times a day, when the label of its one ingredient says once.
    const once = generic(w).length === 1 && match.why !== "unconfirmed" && systemic(w) ? LIMITS.get(first!) : undefined;
    if (once?.maxTimes === 1 && t && t.kind !== "asNeeded" && each >= 3 && line.timing.state !== "doctor") {
      put(w, { code: "unusual", level: "amber", message: `The label says once a day. Heard ${count(each)} times a day.`, source: `${once.source}: "${once.quote}"`, evidence: line.timing.evidence });
      if (!line.timing.question) line.timing = { ...line.timing, state: "check", question: `${timingText(t)}?`, choices: [{ label: timingText(t), value: timingWords(t) }, { label: "Once a day", value: "once a day" }] };
    }

    // Amber: pregnancy.
    if (person.pregnant) {
      const p = PREGNANCY.find((x) => generic(w).some((i) => x.members.includes(i)));
      if (p) put(w, { code: "unusual", level: "amber", message: `Pregnancy noted. The label warns about ${generic(w).find((i) => p.members.includes(i))!.toLowerCase()}.`, source: p.source });
    }

    // Stop 5: a child's syrup with no strength, and dose by weight.
    if (child && systemic(w)) {
      const liquid = form === "syrup" || form === "drops" || line.amount.value?.unit === "ml";
      const options = form === "drops" ? dropChoices(match.products, match.ingredients) : liquid ? liquidChoices(match.products) : strengthChoices(match.products, w.form);
      if (liquid && !w.strength && (form === "drops" || options.length > 1 || !match.products.length || line.name.state === "check")) {
        // A stop always comes with something to tap.
        if (options.length && !line.strength.question && line.strength.state !== "doctor") line.strength = { ...line.strength, question: "Which strength?", choices: options };
        put(w, { code: "child-dose", level: "stop", message: `Child's ${form === "drops" ? "drops" : "syrup"} strength not chosen.`, source: "Dose by weight needs mg in each ml", evidence: line.evidence });
      }
      // One listed strength is used for the sums, and nobody said it, so the page says so.
      if (liquid && w.strength && !line.strength.text && form !== "drops") put(w, { code: "not-checked", level: "note", message: `Strength not said. Checked as ${strengthText(w.strength)}, the only one we list.`, source: LIST_SOURCE });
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
  const sums = new Map<string, { total: number; lines: Working[] }>();
  for (const w of orders.filter((w) => systemic(w) && !w.elsewhere))
    // "8 tablets SOS" has no daily count, and one dose of it is already past the day's most.
    for (const x of taken(w) ?? (w.line.timing.value?.kind === "asNeeded" ? oneDose(w) : [])) {
      const s = sums.get(x.ingredient) ?? { total: 0, lines: [] };
      s.total += x.day;
      s.lines.push(w);
      sums.set(x.ingredient, s);
    }
  const stopped = new Set<string>();
  // Two brands of one medicine can each be right for a child and too much together.
  if (child && person.weightKg !== null)
    for (const [ingredient, s] of sums) {
      const c = CHILD.find((r) => r.ingredient === ingredient);
      const day = s.total / person.weightKg;
      if (!c || s.lines.length < 2 || day <= c.day * 1.001) continue;
      const over = day > c.stopDay * 1.001 ? "stop" : "amber";
      if (over === "stop") stopped.add(ingredient);
      visit.push({ code: over === "stop" ? "dose-too-high" : "unusual", level: over, message: `${nice(ingredient)} totals ${count(Math.round(day))} mg/kg a day. Usual maximum ${c.day}.`, lineIds: s.lines.map((w) => w.line.id), evidence: s.lines.flatMap((w) => w.line.evidence), source: c.source });
    }
  for (const [ingredient, s] of sums) {
    const limit = LIMITS.get(ingredient);
    if (!limit) continue;
    // "Clopilet 300 now" is one dose and not a day's total. The highest single dose on file still counts, and so does the stop.
    const once = s.lines.filter((w) => w.line.timing.value?.kind === "once");
    const loading = LOADING.get(ingredient);
    const mg = (w: Working, later: boolean) => taken(w, later)?.find((x) => x.ingredient === ingredient)?.day ?? 0;
    const after = s.lines.reduce((n, w) => n + mg(w, once.includes(w)), 0);
    const given = once.reduce((n, w) => n + (unitsTaken(w.line.timing.value, w.line.amount.value)?.day ?? 0) * (perUnit(w).find((x) => x.ingredient === ingredient)?.mg ?? 0), 0);
    const first = !!loading && given > 0 && given <= loading.mg * 1.0001 && after <= limit.maxDay * 1.0001;
    if (first && (given <= loading!.elder || (person.ageYears ?? 0) < 75)) continue;
    const over = s.total > limit.stopDay * 1.0001 && !first ? "stop" : s.total > limit.maxDay * 1.0001 ? "amber" : null;
    if (!over) continue;
    if (over === "amber" && !first && once.length === s.lines.length && after === 0) {
      for (const w of once) if (!w.line.marks.some((m) => m.code === "not-checked")) put(w, { code: "not-checked", level: "note", message: "One dose now. Daily total not checked." });
      continue;
    }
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
  const present = work.filter((w) => (isOrder(w.line) || w.line.status === "taking") && systemic(w) && !w.elsewhere);
  const seen = new Map<string, Working[]>();
  for (const w of present) for (const i of generic(w)) seen.set(i, [...(seen.get(i) ?? []), w]);
  const said = new Set<string>();
  for (const [ingredient, lines] of seen) {
    // The same tablet on other days of the week is one course in two lines.
    if (lines.length < 2 || lines.every((a) => lines.every((b) => a === b || (!!a.group && a.group === b.group) || onOtherDays(a.line.timing.value, b.line.timing.value))) || stopped.has(ingredient) || !lines.some((w) => isOrder(w.line)) || /VITAMIN|FOLIC|COMPLEX|MINERALS|ZINC|CALCIFEROL|COBALAMIN/.test(ingredient)) continue;
    const id = lines.map((w) => w.line.id).join("|");
    if (said.has(id)) continue;
    said.add(id);
    visit.push({ code: "same-ingredient", level: "amber", message: `${lines.map(label).join(" and ")} ${lines.length > 2 ? "all" : "both"} contain ${ingredient.toLowerCase()}.`, lineIds: lines.map((w) => w.line.id), evidence: lines.flatMap((w) => w.line.name.evidence), source: LIST_SOURCE });
  }

  // Amber: a well-known dangerous pair, counting what the patient already takes.
  const together = work.filter((w) => (isOrder(w.line) || w.line.status === "taking") && !w.elsewhere);
  for (const pair of PAIRS) {
    const having = (members: string[]) => together.filter((w) => (pair.anyForm || systemic(w)) && generic(w).some((i) => members.includes(i)));
    const of = (w: Working) => generic(w).filter((i) => pair.a.includes(i) || pair.b.includes(i));
    const [a, b] = [having(pair.a), having(pair.b)];
    // The same painkiller twice is one medicine said twice, and it is asked about above.
    const meets = (x: Working, others: Working[]) => others.some((y) => x !== y && !of(x).some((i) => of(y).includes(i)));
    const lines = together.filter((w) => (a.includes(w) && meets(w, b)) || (b.includes(w) && meets(w, a)));
    if (!lines.some((w) => isOrder(w.line))) continue;
    visit.push({ code: "unusual", level: "amber", message: `${lines.slice(0, 3).map(label).join(" with ")}. The label warns of ${pair.risk}.`, lineIds: lines.map((w) => w.line.id), evidence: lines.flatMap((w) => w.line.name.evidence), source: pair.source });
  }
  return visit;
}

/** One dose, when nobody said how many a day: "10 ml only if fever" is still 500 mg at a time. */
function oneDose(w: Working): Taken[] {
  const amount = w.line.amount.value;
  const liquid = w.strength?.per !== null && w.strength?.per !== undefined;
  if (liquid ? amount?.unit !== "ml" : amount && !COUNTED.has(amount.unit)) return [];
  // "Tab Dolo 650 SOS" is one tablet, as it is anywhere else on the page.
  const each = amount?.value ?? 1;
  return perUnit(w).map((p) => ({ ingredient: p.ingredient, day: p.mg * each, dose: p.mg * each }));
}

function childDose(w: Working, kg: number, put: (w: Working, m: Omit<Mark, "lineIds" | "evidence">) => void) {
  for (const x of taken(w) ?? oneDose(w)) {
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
