"use client";

// The one place that holds the open visit. The screen reads it, the doctor changes it, replies are checked before they land.

import { useMemo, useSyncExternalStore } from "react";
import { resendSaved, type RecorderState } from "@/client/audio";
import type { MedicineList } from "@/domain/medicines";
import { loadFullList } from "@/domain/national";
import { buildPad } from "@/domain/pad";
import type { Edit, Evidence, Field, Pad, Patient, PreviousVisit, Segment } from "@/domain/types";
import { CASES, type HardCase } from "@/samples/cases";
import { SAMPLES } from "@/samples/visits";
import { datedPad, oldPregnancy, withOld } from "./carry";
import { extract, readPhoto, shrinkPhoto, Trouble } from "./api";
import * as db from "./db";
import { DEFAULT_SETTINGS, learn, settingsSchema, type Settings } from "./settings";
import { deleteSoundOf, dropPhoto, eraseSound, keepPhoto } from "./sound";
import {
  addEdit,
  applyReply,
  blankPatient,
  changePatient,
  isCurrentReply,
  hearWords,
  newVisit,
  onlyKept,
  placeOf,
  splitVisit,
  withoutEdit,
  isOffPaper,
  type Visit,
} from "./visit";
import { agedBy, couldBe, hasContent, whoIs } from "./who";

/** A signed visit. It is what "same medicines" reads next time. */
export type Finished = { visit: Visit; pad: Pad; signedAt: string };

type State = {
  /** False until this browser's own copy has been read. */
  ready: boolean;
  visit: Visit;
  /** Every unfinished page that isn't open, newest first. A page leaves this list only by being opened or thrown away by hand. */
  waiting: Visit[];
  settings: Settings;
  finished: Finished[];
  /** Every medicine on the government list. Null until it has been fetched, and the short list is used meanwhile. */
  list: MedicineList | null;
  /** The open page's words are being read now. */
  reading: boolean;
  slow: boolean;
  /** Sound that has no words yet, for every page. The recorder keeps count. */
  unheard: RecorderState["unheard"];
  /** The page the microphone is on for, or a sound file is being opened for. */
  recording: string | null;
  /** Pages left while the microphone was on. Their last sentence is being saved, and is not in the count yet. */
  leaving: string[];
  /** Waiting pages whose words could not be read after several tries. Opening one tries again. */
  stuck: string[];
  /** A photo is being read. */
  photo: boolean;
  trouble: Trouble | null;
  /** When a late answer was thrown away, because its page is gone. */
  lateAt: number | null;
};

const FIRST: State = {
  ready: false,
  visit: SAMPLES[0].visit,
  waiting: [],
  settings: DEFAULT_SETTINGS,
  finished: [],
  list: null,
  reading: false,
  slow: false,
  unheard: {},
  recording: null,
  leaving: [],
  stuck: [],
  photo: false,
  trouble: null,
  lateAt: null,
};

const SAVED_SHAPE = 1;
const RETURNING = "parcha-returning";
const CLOSED = "parcha-closed";
const SLOW_MS = 4000;
/** How long to wait before trying a failed reading again. The open page tells the doctor after the first. */
const AGAIN_MS = [1500, 6000, 20_000, 60_000];

let state = FIRST;
const listeners = new Set<() => void>();

function set(change: Partial<State>) {
  state = { ...state, ...change };
  for (const tell of listeners) tell();
}

const subscribe = (tell: () => void) => {
  listeners.add(tell);
  return () => {
    listeners.delete(tell);
  };
};

export const getState = () => state;
export const useStore = (): State => useSyncExternalStore(subscribe, getState, () => FIRST);

