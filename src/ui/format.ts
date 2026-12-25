// Dates and small words, written out by hand so the server and every browser agree.

import { conditionPhrase, patientText, PHRASES } from "@/domain/patient-text";
import type { Amount, Field, Mark, MarkCode, MedicineLine, Pad, Patient, Timing } from "@/domain/types";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const parts = (iso: string) => {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return { y, m, d, day: new Date(Date.UTC(y, m - 1, d)).getUTCDay() };
};

export const shortDate = (iso: string) => {
  const { d, m } = parts(iso);
  return `${d} ${MONTHS[m - 1]}`;
};
export const longDate = (iso: string) => `${shortDate(iso)} ${parts(iso).y}`;
export const dayDate = (iso: string) => `${DAYS[parts(iso).day]} ${shortDate(iso)}`;

/** Shown beside anything that wasn't said or measured today. */
export const fromDate = (iso: string) => `from ${shortDate(iso)}`;

const YEAR_DAYS = 365.25;

/** An age the way people say it. A baby's is in days or months, because "0.58 y" means nothing to anyone. */
export function ageText(years: number): string {
  const months = Math.round(years * 12);
  if (years < 1 / 12 - 0.001) return plural(Math.round(years * YEAR_DAYS), "day");
  if (months < 12) return plural(months, "month");
  return `${Math.floor(months / 12)} y${months % 12 ? ` ${plural(months % 12, "month")}` : ""}`;
}

/** "45", "0.5", "8 months", "1 y 6 months", "10 days". Null when empty, undefined when it isn't an age. */
export function parseAge(text: string): number | null | undefined {
  const t = text.trim().toLowerCase().replace(",", ".");
  if (!t) return null;
  const said =
    /^(?:([\d.]+) *(?:y|yrs?|years?))?(?: *([\d.]+) *(?:m|mo|mths?|months?))?(?: *([\d.]+) *(?:w|wks?|weeks?))?(?: *([\d.]+) *(?:d|days?))?(?: *old)?$/.exec(
      /^[\d.]+$/.test(t) ? `${t}y` : t,
    );
  if (!said) return undefined;
  const [y, m, w, d] = said.slice(1).map((n) => (n === undefined ? 0 : Number(n)));
  const years = y + m / 12 + (w * 7 + d) / YEAR_DAYS;
  return years > 0 && years <= 120 ? years : undefined;
}

/** "14" or "14.5 kg". Null when empty, undefined when it isn't a weight in kg. */
export function parseWeight(text: string): number | null | undefined {
  const t = text.trim().toLowerCase().replace(",", ".");
  if (!t) return null;
  const kg = Number(/^(\d+(?:\.\d+)?) *(?:kgs?|kilos?)?$/.exec(t)?.[1]);
  return kg >= 0.3 && kg <= 300 ? kg : undefined;
}

export const sexText = (sex: Patient["sex"]) => (sex === "other" ? "Other" : (sex ?? ""));

export const ageSex = (p: Pick<Patient, "ageYears" | "sex">) =>
  [p.ageYears === null ? "" : ageText(p.ageYears), sexText(p.sex)].filter(Boolean).join(" / ");

export const VITALS = [
  { key: "bp", label: "BP", unit: "", hint: "138/86" },
  { key: "pulse", label: "Pulse", unit: "/min", hint: "78" },
  { key: "tempF", label: "Temp", unit: " °F", hint: "98.4" },
  { key: "spo2", label: "SpO2", unit: "%", hint: "98" },
  { key: "sugar", label: "Sugar", unit: " mg/dL", hint: "142" },
] as const;

export const vitalsLine = (v: Patient["vitals"]) => VITALS.flatMap(({ key, label, unit }) => (v[key] ? [`${label} ${v[key]}${unit}`] : []));

/** Ready reasons for keeping a stopped line. The doctor can always type their own. */
export const REASONS: Partial<Record<MarkCode, string[]>> = {
  allergy: ["Has taken it safely since", "Not a true allergy"],
  "two-medicines": ["Chemist will be told which"],
  "impossible-strength": ["This strength is right"],
  "dose-too-high": ["High dose is intended"],
  "weekly-as-daily": ["Daily is intended"],
  "child-dose": ["Dose worked out by hand"],
};

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export const isOpenStop = (m: Mark) => m.level === "stop" && !m.kept;

