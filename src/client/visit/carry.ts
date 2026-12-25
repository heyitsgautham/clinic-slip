// What follows a patient from one visit to the next.
// The rules bring the allergies across themselves. A pregnancy is brought here, and everything old gets its own date,
// so an allergy from two years ago never reads as if it was said last week.

import { allergyIn } from "@/domain/facts";
import type { FactLine, Pad, PreviousVisit, Segment } from "@/domain/types";
import type { Visit } from "./visit";

/** "No penicillin allergy" is good news, so it must not look like a warning. */
export const isDenied = (text: string) => allergyIn(text) === null;

export const knownAllergies = (pad: Pad) => pad.allergies.filter((a) => !isDenied(a.text)).map((a) => a.text);

const PREGNANT = /pregnan|gravid/i;
/** A pregnancy is over by now if it was written down longer ago than this. */
const PREGNANCY_DAYS = 300;
/** Words from an earlier visit go to the rules under this name, so they can be told from today's. */
const OLD = "old-pregnancy";

const DAY_MS = 86_400_000;
const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);

type Pregnancy = { text: string; since: string };

/** The pregnancy written down last time. Null once somebody has said yes or no today, or the doctor took it off. */
export function oldPregnancy(visit: Visit): Pregnancy | null {
  const { previous } = visit;
  if (!previous || visit.patient.sex === "M" || visit.proposal.patient.pregnant !== null) return null;
  if (visit.edits.some((e) => e.kind === "remove" && e.lineId.includes(OLD))) return null;
  const { history, complaints, diagnosis } = previous.pad;
  const line = [...history, ...complaints, ...diagnosis].find((f) => PREGNANT.test(f.text) && !isDenied(f.text));
  if (!line) return null;
  const since = line.since ?? previous.date;
  return daysBetween(since, visit.date) <= PREGNANCY_DAYS ? { text: line.text, since } : null;
}

/** The words the rules read. An old pregnancy goes first, because the rules already listen for one in what was said. */
export const withOld = (segments: Segment[], pregnancy: Pregnancy | null): Segment[] =>
  pregnancy
    ? [
        { id: OLD, source: "text", startMs: -1, endMs: -1, text: pregnancy.text, heard: [{ listener: "typed", text: pregnancy.text }] },
        ...segments,
      ]
    : segments;

/**
 * What is known about a person from two places, such as their last visit and a page nobody finished.
 * Every allergy and pregnancy of both stays, with its own date. The later one's medicines are what "same medicines" means.
 */
export function joinPrevious(old: PreviousVisit | null, next: PreviousVisit): PreviousVisit {
  if (!old) return next;
  const dated = (from: PreviousVisit, list: FactLine[]) => list.map((f) => ({ ...f, since: f.since ?? from.date }));
  const both = (pick: (pad: Pad) => FactLine[]) => {
    const mine = dated(next, pick(next.pad));
    return [...mine, ...dated(old, pick(old.pad)).filter((f) => !mine.some((m) => m.text.toLowerCase() === f.text.toLowerCase()))];
  };
  const later = next.pad.medicines.length > 0 && next.date >= old.date ? next : old;
  return {
    date: later.date,
    patientId: next.patientId,
    pad: {
      ...next.pad,
      medicines: later.pad.medicines,
      allergies: both((pad) => pad.allergies),
      history: both((pad) => [...pad.history, ...pad.complaints, ...pad.diagnosis].filter((f) => PREGNANT.test(f.text))),
    },
  };
}

const isOld = (line: { evidence: { segmentId: string }[] }) => line.evidence.some((e) => e.segmentId === OLD);

/** Puts the date back on whatever came from an earlier visit. */
export function datedPad(pad: Pad, visit: Visit, pregnancy: Pregnancy | null): Pad {
  const { previous } = visit;
  if (!previous) return pad;
  const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
  const allergies = pad.allergies.map((a): FactLine => {
    // Said again today, or changed by hand, so it is today's line.
    if (a.evidence.length || a.state === "doctor") return a;
    const old = previous.pad.allergies.find((o) => same(o.text, a.text));
    if (!old) return a;
    // A doubt nobody settled last time is still a doubt. The date takes the place of the rules' own "From 25 December".
    const note = a.note && !/^From /.test(a.note) ? { note: a.note } : {};
    const { id, text, evidence } = a;
    return { id, text, evidence, ...note, since: old.since ?? previous.date, state: old.state === "check" ? "check" : a.state };
  });
  return {
    ...pad,
    allergies,
    history: pad.history.map((h) => (pregnancy && isOld(h) && h.state !== "doctor" ? { ...h, since: pregnancy.since, evidence: [] } : h)),
    // Those words were never said today, so they can't be listed as heard and not used.
    tray: pad.tray.filter((t) => !isOld(t)),
  };
}