/** The page for a visit. Samples always use the built-in list, so they look the same for everyone. */
export function buildFor(visit: Visit, settings: Settings, list: MedicineList | null = state.list): Pad {
  const pregnancy = oldPregnancy(visit);
  const pad = buildPad(
    {
      // Once the doctor says it is one patient, nothing said later is held back.
      proposal: visit.samePatient ? { ...visit.proposal, newPatientAt: null } : visit.proposal,
      segments: withOld(visit.segments, pregnancy),
      edits: visit.edits,
      patient: {
        ...visit.patient,
        // An old weight counts only until today's is said or typed.
        weightKg: visit.patient.weightKg ?? (visit.proposal.patient.weightKg === null ? (visit.weightFrom?.kg ?? null) : null),
      },
      previous: visit.previous,
      habits: settings.habits,
      today: visit.date,
      samePatient: visit.samePatient,
    },
    (!visit.sampleId && list) || undefined,
  );
  return heardInDoubt(datedPad(onlyKept(pad, visit.edits), visit, pregnancy), visit);
}

/**
 * A value that was heard and is being asked about keeps its words.
 * "Wysolone 40" with a question on the strength shows 40, in doubt. A blank there would hide what the doctor said.
 */
function heardInDoubt(pad: Pad, visit: Visit): Pad {
  const slice = (e: Evidence) =>
    visit.segments
      .find((s) => s.id === e.segmentId)
      ?.text.slice(e.start, e.end)
      .trim() ?? "";
  const words = <T>(field: Field<T>): Field<T> => {
    if (field.text || field.state !== "check") return field;
    const quoted = /[Hh]eard "([^"]+)"/.exec(field.question ?? "")?.[1];
    const text = quoted ?? [...new Set(field.evidence.map(slice))].filter(Boolean).join(" ");
    return text ? { ...field, text } : field;
  };
  return {
    ...pad,
    review: words(pad.review),
    medicines: pad.medicines.map((m) => ({
      ...m,
      strength: words(m.strength),
      form: words(m.form),
      amount: words(m.amount),
      timing: words(m.timing),
      food: words(m.food),
      duration: words(m.duration),
      condition: words(m.condition),
      route: words(m.route),
      side: words(m.side),
    })),
  };
}

export function usePad(visit: Visit): Pad {
  const { settings, list } = useStore();
  return useMemo(() => buildFor(visit, settings, list), [visit, settings, list]);
}

const LIST_WAIT_MS = 400;

/**
 * The long medicine list is only worth fetching once someone starts a visit of their own.
 * Reading it takes a moment, so saving the visit goes first.
 */
const wantFullList = () => {
  if (!state.list) window.setTimeout(() => void loadFullList().then((list) => set({ list })), LIST_WAIT_MS);
};

/** The time in milliseconds, on a clock that never jumps back during a visit. */
export const now = () => performance.timeOrigin + performance.now();

export function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// ---------- Opening and closing visits ----------

const save = (visit: Visit) => {
  void db.write("kv", "visit", { shape: SAVED_SHAPE, visit });
  if (!visit.sampleId) returning(true);
};
const saveWaiting = (waiting: Visit[]) => void db.write("kv", "waiting", { shape: SAVED_SHAPE, waiting });

/** Read before the first paint next time, so a doctor's own page never flashes the sample first. */
function returning(yes: boolean) {
  try {
    if (yes) localStorage.setItem(RETURNING, "1");
    else localStorage.removeItem(RETURNING);
  } catch {
    // Storage is blocked. The sample shows for a moment, and nothing else changes.
  }
}

const hasReturned = () => {
  try {
    return localStorage.getItem(RETURNING) !== null;
  } catch {
    return false;
  }
};

/**
 * Pages that were signed or thrown away, newest first.
 * This is written at once. The database takes a moment, and a reload in that moment brought the last patient's page back.
 */
function closedPages(): string[] {
  try {
    const ids: unknown = JSON.parse(localStorage.getItem(CLOSED) ?? "[]");
    return Array.isArray(ids) ? ids.filter((id) => typeof id === "string") : [];
  } catch {
    return [];
  }
}

