// One visit, and every way it can change. Pure functions, so the rules can be tested without a browser.

import { YES } from "@/domain/line";
import { GIVEN, STOPPING } from "@/domain/parse";
import { find, plain } from "@/domain/text";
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
  /** A weight from an earlier visit, used until somebody weighs the patient again. */
  weightFrom?: { kg: number; since: string };
  /** The name said on this page, kept for the list of waiting pages. */
  heardName?: string;
  /** Set when the page went to the printer. After that, nothing new goes on it without a question. */
  printedAt?: string;
  /** Lines the doctor keeps on the page and off the paper. */
  offPaper?: { id: string; text: string }[];
  /** Finished while some of its words were still on their way. It signs itself once they are in, unless they changed the page. */
  finishedAt?: string;
  /** What was on the page at that moment. */
  atFinish?: string;
  /** More was heard after the doctor finished it, so it came back to be looked at. */
  grew?: boolean;
  /** Where this page was parted from another, or another from it. Both pages keep it, because words can still come for either. */
  parted?: Parted;
  /** The visit this page's medicines were first heard in, and who they were said for there. */
  movedFrom?: { visit: string; who: string };
  /** People this patient was offered as, and isn't. */
  notThese?: string[];
  /** Visits the doctor said are this person's, finished or not, and when they said so. */
  same?: { id: string; at: string }[];
  signedAt?: string;
};

