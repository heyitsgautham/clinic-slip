// Cuts a stream of 16 kHz sound into stretches to send, at pauses in speech.
//
// The rules, in order of importance:
// 1. Sound is never dropped unless the whole stretch around it is as quiet as the room. Stretches sit end to end,
//    so a soft last word is in one of them wherever the cut falls.
// 2. A pause counts only when it is close to the quietest the room gets. "nahi", said under the breath, is not a pause.
// 3. With no pause, the cut falls at the quietest point before 12 seconds.
//
// To save time, a stretch is also offered early, after a third of a second of quiet. If nobody speaks again, the
// answer to the early copy serves for the finished stretch.

export const RATE = 16_000;
const FRAME = RATE / 50; // 20 ms
const FRAME_MS = 20;

export type Cut = {
  /** Milliseconds of sound since this cutter began. */
  startMs: number;
  endMs: number;
  samples: Float32Array<ArrayBuffer>;
  /** True when nothing was said after the early copy, so its answer holds for this stretch too. */
  sameAsEarly?: boolean;
};

export type CutterOptions = {
  /** The longest a stretch may be. */
  maxMs: number;
  /** How long a pause ends a short stretch. It shrinks to `minPauseMs` as the stretch grows. */
  pauseMs: number;
  minPauseMs: number;
};

const LIVE: CutterOptions = { maxMs: 12_000, pauseMs: 900, minPauseMs: 600 };

/** Louder than the room by this many dB might be a voice. Low on purpose, to keep soft words. */
const MAYBE_DB = 5;
/** Quieter than this is never a voice, however quiet the room. */
const FLOOR_DB = -66;
/** Quiet that is long enough to try the stretch early. */
const EARLY_MS = 300;
/** Kept before the first sound and after the last, so soft first and last sounds stay whole. */
const EDGE_MS = 300;
/** A click shorter than this does not start a stretch or break a pause. */
const CLICK_MS = 60;

export class Cutter {
  private readonly options: CutterOptions;
  /** Everything heard since the last cut. */
  private samples: Float32Array<ArrayBuffer> = new Float32Array(RATE * 14);
  private length = 0;
  /** Milliseconds already handed out or skipped. */
  private base = 0;
  /** Loudness of each 20 ms since the last cut, in dB, low rumble removed. */
  private loud: number[] = [];
  /** The last few seconds of loudness, across cuts, to know how quiet the room gets. */
  private recent: number[] = [];
  private room = -50;
  private low = 0;
  private early: Cut | null = null;
  /** Where the last early copy ends, in frames. Any voice before this is in it. */
  private earlyEnd = 0;

  constructor(options: Partial<CutterOptions> = {}) {
    this.options = { ...LIVE, ...options };
  }

  /** Adds sound and returns any stretches that are now complete. */
  push(chunk: Float32Array): Cut[] {
    if (this.length + chunk.length > this.samples.length) {
      const bigger = new Float32Array(Math.max(this.samples.length * 2, this.length + chunk.length));
      bigger.set(this.samples.subarray(0, this.length));
      this.samples = bigger;
    }
    this.samples.set(chunk, this.length);
    this.length += chunk.length;

    const cuts: Cut[] = [];
    while ((this.loud.length + 1) * FRAME <= this.length) {
      this.measure();
      const at = this.whereToCut();
      if (at) cuts.push(...this.cutAt(at));
      else this.skipSilence();
    }
    return cuts;
  }

  /** The stretch so far, once, when a pause has just begun. Null at any other time. */
  takeEarly(): Cut | null {
    const early = this.early;
    this.early = null;
    return early;
  }

  /** Ends the recording and returns what is left, if anyone may have spoken in it. */
  flush(): Cut[] {
    return this.cutAt(this.loud.length, true);
  }

  /** What has not been handed out yet, so it can be saved in case the page closes. Null when it is only the room. */
  pending(): Cut | null {
    if (!this.carefulLastVoice(this.loud.length)) return null;
    return { startMs: Math.round(this.base), endMs: Math.round(this.heardMs), samples: this.samples.slice(0, this.length) };
  }

  /** How loud the last moment was, from 0 to 1, for the meter. */
  get level(): number {
    const last = this.loud[this.loud.length - 1] ?? this.recent[this.recent.length - 1] ?? -90;
    return Math.min(1, Math.max(0, (last + 60) / 45));
  }

  /** Milliseconds of sound taken in so far. */
  get heardMs(): number {
    return this.base + (this.length / RATE) * 1000;
  }

