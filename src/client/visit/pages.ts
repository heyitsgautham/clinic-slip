// Where unfinished pages are kept. Each has its own record, so two tabs with two patients never write over each other.

import * as db from "./db";
import { mergeVisit } from "./merge";
import { tell, thisTab } from "./tabs";
import type { Visit } from "./visit";

const SHAPE = 1;
const PREFIX = "page:";
const key = (id: string) => PREFIX + id;

type Saved = { shape: number; n: number; at: number; visit: Visit };
const isSaved = (value: unknown): value is Saved =>
  typeof value === "object" && value !== null && (value as Partial<Saved>).shape === SHAPE && Boolean((value as Partial<Saved>).visit);

// ---------- Small notes that must survive a reload in the same instant ----------

const OPEN = "parcha-open";
const LAST = "parcha-last";
const CLOSED = "parcha-closed";
const REMEMBERED = 50;

// Storage can be blocked. Nothing is kept then, and nothing comes back after a reload anyway.
const quietly = <T>(work: () => T): T | null => {
  try {
    return work();
  } catch {
    return null;
  }
};

/** Kept when a sample is open, so a reload gives a blank page and not somebody's. */
const NONE = "none";

/** Remembers which page this tab has open. A tab's own note comes back with a reload, and the shared one with a new window. */
export function noteOpen(id: string | null) {
  quietly(() => sessionStorage.setItem(OPEN, id ?? NONE));
  if (id) quietly(() => localStorage.setItem(LAST, id));
}

/** The page this tab had open, or the last one any tab had. */
export function lastOpen(): { id: string | null; own: boolean } {
  const own = quietly(() => sessionStorage.getItem(OPEN));
  return own ? { id: own === NONE ? null : own, own: true } : { id: quietly(() => localStorage.getItem(LAST)), own: false };
}

/**
 * Pages that were signed or thrown away, newest first.
 * This is written at once. The database takes a moment, and a reload in that moment brought the last patient's page back.
 */
function closed(): string[] {
  const ids: unknown = quietly(() => JSON.parse(localStorage.getItem(CLOSED) ?? "[]"));
  return Array.isArray(ids) ? ids.filter((id) => typeof id === "string") : [];
}

export const isClosed = (id: string) => closed().includes(id);

export const markClosed = (id: string) =>
  void quietly(() => localStorage.setItem(CLOSED, JSON.stringify([id, ...closed()].slice(0, REMEMBERED))));

// ---------- The records ----------

/** The last copy this tab shares with the database. What differs from it was changed here. */
const shared = new Map<string, { n: number; visit: Visit }>();
const queues = new Map<string, Promise<void>>();

export const sharedCopy = (id: string): Visit | null => shared.get(id)?.visit ?? null;

/** Takes in a copy another tab saved. False for one that is older than what this tab has already seen. */
export function accept(n: number, visit: Visit): boolean {
  if (n <= (shared.get(visit.id)?.n ?? 0)) return false;
  shared.set(visit.id, { n, visit });
  return true;
}

// ---------- Saves cut off by a reload ----------

const UNSAVED = "parcha-unsaved:";
/** `base` is the copy the change was made on, and null for a page that was never stored. */
type CutOff = { base: { n: number; visit: Visit } | null; visit: Visit };

/** Pages with a save still to come. */
const unsaved = new Map<string, () => Visit | undefined>();

/**
 * The browser drops a database write that is still running when a page is reloaded or closed.
 * A patient typed in just before a reload was lost that way, so what is not stored yet is written down at once.
 */
export function noteUnsaved() {
  const left = [...unsaved].flatMap(([id, current]): CutOff[] => {
    const visit = current();
    return visit && !visit.signedAt && !isClosed(id) ? [{ base: shared.get(id) ?? null, visit }] : [];
  });
  if (left.length) quietly(() => localStorage.setItem(UNSAVED + thisTab, JSON.stringify(left)));
}

const unsavedNotes = () => quietly(() => Object.keys(localStorage).filter((k) => k.startsWith(UNSAVED))) ?? [];

