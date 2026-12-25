"use client";

// The one place that holds the open visit. The screen reads it, the doctor changes it, replies are checked before they land.

import { useMemo, useSyncExternalStore } from "react";
import { resendSaved, type RecorderState } from "@/client/audio";
import type { MedicineList } from "@/domain/medicines";
import { loadFullList } from "@/domain/national";
import { buildPad } from "@/domain/pad";
import { CHILD_AGE, CHILD_WEIGHT } from "@/domain/rule-tables";
import type { Edit, Evidence, Field, MedicineLine, Pad, Patient, PreviousVisit, Segment } from "@/domain/types";
import { CASES, type HardCase } from "@/samples/cases";
import { SAMPLES } from "@/samples/visits";
import { datedPad, joinPrevious, knownAllergies, oldPregnancy, withOld } from "./carry";
import { extract, readPhoto, shrinkPhoto, Trouble } from "./api";
import * as db from "./db";
import { mergeVisit } from "./merge";
import * as pages from "./pages";
import { DEFAULT_SETTINGS, learn, settingsSchema, type Settings } from "./settings";
import { deleteSoundOf, dropPhoto, eraseSound, keepPhoto } from "./sound";
import * as tabs from "./tabs";
import {
  addEdit,
  applyReply,
  blankPatient,
  changePatient,
  isCurrentReply,
  hearWords,
  newVisit,
  openStops,
  placeOf,
  splitVisit,
  withoutEdit,
  wordsOf,
  isOffPaper,
  type Visit,
} from "./visit";
import { agedBy, hasContent, mayBe, nameNear, whoIs } from "./who";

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
  /** The page each other tab has open, and whether it is still hearing words for it. */
  elsewhere: Record<string, { page: string; busy: boolean }>;
  /** The page open here was finished or thrown away in another tab, and this blank one took its place. */
  gone: { page: string; how: "finished" | "thrown away" } | null;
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
  elsewhere: {},
  gone: null,
};

const RETURNING = "parcha-returning";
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

const WEIGHT_DAYS = 30;
/** What an earlier weight is still good for. A dose goes by a child's weight, and 14 kg from last year is not today's. */
function oldWeight({ weightFrom, patient, date }: Visit): number | null {
  if (!weightFrom) return null;
  const grown = patient.ageYears !== null ? patient.ageYears >= CHILD_AGE : weightFrom.kg >= CHILD_WEIGHT;
  return grown || Date.parse(date) - Date.parse(weightFrom.since) <= WEIGHT_DAYS * 86_400_000 ? weightFrom.kg : null;
}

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
        // An old weight counts only until today's is said or typed, and for a growing child only for a month.
        weightKg: visit.patient.weightKg ?? (visit.proposal.patient.weightKg === null ? oldWeight(visit) : null),
      },
      previous: visit.previous,
      habits: settings.habits,
      today: visit.date,
      samePatient: visit.samePatient,
    },
    (!visit.sampleId && list) || undefined,
  );
  return heardInDoubt(datedPad(pad, visit, pregnancy), visit);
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

function save(visit: Visit) {
  if (visit.sampleId) return;
  returning(true);
  pages.save(visit.id, () => findPage(visit.id), adopt);
}

/** Takes in a page as it was put together with another tab's changes. Anything changed here in the meantime stays on top. */
function adopt(from: Visit | null, to: Visit) {
  const page = findPage(to.id);
  if (page) place(page === from ? to : mergeVisit(from, page, to));
}

/** Changes a page on screen only. */
function place(visit: Visit) {
  if (visit.id === state.visit.id) set({ visit });
  else {
    set({ waiting: state.waiting.map((w) => (w.id === visit.id ? named(visit) : w)) });
    keepUp(visit);
  }
}

const orderNames = (pad: Pad) =>
  pad.medicines
    .filter((m) => m.status !== "stopped" && m.status !== "cancelled")
    .map((m) => [m.name.text, m.strength.text].filter(Boolean).join(" "));