function markClosed(id: string) {
  try {
    localStorage.setItem(CLOSED, JSON.stringify([id, ...closedPages()].slice(0, 20)));
  } catch {
    // Storage is blocked, so no page comes back after a reload anyway.
  }
}

const worthKeeping = (v: Visit) => {
  const { name, ageYears, sex, weightKg } = v.patient;
  return !v.sampleId && !v.caseId && !v.signedAt && (hasContent(v) || Boolean(name || ageYears || sex || weightKg));
};

/** Keeps the name that was said, because the list of waiting pages has no pad to read it from. */
const named = (v: Visit): Visit => ({ ...v, heardName: whoIs(v, buildFor(v, state.settings)).name });

const findPage = (id: string): Visit | undefined => (state.visit.id === id ? state.visit : state.waiting.find((w) => w.id === id));

/** Changes a page wherever it is. A page that waits goes on being heard and read, because its patient is still owed an answer. */
function put(visit: Visit) {
  if (visit.id === state.visit.id) return update(visit);
  const waiting = state.waiting.map((w) => (w.id === visit.id ? named(visit) : w));
  set({ waiting });
  saveWaiting(waiting);
}

/** Opens a page. Whatever was open and unfinished joins the waiting list, so opening one page never costs another. */
function show(visit: Visit) {
  const left = state.visit;
  const others = state.waiting.filter((w) => w.id !== visit.id && w.id !== left.id);
  // An empty page whose sound is still on its way is somebody's prescription.
  const keep = worthKeeping(left) || (!left.sampleId && !left.signedAt && soundOwed(left));
  const waiting = left.id !== visit.id && keep ? [named(left), ...others] : others;
  set({ visit, waiting, reading: inFlight.has(visit.id), slow: false, trouble: null });
  save(visit);
  saveWaiting(waiting);
  if (!visit.sampleId) wantFullList();
  if (left.id !== visit.id && state.recording === left.id) void handOver(left.id);
}

export function openWaiting(id: string) {
  const visit = state.waiting.find((w) => w.id === id);
  if (!visit) return;
  // Opened by hand, so it is the doctor's again and no longer signs itself.
  show({ ...visit, finishedAt: undefined, atFinish: undefined });
  // The recorder sends the page's refused sound again by itself.
  void read();
}

/** Throws the open page away, with its sound. Only ever from a button that says so. */
export function throwAway() {
  const gone = state.visit;
  if (gone.sampleId) return;
  // Signed or not, a page marked this way is not worth keeping, so it does not join the waiting list.
  set({ visit: { ...gone, signedAt: new Date().toISOString() } });
  markClosed(gone.id);
  openBlank();
  void deleteSoundOf(gone);
}

/** Changes the open visit and saves it, so a refresh or a closed tab loses nothing. */
function update(visit: Visit) {
  if (visit === state.visit) return;
  set({ visit });
  save(visit);
}

export function openBlank(patient?: Partial<Patient>, previous?: PreviousVisit | null, caseId?: string) {
  const visit = newVisit({
    id: crypto.randomUUID(),
    date: today(),
    patient: { ...blankPatient(crypto.randomUUID(), state.settings.lang), ...patient },
    previous,
  });
  show(caseId ? { ...visit, caseId } : visit);
  return state.visit;
}

export function openSample(id: string) {
  const sample = SAMPLES.find((s) => s.id === id);
  if (sample) show(sample.visit);
}

/**
 * The page that new words go on.
 * Speaking or typing over a sample or a hard case starts a visit of your own, with nobody's age or weight on it.
 * A sample with an earlier slip keeps its patient, because the repeat visit is there to be tried.
 */
export function ownVisit(): Visit {
  const { visit } = state;
  if (!visit.sampleId && !visit.signedAt && !caseOf(visit)) return visit;
  return visit.sampleId && visit.previous ? openBlank(visit.patient, visit.previous, visit.sampleId) : openBlank();
}

