// One page changed in two tabs. Nothing that was said or written in either is lost,
// and where both changed the same thing, the change being saved now is the later one, so it stands.

import type { Patient } from "@/domain/types";
import { blankPatient, byTime, editKey, newVisit, type Visit } from "./visit";

const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

/** Whatever was changed here since the last shared copy, over what is there now. */
const fields = <T extends object>(was: T, mine: T, theirs: T): T => {
  const changed = (Object.keys(mine) as (keyof T)[]).filter((k) => !same(mine[k], was[k]));
  return { ...theirs, ...Object.fromEntries(changed.map((k) => [k, mine[k]])) };
};

/** Lines of both. One that was taken off in either stays off, unless it was changed in the other. */
function lines<T>(was: T[], mine: T[], theirs: T[], keyOf: (item: T) => string): T[] {
  const map = (list: T[]) => new Map(list.map((x) => [keyOf(x), x]));
  const [before, here, there] = [map(was), map(mine), map(theirs)];
  const untouched = (key: string) => before.has(key) && same(before.get(key), here.get(key));
  return [
    ...[...there].flatMap(([key, theirItem]) => {
      const myItem = here.get(key);
      if (myItem === undefined) return before.has(key) ? [] : [theirItem];
      return [untouched(key) ? theirItem : myItem];
    }),
    ...[...here].flatMap(([key, myItem]) => (there.has(key) || untouched(key) ? [] : [myItem])),
  ];
}

/** Everything the reader is sent. Two pages that agree on it can share one answer. */
const read = (v: Visit) =>
  JSON.stringify([
    v.segments.map((s) => [s.id, s.text]),
    v.patient.ageYears,
    v.patient.sex,
    v.patient.weightKg,
    v.previous?.date ?? null,
    v.previous?.patientId ?? null,
  ]);

/** `base` is the last copy both tabs had. */
export function mergeVisit(base: Visit | null, mine: Visit, theirs: Visit): Visit {
  const was = base ?? newVisit({ id: mine.id, date: mine.date, patient: blankPatient(mine.patient.id, mine.patient.lang) });
  if (same(mine, was)) return theirs;
  const patient: Patient = {
    ...fields(was.patient, mine.patient, theirs.patient),
    vitals: fields(was.patient.vitals, mine.patient.vitals, theirs.patient.vitals),
  };
  const merged: Visit = {
    ...fields(was, mine, theirs),
    patient,
    segments: lines(was.segments, mine.segments, theirs.segments, (s) => s.id).sort(byTime),
    edits: lines(was.edits, mine.edits, theirs.edits, editKey),
    timings: lines(was.timings, mine.timings, theirs.timings, (t) => t.segmentId),
    offPaper: lines(was.offPaper ?? [], mine.offPaper ?? [], theirs.offPaper ?? [], (o) => o.id),
    same: lines(was.same ?? [], mine.same ?? [], theirs.same ?? [], (s) => s.id),
    notThese: lines(was.notThese ?? [], mine.notThese ?? [], theirs.notThese ?? [], String),
  };
  // The newest answer in hand is shown, and if it is about fewer words than are here now, they are read again.
  const answered = mine.applied >= theirs.applied ? mine : theirs;
  const top = mine.revision >= theirs.revision ? mine : theirs;
  const agreed = read(merged) === read(top) && (mine.revision !== theirs.revision || read(mine) === read(theirs));
  return {
    ...merged,
    proposal: answered.proposal,
    applied: answered.applied,
    floor: Math.max(mine.floor, theirs.floor),
    revision: agreed ? top.revision : Math.max(mine.revision, theirs.revision) + 1,
  };
}