/** The open page keeps up with an unfinished one the doctor said is the same person's, so an allergy heard there later counts here. */
function keepUp(from: Visit) {
  const { visit } = state;
  if (!visit.previous || !visit.same?.some((s) => s.id === from.id)) return;
  const previous = joinPrevious(visit.previous, { date: from.date, patientId: visit.patient.id, pad: buildFor(from, state.settings) });
  if (contentOf(previous.pad) === contentOf(visit.previous.pad)) return;
  // The reader is told which medicines the person had, and nothing else about the earlier page.
  const again = visit.segments.length > 0 && orderNames(previous.pad).join() !== orderNames(visit.previous.pad).join();
  update({ ...visit, previous, revision: visit.revision + (again ? 1 : 0) });
  if (again) void read();
}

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

const worthKeeping = (v: Visit) => {
  const { name, ageYears, sex, weightKg } = v.patient;
  return !v.sampleId && !v.caseId && !v.signedAt && (hasContent(v) || Boolean(name || ageYears || sex || weightKg));
};

/** What the list of waiting pages shows. An empty page is there only while its sound may still bring words. */
export const isListed = (v: Visit) => worthKeeping(v) || soundOwed(v);

/** Keeps the name that was said, because the list of waiting pages has no pad to read it from. */
const named = (v: Visit): Visit => {
  const { name } = whoIs(v, buildFor(v, state.settings));
  return name === (v.heardName ?? "") ? v : { ...v, heardName: name };
};

const findPage = (id: string): Visit | undefined => (state.visit.id === id ? state.visit : state.waiting.find((w) => w.id === id));

/** Changes a page wherever it is. A page that waits goes on being heard and read, because its patient is still owed an answer. */
function put(visit: Visit) {
  place(visit);
  save(visit);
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
  opened();
  if (!visit.sampleId) wantFullList();
  for (const page of waiting) keepUp(page);
  if (left.id === visit.id) return;
  if (!keep && !left.sampleId) {
    pages.forget(left.id);
    tabs.letGo(left.id);
  }
  if (state.recording === left.id) void handOver(left.id);
  else void settlePage(left.id);
}

const pageHere = () => (state.visit.sampleId ? null : state.visit.id);

const tellWhereIAm = () =>
  tabs.tell({ kind: "at", tab: tabs.thisTab, page: pageHere(), busy: state.recording !== null || unheardOf(state.visit).waiting });

/** Tells the other tabs which page is open here, and takes it for this tab if nobody has it. */
function opened() {
  const id = pageHere();
  pages.noteOpen(id);
  tellWhereIAm();
  if (id) void tabs.take(id);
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
  pages.markClosed(gone.id);
  tabs.tell({ kind: "closed", id: gone.id });
  openBlank();
  void deleteSoundOf(gone);
}

/** A page nobody has used takes today's date. Left open overnight, it once dated the first patient of the morning a day early. */
function wakeUp() {
  const { visit } = state;
  if (!visit.sampleId && !visit.signedAt && !hasContent(visit) && visit.date !== today()) set({ visit: { ...visit, date: today() } });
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
  wakeUp();
  const { visit } = state;
  if (!visit.sampleId && !visit.signedAt && !caseOf(visit)) return visit;
  return visit.sampleId && visit.previous ? openBlank(visit.patient, visit.previous, visit.sampleId) : openBlank();
}

/** The hard case this page is trying, if it is one. */
export const caseOf = (visit: Visit): HardCase | null => CASES.find((c) => c.id === visit.caseId) ?? null;

/** The way out when a page can't be drawn: put it with the waiting pages and start clean. */
export function setAsideAndReload(): void {
  // The page has its own record, so it waits in the list by itself once this tab no longer has it open.
  pages.noteOpen(null);
  window.location.reload();
}

