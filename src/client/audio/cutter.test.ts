import { describe, expect, it } from "vitest";
import { type Cut, Cutter, RATE } from "./cutter";

// Made-up sound: a voice is a buzz that swells four times a second, a room is steady hiss.
let seed = 1;
const hiss = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;

function voice(ms: number, db: number): Float32Array {
  const gain = 10 ** (db / 20) * 1.8;
  return Float32Array.from({ length: (ms / 1000) * RATE }, (_, i) => {
    const t = i / RATE;
    const buzz = Math.sin(2 * Math.PI * 180 * t) + Math.sin(2 * Math.PI * 720 * t) + 0.5 * Math.sin(2 * Math.PI * 1900 * t);
    return (gain * buzz * (0.6 + 0.4 * Math.sin(2 * Math.PI * 4 * t))) / 1.5;
  });
}
const quiet = (ms: number) => new Float32Array((ms / 1000) * RATE);

function mix(parts: Float32Array[], roomDb: number): Float32Array {
  const all = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    all.set(p, at);
    at += p.length;
  }
  const gain = 10 ** (roomDb / 20) * 1.7;
  return all.map((x) => x + gain * hiss());
}

function run(sound: Float32Array, cutter = new Cutter()): Cut[] {
  const cuts: Cut[] = [];
  for (let i = 0; i < sound.length; i += 700) cuts.push(...cutter.push(sound.slice(i, i + 700)));
  return [...cuts, ...cutter.flush()];
}

const covers = (cuts: Cut[], fromMs: number, toMs: number) => cuts.some((c) => c.startMs <= fromMs && c.endMs >= toMs);

describe("Cutter", () => {
  it("cuts at a pause and keeps both sides whole", () => {
    const cuts = run(mix([quiet(500), voice(2000, -20), quiet(1200), voice(1500, -20), quiet(1000)], -60));
    expect(cuts).toHaveLength(2);
    expect(covers(cuts, 500, 2500)).toBe(true);
    expect(covers(cuts, 3700, 5200)).toBe(true);
  });

  it("does not cut inside a short breath", () => {
    expect(run(mix([voice(1500, -20), quiet(500), voice(1500, -20), quiet(1200)], -60))).toHaveLength(1);
  });

  it("gives a finished order back soon after the last word", () => {
    const cutter = new Cutter();
    const sound = mix([quiet(400), voice(3000, -20), quiet(2000)], -60);
    let doneAt = 0;
    for (let i = 0; i < sound.length && !doneAt; i += 320) if (cutter.push(sound.slice(i, i + 320)).length) doneAt = i / 16;
    expect(doneAt - 3400).toBeLessThan(900);
  });

  function offers(sound: Float32Array) {
    const cutter = new Cutter();
    const early: Cut[] = [];
    const cuts: Cut[] = [];
    for (let i = 0; i < sound.length; i += 320) {
      cuts.push(...cutter.push(sound.slice(i, i + 320)));
      const offer = cutter.takeEarly();
      if (offer) early.push({ ...offer, endMs: i / 16 });
    }
    return { early, cuts: [...cuts, ...cutter.flush()] };
  }

  it("offers the stretch a third of a second into the pause, and says when that copy still holds", () => {
    const { early, cuts } = offers(mix([quiet(400), voice(3000, -20), quiet(2000)], -60));
    expect(early).toHaveLength(1);
    expect(early[0].endMs - 3400).toBeLessThan(360);
    expect(cuts).toMatchObject([{ sameAsEarly: true }]);
  });

  it("does not trust the early copy when more was said, even softly", () => {
    const more = offers(mix([voice(2000, -20), quiet(500), voice(1000, -20), quiet(200)], -60));
    expect(more.early).toHaveLength(1);
    expect(more.cuts).toMatchObject([{ sameAsEarly: false }]);
    for (const tail of [0, 200, 2000]) {
      const soft = offers(mix([voice(2500, -18), quiet(420), voice(300, -50), quiet(tail)], -60));
      const holding = soft.cuts.at(-1)!;
      // Either the soft word forced a fresh copy, or the last offer was made after it.
      expect(!holding.sameAsEarly || soft.early.at(-1)!.endMs >= 3220, `tail ${tail}`).toBe(true);
    }
  });

  // The word that turns "take it" into "don't take it".
  it.each([[-44], [-48], [-52]])("keeps a soft last word at %i dB, 30 dB under the voice, whatever follows it", (db) => {
    for (const tail of [0, 100, 600, 3000]) {
      const cuts = run(mix([voice(2500, -18), quiet(250), voice(350, db), quiet(tail)], -60));
      expect(covers(cuts, 0, 2500), `voice, tail ${tail}`).toBe(true);
      expect(cuts.at(-1)!.endMs, `soft word, tail ${tail}`).toBeGreaterThanOrEqual(3100);
    }
  });

  it("keeps a soft word that comes after a cut, even when Stop is pressed at once", () => {
    const cuts = run(mix([voice(6000, -15), quiet(1000), voice(350, -50)], -60));
    expect(cuts).toHaveLength(2);
    expect(cuts[1].startMs).toBeLessThanOrEqual(7000);
    expect(cuts[1].endMs).toBeGreaterThanOrEqual(7349);
  });

  it("loses no sound between stretches of one speech", () => {
    const sound = mix([voice(31_000, -20)], -50);
    const cuts = run(sound);
    expect(cuts[0].startMs).toBe(0);
    for (let i = 1; i < cuts.length; i++) expect(Math.abs(cuts[i].startMs - cuts[i - 1].endMs)).toBeLessThanOrEqual(1);
    expect(cuts.reduce((n, c) => n + c.samples.length, 0)).toBe(sound.length);
  });

  it("without a pause, cuts at the quietest point before 12 seconds", () => {
    const cuts = run(mix([voice(7000, -20), quiet(260), voice(9000, -20)], -50));
    expect(Math.max(...cuts.map((c) => c.endMs - c.startMs))).toBeLessThanOrEqual(12_000);
    expect(cuts[0].endMs).toBeGreaterThan(6990);
    expect(cuts[0].endMs).toBeLessThan(7270);
  });

  it.each([["digital silence", -100], ["a quiet room", -62], ["a loud fan", -30]])("sends nothing for %s", (_, db) => {
    const cutter = new Cutter();
    expect(run(mix([quiet(20_000)], db), cutter)).toEqual([]);
    expect(cutter.pending()).toBeNull();
  });

  it("still finds the voice over a fan", () => {
    const cuts = run(mix([quiet(1500), voice(2500, -20), quiet(1500), voice(2000, -20), quiet(1200)], -34));
    expect(cuts).toHaveLength(2);
    expect(covers(cuts, 1500, 4000)).toBe(true);
    expect(covers(cuts, 5500, 7500)).toBe(true);
  });

  it("holds what has not been sent yet, for saving", () => {
    const cutter = new Cutter();
    cutter.push(mix([voice(1200, -20)], -60));
    expect(cutter.pending()).toMatchObject({ startMs: 0, endMs: 1200 });
  });
});
