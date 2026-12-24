// One visit, and every way it can change. Pure functions, so the rules can be tested without a browser.

import type {
  Edit,
  Evidence,
  Field,
  Mark,
  MarkCode,
  MedicineLine,
  Pad,
  Patient,
  PreviousVisit,
  Proposal,
  Quote,
  Segment,
} from "@/domain/types";

/** Times for one stretch of speech or text, on this browser's own clock. */
export type Timing = {
  segmentId: string;
  /** When the words were finished being spoken, typed or uploaded. Null when that moment isn't known. */
  endedAt: number | null;
  heardAt?: number;
  shownAt?: number;
};

export type Visit = {
  id: string;
  /** Goes up on every change the reader has to see. */
  revision: number;
  /** The revision behind the proposal on screen. */
  applied: number;
  /** Replies below this are wrong, because words were taken out or moved. */
  floor: number;
  /** A sample holds its own stored answer and never uses the network. */
  sampleId?: string;
  /** A hard case or the sample patient being tried. It can always be run again, so it is never put aside or kept. */
  caseId?: string;
  /** ISO date. Fixed for samples, today for everything else. */
  date: string;
  patient: Patient;
  previous: PreviousVisit | null;
  segments: Segment[];
  proposal: Proposal;
  edits: Edit[];
  timings: Timing[];
  /** The doctor said it is still the same patient. */
  samePatient?: boolean;
  signedAt?: string;
};

export const EMPTY_PROPOSAL: Proposal = {
  complaints: [],
  history: [],
  allergies: [],
  findings: [],
  diagnosis: [],
  medicines: [],
  tests: [],
  advice: [],
  review: null,
  repeatPrevious: null,
  toldPatient: [],
  patient: { ageYears: null, weightKg: null, pregnant: null, quotes: [] },
  newPatientAt: null,
};

export const blankPatient = (id: string, lang: Patient["lang"]): Patient => ({
  id,
  name: "",
  ageYears: null,
  sex: null,
  weightKg: null,
  vitals: {},
  lang,
});

export function newVisit(input: { id: string; date: string; patient: Patient; previous?: PreviousVisit | null }): Visit {
  return {
    id: input.id,
    revision: 0,
    applied: 0,
    floor: 0,
    date: input.date,
    patient: input.patient,
    previous: input.previous ?? null,
    segments: [],
    proposal: EMPTY_PROPOSAL,
    edits: [],
    timings: [],
  };
}

const byTime = (a: Segment, b: Segment) => a.startMs - b.startMs;

/** Adds words, or replaces the same stretch when a retry comes back. */
export function putSegment(visit: Visit, segment: Segment): Visit {
  const known = visit.segments.find((s) => s.id === segment.id);
  const segments = known ? visit.segments.map((s) => (s.id === segment.id ? segment : s)) : [...visit.segments, segment].sort(byTime);
  const revision = visit.revision + 1;
  // Evidence points into the text, so an answer about the old text can't be used.
  const floor = known && known.text !== segment.text ? revision : visit.floor;
  return { ...visit, segments, revision, floor };
}

/** Whether a reply belongs to this visit and is newer than what is on screen. */
export function isCurrentReply(visit: Visit | null, reply: { visitId: string; revision: number }): boolean {
  return (
    visit !== null &&
    !visit.signedAt &&
    reply.visitId === visit.id &&
    reply.revision > visit.applied &&
    reply.revision >= visit.floor &&
    reply.revision <= visit.revision
  );
}

/** Puts a reply on the pad. A reply for another visit, or an older one, changes nothing. */
export function applyReply(visit: Visit, reply: { visitId: string; revision: number; proposal: Proposal }, now: number): Visit {
  if (!isCurrentReply(visit, reply)) return visit;
  return {
    ...visit,
    applied: reply.revision,
    proposal: reply.proposal,
    timings: visit.timings.map((t) => (t.heardAt && !t.shownAt ? { ...t, shownAt: now } : t)),
  };
}

export function changePatient(visit: Visit, patient: Patient): Visit {
  const p = visit.patient;
  // Only age, sex and weight are read with the words. A name or a BP is not sent anywhere.
  const readAgain = p.ageYears !== patient.ageYears || p.sex !== patient.sex || p.weightKg !== patient.weightKg;
  return { ...visit, patient, revision: visit.revision + (readAgain && visit.segments.length ? 1 : 0) };
}

/** A later edit to the same thing replaces the earlier one. */
export function addEdit(visit: Visit, edit: Edit): Visit {
  const same = (e: Edit) => {
    if (e.kind !== edit.kind) return false;
    if (e.kind === "field" && edit.kind === "field") return e.lineId === edit.lineId && e.field === edit.field;
    if (e.kind === "fact" && edit.kind === "fact") return e.lineId === edit.lineId;
    if (e.kind === "keep" && edit.kind === "keep") return e.lineId === edit.lineId && e.code === edit.code;
    return e.kind === "review";
  };
  return { ...visit, edits: [...visit.edits.filter((e) => !same(e)), edit] };
}