/** Puts back what a reload cut off. A note goes only once its pages are stored. */
async function putBack(): Promise<void> {
  for (const note of unsavedNotes()) {
    const left: unknown = quietly(() => JSON.parse(localStorage.getItem(note) ?? "[]"));
    const stored = await Promise.all(
      (Array.isArray(left) ? (left as CutOff[]) : []).map(({ base, visit }) =>
        db.change("kv", key(visit.id), (old) => {
          // A page that was stored and is gone now was finished or thrown away since.
          if (isClosed(visit.id) || (base && !isSaved(old))) return undefined;
          const theirs = isSaved(old) && old.n !== base?.n ? old.visit : null;
          return {
            shape: SHAPE,
            n: Math.max(isSaved(old) ? old.n : 0, base?.n ?? 0) + 1,
            at: Date.now(),
            visit: theirs ? mergeVisit(base?.visit ?? null, visit, theirs) : visit,
          };
        }),
      ),
    );
    if (stored.every(Boolean)) quietly(() => localStorage.removeItem(note));
  }
}

/**
 * Saves a page as it is when its turn comes, one save at a time.
 * If another tab saved it since, the two are put together first, and `merged` is told about it.
 */
export function save(id: string, current: () => Visit | undefined, merged: (from: Visit, to: Visit) => void) {
  const turn = (queues.get(id) ?? Promise.resolve()).then(async () => {
    const mine = current();
    const base = shared.get(id);
    if (!mine || mine.signedAt || mine === base?.visit) return;
    let next: Saved | undefined;
    const done = await db.change("kv", key(id), (old) => {
      if (isClosed(id)) return undefined;
      const theirs = isSaved(old) && old.n !== base?.n ? old : null;
      next = {
        shape: SHAPE,
        n: Math.max(isSaved(old) ? old.n : 0, base?.n ?? 0) + 1,
        at: Date.now(),
        visit: theirs ? mergeVisit(base?.visit ?? null, mine, theirs.visit) : mine,
      };
      return next;
    });
    if (!done || !next) return;
    shared.set(id, { n: next.n, visit: next.visit });
    if (next.visit !== mine) merged(mine, next.visit);
    tell({ kind: "page", n: next.n, visit: next.visit });
  });
  queues.set(id, turn);
  unsaved.set(id, current);
  void turn.then(() => queues.get(id) === turn && unsaved.delete(id));
}

/** Takes a page out of the database, once any save of it that is under way has ended. */
export function forget(id: string) {
  unsaved.delete(id);
  const turn = (queues.get(id) ?? Promise.resolve()).then(async () => {
    shared.delete(id);
    await db.drop("kv", key(id));
  });
  queues.set(id, turn);
}

export function forgetAll() {
  shared.clear();
  unsaved.clear();
  for (const note of unsavedNotes()) quietly(() => localStorage.removeItem(note));
  for (const store of [() => sessionStorage.removeItem(OPEN), () => localStorage.removeItem(LAST), () => localStorage.removeItem(CLOSED)]) {
    quietly(store);
  }
}

/** Every unfinished page, the latest first. */
export async function load(): Promise<Visit[]> {
  await fromBefore();
  await putBack();
  const saved = (await db.readFrom("kv", PREFIX)).filter(isSaved).sort((a, b) => b.at - a.at);
  const gone = new Set(closed());
  for (const { n, visit } of saved) {
    if (gone.has(visit.id)) forget(visit.id);
    else accept(n, visit);
  }
  return saved.map((s) => s.visit).filter((v) => !gone.has(v.id));
}

/** An earlier release kept the open page in one record and the rest in another. */
async function fromBefore(): Promise<void> {
  const [open, waiting, aside] = await Promise.all(["visit", "waiting", "aside"].map((k) => db.read("kv", k)));
  if (!open && !waiting && !aside) return;
  const one = (value: unknown): Visit[] => (value && typeof value === "object" && "visit" in value ? [value.visit as Visit] : []);
  const many = waiting && typeof waiting === "object" && "waiting" in waiting ? (waiting.waiting as Visit[]) : [];
  const old = [...one(open), ...many, ...one(aside)].filter((v) => v.id && !v.sampleId);
  await Promise.all(
    old.map((visit, i) => db.change("kv", key(visit.id), (now) => now ?? { shape: SHAPE, n: 1, at: Date.now() - i, visit })),
  );
  const [last] = one(open);
  if (last && !last.sampleId && !lastOpen().own) quietly(() => localStorage.setItem(LAST, last.id));
  await Promise.all(["visit", "waiting", "aside"].map((k) => db.drop("kv", k)));
}
