// Cuts a stream of 16 kHz sound into stretches to send, at pauses in speech.
//
// The rules, in order of importance:
// 1. Sound is never dropped unless the stretch around it is as quiet as the room. Stretches sit end to end,
//    so a soft last word is in one of them wherever the cut falls.
// 2. A pause is quiet as the room, or steady as a fan. "nahi", said under the breath, is neither.
// 3. A few words on their own are easily misheard, so a short stretch stays open for the rest of the order.
//    "Tablet Telma", a pause, then "forty" reach the listeners together, with the long pause between them shortened.
// 4. With no pause, the cut falls at the quietest point before 12 seconds.
//
// To save time, a stretch is also offered early, when a pause has just begun. If nobody speaks again, the answer to the
// early copy serves for the finished stretch. A budget keeps the copies from running up the bill.

export const RATE = 16_000;
const FRAME = RATE / 50; // 20 ms
const FRAME_MS = 20;

export type Cut = {
  /** Milliseconds of sound since this cutter began. A shortened pause makes this span longer than the samples. */
  startMs: number;
  endMs: number;
  samples: Float32Array<ArrayBuffer>;
  /** When the last word in it ended, on the same clock as `endMs`. */
  saidMs: number;
  /** True when nothing was said after the early copy, so its answer holds for this stretch too. */
  sameAsEarly?: boolean;
};

export type CutterOptions = {
  /** The longest a stretch may be. */
  maxMs: number;
  /** How long a pause ends a short stretch. It shrinks to `minPauseMs` as the stretch grows. */
  pauseMs: number;
  minPauseMs: number;
  /** A stretch with less talking than this stays open after a pause, for up to `holdMs`. */
  shortMs: number;
  holdMs: number;
  /** False for a file, which has nobody waiting for it, so no early copies are made. */
  live: boolean;
};

const LIVE: CutterOptions = { maxMs: 12_000, pauseMs: 900, minPauseMs: 600, shortMs: 2_500, holdMs: 5_000, live: true };

/** Louder than the room by this many dB might be a voice. Low on purpose, to keep soft words. */
const MAYBE_DB = 5;
/** Quieter than this is never a voice, however quiet the room. */
const FLOOR_DB = -66;
/** Kept before the first sound and after the last, so soft first and last sounds stay whole. */
const EDGE = 300 / FRAME_MS;
/** A click shorter than this does not start a stretch or break a pause. */
const CLICK_MS = 60;

/** Quiet that is long enough to try the stretch early. */
const EARLY_MS = 300;
/** Early tries stop when the sound sent would pass this many times the sound heard, plus a little to start with. */
const BUDGET = 1.4;
const BUDGET_START_MS = 3_000;

/** Speech rises and falls several times in this time. A fan, an engine or a hum does not. */
const STEADY = 600 / FRAME_MS;
const STEADY_DB = 6;
/** In uneven noise, this long without a voice near its usual loudness is a pause too. */
const FAINT_MS = 1_600;
const FAINT_DB = 10;

export class Cutter {
  private readonly options: CutterOptions;
  /** The sound since the last cut, less any pause that was shortened. */
  private samples: Float32Array<ArrayBuffer> = new Float32Array(RATE * 14);
  private length = 0;
  /** Samples taken in since this cutter began. */
  private taken = 0;
  /** Loudness of each 20 ms since the last cut, in dB, low rumble removed, and when it was heard. */
  private loud: number[] = [];
  private at: number[] = [];
  /** The last few seconds of loudness, across cuts, to know how quiet the room gets. */
  private recent: number[] = [];
  private room = -50;
  private low = 0;

  private early: Cut | null = null;
  /** Where the last early copy ends, in frames. Any voice before this is in it. */
  private earlyEnd = 0;
  /** Set when a pause is long enough to show the early answer, though the stretch stays open. */
  private settled = false;
  private settledAt = 0;
  private sentMs = 0;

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
      const { frame, stop } = this.whereToCut();
      if (frame) cuts.push(...this.cutAt(frame, stop));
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

  /** True once per pause, when the early copy's words can be shown while the stretch stays open. */
  takeSettled(): boolean {
    const settled = this.settled;
    this.settled = false;
    return settled;
  }

