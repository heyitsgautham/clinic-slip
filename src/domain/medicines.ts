// The medicine list and the matcher. A match means "found in the list", never "verified safe".

import commonData from "../../data/medicines/common.json";
import nlemData from "../../data/medicines/nlem.json";
import type { Choice, Habits } from "./types";
import { FORM_WORDS, parseStrength, strengthUnit, WHEN_WORDS, type SaidStrength } from "./parse";
import { alike, find, isIndic, key, plain, sound, tokens } from "./text";

/** One ingredient's amount. Mass is always in mg, so 50 mcg is 0.05, with `unit` kept for print. */
export type Part = { value: number; unit: "mg" | "mcg" | "iu" | "%" | "meq" | "ml" };
export type Strength = { label: string; parts: Part[]; per: number | null };
export type Product = {
  name: string;
  maker: string;
  ingredients: string[];
  form: string;
  strengths: Strength[];
  /** n national list, m maker or price regulator, o official document, u not confirmed, g a generic name. */
  status: "n" | "m" | "o" | "u" | "g";
  /** The maker's own list shows exactly these strengths, so a missing one doesn't exist. */
  full: boolean;
  common: boolean;
};

export type MedicineList = {
  size: number;
  exact(name: string): Product[];
  near(name: string): { product: Product; score: number }[];
  withIngredient(ingredient: string): Product[];
};

// ---------- Reading the compact rows ----------

const FLAG: Record<string, [Part["unit"], number]> = { "": ["mg", 1], mcg: ["mcg", 0.001], u: ["mcg", 0.001], n: ["mcg", 0.000001], g: ["mg", 1000], iu: ["iu", 1], i: ["iu", 1], M: ["iu", 1e6], L: ["iu", 1e5], "%": ["%", 1], m: ["meq", 1], l: ["ml", 1] };

export function readStrength(raw: string): Strength | null {
  const [label, body] = raw.includes("=") ? raw.split("=") : ["", raw];
  const parts: Part[] = [];
  let per: number | null = null;
  for (const piece of body.split("+")) {
    const m = /^([\d.]+)(mcg|iu|u|n|g|i|M|L|%|m|l)?(?:\/([\d.]+))?$/.exec(piece);
    if (!m) return null;
    const [unit, times] = FLAG[m[2] ?? ""];
    parts.push({ value: Number((Number(m[1]) * times).toPrecision(8)), unit });
    if (m[3]) per = Number(m[3]);
  }
  return { label, parts, per };
}

function readRow(row: string): Product | null {
  const c = row.split("\t");
  if (c.length < 7) return null;
  return {
    name: c[0], maker: c[1] === "-" ? "" : c[1], ingredients: c[2].split("+").map((x) => x.trim()), form: c[3],
    strengths: c[4].split(" ").filter(Boolean).map(readStrength).filter((s): s is Strength => !!s),
    status: c[5] as Product["status"], full: c[6] === "1", common: true,
  };
}

/** Names doctors use for a generic, on top of the official one. */
const ALIASES: Record<string, string> = {
  pcm: "PARACETAMOL", acetaminophen: "PARACETAMOL", paracetamol: "PARACETAMOL", asa: "ASPIRIN", "acetyl salicylic acid": "ASPIRIN", amoxycillin: "AMOXICILLIN", amoxicillin: "AMOXICILLIN", amoxy: "AMOXICILLIN",
  "co amoxiclav": "AMOXICILLIN+CLAVULANIC ACID", amoxiclav: "AMOXICILLIN+CLAVULANIC ACID", "amoxicillin clavulanate": "AMOXICILLIN+CLAVULANIC ACID", cotrimoxazole: "SULFAMETHOXAZOLE+TRIMETHOPRIM", "co trimoxazole": "SULFAMETHOXAZOLE+TRIMETHOPRIM",
  thyroxine: "LEVOTHYROXINE", levothyroxine: "LEVOTHYROXINE", "l thyroxine": "LEVOTHYROXINE", acyclovir: "ACICLOVIR", cephalexin: "CEFALEXIN", rifampin: "RIFAMPICIN", frusemide: "FUROSEMIDE", glyburide: "GLIBENCLAMIDE", chlorthalidone: "CHLORTALIDONE",
  albuterol: "SALBUTAMOL", methylcobalamin: "MECOBALAMIN", "vitamin b12": "MECOBALAMIN", "vitamin d3": "CHOLECALCIFEROL", "vitamin d": "CHOLECALCIFEROL", "vit d3": "CHOLECALCIFEROL", "vit d": "CHOLECALCIFEROL", "vitamin c": "VITAMIN C", "ascorbic acid": "VITAMIN C",
  metformin: "METFORMIN", mtx: "METHOTREXATE", methotrexate: "METHOTREXATE", alendronate: "ALENDRONIC ACID", hctz: "HYDROCHLOROTHIAZIDE", dicycloverine: "DICYCLOMINE", valproate: "VALPROATE", "sodium valproate": "VALPROATE", "valproic acid": "VALPROATE", adrenaline: "ADRENALINE", epinephrine: "ADRENALINE",
  racecadotril: "RACECADOTRIL", "रेसकाडोट्रिल": "RACECADOTRIL", "रेसिकाडोट्रिल": "RACECADOTRIL", tt: "TETANUS TOXOID", tetanus: "TETANUS TOXOID", "tetanus toxoid": "TETANUS TOXOID", "tetanus injection": "TETANUS TOXOID", arv: "RABIES VACCINE", "rabies vaccine": "RABIES VACCINE", zinc: "ZINC SULPHATE", "zinc sulphate": "ZINC SULPHATE", "zinc sulfate": "ZINC SULPHATE", "ओआरएस": "ORAL REHYDRATION SALTS", "ओ आर एस": "ORAL REHYDRATION SALTS", "ஓஆர்எஸ்": "ORAL REHYDRATION SALTS",
  lignocaine: "LIGNOCAINE", lidocaine: "LIGNOCAINE", ors: "ORAL REHYDRATION SALTS", iron: "FERROUS FUMARATE", penicillin: "BENZYLPENICILLIN", insulin: "INSULIN", budesonide: "BUDESONIDE", morphine: "MORPHINE", "cefpodoxime proxetil": "CEFPODOXIME",
};
export const INGREDIENT_ALIASES = ALIASES;