let begun = false;
export async function begin() {
  if (begun) return;
  begun = true;
  // Listening comes first, so nothing another tab does while this one is reading is missed.
  tabs.listen(hear);
  window.addEventListener("pagehide", pages.noteUnsaved);
  const [savedSettings, saved, finished] = await Promise.all([db.read("kv", "settings"), pages.load(), db.readAll("finished")]);
  const parsed = settingsSchema.safeParse(savedSettings);
  const settings = parsed.success ? parsed.data : DEFAULT_SETTINGS;
  const past = (finished as Finished[]).sort((a, b) => b.signedAt.localeCompare(a.signedAt));
  set({ settings, finished: [...state.finished.filter((f) => !past.some((p) => p.visit.id === f.visit.id)), ...past] });

  // This tab's own page comes back. A new window gets the last one, unless another tab still has it.
  const last = pages.lastOpen();
  const mine = saved.find((v) => v.id === last.id);
  const comesBack = state.visit === FIRST.visit && mine && (last.own || (await tabs.take(mine.id))) ? mine : null;
  const waiting: Visit[] = [];
  const ours: string[] = [];
  for (const page of saved) {
    if (page === comesBack || findPage(page.id) || pages.isClosed(page.id)) continue;
    // A page nobody has open is looked after by this tab until all of its words are in.
    const free = await tabs.take(page.id);
    if (free) ours.push(page.id);
    if (worthKeeping(page) || (free && !page.caseId)) waiting.push(named(page));
    else if (free) pages.forget(page.id);
  }
  // The doctor may have started already while this was being read. Their page stays open, and the old one waits.
  const untouched = state.visit === FIRST.visit;
  if (comesBack && !untouched) waiting.unshift(comesBack);
  set({ waiting: [...state.waiting, ...waiting.filter((w) => !findPage(w.id))] });
  // Someone who has used the pad before gets a blank page, not a sample.
  if (comesBack && untouched) {
    set({ visit: comesBack });
    wakeUp();
    wantFullList();
    opened();
  } else if (untouched && (settings.started || hasReturned())) openBlank();
  tabs.tell({ kind: "who" });
  set({ ready: true });
  delete document.documentElement.dataset.returning;
  const readAll = () => {
    void read();
    for (const { id } of state.waiting) if (tabs.has(id)) void read(id);
  };
  readAll();
  window.addEventListener("online", readAll);
  document.addEventListener("visibilitychange", wakeUp);
  // Sound that a reloaded or closed page left behind goes out again, whether its page is open or waiting.
  await resendSaved([state.visit.id, ...ours]).catch(() => {});
  await counted();
  recovered = true;
  settlePages();
}

/** What another tab did. Its patients are this tab's patients too. */
function hear(news: tabs.News) {
  switch (news.kind) {
    case "page": {
      const from = pages.sharedCopy(news.visit.id);
      if (pages.isClosed(news.visit.id) || !pages.accept(news.n, news.visit)) return;
      if (findPage(news.visit.id)) adopt(from, news.visit);
      else if (worthKeeping(news.visit)) set({ waiting: [named(news.visit), ...state.waiting] });
      return;
    }
    case "closed": {
      const { id, done } = news;
      if (done && !state.finished.some((f) => f.visit.id === id)) set({ finished: [done, ...state.finished] });
      set({ waiting: state.waiting.filter((w) => w.id !== id) });
      if (state.visit.id !== id) return;
      set({ visit: { ...state.visit, signedAt: new Date().toISOString() } });
      openBlank();
      set({ gone: { page: state.visit.id, how: done ? "finished" : "thrown away" } });
      return;
    }
    case "settings":
      return set({ settings: news.settings });
    case "erased":
      pages.forgetAll();
      return set({ ...FIRST, list: state.list, ready: true });
    case "at": {
      const elsewhere = { ...state.elsewhere };
      delete elsewhere[news.tab];
      if (news.page) elsewhere[news.tab] = { page: news.page, busy: news.busy };
      set({ elsewhere });
      // A page finished here may have been waiting for the other tab's last words.
      return settlePages();
    }
    case "who":
      return tellWhereIAm();
  }
}

