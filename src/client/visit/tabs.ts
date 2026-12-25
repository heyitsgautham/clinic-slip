// What this tab tells the others, and how it knows a page is its own to finish.

import type { Settings } from "./settings";
import type { Finished } from "./store";
import type { Visit } from "./visit";

export type News =
  /** A page was saved. `n` goes up with every save of that page, in whichever tab. */
  | { kind: "page"; n: number; visit: Visit }
  /** A page is gone. `done` is its finished copy, and without one it was thrown away. */
  | { kind: "closed"; id: string; done?: Finished }
  | { kind: "settings"; settings: Settings }
  | { kind: "erased" }
  /** Which page a tab has open now, and whether sound for it is still being recorded or written down there. */
  | { kind: "at"; tab: string; page: string | null; busy: boolean }
  /** Asked by a new tab, and answered with "at". */
  | { kind: "who" };

/** Goes up when News changes, so a tab left open through a release is not misunderstood. */
const SHAPE = 1;
const channel = typeof BroadcastChannel === "undefined" || typeof window === "undefined" ? null : new BroadcastChannel("parcha");

export const thisTab = crypto.randomUUID();

export const tell = (news: News) => channel?.postMessage({ shape: SHAPE, news });

export function listen(hear: (news: News) => void) {
  channel?.addEventListener("message", (e: MessageEvent<{ shape?: number; news: News }>) => {
    if (e.data?.shape === SHAPE) hear(e.data.news);
  });
  // A tab that closes or reloads no longer has its page open.
  window.addEventListener("pagehide", () => tell({ kind: "at", tab: thisTab, page: null, busy: false }));
}

// ---------- Whose page it is ----------

const held = new Map<string, () => void>();

/**
 * Takes a page for this tab, if no other tab has it. The browser gives it up by itself when a tab closes or crashes.
 * Only the tab that has a page may sign it, because only that tab knows whether its last words are in.
 */
export async function take(id: string): Promise<boolean> {
  if (held.has(id)) return true;
  // An old browser without locks is treated as if it had one tab.
  if (typeof navigator === "undefined" || !navigator.locks) {
    held.set(id, () => {});
    return true;
  }
  return new Promise((resolve) => {
    navigator.locks
      .request(`parcha-page-${id}`, { ifAvailable: true }, (lock) => {
        if (!lock) return resolve(false);
        return new Promise<void>((letGo) => {
          held.set(id, letGo);
          resolve(true);
        });
      })
      .catch(() => resolve(true));
  });
}

export const has = (id: string) => held.has(id);

export function letGo(id: string) {
  held.get(id)?.();
  held.delete(id);
}