/** The hard case this page is trying, if it is one. */
export const caseOf = (visit: Visit): HardCase | null => CASES.find((c) => c.id === visit.caseId) ?? null;

const isSavedList = (value: unknown): value is { shape: number; waiting: Visit[] } =>
  typeof value === "object" &&
  value !== null &&
  (value as { shape?: unknown }).shape === SAVED_SHAPE &&
  Array.isArray((value as { waiting?: unknown }).waiting);

const isSaved = (value: unknown): value is { shape: number; visit: Visit } =>
  typeof value === "object" && value !== null && (value as { shape?: unknown }).shape === SAVED_SHAPE;

/** The way out when a page can't be drawn: put it with the waiting pages and start clean. */
export async function setAsideAndReload(): Promise<void> {
  const waiting = [state.visit, ...state.waiting.filter((w) => w.id !== state.visit.id)];
  await Promise.all([db.write("kv", "waiting", { shape: SAVED_SHAPE, waiting }), db.drop("kv", "visit")]);
  window.location.reload();
}

let begun = false;
export async function begin() {
  if (begun) return;
  begun = true;
  const [savedSettings, savedVisit, savedWaiting, savedAside, finished] = await Promise.all([
    db.read("kv", "settings"),
    db.read("kv", "visit"),
    db.read("kv", "waiting"),
    // An earlier release kept a single page here.
    db.read("kv", "aside"),
    db.readAll("finished"),
  ]);
  const parsed = settingsSchema.safeParse(savedSettings);
  const settings = parsed.success ? parsed.data : DEFAULT_SETTINGS;
  const past = (finished as Finished[]).sort((a, b) => b.signedAt.localeCompare(a.signedAt));
  const closed = closedPages();
  const waiting = isSavedList(savedWaiting) ? savedWaiting.waiting : isSaved(savedAside) ? [savedAside.visit] : [];
  set({ settings, finished: past, waiting: [...state.waiting, ...waiting.filter((w) => !closed.includes(w.id))] });
  if (savedAside) {
    saveWaiting(state.waiting);
    void db.drop("kv", "aside");
  }
  // Whatever was open comes back. Someone who has used the pad before gets a blank one, not a sample.
  if (state.visit === FIRST.visit) {
    const saved = isSaved(savedVisit) ? savedVisit.visit : null;
    if (saved && !saved.sampleId && !closed.includes(saved.id)) {
      set({ visit: saved });
      wantFullList();
    } else if (settings.started || hasReturned()) openBlank();
  }
  set({ ready: true });
  delete document.documentElement.dataset.returning;
  const readAll = () => {
    void read();
    for (const { id } of state.waiting) void read(id);
  };
  readAll();
  window.addEventListener("online", readAll);
  // Sound that a reloaded or closed page left behind goes out again, whether its page is open or waiting.
  await resendSaved([state.visit.id, ...state.waiting.map((w) => w.id)]).catch(() => {});
  await counted();
  recovered = true;
  settlePages();
}

/** Until the saved sound has been looked at, no page can be called complete. */
let recovered = false;

/** The recorder's count reaches this store when the screen has drawn it, which is before the next task. */
const counted = () => new Promise((r) => window.setTimeout(r));

/**
 * Follows a page that was left in the middle of a sentence.
 * The recorder saves that sentence before it counts it, so the page could look complete and be signed without it.
 * Asking for the page's saved sound waits for the saving to end.
 */
async function handOver(id: string): Promise<void> {
  set({ leaving: [...state.leaving, id] });
  await counted();
  await resendSaved([id]).catch(() => {});
  await counted();
  set({ leaving: state.leaving.filter((l) => l !== id) });
  settlePage(id);
}

// ---------- Reading the words ----------

const inFlight = new Set<string>();

/**
 * Sends a whole visit to be read, whether it is open or waiting.
 * One at a time for each visit, because the service counts requests. When an answer lands, the newest words go next.
 */
