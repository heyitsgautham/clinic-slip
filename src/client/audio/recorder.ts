import type { Heard, Segment } from "@/domain/types";
import { type MicTrouble, micTrouble } from "@/client/visit/mic";
import { type Cut, Cutter } from "./cutter";
import { FileTrouble, readSound } from "./file";
import { type Mic, type MicEvents, openMic } from "./mic";
import { Outbox, type OutboxOptions, type Reply } from "./outbox";
import { sendClip } from "./send";
import { type Clip, type ClipStore, memoryStore, openStore } from "./store";
import { toWav } from "./wav";

export type RecorderOptions = {
  visitId: string;
  /** The visit's segments so far. New sound is placed after them. */
  segments: Pick<Segment, "endMs">[];
  /** Medicine names this doctor uses, most used first. */
  hints: string[];
  /**
   * Called once per stretch of speech, as soon as its words are back. Stretches can come back out of order, so sort by
   * startMs. After a crash the same id can arrive twice, so replace by id. `visitId` is the visit it was recorded in.
   */
  onSegment: (segment: Segment, visitId: string) => void;
};

export type RecorderState = {
  /** The microphone is on, or paused by a phone call. */
  recording: boolean;
  /** Waiting for the browser's permission question or for the microphone to open. */
  starting: boolean;
  /** Something else took the microphone. Everything said before is saved. start() carries on. */
  paused: boolean;
  /** An uploaded file is being opened and cut. */
  opening: boolean;
  /** How loud it is now, 0 to 1. */
  level: number;
  /** Sound recorded since start(), in whole seconds. */
  seconds: number;
  /** Stretches saved on this device whose words are not back yet, for this visit. */
  waiting: number;
  /** Sound is being saved but can't be sent. */
  offline: boolean;
  /** Stretches that were refused for good. Their sound is kept, and retry() sends them again. */
  failed: number;
  trouble: MicTrouble | null;
};

export const IDLE: RecorderState = {
  recording: false, starting: false, paused: false, opening: false, level: 0, seconds: 0, waiting: 0, offline: false, failed: 0, trouble: null,
};

const DAY = 86_400_000;
/** While someone speaks, their unfinished sentence is saved this often, so a closed tab loses a second at most. */
const SAVE_EVERY_MS = 1_000;
const FINISH_WAIT_MS = 20_000;

/** Swapped out in tests. */
export type Parts = {
  openMic: (events: MicEvents) => Promise<Mic>;
  openStore: () => Promise<{ store: ClipStore }>;
  readSound: (file: File) => Promise<Float32Array>;
  send: OutboxOptions["send"];
  online: () => boolean;
};

export class Recorder {
  private state = IDLE;
  private readonly watchers = new Set<() => void>();
  private readonly parts: Parts;
  private options: RecorderOptions | null = null;
  private readonly ready: Promise<{ store: ClipStore; outbox: Outbox }>;
  private outbox: Outbox | null = null;
  private store: ClipStore = memoryStore();

  private mic: Mic | null = null;
  private cutter = new Cutter();
  /** Where the current cutter's zero falls on the visit's clock. */
  private zeroMs = 0;
  /** The first free moment on each visit's clock. */
  private readonly nextMs = new Map<string, number>();
  /** The stretch being spoken now is saved under the id it will be sent with, so it can never be there twice. */
  private liveId: string = crypto.randomUUID();
  private liveSaved = false;
  private timer: ReturnType<typeof setInterval> | undefined;
  private startedMs = 0;
  private lastSoundAt = 0;
  private lastShownAt = 0;
  private loudest = 0;
  private words = 0;
  /** A copy of the stretch being spoken, sent the moment a pause began. */
  private early: { id: string; reply: Promise<Reply | null>; stop: AbortController } | null = null;
  /** Answers to early copies that turned out to be the whole stretch. */
  private readonly answered = new Map<string, Promise<Reply | null>>();
  private lock: { release(): Promise<void> } | null = null;

  constructor(parts: Partial<Parts> = {}) {
    this.parts = { openMic, openStore, readSound, send: sendClip, online: () => navigator.onLine, ...parts };
    this.ready = this.parts.openStore().then(async ({ store }) => {
      this.store = store;
      this.outbox = new Outbox({ store, send: this.send, online: this.parts.online, onHeard: this.heard, onChange: this.count });
      const old = (await store.list().catch(() => [])).filter((c) => c.savedAt < Date.now() - DAY);
      if (old.length) await store.remove(old.map((c) => c.id)).catch(() => {});
      return { store, outbox: this.outbox };
    });
  }

