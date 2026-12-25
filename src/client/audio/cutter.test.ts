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
    const cuts = run(mix([quiet(500), voice(3000, -20), quiet(1200), voice(1500, -20), quiet(1000)], -60));
    expect(cuts).toHaveLength(2);
    expect(covers(cuts, 500, 3500)).toBe(true);
    expect(covers(cuts, 4700, 6200)).toBe(true);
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
    const cuts = run(mix([quiet(1500), voice(3000, -20), quiet(1500), voice(2000, -20), quiet(1200)], -34));
    expect(cuts).toHaveLength(2);
    expect(covers(cuts, 1500, 4500)).toBe(true);
    expect(covers(cuts, 6000, 8000)).toBe(true);
  });

  it("holds what has not been sent yet, for saving", () => {
    const cutter = new Cutter();
    cutter.push(mix([voice(1200, -20)], -60));
    expect(cutter.pending()).toMatchObject({ startMs: 0, endMs: 1200 });
  });

  /** Loudest 20 ms between two points of a stretch, in dB. */
  const loudest = (x: Float32Array, fromMs: number, toMs: number) => {
    let most = -120;
    for (let i = fromMs * 16; i + 320 <= Math.min(x.length, toMs * 16); i += 320) most = Math.max(most, 10 * Math.log10(x.slice(i, i + 320).reduce((n, v) => n + v * v, 0) / 320 + 1e-12));
    return most;
  };

  it("joins the pieces of a slowly spoken order, with the long pauses shortened", () => {
    // "Tablet Telma" ... "forty" ... "one in the morning", as in the order that was once lost.
    const cuts = run(mix([quiet(1000), voice(830, -20), quiet(2650), voice(500, -20), quiet(2850), voice(930, -20), quiet(6000)], -60));
    expect(cuts).toHaveLength(1);
    expect(covers(cuts, 1000, 8760)).toBe(true);
    expect(cuts[0].samples.length / 16).toBeLessThan(5000);
  });

  it("shortens a pause without losing a soft word inside it", () => {
    for (const after of [0, 800, 2500]) {
      const cuts = run(mix([voice(900, -18), quiet(1800), voice(350, -48), quiet(after)], -60));
      expect(cuts, `after ${after}`).toHaveLength(1);
      expect(loudest(cuts[0].samples, 1100, 99_000), `after ${after}`).toBeGreaterThan(-52);
    }
  });

  it("does not hold a full order open", () => {
    const cutter = new Cutter();
    const sound = mix([voice(3200, -20), quiet(1300)], -60);
    const cuts: Cut[] = [];
    for (let i = 0; i < sound.length; i += 320) cuts.push(...cutter.push(sound.slice(i, i + 320)));
    expect(cuts).toHaveLength(1);
  });

  // In the blind test the last line waited for Finish, because the noise after it was louder than the room had been.
  it.each([[-38], [-32], [-28]])("cuts when a steady noise at %i dB takes over from the voice", (db) => {
    const cutter = new Cutter();
    const sound = mix([mix([quiet(800), voice(3500, -18)], -46), mix([quiet(2500)], db)], -90);
    let cutAt = 0;
    for (let i = 0; i < sound.length && !cutAt; i += 320) if (cutter.push(sound.slice(i, i + 320)).length) cutAt = i / 16;
    expect(cutAt).toBeGreaterThan(4300);
    expect(cutAt - 4300).toBeLessThan(1300);
  });

  it("cuts in uneven noise once the voice has been gone a while, and drops nothing", () => {
    const clatter = Array.from({ length: 12 }, (_, i) => (i % 2 ? voice(180, -36) : quiet(230)));
    const sound = mix([voice(3500, -16), ...clatter], -44);
    const cuts = run(sound);
    expect(cuts.length).toBeGreaterThan(1);
    expect(cuts[0].endMs).toBeLessThan(5600);
    expect(cuts[0].endMs).toBeGreaterThanOrEqual(3500);
    for (let i = 1; i < cuts.length; i++) expect(Math.abs(cuts[i].startMs - cuts[i - 1].endMs)).toBeLessThanOrEqual(1);
  });

  it("sends no more than 1.6 times the sound of a long, halting visit", () => {
    // Half a second of breath after every phrase makes an early try fail each time.
    const phrases = Array.from({ length: 60 }, (_, i) => [voice(900 + (i % 5) * 200, -20), quiet(i % 4 === 3 ? 1400 : 450)]).flat();
    const sound = mix(phrases, -60);
    const cutter = new Cutter();
    let sent = 0;
    for (let i = 0; i < sound.length; i += 640) {
      for (const cut of cutter.push(sound.slice(i, i + 640))) if (!cut.sameAsEarly) sent += cut.samples.length;
      sent += cutter.takeEarly()?.samples.length ?? 0;
    }
    expect(sent / sound.length).toBeLessThan(1.6);
  });
});