export async function read(id = state.visit.id, attempt = 0): Promise<void> {
  const visit = findPage(id);
  if (!visit || visit.signedAt || !hasUnread(visit) || inFlight.has(id)) return;
  const isOpen = () => state.visit.id === id;
  if (!navigator.onLine) {
    if (isOpen()) set({ trouble: new Trouble("offline", "No connection. Your words are saved.") });
    return;
  }

  inFlight.add(id);
  if (state.stuck.includes(id)) set({ stuck: state.stuck.filter((s) => s !== id) });
  if (isOpen()) set({ reading: true });
  const slow = window.setTimeout(() => isOpen() && set({ slow: true }), SLOW_MS);
  try {
    const reply = await extract({
      visitId: id,
      revision: visit.revision,
      segments: visit.segments,
      patient: { ageYears: visit.patient.ageYears, sex: visit.patient.sex, weightKg: visit.patient.weightKg },
      previousMedicines: (visit.previous?.pad.medicines ?? [])
        .filter((m) => m.status !== "stopped" && m.status !== "cancelled")
        .map((m) => [m.name.text, m.strength.text].filter(Boolean).join(" ")),
    });
    const page = findPage(id);
    if (!page) set({ lateAt: Date.now() });
    else if (isCurrentReply(page, reply)) {
      put(applyReply(page, reply, now()));
      if (isOpen()) set({ trouble: null });
    }
  } catch (cause) {
    const trouble = cause instanceof Trouble ? cause : new Trouble("unknown", "Something went wrong. Your words are saved.");
    const page = findPage(id);
    if (page && page.applied < visit.revision) {
      const again = trouble.code !== "offline" && (attempt === 0 || !isOpen()) ? AGAIN_MS[attempt] : undefined;
      if (again !== undefined) window.setTimeout(() => void read(id, attempt + 1), again);
      else if (isOpen()) set({ trouble });
      else set({ stuck: [...state.stuck, id] });
    }
  } finally {
    window.clearTimeout(slow);
    inFlight.delete(id);
    if (isOpen()) set({ reading: false, slow: false });
  }
  const page = findPage(id);
  if (page && page.revision !== visit.revision) void read(id);
  else settlePage(id);
}

/** True when some words on this visit have not been read onto the page yet. */
export const hasUnread = (visit: Visit) => !visit.sampleId && visit.applied < visit.revision && visit.segments.some((s) => s.text.trim());

const unheardOf = (visit: Visit) => {
  // Words said before two patients were parted come under the first page, even when they are for this one.
  const ids = [visit.id, ...(visit.parted?.to === visit.id ? [visit.parted.from] : [])];
  return { waiting: ids.some((id) => state.unheard[id]?.waiting), failed: ids.some((id) => state.unheard[id]?.failed) };
};

const soundComing = (visit: Visit) => state.recording === visit.id || state.leaving.includes(visit.id) || unheardOf(visit).waiting;

/** True when some of this page's sound has no words yet, even if the server refused it. */
export const soundOwed = (visit: Visit) => soundComing(visit) || unheardOf(visit).failed;

/** True while words for this page are still on their way, as sound or as text. */
export const stillArriving = (visit: Visit) => hasUnread(visit) || soundComing(visit);

/** True when words for a waiting page have stopped coming, and it has to be opened to try again. */
export const isStuck = (visit: Visit) => !soundComing(visit) && (unheardOf(visit).failed || state.stuck.includes(visit.id));

/** Told by the microphone whenever its count changes. */
export function noteSound(unheard: State["unheard"], recording: string | null) {
  set({ unheard, recording });
  settlePages();
}