  // ---------- For the hook ----------

  readonly watch = (watcher: () => void) => {
    this.watchers.add(watcher);
    return () => void this.watchers.delete(watcher);
  };

  readonly look = () => this.state;

  /** Called on every render. A new visitId ends the old visit's stretch there and then. */
  configure(options: RecorderOptions) {
    const before = this.options;
    if (before && before.visitId !== options.visitId && this.mic) {
      this.take(this.cutter.flush());
      this.options = options;
      this.beginStretch();
    }
    this.options = options;
    if (before?.visitId !== options.visitId) void this.recover(options.visitId);
  }

  private set(change: Partial<RecorderState>) {
    this.state = { ...this.state, ...change };
    this.watchers.forEach((w) => w());
  }

  private readonly count = () => {
    const visitId = this.options?.visitId;
    if (!visitId || !this.outbox) return;
    const waiting = this.outbox.waiting(visitId);
    const failures = this.outbox.failures(visitId);
    const failed = failures?.clips.length ?? 0;
    const offline = !this.parts.online() || (waiting > 0 && this.outbox.cutOff);
    if (waiting === this.state.waiting && failed === this.state.failed && offline === this.state.offline) return;
    const trouble =
      failures && failed > this.state.failed ? { title: "Some sound was not written down.", text: failures.message, copyLink: false } : this.state.trouble;
    this.set({ waiting, failed, offline, trouble });
  };

  /** Call from the browser's own online and offline events. */
  readonly connection = () => {
    this.outbox?.hurry();
    this.count();
  };

  readonly clear = () => this.set({ trouble: null });

  // ---------- Microphone ----------

  /** Turns the microphone on, or carries on after a phone call. Call it straight from a tap. */
  readonly start = async (): Promise<void> => {
    if (this.state.starting || (this.mic && !this.state.paused) || !this.options) return;
    this.set({ starting: true, trouble: null });
    if (this.mic) {
      if (await this.mic.revive()) return this.set({ starting: false, paused: false });
      await this.mic.close();
      this.mic = null;
    } else {
      this.startedMs = 0;
      this.words = 0;
      this.loudest = 0;
    }
    try {
      this.mic = await this.parts.openMic({ onSound: this.sound, onLost: this.lost, onBack: this.back });
    } catch (e) {
      this.set({ starting: false, recording: false, paused: false, trouble: micTrouble(e, navigator.userAgent, Boolean(navigator.mediaDevices)) });
      return;
    }
    this.beginStretch();
    this.lastSoundAt = Date.now();
    clearInterval(this.timer);
    this.timer = setInterval(this.tick, SAVE_EVERY_MS);
    void this.stayAwake();
    this.set({ starting: false, recording: true, paused: false, seconds: Math.floor(this.startedMs / 1000), level: 0 });
  };

  /** Turns the microphone off and waits for the last words. True when this recording had any words in it. */
  readonly finish = async (): Promise<boolean> => {
    const mic = this.mic;
    const visitId = this.options?.visitId;
    if (!mic || !visitId) return false;
    await mic.close();
    if (this.mic !== mic) return this.words > 0;
    this.mic = null;
    clearInterval(this.timer);
    void this.lock?.release().catch(() => {});
    this.lock = null;
    await this.take(this.cutter.flush());
    this.set({ recording: false, paused: false, level: 0 });
    await this.settled(visitId);
    return this.words > 0;
  };

  private readonly sound = (samples: Float32Array<ArrayBuffer>) => {
    this.lastSoundAt = Date.now();
    void this.take(this.cutter.push(samples));
    this.tryEarly();
    this.startedMs += samples.length / 16;
    this.loudest = Math.max(this.loudest, ...samples);
    if (this.lastSoundAt - this.lastShownAt < 80) return;
    this.lastShownAt = this.lastSoundAt;
    this.set({ level: this.cutter.level, seconds: Math.floor(this.startedMs / 1000) });
  };

  private readonly lost = () => {
    if (this.state.paused || !this.mic) return;
    void this.take(this.cutter.flush());
    this.beginStretch();
    this.set({
      paused: true,
      level: 0,
      trouble: { title: "Something else is using the microphone.", text: "Everything said so far is saved. Tap Speak to carry on.", copyLink: false },
    });
  };

  private readonly back = () => {
    this.lastSoundAt = Date.now();
    this.set({ paused: false, trouble: null });
  };