/** True when another tab has this page open too. */
export const isElsewhere = (id: string) => Object.values(state.elsewhere).some((tab) => tab.page === id);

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
  await settlePage(id);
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
      previousMedicines: visit.previous ? orderNames(visit.previous.pad) : [],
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
  else void settlePage(id);
}

/** True when some words on this visit have not been read onto the page yet. */
export const hasUnread = (visit: Visit) => !visit.sampleId && visit.applied < visit.revision && visit.segments.some((s) => s.text.trim());

const unheardOf = (visit: Visit) => {
  // Words said before two patients were parted come under the first page, even when they are for this one.
  const ids = [visit.id, ...(visit.parted?.to === visit.id ? [visit.parted.from] : [])];
  return { waiting: ids.some((id) => state.unheard[id]?.waiting), failed: ids.some((id) => state.unheard[id]?.failed) };
};

const soundComing = (visit: Visit) =>
  state.recording === visit.id ||
  state.leaving.includes(visit.id) ||
  unheardOf(visit).waiting ||
  Object.values(state.elsewhere).some((tab) => tab.busy && tab.page === visit.id);

/** True when some of this page's sound has no words yet, even if the server refused it. */
export const soundOwed = (visit: Visit) => soundComing(visit) || unheardOf(visit).failed;

/** True while words for this page are still on their way, as sound or as text. */
export const stillArriving = (visit: Visit) => hasUnread(visit) || soundComing(visit);

/** True when words for a waiting page have stopped coming, and it has to be opened to try again. */
export const isStuck = (visit: Visit) => !soundComing(visit) && (unheardOf(visit).failed || state.stuck.includes(visit.id));

/** Told by the microphone whenever its count changes. */
export function noteSound(unheard: State["unheard"], recording: string | null) {
  set({ unheard, recording });
  tellWhereIAm();
  settlePages();
}

/** What a page would print, without the ids, to tell whether late words changed it. */
const contentOf = (pad: Pad) =>
  JSON.stringify([
    [pad.who?.name, pad.who?.ageYears, pad.who?.sex, pad.who?.weightKg].map((f) => f?.text),
    pad.medicines.map((m) => [
      m.status,
      m.asSaid?.text,
      ...[m.name, m.strength, m.form, m.amount, m.timing, m.food, m.duration, m.condition, m.route, m.side].map((f) => [f.text, f.state]),
      m.steps?.map((s) => s.text),
      m.marks.map((k) => [k.message, Boolean(k.kept)]),
    ]),
    [pad.complaints, pad.history, pad.allergies, pad.findings, pad.diagnosis, pad.tests, pad.advice].map((l) =>
      l.map((f) => [f.text, f.state]),
    ),
    pad.review.text,
    pad.marks.map((k) => k.message),
  ]);

const settlePages = () => {
  for (const { id } of state.waiting) void settlePage(id);
};

/** A waiting page that has all of its words, or null. */
function complete(id: string): Visit | null {
  const page = state.waiting.find((w) => w.id === id);
  return recovered && page && !hasUnread(page) && !soundOwed(page) ? page : null;
}

/** Whether this tab may finish a page. One left by a tab that is gone may still have sound to send, so that goes first. */
async function mayFinish(id: string): Promise<boolean> {
  if (tabs.has(id)) return true;
  if (!(await tabs.take(id))) return false;
  await resendSaved([id]).catch(() => {});
  await counted();
  return true;
}

