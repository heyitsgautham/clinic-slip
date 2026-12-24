import { describe, expect, it } from "vitest";
import type { Segment } from "@/domain/types";
import type { MicEvents } from "./mic";
import type { Reply } from "./outbox";
import { Recorder } from "./recorder";
import { type Clip, memoryStore } from "./store";
import { toWav } from "./wav";

const pause = (ms = 5) => new Promise((r) => setTimeout(r, ms));
const sound = (ms: number, loud: number) => Float32Array.from({ length: ms * 16 }, (_, i) => loud * Math.sin(i / 4) * (0.6 + 0.4 * Math.sin(i / 640)) + 0.0005 * (Math.random() - 0.5));
const voice = (ms: number) => sound(ms, 0.2);
const quiet = (ms: number) => sound(ms, 0);
const ok = (text = "words"): Reply => ({ ok: true, heard: [{ listener: "deepgram", text }] });

async function setup(send: (clip: Clip, n: number) => Promise<Reply> = async () => ok()) {
  const store = memoryStore();
  const sent: Clip[] = [];
  const said: (Segment & { visit: string })[] = [];
  let mic!: MicEvents;
  let revived = true;
  const parts = {
    openStore: async () => ({ store }),
    openMic: async (events: MicEvents) => {
      mic = events;
      return { close: async () => {}, revive: async () => revived };
    },
    send: (clip: Clip) => send(clip, sent.push(clip)),
    online: () => true,
  };
  const recorder = new Recorder(parts);
  const options = { visitId: "v1", segments: [] as Segment[], hints: ["Dolo"], onSegment: (s: Segment, visit: string) => void said.push({ ...s, visit }) };
  recorder.configure(options);
  await pause();
  const hear = async (...pieces: Float32Array<ArrayBuffer>[]) => {
    for (const p of pieces) for (let i = 0; i < p.length; i += 640) mic.onSound(p.slice(i, i + 640));
    await pause();
  };
  return { recorder, options, parts, store, sent, said, hear, mic: () => mic, dead: () => (revived = false) };
}

describe("Recorder", () => {
  it("has the answer on its way before the pause is over, and sends that stretch once", async () => {
    const t = await setup();
    await t.recorder.start();
    await t.hear(voice(2000), quiet(400));
    expect(t.sent).toHaveLength(1);
    expect(t.said).toHaveLength(0);
    await t.hear(quiet(800));
    expect(t.said).toHaveLength(1);
    expect(t.sent).toHaveLength(1);
    expect(await t.recorder.finish()).toBe(true);
    expect(t.sent).toHaveLength(1);
  });

  it("never uses the early answer when the doctor went on speaking", async () => {
    const t = await setup(async (clip) => ok(`${clip.endMs - clip.startMs}`));
    await t.recorder.start();
    await t.hear(voice(2000), quiet(400), voice(1500), quiet(1200));
    expect(t.said).toHaveLength(1);
    expect(Number(t.said[0].text)).toBeGreaterThan(3900);
  });

  it("falls back to a normal send when the early one fails", async () => {
    const t = await setup(async (_, n) => (n === 1 ? { ok: false, again: true, message: "no" } : ok()));
    await t.recorder.start();
    await t.hear(voice(2000), quiet(1500));
    await t.recorder.finish();
    expect(t.said).toHaveLength(1);
  });

  it("a phone call: saves what was said, says so, and carries on with no gap in the numbering", async () => {
    const t = await setup();
    await t.recorder.start();
    await t.hear(voice(1500));
    t.mic().onLost();
    await pause();
    expect(t.said).toHaveLength(1);
    expect(t.recorder.look()).toMatchObject({ recording: true, paused: true });
    expect(t.recorder.look().trouble?.text).toContain("saved");
    t.dead();
    await t.recorder.start();
    expect(t.recorder.look()).toMatchObject({ recording: true, paused: false, trouble: null });
    await t.hear(voice(1500), quiet(1200));
    expect(t.said).toHaveLength(2);
    expect(t.said[1].startMs).toBeGreaterThanOrEqual(t.said[0].endMs);
    await t.recorder.finish();
  });

  it("a new visit starts a new stretch, and each stretch keeps its own visit", async () => {
    const t = await setup();
    await t.recorder.start();
    await t.hear(voice(1500));
    t.recorder.configure({ ...t.options, visitId: "v2" });
    await t.hear(voice(1500), quiet(1200));
    await t.recorder.finish();
    // Answers can come back in any order, so this looks each one up.
    expect(t.said.map((s) => s.visit).sort()).toEqual(["v1", "v2"]);
    expect(t.said.find((s) => s.visit === "v2")?.startMs).toBe(0);
  });

  it("sign-off deletes the sound, and a late answer is ignored", async () => {
    let answer: (r: Reply) => void = () => {};
    const t = await setup(() => new Promise((r) => (answer = r)));
    await t.recorder.start();
    await t.hear(voice(1500), quiet(1200));
    expect((await t.store.list()).length).toBe(1);
    await t.recorder.deleteSound({ visitId: "v1" });
    answer(ok());
    await pause();
    expect(await t.store.list()).toEqual([]);
    expect(t.said).toEqual([]);
  });

  it("sends what a closed tab left, but not a sentence another tab is still recording", async () => {
    const t = await setup();
    const clip = (id: string, state: Clip["state"], age: number): Clip => ({
      id, visitId: "v9", source: "mic", startMs: 0, endMs: 1000, wav: toWav(voice(1000)), state, hints: [], savedAt: Date.now() - age,
    });
    await t.store.put(clip("waiting", "waiting", 60_000));
    await t.store.put(clip("cut-off", "live", 60_000));
    await t.store.put(clip("other-tab", "live", 500));
    await t.store.put(clip("done", "heard", 60_000));
    t.recorder.configure({ ...t.options, visitId: "v9" });
    await pause(20);
    expect(t.said.map((s) => s.id).sort()).toEqual(["cut-off", "waiting"]);
  });

  it("plays back a part of a stretch by time", async () => {
    const t = await setup();
    await t.recorder.start();
    await t.hear(voice(2000), quiet(1200));
    const part = await t.recorder.soundOf(t.said[0].id, 500, 1500);
    expect(part?.size).toBe(44 + 32_000);
    expect(await t.recorder.soundOf("nothing")).toBeNull();
    await t.recorder.finish();
  });
});