/** What a page would print, without the ids, to tell whether late words changed it. */
const contentOf = (pad: Pad) =>
  JSON.stringify([
    pad.medicines.map((m) => [
      m.status,
      m.asSaid?.text,
      ...[m.name, m.strength, m.form, m.amount, m.timing, m.food, m.duration, m.condition, m.route, m.side].map((f) => [f.text, f.state]),
      m.marks.map((k) => [k.message, Boolean(k.kept)]),
    ]),
    [pad.complaints, pad.history, pad.allergies, pad.findings, pad.diagnosis, pad.tests, pad.advice].map((l) =>
      l.map((f) => [f.text, f.state]),
    ),
    pad.review.text,
    pad.marks.map((k) => k.message),
  ]);

const settlePages = () => {
  for (const { id } of state.waiting) settlePage(id);
};

/** What happens to a waiting page once all of its words are in. */
function settlePage(id: string) {
  const page = state.waiting.find((w) => w.id === id);
  if (!recovered || !page || hasUnread(page) || soundOwed(page)) return;
  if (!worthKeeping(page)) {
    // The sound had no words in it and nobody named the page, so there is nothing to keep.
    const waiting = state.waiting.filter((w) => w.id !== id);
    set({ waiting });
    saveWaiting(waiting);
    void deleteSoundOf(page);
  } else if (page.finishedAt) {
    if (contentOf(buildFor(page, state.settings)) === page.atFinish) void sign(page);
    // The doctor finished a page that didn't have this on it, so it is theirs to look at.
    else put({ ...page, finishedAt: undefined, atFinish: undefined, grew: true });
  }
}

/** Resolves when this is so, or after a while anyway. */
function until(done: () => boolean, longestMs: number): Promise<void> {
  if (done()) return Promise.resolve();
  return new Promise((resolve) => {
    const stop = () => {
      window.clearTimeout(late);
      leave();
      resolve();
    };
    const late = window.setTimeout(stop, longestMs);
    const leave = subscribe(() => done() && stop());
  });
}

/** Resolves when the newest words have been read, or when waiting longer would be pointless. */
export const settled = () => until(() => !hasUnread(state.visit) || state.trouble !== null || !navigator.onLine, 12_000);

/**
 * Resolves when the microphone is off and its last sentence is saved, which takes a moment after it is told to stop.
 * A page opened in that moment would get the end of the last patient's sentence.
 */
export const micOff = () => until(() => state.recording === null, 3000);

export const clearTrouble = () => set({ trouble: null });

export function retryNow() {
  set({ trouble: null });
  void read();
}

/** Adds words from any of the four ways in, to the page they were said on. Only a page that is gone loses them. */
export function addWords(visitId: string, segment: Segment, endedAt: number | null) {
  const place = placeOf([state.visit, ...state.waiting], visitId, segment);
  if (!place) {
    set({
      trouble: new Trouble("parted", "The next patient’s last words couldn’t be told apart from the one before. Please say them again."),
    });
    return;
  }
  const page = findPage(place.id);
  if (!page || page.signedAt) return set({ lateAt: Date.now() });
  put(hearWords(page, place.segment, endedAt, now()));
  void read(place.id);
}

/** Reads a photo of a strip or an old slip. It only ever fills "already taking". */
export async function addPhoto(file: Blob): Promise<void> {
  const { id } = ownVisit();
  const segmentId = crypto.randomUUID();
  const startMs = state.visit.segments.at(-1)?.endMs ?? 0;
  set({ photo: true, trouble: null });
  try {
    const photo = await shrinkPhoto(file).catch(() => {
      throw new Trouble("bad-photo", "This photo can’t be opened here. Try a JPEG or PNG.");
    });
    await keepPhoto(segmentId, photo);
    const reply = await readPhoto(photo, id, segmentId);
    if (!reply.text.trim()) throw new Trouble("bad-photo", "Nothing could be read in that photo. Try it closer and flatter.");
    addWords(
      reply.visitId,
      { id: segmentId, source: "photo", startMs, endMs: startMs, text: reply.text, heard: [{ listener: "photo", text: reply.text }] },
      // Nobody spoke, so there is no last word to count from.
      null,
    );
  } catch (cause) {
    await dropPhoto(segmentId);
    // A photo is chosen again by hand, so whatever went wrong is told as a photo problem.
    const why = cause instanceof Trouble ? cause.message : "The photo could not be read. Try it again, or type what is on it.";
    if (state.visit.id === id) set({ trouble: new Trouble("bad-photo", why) });
  } finally {
    set({ photo: false });
  }
}

