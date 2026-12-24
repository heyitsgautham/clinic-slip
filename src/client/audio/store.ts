import type { Heard, SegmentSource } from "@/domain/types";

/** One stretch of sound, saved on this device before it is sent anywhere. */
export type Clip = {
  id: string;
  visitId: string;
  source: Extract<SegmentSource, "mic" | "upload">;
  startMs: number;
  endMs: number;
  /** A 16 kHz WAV. An ArrayBuffer, because some Safari versions can't keep a Blob here. */
  wav: ArrayBuffer;
  /** "live" is speech still being recorded. If the page dies, it is sent as it stands. */
  state: "live" | "waiting" | "heard" | "failed";
  hints: string[];
  heard?: Heard[];
  savedAt: number;
};

export type ClipStore = {
  put(clip: Clip): Promise<void>;
  get(id: string): Promise<Clip | undefined>;
  list(): Promise<Clip[]>;
  remove(ids: string[]): Promise<void>;
};

const NAME = "parcha-sound";
const TABLE = "clips";

/** Browsers with no IndexedDB, such as some private windows, still work until the tab closes. */
export function memoryStore(): ClipStore {
  const clips = new Map<string, Clip>();
  return {
    put: async (clip) => void clips.set(clip.id, { ...clip }),
    get: async (id) => clips.get(id),
    list: async () => [...clips.values()],
    remove: async (ids) => ids.forEach((id) => clips.delete(id)),
  };
}

export async function openStore(): Promise<{ store: ClipStore; lasting: boolean }> {
  try {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(NAME, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(TABLE, { keyPath: "id" });
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error("blocked"));
    });
    const run = <T>(mode: IDBTransactionMode, work: (table: IDBObjectStore) => IDBRequest<T> | void): Promise<T> =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(TABLE, mode);
        const request = work(tx.objectStore(TABLE));
        // Resolved on commit, not on the request, so "saved" means saved.
        tx.oncomplete = () => resolve(request?.result as T);
        tx.onerror = tx.onabort = () => reject(tx.error);
      });
    const store: ClipStore = {
      put: async (clip) => void (await run("readwrite", (t) => t.put(clip))),
      get: (id) => run<Clip | undefined>("readonly", (t) => t.get(id)),
      list: () => run<Clip[]>("readonly", (t) => t.getAll()),
      remove: (ids) => run<void>("readwrite", (t) => ids.forEach((id) => t.delete(id))),
    };
    return { store, lasting: true };
  } catch {
    return { store: memoryStore(), lasting: false };
  }
}
