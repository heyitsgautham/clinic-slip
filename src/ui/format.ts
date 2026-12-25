// Dates and small words, written out by hand so the server and every browser agree.

import { patientLabels, patientText } from "@/domain/patient-text";
import type { Field, Mark, MarkCode, MedicineLine, Patient } from "@/domain/types";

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

export const ageSex = (p: Pick<Patient, "ageYears" | "sex">) => {
  const sex = p.sex === "F" ? "F" : p.sex === "M" ? "M" : p.sex === "other" ? "Other" : "";
  return [p.ageYears === null ? "" : `${p.ageYears} y`, sex].filter(Boolean).join(" / ");
};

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

/** "1-0-1" already says one tablet each time, so "1 tablet" beside it adds nothing and can be misread. */
export const countedByTime = ({ timing, amount }: Pick<MedicineLine, "timing" | "amount">) =>
  timing.value?.kind === "daily" &&
  Math.max(timing.value.morning, timing.value.noon, timing.value.evening, timing.value.night) === amount.value?.value &&
  timing.state !== "check" &&
  amount.state !== "check" &&
  (amount.value.unit === "tablet" || amount.value.unit === "capsule");

/** "No penicillin allergy" is good news, so it must not look like a warning. */
export const isDenied = (text: string) => /^(no|nil|none|denies|not)\b/i.test(text.trim());

/**
 * "Dard ho to" as "If there is pain", because the chemist's half is in English.
 * It uses the same checked table as the patient's half. Words the table doesn't know stay as they were said.
 */
export function conditionInEnglish(line: MedicineLine): Field<string> {
  const { condition } = line;
  if (!condition.text) return condition;
  const sure = <T,>(f: Field<T>): Field<T> => ({ ...f, state: "ok" });
  // Doubts about the rest of the line would turn this into the patient's "check with the doctor".
  const alone: MedicineLine = {
    ...line,
    status: "new",
    name: sure(line.name),
    strength: sure(line.strength),
    amount: sure(line.amount),
    duration: sure(line.duration),
    timing: { ...sure(line.timing), value: null },
  };
  const [first] = patientText(alone, "en").split(".");
  return first === patientLabels("en").askTiming ? condition : { ...condition, text: first };
}