// ---------- The doctor's changes ----------

export const edit = (change: Edit) => update(addEdit(state.visit, change));
export const undoEdit = (change: Edit) => update(withoutEdit(state.visit, change));

export function setPatient(patient: Patient) {
  const before = state.visit.revision;
  update(changePatient(state.visit, patient));
  if (state.visit.revision !== before) void read();
}

/** What an earlier visit knows about the person, brought up to today. */
function fromBefore(finished: Finished, date: string): Pick<Visit, "patient" | "previous" | "weightFrom"> {
  const { visit, pad } = finished;
  const { patient } = visit;
  return {
    patient: { ...patient, ageYears: agedBy(patient.ageYears, visit.date, date), weightKg: null, vitals: {} },
    previous: { date: visit.date, patientId: patient.id, pad },
    weightFrom: patient.weightKg !== null ? { kg: patient.weightKg, since: visit.date } : visit.weightFrom,
  };
}

/** Links the open page to an earlier visit. What was typed today stays, and everything recorded before comes with it. */
export function setPrevious(finished: Finished) {
  const { visit } = state;
  const old = fromBefore(finished, visit.date);
  const typed = visit.patient;
  update({
    ...visit,
    ...old,
    patient: {
      ...old.patient,
      ageYears: typed.ageYears ?? old.patient.ageYears,
      sex: typed.sex ?? old.patient.sex,
      weightKg: typed.weightKg,
      vitals: typed.vitals,
    },
    revision: visit.revision + (visit.segments.length ? 1 : 0),
  });
  void read();
}

/** A clean page for the next person. The page being left is finished if it was printed, and otherwise it waits. */
export async function startPage(next: { patient?: Partial<Patient>; before?: Finished } = {}): Promise<void> {
  if (state.visit.printedAt) await close(state.visit);
  if (!next.before) {
    openBlank(next.patient);
    return;
  }
  const old = fromBefore(next.before, today());
  openBlank(old.patient, old.previous);
  update({ ...state.visit, weightFrom: old.weightFrom });
}

/** One row for each person seen, with their latest visit, which holds everything carried up to then. */
export function peopleSeen(finished: Finished[]): Finished[] {
  const seen = new Set<string>();
  return finished.filter((f) => !seen.has(f.visit.patient.id) && seen.add(f.visit.patient.id));
}

/** Someone with a name like this one who has been here before. Offered, never merged. */
export function seenBefore(visit: Visit, name: string, finished: Finished[]): Finished[] {
  if (visit.previous || visit.sampleId || visit.caseId || !name.trim()) return [];
  return peopleSeen(finished).filter(
    (f) => f.visit.patient.id !== visit.patient.id && !visit.notThese?.includes(f.visit.patient.id) && couldBe(name, f.visit.patient.name),
  );
}

export const notThese = (ids: string[]) => update({ ...state.visit, notThese: [...(state.visit.notThese ?? []), ...ids] });

export const samePatient = () => update({ ...state.visit, samePatient: true });

/** From here on, nothing new goes on this page without a question. */
export const markPrinted = () => {
  if (!state.visit.sampleId) update({ ...state.visit, printedAt: new Date().toISOString(), grew: undefined });
};
/** The doctor has more to add for the same person. */
export const carryOn = () => update({ ...state.visit, printedAt: undefined });