const NLEM = (nlemData as { name: string; forms: string; page: number }[]).map((r) => ({ ...r, plainName: r.name.replace(/\([A-Z]\)|\(.*?\)/g, " ").replace(/\s+/g, " ").trim() }));

/** The national essential list's own name for one ingredient, when it isn't a combination. */
const NLEM_NAMES = [...new Set(NLEM.filter((r) => !/\+/.test(r.name) && r.plainName.length > 3).map((r) => r.plainName))];

/** Sounds that a listener can swap at the start of a name. */
const START = ["bpvf", "td", "kg", "szjC", "mn", "lr", "aeiou", "hi"];
const startOf = (snd: string) => START.findIndex((g) => g.includes(snd[0]));
/** Tamil writes these pairs with one letter. */
const tamilFold = (snd: string) => snd.replace(/d/g, "t").replace(/g/g, "k").replace(/b/g, "p").replace(/[jzC]/g, "s");
const isTamil = (text: string) => /[\u0B80-\u0BFF]/.test(text);
const SLOW = /[\s-]+(xl|sr|xr|er|cr|pr|la|mr|retard|od)$/i;

const GENERIC_KEYS = new Set([...Object.keys(ALIASES).filter((a) => a.length > 3), ...NLEM_NAMES].map(key));
const isGenericName = (name: string) => GENERIC_KEYS.has(key(name));

function build(rows: Product[], keys = rows.map((p) => key(p.name))): MedicineList {
  const byKey = new Map<string, Product[]>();
  rows.forEach((p, i) => {
    const l = byKey.get(keys[i]);
    if (l) l.push(p);
    else byKey.set(keys[i], [p]);
  });
  // Built on the first unclear name, because most visits never need it.
  let sounds: { s: string; common: boolean; products: Product[] }[][] | null = null;
  const soundIndex = () => {
    if (sounds) return sounds;
    sounds = [...START.map(() => []), []];
    for (const products of byKey.values()) {
      const snd = sound(products[0].name);
      if (snd) sounds[startOf(snd) < 0 ? START.length : startOf(snd)].push({ s: snd, common: products.some((p) => p.common), products });
    }
    // Generic names too, so "Paracetomol" finds paracetamol.
    for (const name of new Set([...NLEM_NAMES, ...Object.keys(ALIASES)])) {
      const snd = sound(name);
      if (name.length > 4 && !byKey.has(key(name))) sounds[startOf(snd) < 0 ? START.length : startOf(snd)].push({ s: snd, common: true, products: generic(name) });
    }
    return sounds;
  };
  let ingredientIndex: Map<string, Product[]> | null = null;
  const byIngredient = () => {
    if (!ingredientIndex) {
      ingredientIndex = new Map();
      for (const p of rows) {
        const ings = p.ingredients;
        if (ings.length > 2) continue;
        const k = [...ings].sort().join("+");
        const l = ingredientIndex.get(k);
        if (l) l.push(p);
        else ingredientIndex.set(k, [p]);
      }
    }
    return ingredientIndex;
  };
  const generic = (heard: string): Product[] => {
    const slow = SLOW.exec(heard.trim());
    const name = slow ? heard.trim().slice(0, slow.index) : heard.trim();
    const upper = name.toUpperCase();
    const essential = NLEM_NAMES.find((n) => key(n) === key(name));
    const set = ALIASES[plain(name).trim()] ?? ALIASES[name.toLowerCase()] ?? essential?.toUpperCase() ?? (byIngredient().has(upper) ? upper : undefined);
    if (!set) return [];
    const ingredients = set.split("+");
    const same = (byIngredient().get([...ingredients].sort().join("+")) ?? []).filter((p) => p.status !== "u" && (!slow || p.form.endsWith("~")));
    const label = titleCase(set.replace("+", " and ")) + (slow ? ` ${slow[1].toUpperCase()}` : "");
    const forms = new Map<string, Product>();
    for (const p of same) {
      const f = slow ? p.form : p.form.replace("~", "");
      const g = forms.get(f) ?? { name: label, maker: "", ingredients: p.ingredients, form: f, strengths: [], status: "g" as const, full: false, common: true };
      for (const st of p.strengths) if (!g.strengths.some((x) => sameStrength(x, st))) g.strengths.push(st);
      forms.set(f, g);
    }
    if (!forms.size) forms.set("", { name: label, maker: "", ingredients, form: "", strengths: [], status: "g", full: false, common: true });
    return [...forms.values()];
  };
  const memoExact = new Map<string, Product[]>();
  const memoNear = new Map<string, { product: Product; score: number }[]>();
  return {
    size: rows.length,
    exact(name) {
      const k = key(name);
      if (!k) return [];
      let hit = memoExact.get(k);
      if (!hit) {
        // Some makers sell a brand called just "Paracetamol". The generic name means the generic.
        hit = isGenericName(name) ? generic(name) : [];
        if (!hit.length) hit = byKey.get(k) ?? generic(name);
        memoExact.set(k, hit);
      }
      return hit;
    },
    withIngredient: (i) => byIngredient().get(i) ?? [],
    near(name) {
      const s = sound(name);
      if (s.length < 3) return [];
      let hit = memoNear.get(isTamil(name) ? `ta:${s}` : s);
      if (!hit) {
        const found: { product: Product; score: number }[] = [];
        const tamil = isTamil(name);
        const said = tamil ? tamilFold(s) : s;
        const index = soundIndex();
        const group = startOf(s);
        index.forEach((bucket, g) => {
          for (const n of bucket) {
            if (Math.abs(n.s.length - s.length) > 3) continue;
            // Outside the common set, only names that start alike are worth the time.
            if (!n.common && g !== group && !(tamil && [0, 1, 2, 3].includes(g))) continue;
            const score = alike(said, tamil ? tamilFold(n.s) : n.s);
            if (score >= (n.common ? 0.74 : 0.86)) for (const product of n.products) found.push({ product, score });
          }
        });
        hit = found.sort((a, b) => b.score - a.score).slice(0, 60);
        memoNear.set(isTamil(name) ? `ta:${s}` : s, hit);
      }
      return hit;
    },
  };
}