export const inDays = (days: number) => (days === 1 ? "Tomorrow" : `In ${days} days`);

/** Units that the pattern of the day already counts, so saying them again can only be misread. */
const COUNTED = new Set<Amount["unit"]>(["tablet", "capsule", "unit", "puff", "drop"]);

const countedByTime = ({ timing, amount }: Pick<MedicineLine, "timing" | "amount">) =>
  timing.value?.kind === "daily" &&
  amount.value !== null &&
  COUNTED.has(amount.value.unit) &&
  Math.max(timing.value.morning, timing.value.noon, timing.value.evening, timing.value.night) === amount.value.value;

/** When and how much, said once. "0-0-14, 14 units" becomes "0-0-14 units", and "1-0-1, 1 tablet" becomes "1-0-1". */
export function howMuch(line: Pick<MedicineLine, "timing" | "amount" | "asSaid">): { timing: Field<Timing>; amount: Field<Amount> | null } {
  const { amount } = line;
  // Words we couldn't place may change when it is taken, so the pattern beside them can't look settled.
  const timing: Field<Timing> = line.asSaid?.state === "check" && line.timing.text ? { ...line.timing, state: "check" } : line.timing;
  if (!countedByTime(line)) return { timing, amount };
  if (amount.value?.unit === "unit") {
    const state = amount.state === "check" ? "check" : timing.state;
    return { timing: { ...timing, text: `${timing.text} units`, state }, amount: null };
  }
  // A count of tablets that is still a question has to be seen to be asked about.
  return { timing, amount: amount.state === "check" || line.timing.state === "check" ? amount : null };
}

/** Our own phrases start with a capital. After a comma they don't. The doctor's words are never touched. */
export const midLine = (text: string) => text.replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase());

/**
 * Whether a missing strength is worth a gap to fill.
 * The rules ask for one only when the medicine comes in several, so a combination or a cream with one fixed strength has none.
 */
export const needsStrength = (line: MedicineLine) =>
  Boolean(line.strength.question) || (!line.generic && !/cream|gel|lotion|ointment|powder|spray|balm|soap|shampoo/i.test(line.form.text));

/** What a person takes, by name, from their last prescription. */
export const medicinesOf = (pad: Pad) =>
  pad.medicines
    .filter((m) => m.status !== "stopped" && m.status !== "cancelled")
    .map((m) => [m.name.text, m.strength.text].filter(Boolean).join(" "))
    .filter(Boolean);

export const knownAllergies = (pad: Pad) => pad.allergies.filter((a) => !isDenied(a.text)).map((a) => a.text);

/** "No penicillin allergy" is good news, so it must not look like a warning. */
export const isDenied = (text: string) => /^(no|nil|none|denies|not)\b/i.test(text.trim());

/**
 * "Dard ho to" as "If there is pain", because the chemist's half is in English.
 * It says what the patient's half says, so the two can't disagree. Words the checked phrases don't fully cover stay as they were said.
 */
export function conditionInEnglish(line: MedicineLine): Field<string> {
  const { condition } = line;
  const key = conditionPhrase(condition.text);
  if (!key) return condition;
  const sure = <T>(f: Field<T>): Field<T> => ({ ...f, state: "ok" });
  // Doubts about the rest of the line would turn this into the patient's "check with the doctor".
  const alone: MedicineLine = {
    ...line,
    status: "new",
    name: sure(line.name),
    strength: sure(line.strength),
    amount: sure(line.amount),
    duration: sure(line.duration),
    timing: sure(line.timing),
    asSaid: undefined,
  };
  const phrase = PHRASES.en[key];
  // "For fever" beside three times a day is a reason, not an "if", and the patient's half knows the difference.
  return patientText(alone, "en").includes(phrase) ? { ...condition, text: phrase } : condition;
}