/** Keeps a line on the page and off the paper, or puts it back. */
export function toggleOffPaper(line: { id: string; text: string }) {
  const { visit } = state;
  const list = visit.offPaper ?? [];
  const off = isOffPaper(visit, line);
  const without = list.filter((o) => o.id !== line.id && o.text.toLowerCase() !== line.text.toLowerCase());
  update({ ...visit, offPaper: off ? without : [...without, { id: line.id, text: line.text }] });
}

/** Parts two patients. The one still talking stays open, and the other page waits. */
export function splitHere(at: Evidence, stillTalking: boolean) {
  const halves = splitVisit(state.visit, at, {
    id: crypto.randomUUID(),
    newSegmentId: crypto.randomUUID(),
    patient: blankPatient(crypto.randomUUID(), state.settings.lang),
  });
  if (!halves) return;
  const [open, wait] = stillTalking ? [halves.second, halves.first] : [halves.first, halves.second];
  const waiting = [wait, ...state.waiting];
  // The page that was cut is replaced by its two halves, so it can't join the waiting list whole.
  set({ visit: open, waiting, reading: false, slow: false, trouble: null });
  save(open);
  saveWaiting(waiting);
  void read(open.id);
  void read(wait.id);
}

// ---------- Sign-off ----------

/** Signs a page, deletes its sound and photos, and learns the doctor's corrections. */
async function sign(visit: Visit): Promise<void> {
  const { settings } = state;
  // A hard case teaches nothing about this doctor, and its patient will not come back.
  if (visit.caseId) {
    markClosed(visit.id);
    await deleteSoundOf(visit);
  } else if (!visit.sampleId) {
    const pad = buildFor(visit, settings);
    const signedAt = new Date().toISOString();
    const { name, ageYears, sex, weightKg, weightSince } = whoIs(visit, pad);
    // What was said about the patient is kept with them, so nobody types it again next time.
    const patient = { ...visit.patient, name, ageYears, sex, weightKg: weightSince ? null : weightKg };
    const done: Finished = { visit: { ...visit, patient, signedAt }, pad, signedAt };
    const learned = learn(settings, visit, pad);
    const waiting = state.waiting.filter((w) => w.id !== visit.id);
    set({ finished: [done, ...state.finished], settings: learned, waiting, ...(state.visit.id === visit.id ? { visit: done.visit } : {}) });
    // The open page is let go only once its finished copy is safely stored.
    const stored = db.write("finished", visit.id, done).then((key) => key !== undefined && markClosed(visit.id));
    void db.write("kv", "settings", learned);
    saveWaiting(waiting);
    await Promise.all([stored, deleteSoundOf(visit)]);
  }
}

/**
 * Finishes a page. While some of its words are still on their way it can't be signed, or they would be lost.
 * It then waits in the list, goes on being read, and signs itself if nothing on it changed. False when that happened.
 */
async function close(visit: Visit): Promise<boolean> {
  if (visit.sampleId || visit.caseId || (recovered && !stillArriving(visit))) {
    await sign(visit);
    return true;
  }
  put({ ...visit, finishedAt: new Date().toISOString(), atFinish: contentOf(buildFor(visit, state.settings)) });
  return false;
}

/** Finishes this visit and gives a blank page. Unfinished pages stay where they are, waiting to be picked by name. */
export async function finish(): Promise<boolean> {
  const signed = await close(state.visit);
  openBlank();
  return signed;
}

export function saveSettings(settings: Settings) {
  set({ settings });
  void db.write("kv", "settings", settings);
}

export function everything() {
  return {
    savedOn: new Date().toISOString(),
    settings: state.settings,
    openVisit: state.visit.sampleId ? null : state.visit,
    waitingVisits: state.waiting,
    finishedVisits: state.finished,
  };
}

export async function eraseEverything(): Promise<void> {
  returning(false);
  try {
    localStorage.removeItem(CLOSED);
  } catch {
    // Storage is blocked, so there is nothing to erase.
  }
  await Promise.all([db.eraseAll(), eraseSound()]);
  set({ ...FIRST, list: state.list, ready: true });
}