const COMMON_ROWS = (commonData as { rows: string }).rows.split("\n").map(readRow).filter((p): p is Product => !!p);

/** The set that ships with the app: brands a general physician uses most, plus clashes and gaps. */
export const commonList: MedicineList = build(COMMON_ROWS);

/** Consonants only, with the ones a listener swaps folded together. */
const bones = (snd: string) => snd.replace(/[aeiou9]/g, "").replace(/d/g, "t").replace(/g/g, "k").replace(/[bfv]/g, "p").replace(/[zjC]/g, "s").replace(/n/g, "m").replace(/(.)\1+/g, "$1");
let boneSet: Set<string> | null = null;
/** A fast no: false when nothing in the common set has these consonants, so most words skip the slow search. */
export function couldBeMedicine(words: string): boolean {
  boneSet ??= new Set([...COMMON_ROWS.map((p) => p.name), ...NLEM_NAMES, ...Object.keys(ALIASES)].map((n) => bones(sound(n))).filter((b) => b.length > 1));
  return boneSet.has(bones(sound(spellOut(words))));
}

export type NationalFile = { release: string; ingredients: string[]; makers: string[]; rows: string };
/** The common set with every row of the national list behind it. */
export function withNational(file: NationalFile): MedicineList {
  const byName = new Map<string, Product[]>();
  for (const p of COMMON_ROWS) byName.set(key(p.name), [...(byName.get(key(p.name)) ?? []), p]);
  const rows: Product[] = [...COMMON_ROWS];
  const keys: string[] = COMMON_ROWS.map((p) => key(p.name));
  for (let at = 0; at < file.rows.length; ) {
    const next = file.rows.indexOf("\n", at);
    const end = next < 0 ? file.rows.length : next;
    const row = new NationalRow(file.rows.slice(at, file.rows.indexOf("\t", at)), at, end, file);
    at = end + 1;
    const k = key(row.name);
    // Already in the common set. Keep only a different medicine sold under the same name.
    if (byName.get(k)?.some((p) => share(p.ingredients, row.ingredients))) continue;
    rows.push(row);
    keys.push(k);
  }
  return build(rows, keys);
}

/** Reads itself only when asked, because the full table has 79,000 rows and a visit needs a few. */
class NationalRow implements Product {
  status = "n" as const;
  full = false;
  common = false;
  private cells?: string[];
  private read?: Strength[];
  constructor(readonly name: string, private readonly at: number, private readonly end: number, private readonly file: NationalFile) {}
  private cell(i: number) {
    return (this.cells ??= this.file.rows.slice(this.at, this.end).split("\t"))[i];
  }
  get maker() {
    return this.file.makers[Number(this.cell(1))];
  }
  get ingredients() {
    return this.cell(2).split(",").map((i) => this.file.ingredients[Number(i)]);
  }
  get form() {
    return this.cell(3);
  }
  get strengths() {
    return (this.read ??= this.cell(4).split(" ").map(readStrength).filter((s): s is Strength => !!s));
  }
}

// ---------- Strengths ----------

export const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));
/** Salbutamol and levosalbutamol count as the same medicine here. */
const kin = (x: string, y: string) => x === y || x === `LEVO${y}` || y === `LEVO${x}`;
const share = (a: string[], b: string[]) => a.some((x) => b.some((y) => kin(x, y)));
const close = (a: number, b: number) => Math.abs(a - b) <= Math.max(a, b) * 0.001;
const sameStrength = (a: Strength, b: Strength) => a.per === b.per && a.parts.length === b.parts.length && a.parts.every((p, i) => close(p.value, b.parts[i].value) && (p.unit === b.parts[i].unit || (p.unit !== "iu" && p.unit !== "%" && b.parts[i].unit !== "iu" && b.parts[i].unit !== "%")));
/** The list may write 250 mcg where the doctor said 0.25. Print it the way it was said. */
export const asHeard = (s: Strength, said: SaidStrength): Strength =>
  said.unit === "mcg" || !s.parts.some((p) => p.unit === "mcg" && said.amounts.some((n) => close(n, p.value))) ? s : { ...s, parts: s.parts.map((p) => (p.unit === "mcg" ? { ...p, unit: "mg" } : p)) };