  private readonly tick = () => {
    this.saveLive();
    if (this.state.paused || !this.mic) return;
    // Some phones stop the sound without telling the page.
    if (Date.now() - this.lastSoundAt > 4_000) return this.lost();
    if (this.startedMs > 5_000 && this.loudest === 0 && !this.state.trouble) {
      this.set({ trouble: { title: "The microphone is on but silent.", text: "Check that it isn’t muted, or type instead.", copyLink: false } });
    }
  };

  /** Call when the page is hidden, shown or closed. */
  readonly visibility = () => {
    if (document.visibilityState === "hidden") return this.saveLive();
    if (!this.mic) return;
    void this.stayAwake();
    if (this.state.paused) void this.mic.revive();
  };

  /** A phone that locks its screen also cuts the microphone. */
  private async stayAwake() {
    try {
      this.lock = (await navigator.wakeLock?.request("screen")) ?? null;
    } catch {
      this.lock = null;
    }
  }

  // ---------- Files ----------

  /** Runs a sound file through the same path as the microphone. True when it had any words in it. */
  readonly upload = async (file: File): Promise<boolean> => {
    if (this.mic) await this.finish();
    const visitId = this.options?.visitId;
    if (!visitId) return false;
    this.set({ opening: true, trouble: null });
    this.words = 0;
    try {
      const sound = await this.parts.readSound(file);
      const cutter = new Cutter({ minPauseMs: 500 });
      const zero = this.freeFrom(visitId);
      this.nextMs.set(visitId, zero + sound.length / 16);
      const saved: Promise<void>[] = [];
      const step = 160_000;
      for (let at = 0; at < sound.length; at += step) {
        saved.push(this.keep(cutter.push(sound.subarray(at, at + step)), visitId, zero, "upload"));
        // Lets the screen breathe. A 15 minute file takes a second or two to cut.
        await new Promise((r) => setTimeout(r, 0));
      }
      saved.push(this.keep(cutter.flush(), visitId, zero, "upload"));
      await Promise.all(saved);
    } catch (e) {
      const text = e instanceof FileTrouble ? e.message : "Something went wrong while opening it. Try again.";
      this.set({ opening: false, trouble: { title: "This file can’t be used.", text, copyLink: false } });
      return false;
    }
    this.set({ opening: false });
    await this.settled(visitId, Infinity);
    return this.words > 0;
  };

  // ---------- Stretches ----------

  private freeFrom(visitId: string): number {
    const known = this.options?.visitId === visitId ? this.options.segments : [];
    return Math.max(this.nextMs.get(visitId) ?? 0, ...known.map((s) => s.endMs));
  }

  private beginStretch() {
    if (!this.options) return;
    this.cutter = new Cutter();
    this.zeroMs = this.freeFrom(this.options.visitId);
    this.newLive();
  }

  private newLive() {
    this.liveId = crypto.randomUUID();
    this.liveSaved = false;
  }

  /** Takes finished stretches from the microphone. */
  private take(cuts: Cut[]): Promise<void> {
    const visitId = this.options?.visitId;
    if (!visitId) return Promise.resolve();
    this.nextMs.set(visitId, this.zeroMs + this.cutter.heardMs);
    if (!cuts.length) return Promise.resolve();
    const [first, ...rest] = cuts;
    const id = this.liveId;
    if (this.early?.id === id) {
      if (first.sameAsEarly) this.answered.set(id, this.early.reply);
      else this.early.stop.abort();
      this.early = null;
    }
    this.newLive();
    return Promise.all([this.keep([first], visitId, this.zeroMs, "mic", id), this.keep(rest, visitId, this.zeroMs, "mic")]).then(() => {});
  }

  /** Sends the stretch at the first sign of a pause, so its answer is on the way before the pause is certain. */
  private tryEarly() {
    const cut = this.cutter.takeEarly();
    if (!cut || !this.options || !this.parts.online()) return;
    this.early?.stop.abort();
    const stop = new AbortController();
    const clip = this.clip(cut, this.options.visitId, this.zeroMs, "mic", "live", this.liveId);
    this.early = { id: clip.id, stop, reply: this.parts.send(clip, stop.signal).catch(() => null) };
  }

  /** Uses the early answer when there is a good one, and otherwise sends as normal. */
  private readonly send: OutboxOptions["send"] = async (clip, signal) => {
    const early = this.answered.get(clip.id);
    this.answered.delete(clip.id);
    const reply = await early;
    return reply?.ok ? reply : this.parts.send(clip, signal);
  };

  private async keep(cuts: Cut[], visitId: string, zero: number, source: Clip["source"], id?: string): Promise<void> {
    const clips = cuts.map((cut) => this.clip(cut, visitId, zero, source, "waiting", id));
    const { outbox } = await this.ready;
    await Promise.all(clips.map((clip) => outbox.add(clip)));
  }

