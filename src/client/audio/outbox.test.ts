import { describe, expect, it, vi } from "vitest";
import { Outbox, type Reply } from "./outbox";
import { type Clip, memoryStore } from "./store";

const clip = (n: number, visitId = "v1"): Clip => ({
  id: `${visitId}-${n}`, visitId, source: "mic", startMs: n * 1000, endMs: n * 1000 + 900, wav: new ArrayBuffer(8), state: "waiting", hints: [], savedAt: n,
});
const heard: Reply = { ok: true, heard: [{ listener: "sarvam", text: "नहीं" }] };
const tick = () => new Promise((r) => setTimeout(r, 0));

function setup(send: (c: Clip, signal: AbortSignal) => Promise<Reply>, lanes = 3) {
  const store = memoryStore();
  const said: string[] = [];
  const state = { online: true, waits: [] as number[] };
  const box = new Outbox({
    store, send, lanes, onHeard: (c) => said.push(c.id), onChange: () => {}, online: () => state.online,
    wait: async (ms) => void state.waits.push(ms),
  });
  return { store, said, state, box };
}

describe("Outbox", () => {
  it("saves a clip before sending it", async () => {
    const seen: (string | undefined)[] = [];
    const t = setup(async (c) => {
      seen.push((await t.store.get(c.id))?.state);
      return heard;
    });
    await t.box.add(clip(1));
    await t.box.drained();
    expect(seen).toEqual(["waiting"]);
    expect((await t.store.get("v1-1"))?.state).toBe("heard");
    expect(t.said).toEqual(["v1-1"]);
  });

  it("still sends when saving fails", async () => {
    const t = setup(async () => heard);
    t.store.put = () => Promise.reject(new Error("disk full"));
    await t.box.add(clip(1));
    await t.box.drained();
    expect(t.said).toEqual(["v1-1"]);
  });

  it("sends nothing while offline, then everything, oldest first", async () => {
    const send = vi.fn(async () => heard);
    const t = setup(send, 1);
    t.state.online = false;
    await t.box.add(clip(2));
    await t.box.add(clip(1));
    await tick();
    expect(send).not.toHaveBeenCalled();
    expect(t.box.waiting()).toBe(2);
    t.state.online = true;
    t.box.hurry();
    await t.box.drained();
    expect(t.said).toEqual(["v1-1", "v1-2"]);
  });

  it("never gives up because the network is dead", async () => {
    let calls = 0;
    const t = setup(async () => {
      if (++calls <= 12) throw new TypeError("Failed to fetch");
      return heard;
    });
    await t.box.add(clip(1));
    await t.box.drained();
    expect(calls).toBe(13);
    expect(Math.max(...t.state.waits)).toBe(15_000);
    expect(t.said).toEqual(["v1-1"]);
    expect(t.box.cutOff).toBe(false);
  });

  it("tries a broken server five times, keeps the clip, and can try again when asked", async () => {
    let broken = true;
    const send = vi.fn(async (): Promise<Reply> => (broken ? { ok: false, again: true, message: "Nobody answered." } : heard));
    const t = setup(send);
    await t.box.add(clip(1));
    await t.box.drained();
    expect(send).toHaveBeenCalledTimes(5);
    expect(t.box.failures("v1")).toMatchObject({ message: "Nobody answered." });
    expect((await t.store.get("v1-1"))?.state).toBe("failed");
    broken = false;
    t.box.enqueue(t.box.failures("v1")!.clips);
    await t.box.drained();
    expect(t.said).toEqual(["v1-1"]);
    expect(t.box.failures("v1")).toBeNull();
  });

  it("a retry pressed the moment the failure shows is not lost", async () => {
    const store = memoryStore();
    const put = store.put;
    store.put = async (c) => (await new Promise((r) => setTimeout(r, 5)), put(c));
    let refuse = true;
    const said: string[] = [];
    const box: Outbox = new Outbox({
      store, online: () => true, wait: tick as () => Promise<void>, onHeard: (c) => said.push(c.id),
      send: async (c) => (refuse && c.id === "v1-1" ? { ok: false, again: false, message: "No." } : heard),
      onChange: () => {
        const failures = refuse && box?.failures("v1");
        if (!failures) return;
        refuse = false;
        box.enqueue(failures.clips);
      },
    });
    const adding = [box.add(clip(1)), box.add(clip(2))];
    for (let i = 0; i < 20; i++) {
      box.enqueue([]);
      await new Promise((r) => setTimeout(r, 1));
    }
    await Promise.all(adding);
    await box.drained();
    expect(said.sort()).toEqual(["v1-1", "v1-2"]);
    expect(box.failures("v1")).toBeNull();
  });

  it("does not repeat a request that can't work", async () => {
    const send = vi.fn(async (): Promise<Reply> => ({ ok: false, again: false, message: "Limit reached." }));
    const t = setup(send);
    await t.box.add(clip(1));
    await t.box.drained();
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("new clips do not cut short the wait of one that is failing, but a returning connection does", async () => {
    const calls: string[] = [];
    const store = memoryStore();
    const box = new Outbox({
      store, online: () => true, onChange: () => {}, onHeard: () => {}, wait: () => new Promise(() => {}),
      send: async (c) => (calls.push(c.id), c.id === "v1-1" ? { ok: false, again: true, message: "Busy." } : heard),
    });
    for (const n of [1, 2, 3]) await box.add(clip(n));
    await tick();
    expect(calls.filter((id) => id === "v1-1")).toHaveLength(1);
    box.hurry();
    await tick();
    expect(calls.filter((id) => id === "v1-1")).toHaveLength(2);
  });

  it("one stuck clip does not hold up the rest", async () => {
    const t = setup((c) => (c.id === "v1-1" ? new Promise(() => {}) : Promise.resolve(heard)));
    for (const n of [1, 2, 3, 4]) await t.box.add(clip(n));
    await tick();
    expect(t.said).toEqual(["v1-2", "v1-3", "v1-4"]);
    expect(t.box.waiting("v1")).toBe(1);
  });

  it("a deleted visit is never saved, sent or reported again", async () => {
    let answer: (r: Reply) => void = () => {};
    const t = setup((c) => (c.visitId === "v1" ? new Promise((r) => (answer = r)) : Promise.resolve(heard)), 1);
    await t.box.add(clip(1));
    await t.box.add(clip(2));
    await t.box.add(clip(1, "v2"));
    const saving = t.box.add(clip(3));
    t.box.forget("v1");
    await t.store.remove(["v1-1", "v1-2"]);
    answer(heard);
    await saving;
    await t.box.drained();
    expect(t.said).toEqual(["v2-1"]);
    expect((await t.store.list()).map((c) => c.id)).toEqual(["v2-1"]);
  });
});