const num = (n: number) => String(Number(n.toPrecision(6)));
function partText(p: Part): string {
  if (p.unit === "mcg") return `${num(p.value * 1000)} mcg`;
  if (p.unit === "iu") return `${num(p.value)} IU`;
  if (p.unit === "%") return `${num(p.value)}%`;
  if (p.unit === "meq") return `${num(p.value)} mEq`;
  return `${num(p.value)} ${p.unit}`;
}
/** What to print: "650 mg", "50 mcg", "625 mg", "40 mg + 12.5 mg", "250 mg/5 ml". */
export function strengthText(s: Strength): string {
  const total = s.parts.every((p) => p.unit === "mg") ? s.parts.reduce((sum, p) => sum + p.value, 0) : NaN;
  const body = s.parts.length > 1 && s.label && close(Number(s.label), total) ? `${s.label} mg` : s.parts.map(partText).join(" + ");
  return s.per ? `${body}/${s.per === 1 ? "" : `${num(s.per)} `}ml` : body;
}

const UNIT_OF: Record<SaidStrength["unit"], Part["unit"] | null> = { "": null, mg: "mg", mcg: "mcg", iu: "iu", "%": "%", meq: "meq" };

/** How the said strength sits against one that exists. "unit" means the number fits and the unit is a thousand out. */
export function fits(s: Strength, said: SaidStrength): "yes" | "unit" | "no" {
  if (said.per !== null && s.per !== null && said.per !== s.per) return close(said.amounts[0] / said.per, s.parts[0].value / s.per) ? "yes" : "no";
  if (said.per !== null && s.per === null) return "no";
  const asPart = (n: number): Part[] => {
    const u = UNIT_OF[said.unit];
    if (u === "mcg") return [{ value: n / 1000, unit: "mcg" }];
    if (u) return [{ value: n, unit: u }];
    return [{ value: n, unit: "mg" }, { value: n / 1000, unit: "mcg" }, { value: n, unit: "iu" }, { value: n, unit: "%" }];
  };
  const massy = (u: Part["unit"]) => u === "mg" || u === "mcg";
  const partFits = (p: Part, n: number) => asPart(n).some((q) => close(p.value, q.value) && (p.unit === q.unit || (massy(p.unit) && massy(q.unit))));
  const mg = s.parts.every((p) => p.unit === "mg") ? s.parts.reduce((sum, p) => sum + p.value, 0) : NaN;
  if (said.amounts.length === 1) {
    const n = said.amounts[0];
    // 0.5% is 5 mg in each ml, and either way of writing it may be the one on the pack.
    if (s.per !== null && s.parts.length === 1 && s.parts[0].unit === "mg" && (said.unit === "%" || (said.unit === "" && n < 5)) && close(s.parts[0].value / s.per, n * 10)) return "yes";
    if (s.parts.some((p) => partFits(p, n)) || (said.unit !== "mcg" && close(mg, n)) || (s.label && Number(s.label) === n)) return "yes";
    if (said.unit === "mg" || said.unit === "mcg") if (s.parts.some((p) => massy(p.unit) && (close(p.value * 1000, n) || close(p.value, n)))) return "unit";
    return "no";
  }
  return said.amounts.every((n) => s.parts.some((p) => partFits(p, n))) ? "yes" : "no";
}

const ORAL = new Set(["tablet", "capsule", "syrup", "drops", "sachet"]);
const LIQUID = new Set(["syrup", "drops"]);
export const sameForm = (a: string, b: string) => {
  const x = a.replace("~", "");
  const y = b.replace("~", "");
  return x === y || !x || !y || (LIQUID.has(x) && LIQUID.has(y)) || (["tablet", "capsule"].includes(x) && ["tablet", "capsule"].includes(y)) || (["inhaler", "respule"].includes(x) && ["inhaler", "respule"].includes(y)) || (["eye", "ear"].includes(x) && ["eye", "ear"].includes(y)) || (["cream", "ointment", "gel", "skin"].includes(x) && ["cream", "ointment", "gel", "skin"].includes(y));
};

// ---------- Matching ----------

export type MatchOptions = {
  strength?: SaidStrength | null;
  form?: string | null;
  /** Names on the previous visit's prescription. */
  previous?: string[];
  habits?: Habits;
  list?: MedicineList;
};
export type Match = {
  status: "ok" | "ask" | "unknown";
  /** clash: one name, different medicines. near: sounds like something else. unconfirmed: we couldn't check what is in it. family: last visit had a close variant. */
  why?: "clash" | "near" | "unconfirmed" | "family";
  name: string;
  ingredients: string[];
  products: Product[];
  question?: string;
  choices?: Choice[];
};

/** Letters read aloud after a brand name, such as "टेल्मा एच". */
const SPELLED: Record<string, string> = {
  एच: "H", डी: "D", पी: "P", एएम: "AM", सीटी: "CT", एलसी: "LC", जीपी: "GP", एसपी: "SP", एसआर: "SR", एवी: "AV", एलएस: "LS", सीवी: "CV", ओडी: "OD", एम: "M", एफ: "F", एल: "L", प्लस: "Plus", फोर्ट: "Forte",
  எச்: "H", ஹெச்: "H", டி: "D", பி: "P", ஏஎம்: "AM", சிடி: "CT", எல்சி: "LC", ஜிபி: "GP", எஸ்பி: "SP", பிளஸ்: "Plus",
};
function spellOut(name: string): string {
  const [first, ...rest] = name.split(/\s+/);
  return [first, ...rest.map((w) => SPELLED[w] ?? w)].join(" ");
}