/** One visit cut in two. Sound from before the cut comes back under the old visit, and may hold words of both patients. */
export type Parted = {
  from: string;
  to: string;
  /** Anything said from this moment on belongs to the new page. */
  sinceMs: number;
  /** The stretch that was cut, and the id its second part has on the new page. */
  segmentId: string;
  tailId: string;
  /** Its words before the cut and after it. */
  head: string;
  tail: string;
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

export const isOffPaper = (visit: Visit, line: { id: string; text: string }): boolean =>
  // Reading the words again can give the line a new id, and it must not slip back onto the paper.
  (visit.offPaper ?? []).some((o) => o.id === line.id || o.text.toLowerCase() === line.text.toLowerCase());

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

export const byTime = (a: Segment, b: Segment) => a.startMs - b.startMs;

/** Adds words, or replaces the same stretch when a retry comes back. */
export function putSegment(visit: Visit, segment: Segment): Visit {
  const known = visit.segments.find((s) => s.id === segment.id);
  const segments = known ? visit.segments.map((s) => (s.id === segment.id ? segment : s)) : [...visit.segments, segment].sort(byTime);
  const revision = visit.revision + 1;
  // Evidence points into the text, so an answer about the old text can't be used.
  const floor = known && known.text !== segment.text ? revision : visit.floor;
  return { ...visit, segments, revision, floor };
}

/**
 * Puts heard words on a visit, with the moment the last of them was said.
 * The same stretch comes again when the doctor paused inside an order and went on. It then holds the whole order,
 * so it takes the place of the shorter one, and its time does too.
 */
export function hearWords(visit: Visit, segment: Segment, endedAt: number | null, heardAt: number): Visit {
  const known = visit.segments.find((s) => s.id === segment.id);
  if (known?.text === segment.text && JSON.stringify(known.heard) === JSON.stringify(segment.heard)) return visit;
  const others = visit.timings.filter((t) => t.segmentId !== segment.id);
  return { ...putSegment(visit, segment), timings: [...others, { segmentId: segment.id, endedAt, heardAt }] };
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

/** What an edit is about. Two edits with the same key can't both stand. */
export function editKey(e: Edit): string {
  switch (e.kind) {
    case "field":
      return `field ${e.lineId} ${String(e.field)}`;
    case "keep":
      return `keep ${e.lineId} ${e.code} ${e.message ?? ""}`;
    case "fact":
    case "remove":
      return `${e.kind} ${e.lineId}`;
    case "add-fact":
    case "add-medicine":
    case "dismiss-tray":
      return `${e.kind} ${e.id}`;
    case "review":
      return e.kind;
  }
}

/** A later edit to the same thing replaces the earlier one. */
export const addEdit = (visit: Visit, edit: Edit): Visit => ({
  ...visit,
  edits: [...visit.edits.filter((e) => editKey(e) !== editKey(edit)), edit],
});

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
  const tailId = head ? next.newSegmentId : cut.id;
  const parted: Parted = {
    from: visit.id,
    to: next.id,
    sinceMs: cut.startMs,
    segmentId: cut.id,
    tailId,
    head: cut.text.slice(0, at.start),
    tail,
  };
  return {
    first: { ...visit, segments: kept, revision, floor: revision, samePatient: undefined, parted },
    second: {
      ...newVisit({ id: next.id, date: visit.date, patient: next.patient }),
      // A cut segment gets its own id, so its evidence can't point at the first half.
      segments: [{ ...cut, id: tailId, text: tail, heard: [] }, ...after],
      revision: 1,
      floor: 1,
      parted,
    },
  };
}

/** Where the new patient's words begin in a stretch that came again after it was cut. Null when that can't be told. */
function tailOf(text: string, { head, tail }: Parted): string | null {
  if (text.startsWith(head)) return text.slice(head.length);
  // Heard again as a whole, the first part can be spelled differently. The words the cut was made at still show the place.
  const opening = tail.split(/\s+/).slice(0, 3).join(" ").toLowerCase();
  const at = opening ? text.toLowerCase().indexOf(opening) : -1;
  return at < 0 ? null : text.slice(at);
}

/**
 * The page some words belong to, and what of them goes there.
 * Words recorded before two patients were parted still arrive under the first one. Null when they can't be told apart,
 * because one patient's words must never go on the other's page.
 */
export function placeOf(pages: Visit[], visitId: string, segment: Segment): { id: string; segment: Segment } | null {
  const cuts = pages.flatMap((v) => (v.parted?.from === visitId ? [v.parted] : []));
  const through = cuts.find((c) => c.segmentId === segment.id);
  if (through) {
    const text = tailOf(segment.text, through);
    if (text === null) return null;
    return { id: through.to, segment: through.head ? { ...segment, id: through.tailId, text, heard: [] } : segment };
  }
  const after = cuts.filter((c) => segment.startMs >= c.sinceMs).sort((a, b) => b.sinceMs - a.sinceMs)[0];
  return { id: after?.to ?? visitId, segment };
}

export type Counts = {
  heard: number;
  news: number;
  continued: number;
  held: number;
  changed: number;
  stopped: number;
  cancelled: number;
  taking: number;
};

/**
 * True when the doctor's own words are the whole order: "hold it on the day of surgery", "if giddy, stop it", "given in the clinic".
 * There is no dose to ask for then.
 */
export function saysItAll(line: MedicineLine): boolean {
  const { asSaid, timing, amount, duration, condition, steps } = line;
  if (!asSaid?.text || timing.text || amount.text || duration.text || condition.text || steps?.length) return false;
  return Boolean(find(plain(asSaid.text), `${STOPPING}|${GIVEN}`));
}

const DEPENDS = "if|when|whenever|unless|in case|agar|jab|अगर|जब";

/** A medicine to leave out for a while. "If giddy, stop it" is not one, because today it goes on. */
export const isHold = (line: MedicineLine): boolean =>
  !find(plain(line.asSaid?.text ?? ""), DEPENDS) &&
  (line.hold === true || (line.status === "continue" && saysItAll(line) && Boolean(find(plain(line.asSaid!.text), STOPPING))));

export function countMedicines(pad: Pad): Counts {
  const of = (status: string) => pad.medicines.filter((m) => m.status === status).length;
  return {
    heard: pad.medicines.length,
    news: of("new"),
    continued: of("continue") - pad.medicines.filter(isHold).length,
    held: pad.medicines.filter(isHold).length,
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
    // A child with no weight and no syrup strength has two stops with the same code on the same line.
    const key = `${m.code}:${m.lineIds.join()}:${m.message}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export const ASKED = ["name", "strength", "form", "amount", "timing", "food", "duration", "condition", "route", "side", "asSaid"] as const;
export type Asked = (typeof ASKED)[number];

/** Marks that only say why a value is in doubt. The question beside the value is what gets answered. */
const ABOUT_A_VALUE = new Set<MarkCode>(["listeners-differ", "said-twice-differs", "not-in-list", "not-checked", "unclear"]);

/** What one line is asking: each value in doubt with why, and anything about the line as a whole. */
export function asksOf(line: MedicineLine) {
  // A stopped medicine needs only one answer: whether it really stops. A cancelled one needs none.
  const asked: readonly Asked[] = line.status === "cancelled" ? [] : line.status === "stopped" ? ["name"] : ASKED;
  const questions = asked.flatMap((key) => {
    const field = line[key] as Field<unknown> | undefined;
    if (field?.state !== "check") return [];
    // Words kept as they were said may come with no question of their own.
    const question = field.question ?? (key === "asSaid" ? "Printed in your own words. Is the rest of the line right?" : undefined);
    return question ? [{ key, field: { ...field, question } }] : [];
  });
  const settled = line.status === "cancelled" || line.status === "stopped";
  const ambers = settled ? [] : line.marks.filter((m) => m.level === "amber" && !m.kept);
  const isWhy = (m: Mark) => questions.length > 0 && ABOUT_A_VALUE.has(m.code);
  return { questions, why: ambers.filter(isWhy), alone: ambers.filter((m) => !isWhy(m)) };
}

const WHOSE = /^Said for (.+?)\. Is this for /;

/** Who else a medicine was said for, and how the doctor says it is this patient's after all. Null when nobody else was. */
export function whoseElse(line: MedicineLine): { name: string; mine: Edit } | null {
  const name = line.name.state === "check" ? WHOSE.exec(line.name.question ?? "")?.[1] : undefined;
  return name ? { name, mine: { kind: "field", lineId: line.id, field: "name", text: YES } } : null;
}

/** The words of one order, as they were said, with nothing else from the visit. */
export function wordsOf(visit: Visit, line: MedicineLine): { text: string; from: Segment } | null {
  const evidence = [...line.evidence, ...line.name.evidence, ...(line.asSaid?.evidence ?? [])];
  const parts = visit.segments.flatMap((segment) => {
    const spans = evidence.filter((e) => e.segmentId === segment.id).sort((a, b) => a.start - b.start);
    const joined: { start: number; end: number }[] = [];
    for (const { start, end } of spans) {
      const last = joined.at(-1);
      if (last && start <= last.end) last.end = Math.max(last.end, end);
      else joined.push({ start, end });
    }
    return joined.map(({ start, end }) => ({ segment, text: segment.text.slice(start, end).trim() })).filter((p) => p.text);
  });
  return parts.length ? { text: parts.map((p) => p.text).join(", "), from: parts[0].segment } : null;
}

const sameMark = (a: Mark, b: Mark) => a.code === b.code && a.message === b.message;

/** Marks about the whole visit, or about several lines at once, that no single line is already showing. */
export const visitMarks = (pad: Pad): Mark[] =>
  pad.marks.filter((m) => !pad.medicines.some((line) => line.marks.some((k) => sameMark(k, m))));

/** Questions the page is asking in amber. They never stop a print, and a line that is stopped is counted there instead. */
export const openAsks = (pad: Pad): number =>
  pad.medicines
    .filter((m) => !m.marks.some((k) => k.level === "stop" && !k.kept))
    .map(asksOf)
    .reduce((sum, a) => sum + a.questions.length + a.alone.length, pad.review.state === "check" ? 1 : 0) +
  visitMarks(pad).filter((m) => m.level === "amber" && !m.kept).length;

/** Keeps one mark, and no other. */
export const keepMark = (mark: Mark, reason: string): Edit => ({
  kind: "keep",
  lineId: mark.lineIds[0] ?? "visit",
  code: mark.code,
  reason,
  message: mark.message,
});

/** The doctor's own answer to this mark. A dose that has changed since has a new message, and is asked about again. */
export const keepOf = (edits: Edit[], mark: Mark) =>
  edits.find(
    (e): e is Extract<Edit, { kind: "keep" }> =>
      e.kind === "keep" &&
      e.code === mark.code &&
      (mark.lineIds.includes(e.lineId) || !mark.lineIds.length) &&
      (!e.message || e.message === mark.message),
  );

/**
 * The rules find a kept mark by its code and line, so keeping "no weight" would also keep "no syrup strength" on the same medicine.
 * Only what the doctor answered stays closed.
 */
export function onlyKept(pad: Pad, edits: Edit[]): Pad {
  const fix = (m: Mark): Mark => {
    const answer = m.kept && keepOf(edits, m);
    return m.kept ? { ...m, kept: answer ? { reason: answer.reason } : undefined } : m;
  };
  const medicines = pad.medicines.map((m) => ({ ...m, marks: m.marks.map(fix) }));
  const next = { ...pad, medicines, marks: pad.marks.map(fix) };
  return { ...next, canPrint: openStops(next).length === 0 };
}