/** What happens to a waiting page once all of its words are in. */
async function settlePage(id: string): Promise<void> {
  const first = complete(id);
  if (!first) return;
  if (worthKeeping(first) && !first.finishedAt) return tabs.letGo(id);
  if (!(await mayFinish(id))) return;
  // Asking took a moment, and more words may have come in it.
  const page = complete(id);
  if (!page) return;
  if (!worthKeeping(page)) {
    // The sound had no words in it and nobody named the page, so there is nothing to keep.
    set({ waiting: state.waiting.filter((w) => w.id !== id) });
    pages.forget(id);
    tabs.letGo(id);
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

export const edit = (change: Edit) => {
  wakeUp();
  update(addEdit(state.visit, change));
};
export const undoEdit = (change: Edit) => update(withoutEdit(state.visit, change));

export function setPatient(patient: Patient) {
  wakeUp();
  const before = state.visit.revision;
  update(changePatient(state.visit, patient));
  if (state.visit.revision !== before) void read();
}

/** A page as a visit of its patient. What was said about them is kept with them, so nobody types it again next time. */
function asSeen(visit: Visit, signedAt = ""): Finished {
  const pad = buildFor(visit, state.settings);
  const { name, ageYears, sex, weightKg, weightSince } = whoIs(visit, pad);
  return {
    visit: { ...visit, patient: { ...visit.patient, name, ageYears, sex, weightKg: weightSince ? null : weightKg } },
    pad,
    signedAt,
  };
}

/** What an earlier visit knows about the person, brought up to today. */
function fromBefore({ visit, pad }: Finished, date: string): Pick<Visit, "patient" | "weightFrom" | "same"> & { previous: PreviousVisit } {
  const { patient } = visit;
  return {
    same: [{ id: visit.id, at: new Date().toISOString() }],
    patient: { ...patient, ageYears: agedBy(patient.ageYears, visit.date, date), weightKg: null, vitals: {} },
    previous: { date: visit.date, patientId: patient.id, pad },
    weightFrom: patient.weightKg !== null ? { kg: patient.weightKg, since: visit.date } : visit.weightFrom,
  };
}

/** Links the open page to an earlier visit. What was typed today stays, and everything recorded before comes with it. */
export function setPrevious(finished: Finished) {
  wakeUp();
  const { visit } = state;
  const old = fromBefore(finished, visit.date);
  const typed = visit.patient;
  // When two visits are theirs, the first one the doctor chose says who they are, and the second adds what it knows.
  const who = visit.previous ? { ...old.patient, id: typed.id, name: typed.name, lang: typed.lang } : old.patient;
  update({
    ...visit,
    previous: joinPrevious(visit.previous, { ...old.previous, patientId: who.id }),
    weightFrom: old.weightFrom ?? visit.weightFrom,
    same: [...(visit.same ?? []), ...(old.same ?? [])],
    patient: {
      ...who,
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
  update({ ...state.visit, weightFrom: old.weightFrom, same: old.same });
}

/** One row for each person seen, with their latest visit, which holds everything carried up to then. */
export function peopleSeen(finished: Finished[]): Finished[] {
  const seen = new Set<string>();
  return finished.filter((f) => !seen.has(f.visit.patient.id) && seen.add(f.visit.patient.id));
}

const known = (pad: Pad) => knownAllergies(pad).map((text) => text.toLowerCase());

/** Allergies written down there and not here. */
const missingHere = (there: Pad, here: Pad) => known(there).filter((text) => !known(here).includes(text));

/**
 * Everyone this could be, from finished visits and from pages nobody finished yet. Offered, never merged.
 * An unfinished page once kept an aspirin allergy to itself, and Ecosprin went through on the next one.
 */
export function seenBefore(visit: Visit, pad: Pad, { finished, waiting }: Pick<State, "finished" | "waiting"> = state): Finished[] {
  if (visit.sampleId || visit.caseId) return [];
  const now = whoIs(visit, pad);
  const mine = visit.patient.id;
  const near = (w: Visit) => w.patient.id === mine || nameNear(now.name, w.patient.name || w.heardName || "");
  const people = [...waiting.filter(near).map((w) => asSeen(w)), ...peopleSeen(finished)].filter((f) => {
    const { id, patient, date } = f.visit;
    if (visit.same?.some((s) => s.id === id)) return false;
    // "Someone else", said on either page, is an answer for both.
    if (visit.notThese?.includes(patient.id) || f.visit.notThese?.includes(mine)) return false;
    if (patient.id === mine) {
      // Already known to be this person, so only an allergy learned since then is worth asking about.
      const since = visit.same?.at(-1)?.at ?? "";
      return (!f.signedAt || f.signedAt > since) && missingHere(f.pad, pad).length > 0;
    }
    // Choosing one earlier visit settles the others. A page nobody finished may still be theirs.
    if (visit.previous && f.signedAt) return false;
    return mayBe(now, { ...patient, ageYears: agedBy(patient.ageYears, date, visit.date) });
  });
  // One person needs one row, unless a second one knows an allergy the first doesn't.
  return people.filter(
    (f, i) => !people.slice(0, i).some((p) => p.visit.patient.id === f.visit.patient.id && !missingHere(f.pad, p.pad).length),
  );
}

/** How many things hold the print: every open stop, and a question about who this is. */
export const toCheck = (visit: Visit, pad: Pad): number => openStops(pad).length + (seenBefore(visit, pad).length ? 1 : 0);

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
  // The page that was cut is replaced by its two halves, so it can't join the waiting list whole.
  set({ visit: open, waiting: [wait, ...state.waiting], reading: false, slow: false, trouble: null });
  save(open);
  save(wait);
  opened();
  void read(open.id);
  void read(wait.id);
}

/**
 * Gives medicines that were said for somebody else a page of their own, which waits.
 * Only the words of those orders go with them, so nothing else about this patient reaches the other one.
 */
export function moveToPage(who: string, lines: MedicineLine[]) {
  const { visit } = state;
  const theirs: Visit = state.waiting.find((w) => w.movedFrom?.visit === visit.id && w.movedFrom.who === who) ?? {
    ...newVisit({
      id: crypto.randomUUID(),
      date: visit.date,
      // "The husband" says whose it is, and isn't a name.
      patient: { ...blankPatient(crypto.randomUUID(), state.settings.lang), name: who.startsWith("the ") ? "" : who },
    }),
    movedFrom: { visit: visit.id, who },
  };
  let page = theirs;
  let left = visit;
  for (const line of lines) {
    const said = wordsOf(visit, line);
    if (!said) continue;
    // It was read as an order here, so it is the doctor's there too. The sound stays with this visit.
    const segment: Segment = { ...said.from, id: crypto.randomUUID(), text: said.text, heard: [], speakerHint: "doctor" };
    page = hearWords(page, segment, null, now());
    left = addEdit(left, { kind: "remove", lineId: line.id });
  }
  if (page === theirs) return;
  set({ waiting: [page, ...state.waiting.filter((w) => w.id !== page.id)] });
  save(page);
  update(left);
  void read(page.id);
}

// ---------- Sign-off ----------

/** Signs a page, deletes its sound and photos, and learns the doctor's corrections. */
async function sign(visit: Visit): Promise<void> {
  const { settings } = state;
  // A hard case teaches nothing about this doctor, and its patient will not come back.
  if (visit.caseId) {
    pages.markClosed(visit.id);
    await deleteSoundOf(visit);
  } else if (!visit.sampleId) {
    const signedAt = new Date().toISOString();
    const done = asSeen({ ...visit, signedAt }, signedAt);
    const learned = learn(settings, visit, done.pad);
    const waiting = state.waiting.filter((w) => w.id !== visit.id);
    set({ finished: [done, ...state.finished], settings: learned, waiting, ...(state.visit.id === visit.id ? { visit: done.visit } : {}) });
    // The open page is let go only once its finished copy is safely stored.
    const stored = db.write("finished", visit.id, done).then((key) => {
      if (key === undefined) return;
      pages.markClosed(visit.id);
      pages.forget(visit.id);
    });
    tabs.tell({ kind: "closed", id: visit.id, done });
    saveSettings(learned);
    await Promise.all([stored, deleteSoundOf(visit)]);
    tabs.letGo(visit.id);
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
  tabs.tell({ kind: "settings", settings });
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
  pages.forgetAll();
  tabs.tell({ kind: "erased" });
  await Promise.all([db.eraseAll(), eraseSound()]);
  set({ ...FIRST, list: state.list, ready: true });
}