/**
 * True when another listener's spelling is this same medicine, such as "Dollo" or "Pantap".
 * False when it is just as close to a different one, so "Omes" is Omez but "Olmez" is not.
 */
export function sameByEar(words: string, name: string, ingredients: string[], list: MedicineList): boolean {
  const said = withoutForm(isIndic(words) ? spellOut(cleanName(words, list)) : cleanName(words, list));
  const known = isIndic(said) ? [] : list.exact(said);
  // The generic name counts as the same medicine as its brand. Another brand does not.
  if (known.length) return known.some((p) => sameSet(p.ingredients, ingredients) && (key(p.name) === key(name) || p.status === "g"));
  const mine = alike(sound(said), sound(name));
  if (mine < 0.8) return false;
  // Rare brands count only when they are spelled out exactly, which the line above already caught.
  return !list.near(said).some((n) => n.product.common && key(n.product.name) !== key(name) && !sameSet(n.product.ingredients, ingredients) && n.score > mine - 0.06);
}

/** Everyday words that also sound like a brand. They always ask. */
export const EVERYDAY = "tell|me|time|times|the|and|for|doctor|pain|fever|cold|cough|one|two|day|days|night|food|tablet|please|okay|ok|all|also|with|will|can|you|pan|happy|alex|remo|act|sun|met|same|then|take|give|see|come|call|sugar|water|milk|main|hai|haan|nahi|aur|lena|dena|kal|aaj|raat|subah|shaam|din|baar|goli|dawa|dawai|theek|accha|bas|pet|sar|dard";

