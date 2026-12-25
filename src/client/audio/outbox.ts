import type { Heard } from "@/domain/types";
import type { Clip, ClipStore } from "./store";

/** What came back from one attempt to send a clip. A rejected promise means the network itself is down. */
export type Reply =
  | { ok: true; heard: Heard[] }
  /** `again` false means trying again can't help, such as when the day's limit is used up. */
  | { ok: false; again: boolean; message: string };

export type OutboxOptions = {
  store: ClipStore;
  send: (clip: Clip, signal: AbortSignal) => Promise<Reply>;
  onHeard: (clip: Clip, heard: Heard[]) => void;
  onChange: () => void;
  online: () => boolean;
  wait?: (ms: number) => Promise<void>;
  /** Clips in flight at once. Several keep a long upload quick without swamping the services. */
  lanes?: number;
};

const TRIES = 5;
const delay = (attempt: number) => Math.min(15_000, 800 * 2 ** (attempt - 1));

type Flight = { clip: Clip; stop: AbortController };

/**
 * Sends saved clips, oldest first, a few at once.
 * A clip stops waiting only when it has been heard, the server has refused it for good, or its visit was deleted.
 * A dead network never uses up a clip's tries.
 */
export class Outbox {
  private readonly o: Required<OutboxOptions>;
  private queue: Clip[] = [];
  /** Being written to the device. Counted as waiting, so nobody thinks all the words are in. */
  private saving = new Set<Clip>();
  private flights = new Map<string, Flight>();
  private refused = new Map<string, { clip: Clip; message: string }>();
  private deletions = new Map<string, number>();
  private idle: (() => void)[] = [];
  private asleep = new Set<() => void>();
  /** True when the last attempt could not reach the server at all. */
  cutOff = false;

  constructor(options: OutboxOptions) {
    this.o = { wait: (ms) => new Promise((r) => setTimeout(r, ms)), lanes: 3, ...options };
  }

  /** Saves first, then queues. If saving fails the clip is still sent, because hearing it matters more. */
  async add(clip: Clip): Promise<void> {
    const deletions = this.deletions.get(clip.visitId);
    this.saving.add(clip);
    await this.o.store.put(clip).catch(() => {});
    this.saving.delete(clip);
    if (this.deletions.get(clip.visitId) !== deletions) {
      // Its visit was deleted while it was being saved.
      await this.o.store.remove([clip.id]).catch(() => {});
      return;
    }
    this.enqueue([clip]);
  }

  /** Queues clips that are already saved, such as those left by a closed tab. */
  enqueue(clips: Clip[]) {
    for (const clip of clips) {
      if (this.flights.has(clip.id) || this.queue.some((c) => c.id === clip.id)) continue;
      this.refused.delete(clip.id);
      this.queue.push(clip);
    }
    this.queue.sort((a, b) => a.savedAt - b.savedAt || a.startMs - b.startMs);
    this.pump();
    this.o.onChange();
  }

  /** Tries everything again now. For when the connection comes back, or someone asks. */
  hurry() {
    for (const wake of this.asleep) wake();
    this.pump();
  }

  private pump() {
    if (!this.o.online()) return;
    while (this.flights.size < this.o.lanes) {
      const clip = this.queue.shift();
      if (!clip) return;
      const flight: Flight = { clip, stop: new AbortController() };
      this.flights.set(clip.id, flight);
      void this.deliver(clip, flight.stop.signal).finally(() => {
        if (this.flights.get(clip.id) === flight) this.flights.delete(clip.id);
        this.pump();
        this.settle();
      });
    }
  }

  private settle() {
    this.o.onChange();
    if (!this.waiting()) for (const done of this.idle.splice(0)) done();
  }

  private async deliver(clip: Clip, signal: AbortSignal): Promise<void> {
    let tries = 0;
    for (let round = 1; !signal.aborted; round++) {
      let reply: Reply | null;
      try {
        reply = await this.o.send(clip, signal);
      } catch {
        reply = null;
      }
      if (signal.aborted) return;
      this.cutOff = reply === null;

      if (reply?.ok) {
        // Told first, marked second. A tab that closes in between sends the clip again, and nothing is lost.
        this.o.onHeard(clip, reply.heard);
        if (!signal.aborted) await this.o.store.put({ ...clip, state: "heard", heard: reply.heard }).catch(() => {});
        return;
      }
      if (!this.o.online()) {
        this.queue.unshift(clip);
        return;
      }
      if (reply && (!reply.again || ++tries === TRIES)) {
        await this.o.store.put({ ...clip, state: "failed" }).catch(() => {});
        // Last, so a retry pressed the moment this shows finds the clip free to send.
        if (!signal.aborted) this.refused.set(clip.id, { clip, message: reply.message });
        return;
      }
      this.o.onChange();
      await this.sleep(delay(round), signal);
    }
  }

  private async sleep(ms: number, signal: AbortSignal): Promise<void> {
    let wake = () => {};
    const woken = new Promise<void>((done) => (wake = done));
    this.asleep.add(wake);
    signal.addEventListener("abort", wake, { once: true });
    await Promise.race([this.o.wait(ms), woken]);
    this.asleep.delete(wake);
  }

  /** Clips not heard yet, not counting any the server refused for good. */
  waiting(visitId?: string): number {
    const mine = (c: Clip) => visitId === undefined || c.visitId === visitId;
    return [...this.saving, ...this.queue].filter(mine).length + [...this.flights.values()].filter((f) => mine(f.clip)).length;
  }

  /** Clips the server refused for good, with the last reason. */
  failures(visitId: string): { clips: Clip[]; message: string } | null {
    const mine = [...this.refused.values()].filter((r) => r.clip.visitId === visitId);
    return mine.length ? { clips: mine.map((r) => r.clip), message: mine[mine.length - 1].message } : null;
  }

  /** Every visit that still has sound without words, and how many stretches. */
  unheard(): Record<string, { waiting: number; failed: number }> {
    const all: Record<string, { waiting: number; failed: number }> = {};
    const add = (clip: Clip, what: "waiting" | "failed") => (all[clip.visitId] ??= { waiting: 0, failed: 0 })[what]++;
    for (const clip of [...this.saving, ...this.queue]) add(clip, "waiting");
    for (const { clip } of this.flights.values()) add(clip, "waiting");
    for (const { clip } of this.refused.values()) add(clip, "failed");
    return all;
  }

  /** Resolves when nothing is waiting. With a dead network that can take a long time, so callers race it. */
  drained(): Promise<void> {
    return this.waiting() ? new Promise((done) => this.idle.push(done)) : Promise.resolve();
  }

  /** Stops and forgets a visit's clips. Nothing about it is saved or reported afterwards. */
  forget(visitId: string) {
    this.deletions.set(visitId, (this.deletions.get(visitId) ?? 0) + 1);
    this.queue = this.queue.filter((c) => c.visitId !== visitId);
    for (const clip of this.saving) if (clip.visitId === visitId) this.saving.delete(clip);
    for (const [id, { clip, stop }] of this.flights) {
      if (clip.visitId !== visitId) continue;
      stop.abort();
      this.flights.delete(id);
    }
    for (const [id, { clip }] of this.refused) if (clip.visitId === visitId) this.refused.delete(id);
    this.pump();
    this.settle();
  }
}
