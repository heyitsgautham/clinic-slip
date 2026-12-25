import { describe, expect, it } from "vitest";
import type { Segment } from "@/domain/types";
import type { MicEvents } from "./mic";
import type { Reply } from "./outbox";
import { Recorder } from "./recorder";
import { type Clip, type Mark, memoryStore } from "./store";
import { toWav } from "./wav";

const pause = (ms = 5) => new Promise((r) => setTimeout(r, ms));
const sound = (ms: number, loud: number) => Float32Array.from({ length: ms * 16 }, (_, i) => loud * Math.sin(i / 4) * (0.6 + 0.4 * Math.sin(i / 640)) + 0.0005 * (Math.random() - 0.5));
const voice = (ms: number) => sound(ms, 0.2);
const quiet = (ms: number) => sound(ms, 0);
const ok = (text = "words"): Reply => ({ ok: true, heard: [{ listener: "deepgram", text }] });

async function setup(send: (clip: Clip, n: number) => Promise<Reply> = async () => ok(), before: { mark?: Mark; clips?: Clip[] } = {}) {
  const store = memoryStore();
  for (const clip of before.clips ?? []) await store.put(clip);
  let mark: Mark | null = before.mark ?? null;
  const sent: Clip[] = [];
  const said: (Segment & { visit: string; saidAt: number | null })[] = [];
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
    marks: { tab: "this-tab", read: () => mark, write: (m: Mark | null) => void (mark = m) },
  };
  const recorder = new Recorder(parts);
  const options = { visitId: "v1", segments: [] as Segment[], hints: ["Dolo"], onSegment: (s: Segment, visit: string, saidAt: number | null) => void said.push({ ...s, visit, saidAt }) };
  recorder.configure(options);
  await pause();
  const hear = async (...pieces: Float32Array<ArrayBuffer>[]) => {
    for (const p of pieces) for (let i = 0; i < p.length; i += 640) mic.onSound(p.slice(i, i + 640));
    await pause();
  };
  return { recorder, options, parts, store, sent, said, hear, mic: () => mic, dead: () => (revived = false), mark: () => mark };
}

describe("Recorder", () => {
  it("has the answer on its way before the pause is over, and sends that stretch once", async () => {
    const t = await setup();
    await t.recorder.start();
    await t.hear(voice(3000), quiet(400));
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

  const left = (id: string, state: Clip["state"], visitId = "v1", ms = 1000): Clip => ({
    id, visitId, source: "mic", startMs: 0, endMs: ms, wav: toWav(voice(ms)), state, hints: [], savedAt: Date.now() - 400, saidAt: 5,
  });

  it("a reload in the middle of a sentence: sends it at once, and says how much was saved", async () => {
    let answer: (r: Reply) => void = () => {};
    const t = await setup(() => new Promise((r) => (answer = r)), {
      mark: { visitId: "v1", tab: "this-tab", at: Date.now() - 300 },
      clips: [left("done", "heard"), left("cut-off", "live", "v1", 9400)],
    });
    expect(t.sent.map((c) => c.id)).toEqual(["cut-off"]);
    expect(t.recorder.look()).toMatchObject({ recording: false, waiting: 1, cut: { visitId: "v1", seconds: 9, reading: true } });
    answer(ok("Telma 40"));
    await pause();
    // Nobody knows how long ago it was said, so no delay is worked out from it.
    expect(t.said).toMatchObject([{ id: "cut-off", text: "Telma 40", saidAt: null }]);
    expect(t.recorder.look().cut).toEqual({ visitId: "v1", seconds: 9, reading: false });
    expect(t.mark()).toBeNull();
    await t.recorder.start();
    expect(t.recorder.look().cut).toBeNull();
  });

  it("a reload in a pause, with everything heard, still says that recording stopped", async () => {
    const t = await setup(undefined, { mark: { visitId: "v1", tab: "this-tab", at: Date.now() }, clips: [left("done", "heard")] });
    expect(t.recorder.look().cut).toEqual({ visitId: "v1", seconds: 0, reading: false });
    expect(t.sent).toEqual([]);
  });

  it("sends the sound of waiting visits when asked, each under its own visit", async () => {
    const t = await setup(async (clip) => ok(clip.id), { clips: [left("a", "waiting", "v7"), left("b", "failed", "v8"), left("c", "live", "v8"), left("d", "waiting", "gone")] });
    expect(t.sent).toEqual([]);
    const asked = t.recorder.resendSaved(["v1", "v7", "v8"]);
    await asked;
    expect(t.recorder.look().unheard).toEqual({ v7: { waiting: 1, failed: 0 }, v8: { waiting: 2, failed: 0 } });
    // The count for the open visit is not disturbed by the others.
    expect(t.recorder.look().waiting).toBe(0);
    await pause();
    expect(t.said.map((s) => `${s.visit}:${s.text}`).sort()).toEqual(["v7:a", "v8:b", "v8:c"]);
    expect(t.recorder.look()).toMatchObject({ unheard: {}, cut: null });
  });

  it("leaves alone a sentence that another open page is still recording", async () => {
    const t = await setup(undefined, { mark: { visitId: "v1", tab: "other-tab", at: Date.now() - 500 }, clips: [left("theirs", "live"), left("old", "waiting")] });
    expect(t.sent.map((c) => c.id)).toEqual(["old"]);
    expect(t.recorder.look().cut).toBeNull();
    expect(t.mark()?.tab).toBe("other-tab");
  });

  it("marks the visit being recorded, and takes the mark away at the end", async () => {
    const t = await setup();
    await t.recorder.start();
    expect(t.mark()).toMatchObject({ visitId: "v1", tab: "this-tab" });
    t.recorder.configure({ ...t.options, visitId: "v2" });
    expect(t.mark()).toMatchObject({ visitId: "v2" });
    await t.recorder.finish();
    expect(t.mark()).toBeNull();
  });

  it("a slow order: shows the first words soon, then the same stretch again with the rest joined on", async () => {
    const t = await setup(async (clip) => ok(`${Math.round((clip.wav.byteLength - 44) / 32)}`));
    await t.recorder.start();
    await t.hear(voice(900), quiet(2600));
    expect(t.said).toHaveLength(1);
    await t.hear(voice(600), quiet(2600));
    expect(t.said).toHaveLength(2);
    expect(t.said[1].id).toBe(t.said[0].id);
    // Both pieces, with the long pause between them shortened.
    expect(Number(t.said[1].text)).toBeGreaterThan(1900);
    expect(Number(t.said[1].text)).toBeLessThan(3000);
    expect(t.said[1].endMs).toBeGreaterThan(4000);
    await t.recorder.finish();
    // Nothing new was said, so nothing is sent or shown again.
    expect(t.said).toHaveLength(2);
    expect(t.sent).toHaveLength(2);
  });

  it("finish() waits for a stretch that was cut as Finish was tapped and is still being saved", async () => {
    const t = await setup();
    const put = t.store.put;
    t.store.put = async (clip) => (await pause(40), put(clip));
    await t.recorder.start();
    const hearing = t.hear(voice(3000), quiet(900));
    expect(await t.recorder.finish()).toBe(true);
    expect(t.said).toHaveLength(1);
    await hearing;
  });

  it("knows when the last word ended", async () => {
    const t = await setup();
    await t.recorder.start();
    await t.hear(voice(3000), quiet(1200));
    // The test plays 4.2 seconds of sound in a moment, so the last word was 1.2 seconds before the last sound.
    expect(Date.now() - t.said[0].saidAt!).toBeGreaterThan(300);
    expect(Date.now() - t.said[0].saidAt!).toBeLessThan(1300);
    await t.recorder.finish();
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