const titleCase = (s: string) => s.toLowerCase().replace(/(^|[\s+(-])([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase());
const generics = (p: string[]) => p.join(" + ");
export const nameChoice = (p: Product): Choice => ({ label: p.name, detail: generics(p.ingredients), value: `${p.name} (${generics(p.ingredients)})` });

/** "Tabdolo" and "Tag Dolo" are "Tab Dolo" run together or misheard. */
const GLUED = /^(?:tab|tabs|tag|tap|tablet|cap|caps|cab|capsule|syp|syr|syrup|sirap|inj|injection)[\s.-]*(?=[a-z]{3})/i;
export const withoutForm = (name: string) => name.trim().replace(GLUED, "");

/** Takes the form and the strength off the words around a name. Digits that belong to the name stay. */
export function cleanName(heard: string, list: MedicineList): string {
  const whole = heard.trim();
  if (list.exact(whole).length) return whole;
  const t = tokens(whole);
  const keep = t.filter((x) => !find(` ${x.c} `, FORM_WORDS) && !strengthUnit(x.c));
  while (keep.length > 1 && keep[keep.length - 1].n !== undefined) keep.pop();
  while (keep.length > 1 && keep[keep.length - 1].n === undefined && /^[^\p{L}\p{N}]$/u.test(keep[keep.length - 1].c)) keep.pop();
  if (!keep.length) return whole;
  const cleaned = whole.slice(keep[0].start, keep[keep.length - 1].end);
  if (list.exact(cleaned).length) return cleaned;
  const bare = withoutForm(cleaned);
  if (bare !== cleaned && list.exact(bare).length) return bare;
  // "Dolo 650 tablet" and "Telma 40 H": drop numbers in the middle too.
  const words = keep.filter((x) => x.n === undefined).map((x) => whole.slice(x.start, x.end)).join(" ");
  return list.exact(words).length ? words : cleaned;
}

export function matchMedicine(heard: string, opts: MatchOptions = {}): Match {
  const list = opts.list ?? commonList;
  const unknown: Match = { status: "unknown", name: heard.trim(), ingredients: [], products: [] };
  if (!key(heard)) return unknown;

  // A tapped choice names its ingredients, as in "Biopride (GLIMEPIRIDE)".
  const picked = /^(.*?)\s*\(([A-Z0-9 ,+/.-]+)\)\s*$/.exec(heard.trim());
  if (picked) {
    const ings = picked[2].split("+").map((x) => x.trim());
    const products = list.exact(picked[1]).filter((p) => sameSet(p.ingredients, ings));
    return { status: "ok", name: picked[1].trim(), ingredients: ings, products };
  }

  const name = isIndic(heard) ? spellOut(cleanName(heard, list)) : cleanName(heard, list);
  const strengthOk = (p: Product) => !opts.strength || !p.strengths.length || p.strengths.some((s) => fits(s, opts.strength!) !== "no");
  const formOk = (p: Product) => !opts.form || sameForm(p.form, opts.form);
  // "Tablet" with no name after it is not the brand Rablet.
  if (tokens(name).every((t) => find(` ${t.c} `, `${FORM_WORDS}|medicine|medicines|dawa|dawai|goli|marundhu|maathirai`))) return { ...unknown, name: name || heard.trim() };
  // Hindi and Tamil spellings only narrow the sound down, so they never count as an exact name.
  const exact = isIndic(name) ? [] : list.exact(name);
  if (exact.length) return settle(exact, name, opts, strengthOk, formOk, list);

  // What this doctor taught the pad comes first, and is always asked. "Omes" was Omez last time, and may be Olmez today.
  const taught = opts.habits ? Object.entries(opts.habits.corrections).find(([k]) => key(k) === key(name))?.[1] : undefined;
  if (taught) {
    const products = list.exact(taught);
    if (products.length) {
      const settled = settle(products, taught, opts, strengthOk, formOk, list);
      return settled.status === "ok" ? { ...settled, status: "ask", why: "near", question: `${products[0].name}?`, choices: [nameChoice(products[0]), { label: `Keep "${heard.trim()}"`, value: heard.trim() }] } : settled;
    }
  }

  const s = sound(name);
  const everyday = tokens(name).every((t) => t.n !== undefined || find(` ${t.c} `, EVERYDAY));
  const pool = new Map<string, { product: Product; score: number; heardAs: number }>();
  for (const { product, score } of list.near(name)) {
    const id = `${key(product.name)}|${[...product.ingredients].sort().join("+")}`;
    let total = score;
    if (opts.previous?.some((p) => key(p) === key(product.name))) total += 0.12;
    const habit = opts.habits?.medicines.findIndex((m) => key(m) === key(product.name)) ?? -1;
    if (habit >= 0) total += habit < 20 ? 0.08 : 0.05;
    if (product.common) total += 0.15;
    if (opts.strength && product.strengths.length) total += strengthOk(product) ? 0.08 : -0.12;
    if (opts.form && !formOk(product)) total -= 0.12;
    if (product.name[0]?.toLowerCase() !== name[0]?.toLowerCase() && !isIndic(name)) total -= 0.03;
    const old = pool.get(id);
    if (!old || total > old.score) pool.set(id, { product, score: total, heardAs: score });
  }
  const ranked = [...pool.values()].sort((a, b) => b.score - a.score || (a.product.name < b.product.name ? -1 : 1));
  const best = ranked[0];
  if (!best || s.length < 3) return { ...unknown, name: name || heard.trim() };

  // A lookalike is only offered when it could be the medicine: close in sound, in the form that was said, and sold in the strength that was said.
  const could = (r: { product: Product; heardAs: number }) => r.heardAs >= 0.8 && formOk(r.product) && (r.heardAs >= 0.9 || strengthOk(r.product));
  if (!ranked.some(could)) return { ...unknown, name: name || heard.trim() };
  const rival = ranked.find((r) => r !== best && !sameSet(r.product.ingredients, best.product.ingredients) && r.score > best.score - 0.1);
  // Hindi and Tamil write the English letter A as ए and ஏ, so "एटोरवा" is Atorva.
  const letterA = /^[एஏஎ]/.test(name) ? alike(`a${s.slice(1)}`, sound(best.product.name)) : 0;
  const scriptOnly = isIndic(name) && Math.max(best.heardAs, letterA) >= 0.85;
  if (!rival && !everyday && (best.heardAs === 1 || scriptOnly) && strengthOk(best.product)) {
    const settled = settle(list.exact(best.product.name), best.product.name, opts, strengthOk, formOk, list);
    return settled;
  }
  const seen = new Set<string>();
  const top = ranked.filter((r) => {
    const k = key(r.product.name);
    if (seen.has(k) || !could(r) || r.score < best.score - 0.25) return false;
    seen.add(k);
    return true;
  }).slice(0, 3);
  return {
    status: "ask", why: "near", name: heard.trim(), ingredients: [], products: [],
    question: top.length > 1 ? `${top.slice(0, 2).map((r) => r.product.name).join(" or ")}?` : `${top[0].product.name}?`,
    choices: [...top.map((r) => nameChoice(r.product)), { label: `Keep "${heard.trim()}"`, detail: "Not in our list", value: heard.trim() }],
  };
}

function settle(all: Product[], name: string, opts: MatchOptions, strengthOk: (p: Product) => boolean, formOk: (p: Product) => boolean, list: MedicineList): Match {
  // Strength and form decide between two medicines with one name, when only one of them can fit.
  const fit = all.filter((p) => strengthOk(p) && formOk(p));
  // "Medzole 40" fits no Medzole. The one with no strength on file must not win because the others were ruled out.
  const byDefault = !opts.form && !!opts.strength && fit.every((p) => !p.strengths.length) && all.some((p) => p.strengths.length && !sameSet(p.ingredients, fit[0]?.ingredients ?? []));
  let pool = fit.length && !byDefault ? fit : all;
  if (!opts.form) {
    // "Sinarest" alone is the tablet. The same maker's nasal spray, eye drops or injection needs saying.
    const oral = pool.filter((p) => ORAL.has(p.form.replace("~", "")));
    const maker = (p: Product) => p.maker.split(/[\s,.]/)[0].toLowerCase();
    if (oral.length && pool.every((p) => oral.includes(p) || oral.some((o) => maker(o) === maker(p) || !maker(p)))) pool = oral;
  }
  const groups: Product[][] = [];
  for (const p of pool) {
    const g = groups.find((x) => sameSet(x[0].ingredients, p.ingredients));
    if (g) g.push(p);
    else groups.push([p]);
  }
  const first = groups[0][0];
  if (groups.length > 1) {
    const apart = groups.some((a) => groups.some((b) => !share(a[0].ingredients, b[0].ingredients)));
    return {
      status: "ask", why: apart ? "clash" : "near", name: first.name, ingredients: [], products: pool,
      question: `Which ${first.name}?`, choices: groups.slice(0, 5).map((g) => ({ label: `${g[0].name}, ${titleCase(generics(g[0].ingredients))}`, detail: g[0].maker || undefined, value: nameChoice(g[0]).value })),
    };
  }
  const products = all.filter((p) => sameSet(p.ingredients, first.ingredients));
  const match: Match = { status: "ok", name: first.name, ingredients: first.ingredients, products };
  // "Telma" when the last slip said "Telma H".
  const cousin = opts.previous?.find((p) => key(p) !== key(first.name) && key(p).startsWith(key(first.name)) && key(first.name).length >= 3 && plain(p).startsWith(plain(first.name)));
  if (cousin && !opts.previous!.some((p) => key(p) === key(first.name))) {
    const other = list.exact(cousin)[0];
    if (other && !sameSet(other.ingredients, first.ingredients))
      return { ...match, status: "ask", why: "family", question: `${first.name} or ${other.name}, as last time?`, choices: [nameChoice(first), nameChoice(other)] };
  }
  // The brand is real, though no source we may use says what is in it. The line says so quietly, and an allergy still asks.
  if ((opts.form ? products.filter((p) => sameForm(p.form, opts.form!)) : products).every((p) => p.status === "u")) return { ...match, why: "unconfirmed" };
  return match;
}

/** 0.25 mg and 250 mcg are one strength, and so are 0.3% and 3 mg in each ml. Offering both looks like a choice and isn't one. */
export function sameMass(a: Strength, b: Strength): boolean {
  if (a.parts.length !== b.parts.length || (a.label && b.label && a.label !== b.label)) return false;
  const mg = (s: Strength, i: number) => (s.parts[i].unit === "%" ? s.parts[i].value * 10 : ["mg", "mcg"].includes(s.parts[i].unit) ? s.parts[i].value / (s.per ?? 1) : null);
  return a.parts.every((p, i) => { const [x, y] = [mg(a, i), mg(b, i)]; return x === null || y === null ? p.unit === b.parts[i].unit && p.value === b.parts[i].value && a.per === b.per : Math.abs(x - y) < 1e-9 && ((a.per === null) === (b.per === null) || p.unit === "%" || b.parts[i].unit === "%"); });
}

/** Every strength of a brand's liquids. T-Minic drops are five times as strong as T-Minic syrup, so for a child both are offered. */
export const liquidChoices = (products: Product[]): Choice[] => [...new Set(["syrup", "drops"].flatMap((f) => (products.some((p) => p.form === f) ? strengthChoices(products, f).map((c) => c.label) : [])))].map((label) => ({ label, value: label }));

/** Strengths for "drops": the brand's own drops, or the drops other brands of the same medicine have. Never a syrup's, which is several times weaker. */
export function dropChoices(products: Product[], ingredients: string[], list: MedicineList = commonList): Choice[] {
  const own = products.filter((p) => p.form.replace("~", "") === "drops");
  const others = ingredients.length ? list.withIngredient([...ingredients].sort().join("+")).filter((p) => p.form.replace("~", "") === "drops" && p.status !== "u") : [];
  return strengthChoices(own.some((p) => p.strengths.length) ? own : others, "drops");
}

/** Strengths to offer: this brand's own, or the ones most brands of this ingredient have. */
export function strengthChoices(products: Product[], form?: string | null, near?: number): Choice[] {
  const seen = new Map<string, Strength>();
  // An injection is offered only when somebody said injection.
  if (!form && products.some((p) => p.form !== "injection")) products = products.filter((p) => p.form !== "injection");
  // "Cap Pan D" is the capsule, though a tablet of the same name exists.
  if (form && products.some((p) => p.form.replace("~", "") === form.replace("~", ""))) products = products.filter((p) => p.form.replace("~", "") === form.replace("~", ""));
  for (const p of products) if (!form || sameForm(p.form, form)) for (const s of p.strengths) if (![...seen.values()].some((x) => sameStrength(x, s) || sameMass(x, s))) seen.set(strengthText(s), s);
  let all = [...seen.entries()];
  if (near !== undefined && all.length > 6) all = all.sort((a, b) => Math.abs(Math.log((a[1].parts[0].value || 1) / near)) - Math.abs(Math.log((b[1].parts[0].value || 1) / near))).slice(0, 5);
  return all.sort((a, b) => a[1].parts[0].value - b[1].parts[0].value).slice(0, 12).map(([label]) => ({ label, value: label }));
}

/** How a number sounds, in the spelling `sound` uses. */
const SPOKEN: [number, string[]][] = [
  [1000, ["tausend", "hajar"]], [100, ["handred", "so"]],
  [90, ["nainti"]], [80, ["eti", "asi"]], [75, ["seventifiv", "pachatar"]], [70, ["seventi"]], [60, ["siksti", "sat"]], [50, ["fifti", "pachas"]], [40, ["forti", "Calis"]], [30, ["terti", "tis"]], [25, ["tventifiv", "paCis"]], [20, ["tventi", "bis"]],
  [15, ["fiftin", "pandra"]], [12.5, ["tvelvpointfiv"]], [12, ["tvelv"]], [10, ["ten", "das"]], [9, ["nain"]], [8, ["et"]], [7.5, ["sevenpointfiv"]], [7, ["seven"]], [6, ["siks"]], [5, ["fiv", "panC"]], [4, ["for"]], [3, ["tri"]], [2.5, ["tupointfiv"]], [2, ["tu"]], [1.25, ["vanpointtufiv"]], [1, ["van"]], [0.5, ["pointfiv"]], [0.25, ["pointtufiv"]],
];
const LETTER: Record<string, string> = { a: "e", b: "bi", c: "si", d: "di", e: "i", f: "ef", g: "ji", h: "eC", i: "ai", j: "je", k: "ke", l: "el", m: "em", n: "en", o: "o", p: "pi", q: "kiu", r: "ar", s: "es", t: "ti", u: "iu", v: "vi", x: "eks", y: "vai", z: "jed" };
const squash = (s: string) => s.replace(/(.)\1+/g, "$1");
/** "six fifty" for 650, "eighty" for 80. */
function spokenForms(n: number): string[] {
  const exact = SPOKEN.find(([v]) => v === n)?.[1];
  if (exact) return exact;
  if (n > 100 && n < 1000 && Number.isInteger(n)) {
    const [h, rest] = [Math.floor(n / 100), n % 100];
    const head = SPOKEN.find(([v]) => v === h)?.[1][0];
    const tail = rest ? spokenForms(rest)[0] : "";
    if (!head || (rest && !tail)) return [];
    return rest ? [head + tail, `${head}handred${tail}`] : [`${head}handred`];
  }
  if (n > 20 && n < 100 && Number.isInteger(n)) {
    const [tens, unit] = [spokenForms(n - (n % 10))[0], spokenForms(n % 10)[0]];
    return tens && unit ? [tens + unit] : [];
  }
  return [];
}
const AFTER_AT = "night|nights|bed|bedtime|morning|noon|afternoon|evening|breakfast|lunch|dinner|meal|meals|the|same|home|least|a|any|each|every|start|end|first|present";
/** Short words that follow a name and are only themselves. "at" and "et" are left out on purpose. */
const NEVER_NUMBER = "it|is|to|or|in|on|he|she|we|be|by|do|so|if|of|up|us|my|i|the|this|that|and|aur|or|bhi|hi|ki|ka|ke|ko|se|ne|le|lo|de|di|ji|na|hai|ho|isi|usi|abhi|aaj|kal|now|new|same|only|sirf|bas|ok|okay|yes|no|haan|nahi|mg|mcg|ml";

/**
 * Strengths that sound like the words after a name, best first. "Telma AT", "Telma et" and "Telma eight tea" are 80.
 * Only ever used to ask.
 */
export function strengthsByEar(after: string, products: Product[]): { strengths: Strength[]; end: number } | null {
  const t = tokens(after).filter((x) => /[\p{L}\p{N}]/u.test(x.c));
  // "Telma at night" says when. "Telma AT subah" can't be English, so it is a number.
  if (!t.length || find(` ${t[0].c} `, `${WHEN_WORDS}|${FORM_WORDS}|${NEVER_NUMBER}`) || (t[0].c === "at" && t[1] && (find(` ${t[1].c} `, AFTER_AT) || /^\d{1,2}:\d\d/.test(after.slice(t[1].start)) || (t[1].n !== undefined && /^\W*(?:(?:am|pm|baje|o'?clock|बजे)(?!\p{L}))/iu.test(after.slice(t[1].end)))))) return null;
  const all: Strength[] = [];
  for (const p of products) for (const s of p.strengths) if (!all.some((x) => sameStrength(x, s))) all.push(s);
  const say = (x: (typeof t)[number]): string[] => {
    if (x.n !== undefined) return spokenForms(x.n).slice(0, 1);
    const word = after.slice(x.start, x.end);
    const letters = /^[a-z]{1,3}$/i.test(word) ? [...word.toLowerCase()].map((c) => LETTER[c]).join("") : null;
    return letters ? [sound(word), letters] : [sound(word)];
  };
  let best: { strengths: Strength[]; end: number; score: number } | null = null;
  let heard = [""];
  for (let n = 0; n < Math.min(3, t.length); n++) {
    if (n > 0 && (find(` ${t[n].c} `, `${WHEN_WORDS}|${FORM_WORDS}|${NEVER_NUMBER}`) || /[,.;\n]/.test(after.slice(t[n - 1].end, t[n].start)))) break;
    const next = say(t[n]);
    if (!next.length) break;
    heard = heard.flatMap((h) => next.map((x) => squash(h + x)));
    const scored = all
      .map((s) => {
        const numbers = [...new Set([Number(s.label) || NaN, ...s.parts.map((p) => (p.unit === "mcg" ? p.value * 1000 : p.value))])].filter((v) => v > 0);
        const score = Math.max(0, ...numbers.flatMap((v) => spokenForms(v)).flatMap((f, i) => heard.map((h) => alike(h, squash(f)) - (i > 0 && h.length < 4 ? 0.02 : 0))));
        return { s, score };
      })
      .sort((a, b) => b.score - a.score);
    const top = scored[0];
    if (top && top.score >= 0.76 && (!best || top.score > best.score)) best = { strengths: scored.filter((x) => x.score >= Math.max(0.76, top.score - 0.1)).map((x) => x.s), end: t[n].end, score: top.score };
  }
  return best && { strengths: best.strengths, end: best.end };
}

/** "653" heard for "650, 3 times" and "5002" for "500, 2 times". Only when the parts really exist. */
export function splitRunTogether(n: number, products: Product[]): { strength: number; times: number } | null {
  if (!Number.isInteger(n) || n < 11) return null;
  const has = (v: number) => products.some((p) => p.strengths.some((s) => fits(s, { amounts: [v], unit: "", per: null }) === "yes"));
  if (has(n)) return null;
  for (const times of [1, 2, 3, 4]) {
    if (n % 10 !== times) continue;
    if (has(n - times)) return { strength: n - times, times };
    if (has((n - times) / 10)) return { strength: (n - times) / 10, times };
  }
  return null;
}

export { parseStrength };
