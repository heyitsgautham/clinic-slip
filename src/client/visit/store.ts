"use client";

// The one place that holds the open visit. The screen reads it, the doctor changes it, replies are checked before they land.

import { useMemo, useSyncExternalStore } from "react";
import type { MedicineList } from "@/domain/medicines";
import { loadFullList } from "@/domain/national";
import { buildPad } from "@/domain/pad";
import type { Edit, Evidence, Pad, Patient, PreviousVisit, Segment } from "@/domain/types";
import { SAMPLES } from "@/samples/visits";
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
  newVisit,
  putSegment,
  splitVisit,
  withoutEdit,
  type Visit,
} from "./visit";

/** A signed visit. It is what "same medicines" reads next time. */
export type Finished = { visit: Visit; pad: Pad; signedAt: string };

type State = {
  /** False until this browser's own copy has been read. */
  ready: boolean;
  visit: Visit;
  /** One unfinished page put to the side, so opening another never loses it. */
  aside: Visit | null;
  settings: Settings;
  finished: Finished[];
  /** Every medicine on the government list. Null until it has been fetched, and the short list is used meanwhile. */
  list: MedicineList | null;
  /** Requests on their way for this visit. */
  reading: number;
  slow: boolean;
  /** A photo is being read. */
  photo: boolean;
  trouble: Trouble | null;
  /** When a late answer for an earlier visit was thrown away. */
  lateAt: number | null;
};

const FIRST: State = {
  ready: false,
  visit: SAMPLES[0].visit,
  aside: null,
  settings: DEFAULT_SETTINGS,
  finished: [],
  list: null,
  reading: 0,
  slow: false,
  photo: false,
  trouble: null,
  lateAt: null,
};

const SAVED_SHAPE = 1;
const RETURNING = "parcha-returning";
const SLOW_MS = 4000;
const AT_ONCE = 2;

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
export const buildFor = (visit: Visit, settings: Settings, list: MedicineList | null = state.list): Pad =>
  buildPad(
    {
      // Once the doctor says it is one patient, nothing said later is held back.
      proposal: visit.samePatient ? { ...visit.proposal, newPatientAt: null } : visit.proposal,
      segments: visit.segments,
      patient: visit.patient,
      previous: visit.previous,
      edits: visit.edits,
      habits: settings.habits,
      today: visit.date,
    },
    (!visit.sampleId && list) || undefined,
  );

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

const save = (key: "visit" | "aside", visit: Visit | null) => {
  void (visit ? db.write("kv", key, { shape: SAVED_SHAPE, visit }) : db.drop("kv", key));
  if (key === "visit" && visit && !visit.sampleId) returning(true);
};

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

const worthKeeping = (v: Visit) => !v.sampleId && !v.caseId && !v.signedAt && v.segments.length + v.edits.length > 0;

function show(visit: Visit, aside: Visit | null = worthKeeping(state.visit) && !state.aside ? state.visit : state.aside) {
  pending = false;
  set({ visit, aside, reading: 0, slow: false, trouble: null });
  save("visit", visit);
  save("aside", aside);
  if (!visit.sampleId) wantFullList();
}

/** Goes to the page that was put aside, and puts this one there. */
export function swap() {
  if (!state.aside) return;
  show(state.aside, worthKeeping(state.visit) ? state.visit : null);
  void read();
}