export const withoutEdit = (visit: Visit, edit: Edit): Visit => ({
  ...visit,
  edits: visit.edits.filter((e) => e !== edit),
});

/** Finds a quote in the stored words. Null when it isn't there, so nothing is shown for it. */
export function locate(segments: Segment[], quote: Quote | null): Evidence | null {
  if (!quote?.quote) return null;
  const segment = segments.find((s) => s.id === quote.segmentId);
  if (!segment) return null;
  const words = quote.quote.toLowerCase();
  const text = segment.text.toLowerCase();
  // Trust the given place only when the words really are there.
  const given = quote.start ?? -1;
  const start = given >= 0 && text.startsWith(words, given) ? given : text.indexOf(words);
  return start < 0 ? null : { segmentId: quote.segmentId, start, end: start + quote.quote.length };
}

/** Where a second patient seems to begin. Null once the doctor has answered. */
export function secondPatientAt(visit: Visit): Evidence | null {
  return visit.samePatient ? null : locate(visit.segments, visit.proposal.newPatientAt);
}

/**
 * Moves everything from this point on into a new visit.
 * Both halves need reading again, so neither can take a reply about the words before the split.
 */
export function splitVisit(
  visit: Visit,
  at: Evidence,
  next: { id: string; patient: Patient; newSegmentId: string },
): { first: Visit; second: Visit } | null {
  const index = visit.segments.findIndex((s) => s.id === at.segmentId);
  if (index < 0) return null;
  const cut = visit.segments[index];
  const head = cut.text.slice(0, at.start).trimEnd();
  const tail = cut.text.slice(at.start);
  const before = visit.segments.slice(0, index);
  const after = visit.segments.slice(index + 1);
  const revision = visit.revision + 1;
  const kept: Segment[] = head ? [...before, { ...cut, text: head, heard: [] }] : before;
  return {
    first: { ...visit, segments: kept, revision, floor: revision, samePatient: undefined },
    second: {
      ...newVisit({ id: next.id, date: visit.date, patient: next.patient }),
      // A cut segment gets its own id, so its evidence can't point at the first half.
      segments: [{ ...cut, id: head ? next.newSegmentId : cut.id, text: tail, heard: [] }, ...after],
      revision: 1,
      floor: 1,
    },
  };
}

export type Counts = {
  heard: number;
  news: number;
  continued: number;
  changed: number;
  stopped: number;
  cancelled: number;
  taking: number;
};

export function countMedicines(pad: Pad): Counts {
  const of = (status: string) => pad.medicines.filter((m) => m.status === status).length;
  return {
    heard: pad.medicines.length,
    news: of("new"),
    continued: of("continue"),
    changed: of("changed"),
    stopped: of("stopped"),
    cancelled: of("cancelled"),
    taking: of("taking"),
  };
}

/** Open stops, on lines or on the whole visit, once each. */
export function openStops(pad: Pad) {
  const marks = [...pad.medicines.flatMap((m) => m.marks), ...pad.marks];
  const seen = new Set<string>();
  return marks.filter((m) => {
    if (m.level !== "stop" || m.kept) return false;
    const key = `${m.code}:${m.lineIds.join()}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export const ASKED = ["name", "strength", "form", "amount", "timing", "food", "duration", "condition", "route", "side"] as const;
export type Asked = (typeof ASKED)[number];

/** Marks that only say why a value is in doubt. The question beside the value is what gets answered. */
const ABOUT_A_VALUE = new Set<MarkCode>(["listeners-differ", "said-twice-differs", "not-in-list", "not-checked", "unclear"]);

/** What one line is asking: each value in doubt with why, and anything about the line as a whole. */
export function asksOf(line: MedicineLine) {
  // A stopped medicine needs only one answer: whether it really stops. A cancelled one needs none.
  const asked: readonly Asked[] = line.status === "cancelled" ? [] : line.status === "stopped" ? ["name"] : ASKED;
  const questions = asked.flatMap((key) => {
    const field = line[key] as Field<unknown>;
    return field.state === "check" && field.question ? [{ key, field }] : [];
  });
  const settled = line.status === "cancelled" || line.status === "stopped";
  const ambers = settled ? [] : line.marks.filter((m) => m.level === "amber" && !m.kept);
  const isWhy = (m: Mark) => questions.length > 0 && ABOUT_A_VALUE.has(m.code);
  return { questions, why: ambers.filter(isWhy), alone: ambers.filter((m) => !isWhy(m)) };
}

/** Questions the page is asking in amber. They never stop a print, and a line that is stopped is counted there instead. */
export const openAsks = (pad: Pad): number =>
  pad.medicines
    .filter((m) => !m.marks.some((k) => k.level === "stop" && !k.kept))
    .map(asksOf)
    .reduce((sum, a) => sum + a.questions.length + a.alone.length, pad.review.state === "check" ? 1 : 0);
