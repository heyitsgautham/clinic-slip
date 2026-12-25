// Whose page this is. A page belongs to one person from the moment anything is on it.

import { alike, sound } from "@/domain/text";
import type { Evidence, Pad, Patient } from "@/domain/types";
import { secondPatientAt, type Visit } from "./visit";

const words = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter(Boolean);

/** The same name, whatever the capitals and full stops. */
export const sameName = (a: string, b: string) => words(a).join(" ") === words(b).join(" ") && words(a).length > 0;

/** "Asha", "Asha K." and "Asha Kumari" could be one person, so they are worth asking about. */
export function couldBe(a: string, b: string): boolean {
  const [x, y] = [words(a), words(b)];
  const n = Math.min(x.length, y.length);
  if (!n) return false;
  const fits = (p: string, q: string) => p === q || (p.length === 1 && q.startsWith(p)) || (q.length === 1 && p.startsWith(q));
  return x[0] === y[0] && x.slice(0, n).every((w, i) => fits(w, y[i]));
}

/** Below this, two words don't sound like one name. "Bhosle" for "Bhonsale" is 0.7, and "Suresh" for "Ramesh" is 0.4. */
const NAME_BY_EAR = 0.65;

/** A name a listener could have spelled another way. Every word has to sound like its partner. */
function soundsLike(a: string, b: string): boolean {
  const [x, y] = [words(a), words(b)];
  return x.length > 0 && x.length === y.length && x.every((w, i) => alike(sound(w), sound(y[i])) >= NAME_BY_EAR);
}

/** Names that could be one person's, by spelling or by ear. */
export const nameNear = (a: string, b: string) => couldBe(a, b) || soundsLike(a, b);

/**
 * Whether two people are worth asking about.
 * The same name always is. One that only sounds alike needs the same age too, and a sex that doesn't disagree,
 * because the print waits for the answer.
 */
export function mayBe(a: Pick<Patient, "name" | "ageYears" | "sex">, b: Pick<Patient, "name" | "ageYears" | "sex">): boolean {
  if (couldBe(a.name, b.name)) return true;
  if (a.ageYears === null || b.ageYears === null || Math.abs(a.ageYears - b.ageYears) > 1) return false;
  return (!a.sex || !b.sex || a.sex === b.sex) && soundsLike(a.name, b.name);
}

const YEAR_MS = 365.25 * 86_400_000;
const yearsBetween = (from: string, to: string) => Math.max(0, (Date.parse(to) - Date.parse(from)) / YEAR_MS);

/** An age from an earlier visit, moved on to today. A baby's is kept to the month, because a dose can depend on it. */
export function agedBy(ageYears: number | null, from: string, to: string): number | null {
  if (ageYears === null) return null;
  const now = ageYears + yearsBetween(from, to);
  return ageYears < 3 ? Math.round(now * 12) / 12 : Math.floor(now);
}

/** The patient box: what the doctor typed, then what was said today, then the last visit's weight. */
export type Who = Patient & {
  /** Set when a value was heard but is still in doubt. */
  doubt: { name?: boolean; ageYears?: boolean; sex?: boolean; weightKg?: boolean };
  /** The date of a weight that wasn't taken today. */
  weightSince?: string;
};

export function whoIs(visit: Visit, pad: Pick<Pad, "who">): Who {
  const typed = visit.patient;
  const heard = pad.who ?? {};
  const said = visit.proposal.patient;
  const weightToday = typed.weightKg ?? heard.weightKg?.value ?? said.weightKg;
  const old = weightToday === null ? visit.weightFrom : undefined;
  return {
    ...typed,
    name: typed.name || heard.name?.text || "",
    ageYears: typed.ageYears ?? heard.ageYears?.value ?? said.ageYears,
    sex: typed.sex ?? heard.sex?.value ?? null,
    weightKg: weightToday ?? old?.kg ?? null,
    weightSince: old?.since,
    doubt: {
      name: !typed.name && heard.name?.state === "check",
      ageYears: typed.ageYears === null && heard.ageYears?.state === "check",
      sex: !typed.sex && heard.sex?.state === "check",
      weightKg: typed.weightKg === null && heard.weightKg?.state === "check",
    },
  };
}

/** True once anything on the page is about somebody. An earlier slip counts, because its allergies are on the page too. */
export const hasContent = (visit: Visit): boolean =>
  visit.segments.length + visit.edits.length > 0 || visit.previous !== null || Object.values(visit.patient.vitals).some(Boolean);

/**
 * Whether giving this page to someone else needs a question first.
 * Putting a first name on an unprinted page is naming it, not handing it over.
 */
export function mustAsk(visit: Visit, nameNow: string, next: { name: string; patientId?: string }): boolean {
  const picked = next.patientId !== undefined && next.patientId !== visit.patient.id;
  const renamed = Boolean(next.name.trim()) && !sameName(nameNow, next.name);
  if (!picked && !renamed) return false;
  if (!hasContent(visit) && !visit.printedAt) return false;
  if (visit.printedAt) return true;
  if (nameNow.trim()) return renamed;
  return picked;
}

const SAME_BY_EAR = 0.7;

/** Where somebody else seems to have sat down: the reader or the rules noticed it, or a name was said that isn't this patient's. */
export function someoneElseAt(visit: Visit, pad: Pick<Pad, "who" | "marks">): Evidence | null {
  if (visit.samePatient) return null;
  const noticed = pad.marks.find((m) => !m.lineIds.length && /^A new patient/.test(m.message))?.evidence[0] ?? secondPatientAt(visit);
  const heard = pad.who?.name;
  if (noticed || !visit.patient.name || !heard?.text) return noticed;
  // "Aisha" for "Asha" is a listener's spelling, not another person.
  const near = alike(sound(words(visit.patient.name)[0] ?? ""), sound(words(heard.text)[0] ?? "")) >= SAME_BY_EAR;
  return near || couldBe(visit.patient.name, heard.text) ? null : (heard.evidence[0] ?? null);
}

const SHORT = 28;

/** What to call a page in a list. With no name, its first words stand in. */
export function pageName(visit: Visit): string {
  const name = visit.patient.name || visit.heardName;
  if (name) return name;
  const first =
    visit.segments
      .find((s) => s.text.trim())
      ?.text.trim()
      .replace(/\s+/g, " ") ?? "";
  if (first) return `“${first.length > SHORT ? `${first.slice(0, SHORT - 1).trimEnd()}…` : first}”`;
  const added = visit.edits.find((e) => e.kind === "add-medicine" || e.kind === "add-fact");
  return added && "text" in added ? `“${added.text.slice(0, SHORT)}”` : "No name";
}
