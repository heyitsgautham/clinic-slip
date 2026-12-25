// A small wrapper over IndexedDB. Everything the pad keeps stays in this browser.

const NAME = "parcha-pad";
const STORES = ["kv", "finished", "photos"] as const;
type Store = (typeof STORES)[number];

let opening: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  opening ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(NAME, 1);
    request.onupgradeneeded = () => {
      for (const store of STORES) request.result.createObjectStore(store);
    };
    request.onsuccess = () => {
      // Another tab may erase everything. Let it, rather than block it.
      request.result.onversionchange = () => {
        request.result.close();
        opening = null;
      };
      resolve(request.result);
    };
    request.onerror = () => reject(request.error);
  });
  return opening;
}

async function run<T>(store: Store, mode: IDBTransactionMode, act: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const request = act(tx.objectStore(store));
    tx.oncomplete = () => resolve(request.result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

// A private window can refuse storage. The pad still works, it just can't come back after a refresh.
const quietly = <T>(work: Promise<T>): Promise<T | undefined> => work.catch(() => undefined);

export const read = (store: Store, key: string): Promise<unknown> => quietly(run(store, "readonly", (s) => s.get(key)));
export const readAll = async (store: Store): Promise<unknown[]> => (await quietly(run(store, "readonly", (s) => s.getAll()))) ?? [];
export const write = (store: Store, key: string, value: unknown) => quietly(run(store, "readwrite", (s) => s.put(value, key)));
export const drop = (store: Store, key: string) => quietly(run(store, "readwrite", (s) => s.delete(key)));

/** Every record whose key starts this way. */
export const readFrom = async (store: Store, start: string): Promise<unknown[]> =>
  (await quietly(run(store, "readonly", (s) => s.getAll(IDBKeyRange.bound(start, `${start}\uffff`))))) ?? [];

/**
 * Puts back what `next` makes of a record, with no other tab able to write in between. Undefined takes the record away.
 * True once it is stored.
 */
export async function change(store: Store, key: string, next: (old: unknown) => unknown): Promise<boolean> {
  const work = async () => {
    const db = await open();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(store, "readwrite");
      const records = tx.objectStore(store);
      const old = records.get(key);
      old.onsuccess = () => {
        const value = next(old.result);
        if (value === undefined) records.delete(key);
        else records.put(value, key);
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
    return true;
  };
  return (await quietly(work())) ?? false;
}

export async function eraseAll(): Promise<void> {
  await Promise.all(STORES.map((store) => quietly(run(store, "readwrite", (s) => s.clear()))));
}
