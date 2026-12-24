import { RATE } from "./cutter";

/** 16 kHz, one channel, 16-bit, which is what /api/listen takes. */
export function toWav(samples: Float32Array): ArrayBuffer {
  const file = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(file);
  const tag = (at: number, text: string) => [...text].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  tag(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  tag(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, RATE, true);
  view.setUint32(28, RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  tag(36, "data");
  view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    view.setInt16(44 + i * 2, Math.round(Math.max(-1, Math.min(1, samples[i])) * 32767), true);
  }
  return file;
}

/**
 * Turns the microphone's own rate (44.1 or 48 kHz) into 16 kHz, a chunk at a time.
 * Asking the browser for 16 kHz directly fails in Firefox and has crackled in some iPhone versions.
 */
export class Resampler {
  private readonly step: number;
  private readonly taps: Float32Array;
  private readonly reach: number;
  private held: Float32Array;
  /** Where the next output sample sits, counted from the start of `held`. */
  private at: number;

  private static readonly PHASES = 64;

  constructor(from: number) {
    this.step = from / RATE;
    // A windowed sinc that stops what 16 kHz can't carry, so an "s" doesn't fold back as noise.
    const cutoff = Math.min(1, RATE / from) * 0.92;
    this.reach = Math.ceil(12 / cutoff);
    const { PHASES } = Resampler;
    this.taps = new Float32Array(2 * this.reach * PHASES + 1);
    for (let i = 0; i < this.taps.length; i++) {
      const x = i / PHASES - this.reach;
      const window = 0.5 + 0.5 * Math.cos((Math.PI * x) / this.reach);
      this.taps[i] = window * (x === 0 ? cutoff : Math.sin(Math.PI * cutoff * x) / (Math.PI * x));
    }
    this.held = new Float32Array(this.reach);
    this.at = this.reach;
  }

  push(chunk: Float32Array): Float32Array<ArrayBuffer> {
    if (this.step === 1) return new Float32Array(chunk);
    const input = new Float32Array(this.held.length + chunk.length);
    input.set(this.held);
    input.set(chunk, this.held.length);
    const count = Math.max(0, Math.ceil((input.length - this.reach - this.at) / this.step));
    const out = new Float32Array(count);
    for (let n = 0; n < count; n++) {
      const centre = this.at + n * this.step;
      const first = Math.ceil(centre - this.reach);
      const last = Math.min(input.length - 1, Math.floor(centre + this.reach));
      let sum = 0;
      for (let i = Math.max(0, first); i <= last; i++) {
        sum += input[i] * this.taps[Math.round((i - centre + this.reach) * Resampler.PHASES)];
      }
      out[n] = sum;
    }
    this.at += count * this.step;
    const spent = Math.max(0, Math.min(input.length, Math.floor(this.at) - this.reach));
    this.held = input.slice(spent);
    this.at -= spent;
    return out;
  }

  /** The last few milliseconds, which wait for sound that will never come. */
  flush(): Float32Array<ArrayBuffer> {
    return this.push(new Float32Array(this.reach));
  }
}