  /** Ends the recording and returns what is left, if anyone may have spoken in it. */
  flush(): Cut[] {
    return this.cutAt(this.loud.length, 0, true);
  }

  /** What has not been handed out yet, so it can be saved in case the page closes. Null when it is only the room. */
  pending(): Cut | null {
    const stop = this.carefulLastVoice(this.loud.length);
    return stop ? this.cut(this.loud.length, this.length, stop) : null;
  }

  /** How loud the last moment was, from 0 to 1, for the meter. */
  get level(): number {
    const last = this.recent[this.recent.length - 1] ?? -90;
    return Math.min(1, Math.max(0, (last + 60) / 45));
  }

  /** Milliseconds of sound taken in so far. */
  get heardMs(): number {
    return ((this.taken + this.length - this.loud.length * FRAME) / RATE) * 1000;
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
    this.at.push((this.taken / RATE) * 1000);
    this.taken += FRAME;
    this.recent.push(db);
    if (this.recent.length > 400) this.recent.shift();
    // The quietest tenth of the last 8 seconds is the room. People pause often enough for that to hold.
    if (this.recent.length % 5 === 0 || this.recent.length < 25) this.room = share(this.recent, 0.1);
  }

  /** The frame where the last possible voice stops, or 0 when there is none. */
  private lastVoice(to: number, room = this.room): number {
    const line = Math.max(room + MAYBE_DB, FLOOR_DB);
    let run = 0;
    for (let i = to - 1; i >= 0; i--) {
      run = this.loud[i] > line ? run + 1 : 0;
      if (run * FRAME_MS >= CLICK_MS) return i + run;
    }
    return 0;
  }

  /**
   * Asked before throwing sound away. Right after loud speech the room seems louder than it is, and a soft last word
   * could pass for silence, so the stretch is also held against its own quietest moments.
   */
  private carefulLastVoice(frames: number): number {
    return frames ? this.lastVoice(frames, Math.min(this.room, share(this.loud.slice(0, frames), 0.1))) : 0;
  }

  /** Where the talking last stopped. `sure` is false when noise hides whether something soft followed. */
  private lastTalk(now: number): { stop: number; sure: boolean; faint?: boolean } {
    const quiet = this.lastVoice(now);
    if (now <= STEADY) return { stop: quiet, sure: true };
    const voice = share(this.loud, 0.9);

    // Something as steady as this is a machine. Its own loudness becomes the room.
    const tail = this.loud.slice(-STEADY).sort((a, b) => a - b);
    const middle = tail[STEADY >> 1];
    const steady = tail[Math.floor(STEADY * 0.9)] - tail[Math.floor(STEADY * 0.1)] < STEADY_DB && middle < voice - STEADY_DB;
    if (steady && middle > this.room) {
      const stop = this.lastVoice(now, middle);
      if (stop < quiet) return { stop, sure: true };
    }

    if ((now - quiet) * FRAME_MS < EARLY_MS) {
      let sum = 0;
      let last = now;
      // The last 100 ms that came near the voice's usual loudness.
      for (let i = now - 1; i >= 0; i--) {
        sum += this.loud[i];
        if (now - i > 5) sum -= this.loud[i + 5];
        if (now - i >= 5 && sum / 5 > voice - FAINT_DB) {
          last = i + 5;
          break;
        }
        last = i;
      }
      if (last && (now - last) * FRAME_MS >= FAINT_MS) return { stop: last, sure: false, faint: true };
    }
    return { stop: quiet, sure: true };
  }

  /** Whether the early copy has the voice that stopped here, with room to spare. */
  private inEarly(stop: number): boolean {
    return stop + 3 <= this.earlyEnd;
  }

  /** Whether the budget has room to send this stretch so many more times. */
  private canSend(times: number): boolean {
    return !this.options.live || this.sentMs + times * this.loud.length * FRAME_MS <= BUDGET * this.heardMs + BUDGET_START_MS;
  }

  private offer(now: number, stop: number) {
    if (!this.options.live) return;
    this.earlyEnd = now;
    this.early = this.cut(now, now * FRAME, stop);
    this.sentMs += now * FRAME_MS;
  }