  private measure() {
    const from = this.loud.length * FRAME;
    let sum = 0;
    for (let i = from; i < from + FRAME; i++) {
      // A gentle low cut near 150 Hz, for measuring only. Fans and traffic rumble below that.
      this.low += 0.057 * (this.samples[i] - this.low);
      const x = this.samples[i] - this.low;
      sum += x * x;
    }
    const db = 10 * Math.log10(sum / FRAME + 1e-10);
    this.loud.push(db);
    this.recent.push(db);
    if (this.recent.length > 400) this.recent.shift();
    // The quietest tenth of the last 8 seconds is the room. People pause often enough for that to hold.
    if (this.recent.length % 5 === 0 || this.recent.length < 25) {
      const sorted = [...this.recent].sort((a, b) => a - b);
      this.room = sorted[Math.floor(sorted.length / 10)];
    }
  }

  private mayBeVoice(frame: number, room = this.room): boolean {
    return this.loud[frame] > Math.max(room + MAYBE_DB, FLOOR_DB);
  }

  /** The frame where the last possible voice stops, or 0 when there is none. */
  private lastVoice(to: number, room = this.room): number {
    let run = 0;
    for (let i = to - 1; i >= 0; i--) {
      run = this.mayBeVoice(i, room) ? run + 1 : 0;
      if (run * FRAME_MS >= CLICK_MS) return i + run;
    }
    return 0;
  }

  /**
   * Asked before throwing sound away. Right after loud speech the room seems louder than it is, and a soft last word
   * could pass for silence, so the stretch is also held against its own quietest moments.
   */
  private carefulLastVoice(frames: number): number {
    const sorted = this.loud.slice(0, frames).sort((a, b) => a - b);
    return this.lastVoice(frames, Math.min(this.room, sorted[Math.floor(sorted.length / 10)] ?? this.room));
  }

  /** Whether the early copy has the voice that stopped here, with room to spare. */
  private inEarly(stop: number): boolean {
    return stop + 3 <= this.earlyEnd;
  }

  /** The frame to cut at, or 0 for not yet. */
  private whereToCut(): number {
    const now = this.loud.length;
    const ms = now * FRAME_MS;
    const stop = this.lastVoice(now);
    const quietMs = (now - stop) * FRAME_MS;
    if (stop && quietMs >= EARLY_MS && !this.inEarly(stop)) {
      this.earlyEnd = now;
      this.early = { startMs: Math.round(this.base), endMs: Math.round(this.base + ms), samples: this.samples.slice(0, now * FRAME) };
    }
    const { pauseMs, minPauseMs, maxMs } = this.options;
    const needed = Math.max(minPauseMs, pauseMs - (pauseMs - minPauseMs) * (ms / 8_000));
    // The cut leaves a little of the pause on each side.
    if (stop && quietMs >= needed) return stop + EDGE_MS / FRAME_MS;
    return ms >= maxMs ? this.quietest(Math.floor(now / 3), now) : 0;
  }

  /** The middle of the quietest quarter second. */
  private quietest(from: number, to: number): number {
    const span = 12;
    let best = to;
    let least = Infinity;
    for (let i = from; i + span <= to; i++) {
      let sum = 0;
      for (let j = i; j < i + span; j++) sum += 10 ** (this.loud[j] / 10);
      if (sum <= least) {
        least = sum;
        best = i + span / 2;
      }
    }
    return best;
  }

  private cutAt(frame: number, end = false): Cut[] {
    const count = end ? this.length : frame * FRAME;
    const stop = count > 0 ? this.carefulLastVoice(frame) : 0;
    const cut: Cut | null = stop
      ? {
          startMs: Math.round(this.base),
          endMs: Math.round(this.base + (count / RATE) * 1000),
          samples: this.samples.slice(0, count),
          sameAsEarly: this.inEarly(stop),
        }
      : null;
    this.early = null;
    this.earlyEnd = 0;
    this.drop(count, frame);
    return cut ? [cut] : [];
  }

  /** Lets go of room noise before anyone speaks, keeping a little in case a word is just starting. */
  private skipSilence() {
    const keep = EDGE_MS / FRAME_MS;
    const frames = this.loud.length;
    // Checked once a second, so the start of a word is never judged on its own.
    if (frames < keep + 50 || this.carefulLastVoice(frames)) return;
    this.drop((frames - keep) * FRAME, frames - keep);
    this.earlyEnd = 0;
  }

  private drop(count: number, frames: number) {
    this.samples.copyWithin(0, count, this.length);
    this.length -= count;
    this.base += (count / RATE) * 1000;
    this.loud.splice(0, frames);
  }
}
