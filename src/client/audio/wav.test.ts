import { describe, expect, it } from "vitest";
import { readWav } from "@/server/listen/wav";
import { RATE } from "./cutter";
import { Resampler, toWav } from "./wav";

const tone = (hz: number, rate: number, seconds: number) => Float32Array.from({ length: rate * seconds }, (_, i) => 0.5 * Math.sin((2 * Math.PI * hz * i) / rate));
const rms = (x: Float32Array) => Math.sqrt(x.reduce((n, v) => n + v * v, 0) / x.length);

function resample(sound: Float32Array, rate: number, chunk: number): Float32Array {
  const r = new Resampler(rate);
  const parts: Float32Array[] = [];
  for (let i = 0; i < sound.length; i += chunk) parts.push(r.push(sound.slice(i, i + chunk)));
  parts.push(r.flush());
  return Float32Array.from(parts.flatMap((p) => [...p]));
}

describe("Resampler", () => {
  it.each([44_100, 48_000, 96_000, 24_000])("keeps length and loudness from %i Hz, whatever the chunk size", (rate) => {
    for (const chunk of [128, 1024, 4099]) {
      const out = resample(tone(1000, rate, 1), rate, chunk);
      expect(Math.abs(out.length - RATE)).toBeLessThanOrEqual(24);
      expect(rms(out.slice(500, 15_500))).toBeCloseTo(0.3536, 2);
      // The same wave, not just the same loudness.
      const want = tone(1000, RATE, 1);
      expect(Math.max(...out.slice(500, 15_500).map((v, i) => Math.abs(v - want[i + 500])))).toBeLessThan(0.02);
    }
  });

  it("removes what 16 kHz can't hold instead of folding it back", () => {
    expect(rms(resample(tone(11_000, 48_000, 1), 48_000, 2048).slice(500, 15_500))).toBeLessThan(0.002);
  });
});

it("writes a WAV that the server accepts, with the loudest parts clipped and not wrapped", () => {
  const wav = readWav(toWav(Float32Array.from([0, 0.5, -0.5, 2, -2, ...new Float32Array(1595)])));
  expect(wav?.seconds).toBe(0.1);
  const view = new DataView(wav!.bytes.buffer);
  expect([46, 48, 50, 52].map((at) => view.getInt16(at, true))).toEqual([16384, -16383, 32767, -32767]);
});