  /** The frame to cut at, or 0 for not yet, and where the talking stopped if that is known for sure. */
  private whereToCut(): { frame: number; stop: number } {
    const { pauseMs, minPauseMs, maxMs, shortMs, holdMs } = this.options;
    const now = this.loud.length;
    const ms = now * FRAME_MS;
    const { stop, sure, faint } = this.lastTalk(now);
    const clock = (this.taken / RATE) * 1000;
    const quietMs = stop ? clock - (this.at[stop - 1] + FRAME_MS) : 0;
    if (!stop) return { frame: 0, stop: 0 };

    const needed = Math.max(minPauseMs, pauseMs - (pauseMs - minPauseMs) * (ms / 8_000));
    if (quietMs >= EARLY_MS && quietMs < needed && !faint && !this.inEarly(stop) && this.canSend(2)) this.offer(now, stop);

    if (faint) return { frame: this.quietest(stop, now, 5), stop: 0 };
    if (quietMs >= needed) {
      const talking = this.loud.slice(0, stop).filter((db) => db > this.room + MAYBE_DB).length * FRAME_MS;
      const open = talking < shortMs && quietMs < holdMs && ms < maxMs && (this.settledAt === stop || this.canSend(1));
      // The cut leaves a little of the pause on each side.
      if (!open) return { frame: stop + EDGE, stop: sure ? stop : 0 };
      if (this.settledAt !== stop) {
        if (!this.inEarly(stop)) this.offer(now, stop);
        this.settled = true;
        this.settledAt = stop;
      }
      this.shorten(stop);
      return { frame: 0, stop: 0 };
    }
    return { frame: ms >= maxMs ? this.quietest(Math.floor(now / 3), now) : 0, stop: 0 };
  }

  /** Takes the middle out of a long pause, so the words either side of it sit close together. */
  private shorten(stop: number) {
    const from = stop + EDGE;
    const to = this.loud.length - EDGE;
    if (to - from < 10 || this.carefulLastVoice(this.loud.length) > from) return;
    this.samples.copyWithin(from * FRAME, to * FRAME, this.length);
    this.length -= (to - from) * FRAME;
    this.loud.splice(from, to - from);
    this.at.splice(from, to - from);
    this.earlyEnd = Math.min(this.earlyEnd, this.loud.length);
  }

  /** The middle of the quietest quarter second. */
  private quietest(from: number, to: number, span = 12): number {
    let best = to;
    let least = Infinity;
    for (let i = from; i + span <= to; i++) {
      let sum = 0;
      for (let j = i; j < i + span; j++) sum += 10 ** (this.loud[j] / 10);
      if (sum <= least) {
        least = sum;
        best = i + (span >> 1);
      }
    }
    return best;
  }

  private cut(frames: number, samples: number, stop: number): Cut {
    const over = ((samples - frames * FRAME) / RATE) * 1000;
    return {
      startMs: Math.round(this.at[0] ?? this.heardMs),
      endMs: Math.round((this.at[frames - 1] ?? this.heardMs) + FRAME_MS + over),
      samples: this.samples.slice(0, samples),
      saidMs: Math.round(this.at[stop - 1] + FRAME_MS),
    };
  }

  private cutAt(frame: number, stop: number, end = false): Cut[] {
    const count = end ? this.length : frame * FRAME;
    const last = stop || this.carefulLastVoice(frame);
    const cuts: Cut[] = count > 0 && last ? [{ ...this.cut(frame, count, last), sameAsEarly: this.inEarly(last) }] : [];
    if (cuts.length && !cuts[0].sameAsEarly) this.sentMs += (count / RATE) * 1000;
    this.drop(count, frame);
    return cuts;
  }

  /** Lets go of room noise before anyone speaks, keeping a little in case a word is just starting. */
  private skipSilence() {
    const frames = this.loud.length;
    // Checked once a second, so the start of a word is never judged on its own.
    if (frames < EDGE + 50 || this.carefulLastVoice(frames)) return;
    this.drop((frames - EDGE) * FRAME, frames - EDGE);
  }

  private drop(count: number, frames: number) {
    this.samples.copyWithin(0, count, this.length);
    this.length -= count;
    this.loud.splice(0, frames);
    this.at.splice(0, frames);
    this.early = null;
    this.earlyEnd = 0;
    this.settled = false;
    this.settledAt = 0;
  }
}

/** The value a given share of the list is below. */
function share(list: number[], part: number): number {
  const sorted = [...list].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * part))] ?? -90;
}