  private clip(cut: Cut, visitId: string, zero: number, source: Clip["source"], state: Clip["state"], id: string = crypto.randomUUID()): Clip {
    const hints = this.options?.hints.slice(0, 50) ?? [];
    return { id, visitId, source, startMs: Math.round(zero + cut.startMs), endMs: Math.round(zero + cut.endMs), wav: toWav(cut.samples), state, hints, savedAt: Date.now() };
  }

  /** Saves the sentence being spoken right now. */
  private saveLive() {
    if (!this.mic || !this.options) return;
    const now = this.cutter.pending();
    if (now) {
      this.liveSaved = true;
      void this.store.put(this.clip(now, this.options.visitId, this.zeroMs, "mic", "live", this.liveId)).catch(() => {});
    } else if (this.liveSaved) {
      this.liveSaved = false;
      void this.store.remove([this.liveId]).catch(() => {});
    }
  }

  private readonly heard = (clip: Clip, heard: Heard[]) => {
    const text = heard.find((h) => !h.error && h.text)?.text;
    if (!text) return;
    this.words++;
    const { id, source, startMs, endMs } = clip;
    this.options?.onSegment({ id, source, startMs, endMs, text, heard }, clip.visitId);
  };

  /** Sends what a closed or crashed tab left behind for this visit. */
  private async recover(visitId: string) {
    const { store, outbox } = await this.ready;
    const left = (await store.list().catch(() => [])).filter((c) => c.visitId === visitId);
    // A live stretch saved a moment ago belongs to a tab that is still recording.
    const orphans = left.filter((c) => c.state === "waiting" || c.state === "failed" || (c.state === "live" && Date.now() - c.savedAt > 3 * SAVE_EVERY_MS));
    this.nextMs.set(visitId, Math.max(this.nextMs.get(visitId) ?? 0, ...left.map((c) => c.endMs)));
    if (orphans.length) outbox.enqueue(orphans.map((c) => ({ ...c, state: "waiting" as const })));
    this.count();
  }

  /** Sends refused stretches again. */
  readonly retry = async (): Promise<void> => {
    const visitId = this.options?.visitId;
    if (!visitId) return;
    const { outbox } = await this.ready;
    outbox.enqueue(outbox.failures(visitId)?.clips ?? []);
    outbox.hurry();
  };

  /** Resolves when the visit's words are back, or when waiting longer would be pointless. */
  private async settled(visitId: string, limit = FINISH_WAIT_MS): Promise<void> {
    const { outbox } = await this.ready;
    this.count();
    if (!outbox.waiting(visitId)) return;
    await new Promise<void>((resolve) => {
      const done = () => {
        clearTimeout(late);
        unwatch();
        resolve();
      };
      const late = limit === Infinity ? undefined : setTimeout(done, limit);
      const unwatch = this.watch(() => {
        if (!outbox.waiting(visitId) || this.state.offline) done();
      });
      if (this.state.offline) done();
    });
  }

  // ---------- Replay and deletion ----------

  /** The WAV of a stretch, or of the part between two times inside it. Null once it has been deleted. */
  async soundOf(segmentId: string, fromMs = 0, toMs = Infinity): Promise<Blob | null> {
    const { store } = await this.ready;
    const clip = await store.get(segmentId).catch(() => undefined);
    if (!clip) return null;
    const byte = (ms: number) => 44 + 32 * Math.round(Math.min(Math.max(0, ms), (clip.wav.byteLength - 44) / 32));
    const sound = new Int16Array(clip.wav.slice(byte(fromMs), byte(toMs)));
    return new Blob([toWav(Float32Array.from(sound, (v) => v / 32767))], { type: "audio/wav" });
  }

  /** Deletes sound for good and stops anything still on its way. Call it at sign-off. */
  async deleteSound(what: { visitId: string } | { segmentIds: string[] } | "everything"): Promise<void> {
    const { store, outbox } = await this.ready;
    this.early?.stop.abort();
    this.early = null;
    this.answered.clear();
    const all = await store.list();
    const gone = what === "everything" ? all : all.filter((c) => ("visitId" in what ? c.visitId === what.visitId : what.segmentIds.includes(c.id)));
    if (what === "everything") new Set(all.map((c) => c.visitId)).forEach((v) => outbox.forget(v));
    else if ("visitId" in what) outbox.forget(what.visitId);
    await store.remove(gone.map((c) => c.id));
  }
}