/** Changes the open visit and saves it, so a refresh or a closed tab loses nothing. */
function update(visit: Visit) {
  if (visit === state.visit) return;
  set({ visit });
  save("visit", visit);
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

/** Speaking or typing over a sample starts a visit of your own. A sample with an earlier slip keeps its patient. */
export function ownVisit(): Visit {
  const { visit } = state;
  if (!visit.sampleId && !visit.signedAt) return visit;
  return visit.sampleId && visit.previous ? openBlank(visit.patient, visit.previous, visit.sampleId) : openBlank();
}

const isSaved = (value: unknown): value is { shape: number; visit: Visit } =>
  typeof value === "object" && value !== null && (value as { shape?: unknown }).shape === SAVED_SHAPE;

/** The way out when a page can't be drawn: put it to the side and start clean. */
export async function setAsideAndReload(): Promise<void> {
  await Promise.all([db.write("kv", "aside", { shape: SAVED_SHAPE, visit: state.visit }), db.drop("kv", "visit")]);
  window.location.reload();
}

let begun = false;
export async function begin() {
  if (begun) return;
  begun = true;
  const [savedSettings, savedVisit, savedAside, finished] = await Promise.all([
    db.read("kv", "settings"),
    db.read("kv", "visit"),
    db.read("kv", "aside"),
    db.readAll("finished"),
  ]);
  const parsed = settingsSchema.safeParse(savedSettings);
  const settings = parsed.success ? parsed.data : DEFAULT_SETTINGS;
  const past = (finished as Finished[]).sort((a, b) => b.signedAt.localeCompare(a.signedAt));
  set({ settings, finished: past, aside: isSaved(savedAside) ? savedAside.visit : null });
  // Whatever was open comes back. Someone who has used the pad before gets a blank one, not a sample.
  if (state.visit === FIRST.visit) {
    const saved = isSaved(savedVisit) ? savedVisit.visit : null;
    if (saved && !saved.sampleId) {
      set({ visit: saved });
      wantFullList();
    } else if (settings.started || hasReturned()) openBlank();
  }
  set({ ready: true });
  delete document.documentElement.dataset.returning;
  void read();
  window.addEventListener("online", () => void read());
}

// ---------- Reading the words ----------

let pending = false;

/** Sends the whole visit to be read. At most two at once, and the newest words always get a turn. */
export async function read(retry = true): Promise<void> {
  const { visit } = state;
  if (visit.sampleId || visit.signedAt || !visit.segments.some((s) => s.text.trim())) return;
  if (visit.applied >= visit.revision) return;
  if (state.reading >= AT_ONCE) {
    pending = true;
    return;
  }
  if (!navigator.onLine) {
    set({ trouble: new Trouble("offline", "No connection. Your words are saved.") });
    return;
  }

  const slow = window.setTimeout(() => {
    if (state.visit.id === visit.id && state.reading > 0) set({ slow: true });
  }, SLOW_MS);
  set({ reading: state.reading + 1 });
  try {
    const reply = await extract({
      visitId: visit.id,
      revision: visit.revision,
      segments: visit.segments,
      patient: { ageYears: visit.patient.ageYears, sex: visit.patient.sex, weightKg: visit.patient.weightKg },
      previousMedicines: (visit.previous?.pad.medicines ?? [])
        .filter((m) => m.status !== "stopped" && m.status !== "cancelled")
        .map((m) => [m.name.text, m.strength.text].filter(Boolean).join(" ")),
    });
    if (reply.visitId !== state.visit.id) set({ lateAt: Date.now() });
    else if (isCurrentReply(state.visit, reply)) {
      update(applyReply(state.visit, reply, now()));
      set({ trouble: null });
    }
  } catch (cause) {
    const trouble = cause instanceof Trouble ? cause : new Trouble("unknown", "Something went wrong. Your words are saved.");
    if (state.visit.id === visit.id && state.visit.applied < visit.revision) {
      if (retry && trouble.code !== "offline") {
        window.setTimeout(() => void read(false), 1500);
      } else set({ trouble });
    }
  } finally {
    window.clearTimeout(slow);
    if (state.visit.id === visit.id) {
      const reading = Math.max(0, state.reading - 1);
      set({ reading, slow: reading > 0 && state.slow });
      if (pending) {
        pending = false;
        void read();
      }
    }
  }
}

/** True when some words on this visit have not been read onto the page yet. */
export const hasUnread = (visit: Visit) => !visit.sampleId && visit.applied < visit.revision && visit.segments.some((s) => s.text.trim());

/** Resolves when the newest words have been read, or when waiting longer would be pointless. */
export function settled(): Promise<void> {
  const LONGEST_MS = 12_000;
  const done = () => !hasUnread(state.visit) || state.trouble !== null || !navigator.onLine;
  if (done()) return Promise.resolve();
  return new Promise((resolve) => {
    const stop = () => {
      window.clearTimeout(late);
      leave();
      resolve();
    };
    const late = window.setTimeout(stop, LONGEST_MS);
    const leave = subscribe(() => done() && stop());
  });
}

export const clearTrouble = () => set({ trouble: null });

export function retryNow() {
  set({ trouble: null });
  void read();
}

/** Speech that was still on its way when two patients were parted, and which page it belongs to now. */
let moved: { from: string; to: string; sinceMs: number } | null = null;

const withWords = (visit: Visit, segment: Segment, endedAt: number | null): Visit => {
  const known = visit.timings.some((t) => t.segmentId === segment.id);
  const next = putSegment(visit, segment);
  return known ? next : { ...next, timings: [...next.timings, { segmentId: segment.id, endedAt, heardAt: now() }] };
};

/** Adds words from any of the four ways in. Words for a visit that has closed are dropped. */
export function addWords(visitId: string, segment: Segment, endedAt: number | null) {
  const id = moved?.from === visitId && segment.startMs >= moved.sinceMs ? moved.to : visitId;
  if (state.visit.id === id && !state.visit.signedAt) {
    update(withWords(state.visit, segment, endedAt));
    void read();
  } else if (state.aside?.id === id) {
    // The page beside this one keeps its own late words, and is read when it is opened.
    const aside = withWords(state.aside, segment, endedAt);
    set({ aside });
    save("aside", aside);
  } else set({ lateAt: Date.now() });
}

/** Reads a photo of a strip or an old slip. It only ever fills "already taking". */
export async function addPhoto(file: Blob): Promise<void> {
  const { id } = ownVisit();
  const segmentId = crypto.randomUUID();
  const startMs = state.visit.segments.at(-1)?.endMs ?? 0;
  const began = now();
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
      began,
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

/** Carries on with the same person after their earlier slip has been picked. */
export function setPrevious(finished: Finished) {
  const { visit } = state;
  const patient = { ...finished.visit.patient, vitals: visit.patient.vitals };
  const previous = { date: finished.visit.date, patientId: patient.id, pad: finished.pad };
  update({ ...changePatient(visit, patient), previous, revision: visit.revision + (visit.segments.length ? 1 : 0) });
  void read();
}

export const samePatient = () => update({ ...state.visit, samePatient: true });

/** Throws away the page that was put aside, with its sound. */
export function dropAside() {
  const { aside } = state;
  if (!aside) return;
  set({ aside: null });
  save("aside", null);
  void deleteSoundOf(aside);
}

/** Parts two patients. The one still talking stays open, and the other page waits. */
export function splitHere(at: Evidence, stillTalking: boolean) {
  const halves = splitVisit(state.visit, at, {
    id: crypto.randomUUID(),
    newSegmentId: crypto.randomUUID(),
    patient: blankPatient(crypto.randomUUID(), state.settings.lang),
  });
  if (!halves) return;
  moved = { from: state.visit.id, to: halves.second.id, sinceMs: halves.second.segments[0].startMs };
  if (stillTalking) show(halves.second, halves.first);
  else show(halves.first, halves.second);
  void read();
}

// ---------- Sign-off ----------

/** Signs the page, deletes its sound and photos, learns the doctor's corrections, and opens the next page. */
export async function finish(): Promise<void> {
  const { visit, settings } = state;
  // A hard case teaches nothing about this doctor, and its patient will not come back.
  if (visit.caseId) await deleteSoundOf(visit);
  else if (!visit.sampleId) {
    const pad = buildFor(visit, settings);
    const signedAt = new Date().toISOString();
    const done: Finished = { visit: { ...visit, signedAt }, pad, signedAt };
    const learned = learn(settings, visit, pad);
    set({ visit: done.visit, finished: [done, ...state.finished], settings: learned });
    void db.write("finished", visit.id, done);
    void db.write("kv", "settings", learned);
    await deleteSoundOf(visit);
  }
  if (state.aside) show(state.aside, null);
  else openBlank();
  void read();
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
    finishedVisits: state.finished,
  };
}

export async function eraseEverything(): Promise<void> {
  returning(false);
  await Promise.all([db.eraseAll(), eraseSound()]);
  set({ ...FIRST, list: state.list, ready: true });
}
