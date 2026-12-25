import { GoogleAuth } from "google-auth-library";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/listen/route";
import { toWav } from "@/client/audio/wav";
import { ears, listen, runaway, wakeAll } from "./index";
import { spend } from "./limits";
import { withCommon } from "./common";
import { type Ear, hear, ListenError, parseEar } from "./listeners";
import { borrowTimes } from "./times";
import { readWav } from "./wav";

const speech = (seconds: number) => toWav(Float32Array.from({ length: 16_000 * seconds }, (_, i) => 0.3 * Math.sin(i / 5)));
const wav = readWav(speech(2))!;
const panel = ["sarvam:codemix", "gemini:gemini-3.5-transcribe", "deepgram:nova-3-medical"].map(parseEar);
const hang = () => new Promise<never>(() => {});
beforeEach(wakeAll);

describe("listen", () => {
  it("asks two at once and keeps their order, whoever answers first", async () => {
    const asked: string[] = [];
    const heard = await listen(wav, [], {
      panel,
      ask: async (ear) => {
        asked.push(ear.listener);
        if (ear.listener === "sarvam") await new Promise((r) => setTimeout(r, 20));
        return { text: ear.listener };
      },
    });
    expect(asked).toEqual(["sarvam", "gemini"]);
    expect(heard.map((h) => h.text)).toEqual(["sarvam", "gemini"]);
  });

  it("tries once more after a passing fault", async () => {
    let calls = 0;
    const heard = await listen(wav, [], {
      panel: panel.slice(0, 1),
      ask: async () => {
        if (++calls === 1) throw new ListenError("It did not answer.", true, 503);
        return { text: "ok" };
      },
    });
    expect(heard).toEqual([{ listener: "sarvam", text: "ok" }]);
  });

  it("reports a listener that fails, and lets the spare one step in", async () => {
    const heard = await listen(wav, [], {
      panel,
      ask: async (ear) => {
        if (ear.listener === "sarvam") throw new ListenError("Its credit has run out.", false, 402);
        return { text: ear.listener };
      },
    });
    expect(heard).toEqual([
      { listener: "sarvam", text: "", error: "Its credit has run out." },
      { listener: "deepgram", text: "deepgram" },
      { listener: "gemini", text: "gemini" },
    ]);
  });

  it("does not make the doctor wait for a listener that hangs", async () => {
    const started = Date.now();
    const heard = await listen(wav, [], { panel: panel.slice(0, 2), enoughMs: 60, ask: (ear) => (ear.listener === "gemini" ? hang() : Promise.resolve({ text: "ok" })) });
    expect(Date.now() - started).toBeLessThan(1_000);
    expect(heard).toEqual([{ listener: "sarvam", text: "ok" }, { listener: "gemini", text: "", error: "It took too long." }]);
  });

  it("races a second request against a slow one, and stops the loser", async () => {
    let calls = 0;
    let stopped = false;
    const started = Date.now();
    const heard = await listen(wav, [], {
      panel: panel.slice(0, 1), hedgeMs: 20,
      ask: (_, { signal }) => {
        if (++calls === 2) return Promise.resolve({ text: "second" });
        signal.addEventListener("abort", () => (stopped = true));
        return hang();
      },
    });
    expect(heard).toEqual([{ listener: "sarvam", text: "second" }]);
    expect([calls, stopped]).toEqual([2, true]);
    expect(Date.now() - started).toBeLessThan(500);
  });

  it("never asks one listener more than twice", async () => {
    const ask = vi.fn(async () => {
      throw new ListenError("It did not answer.", true, 503);
    });
    await listen(wav, [], { panel: panel.slice(0, 1), ask, hedgeMs: 1 });
    expect(ask).toHaveBeenCalledTimes(2);
  });

  it("gives up when every listener hangs", async () => {
    const heard = await listen(wav, [], { panel: panel.slice(0, 2), tryMs: 30, ask: hang });
    expect(heard.every((h) => h.error)).toBe(true);
  });

  it("throws away an answer stuck in a loop", async () => {
    const loop = "Pan D सुबह। ".repeat(300);
    expect(runaway(loop, 4)).toBe(true);
    expect(runaway("Tab Azithral 500 mg once daily खाली पेट पाँच दिन और कुछ नहीं", 2)).toBe(false);
    const heard = await listen(wav, [], { panel: panel.slice(0, 1), ask: async () => ({ text: loop }) });
    expect(heard).toEqual([{ listener: "sarvam", text: "", error: "It repeated itself." }]);
  });

  it("asks nobody about pure silence", async () => {
    const ask = vi.fn(hang);
    const heard = await listen(readWav(toWav(new Float32Array(32_000)))!, [], { panel, ask });
    expect(ask).not.toHaveBeenCalled();
    expect(heard.map((h) => h.text)).toEqual(["", ""]);
  });

  it("leaves Gemini out where there is no Google account, unless told otherwise", () => {
    expect(ears({}).some((e) => e.listener === "gemini")).toBe(false);
    expect(ears({ GOOGLE_SERVICE_ACCOUNT_JSON: "{}" }).some((e) => e.listener === "gemini")).toBe(true);
    expect(ears({ LISTENERS: "deepgram:nova-3" })).toEqual([{ listener: "deepgram", model: "nova-3", hints: false }]);
    expect(() => ears({ LISTENERS: "whisper" })).toThrow();
  });
});

describe("Tamil", () => {
  const live = ["sarvam:codemix+hints", "deepgram:nova-3-medical+hints"].map(parseEar);
  const asked: string[] = [];
  const ask = (tamil: boolean, slow = 0) => async (ear: Ear) => {
    asked.push(`${ear.listener}:${ear.model}/${ear.language ?? ""}`);
    if (ear.listener === "sarvam") {
      await new Promise((r) => setTimeout(r, slow));
      return { text: tamil ? "டெல்மா 40" : "Telma 40", tamil };
    }
    return ear.language === "ta" ? { text: "டெல்மா நாற்பது", tamil: true } : { text: tamil ? "तोलो आरनुरू" : "Telma forty" };
  };
  beforeEach(() => void (asked.length = 0));

  it.each([0, 30])("puts the Tamil listener in the place of the one that writes nonsense, whoever is faster (%i ms)", async (slow) => {
    const heard = await listen(wav, [], { panel: live, ask: ask(true, slow) });
    expect(heard).toEqual([{ listener: "sarvam", text: "டெல்மா 40" }, { listener: "deepgram", text: "டெல்மா நாற்பது" }]);
  });
  it("asks nobody extra for Hindi or English", async () => {
    await listen(wav, [], { panel: live, ask: ask(false, 10) });
    expect(asked).toEqual(["sarvam:codemix/", "deepgram:nova-3-medical/"]);
  });
  it("never passes one opinion off as two when the Tamil listener fails", async () => {
    const heard = await listen(wav, [], {
      panel: live,
      ask: async (ear) => {
        if (ear.language === "ta") throw new ListenError("It could not read this sound.", false, 400);
        return ask(true)(ear);
      },
    });
    expect(heard).toEqual([{ listener: "sarvam", text: "டெல்மா 40" }, { listener: "deepgram", text: "", error: "It could not read this sound." }]);
  });
});

describe("a listener that refuses our key", () => {
  afterEach(() => vi.useRealTimers());
  it("is asked once, says why each time, and is tried again after ten minutes", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: 5_000_000 });
    const asked: string[] = [];
    let status = 403;
    const ask = async (ear: Ear) => {
      asked.push(ear.listener);
      if (ear.listener === "gemini" && status) throw new ListenError("Its key was refused.", false, status);
      return { text: ear.listener };
    };
    const again = () => ((asked.length = 0), listen(wav, [], { panel: ["gemini:gemini-3.5-flash", "deepgram:nova-3-medical", "sarvam:codemix"].map(parseEar), ask }));
    await again();
    expect(asked).toEqual(["gemini", "deepgram", "sarvam"]);
    const heard = await again();
    expect(asked).toEqual(["deepgram", "sarvam"]);
    expect(heard).toEqual([{ listener: "gemini", text: "", error: "Its key was refused." }, { listener: "deepgram", text: "deepgram" }, { listener: "sarvam", text: "sarvam" }]);
    status = 0;
    vi.setSystemTime(5_000_000 + 9 * 60_000);
    await again();
    expect(asked).not.toContain("gemini");
    vi.setSystemTime(5_000_000 + 10 * 60_000 + 1);
    expect((await again()).map((h) => h.text)).toEqual(["gemini", "deepgram"]);
  });
});

describe("hints", () => {
  it("puts the doctor's own names first and fills up with common ones", () => {
    const names = withCommon(["Olmez", "telma"]);
    expect(names.slice(0, 3)).toEqual(["Olmez", "telma", "Dolo"]);
    expect(names).toHaveLength(50);
    expect(names).not.toContain("Telma");
    expect(withCommon(Array.from({ length: 50 }, (_, i) => `Name${i}`))).not.toContain("Dolo");
  });
});

describe("borrowed word times", () => {
  const timed = [["Pan", 100, 300], ["D", 300, 400], ["सुबह", 600, 900], ["खाली", 1000, 1300], ["पेट,", 1300, 1500], ["ten", 1800, 2000], ["दिन.", 2000, 2300]].map(
    ([text, startMs, endMs]) => ({ text: String(text), startMs: Number(startMs), endMs: Number(endMs) }),
  );
  it("pins the words both wrote and places the others between them", () => {
    expect(borrowTimes("Pan D सुबह खाली पेट 10 दिन।", timed)).toEqual([
      { text: "Pan", startMs: 100, endMs: 300 }, { text: "D", startMs: 300, endMs: 400 }, { text: "सुबह", startMs: 600, endMs: 900 },
      { text: "खाली", startMs: 1000, endMs: 1300 }, { text: "पेट", startMs: 1300, endMs: 1500 }, { text: "10", startMs: 1500, endMs: 2000 },
      { text: "दिन।", startMs: 2000, endMs: 2300 },
    ]);
  });
  it("copes when nothing matches, and when there is nothing to match", () => {
    expect(borrowTimes("a b", timed)).toEqual([{ text: "a", startMs: 100, endMs: 1200 }, { text: "b", startMs: 1200, endMs: 2300 }]);
    expect(borrowTimes("", timed)).toEqual([]);
    expect(borrowTimes("a", [])).toEqual([]);
  });
  it("gives a listener without times the other one's", async () => {
    const heard = await listen(wav, [], { panel: panel.slice(1), ask: async (ear) => (ear.listener === "gemini" ? { text: "सुबह 10 दिन" } : { text: "x", words: timed }) });
    expect(heard[0].words?.map((w) => w.startMs)).toEqual([600, 900, 2000]);
  });
});

describe("limits", () => {
  const DAY = 86_400_000;
  it("stops one visitor without stopping others, then everyone, and starts again the next day", () => {
    const now = 1000 * DAY;
    for (let i = 0; i < 30; i++) expect(spend("a", 60, now)).toBe("ok");
    expect(spend("a", 60, now)).toBe("visitor");
    for (const who of ["b", "c", "d"]) for (let i = 0; i < 30; i++) expect(spend(who, 60, now)).toBe("ok");
    expect(spend("f", 60, now)).toBe("day");
    expect(spend("a", 60, now + DAY)).toBe("ok");
  });
});

describe("the adapters", () => {
  const sent: { url: string; init: RequestInit }[] = [];
  let reply: Response;
  beforeEach(() => {
    sent.length = 0;
    vi.stubEnv("SARVAM_API_KEY", "test-key-1");
    vi.stubEnv("DEEPGRAM_API_KEY", "test-key-2");
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      sent.push({ url, init });
      return reply;
    });
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });
  const ask = { wav: wav.bytes, hints: ["Pan D", "Dolo"], signal: new AbortController().signal };

  it("opts out of training at Deepgram and sends each hint on its own", async () => {
    reply = Response.json({ results: { channels: [{ alternatives: [{ transcript: "Pan D", words: [{ word: "Pan", start: 0.5, end: 0.7 }] }] }] } });
    expect(await hear(parseEar("deepgram:nova-3-medical+hints"), ask)).toEqual({ text: "Pan D", words: [{ text: "Pan", startMs: 500, endMs: 700 }] });
    const query = new URL(sent[0].url).searchParams;
    expect(query.get("mip_opt_out")).toBe("true");
    expect(query.get("redact_usage")).toBe("true");
    expect(query.getAll("keyterm")).toEqual(["Pan D", "Dolo"]);
  });

  it("sends no hints to a listener that is meant to work alone", async () => {
    reply = Response.json({ transcript: "Pan D", words: [{ text: "Pan", start: 0.5, end: null }] });
    expect(await hear(parseEar("sarvam:codemix"), ask)).toEqual({ text: "Pan D", words: [] });
    expect((sent[0].init.body as FormData).has("keyterms")).toBe(false);
  });

  it("never repeats what the service said, or a key, in an error", async () => {
    reply = new Response("bad key test-key-1 for patient words", { status: 403 });
    const error = await hear(parseEar("sarvam:codemix"), ask).catch((e: ListenError) => e);
    expect(error).toMatchObject({ message: "Its key was refused.", retry: false });
  });

  it("does not quote a broken Google account", async () => {
    vi.stubEnv("GOOGLE_SERVICE_ACCOUNT_JSON", "not json, private-key-text");
    const error = (await hear(parseEar("gemini:gemini-3.5-transcribe"), ask).catch((e: ListenError) => e)) as ListenError;
    expect(error.message).toBe("Its sign-in is not set up correctly on this server.");
  });

  // After the broken account above, because a sign-in that works is kept.
  it("takes the clock out of what Gemini wrote, and leaves doses and clinic times alone", async () => {
    vi.stubEnv("GOOGLE_SERVICE_ACCOUNT_JSON", '{"client_email":"a@example.com","private_key":"k","project_id":"p"}');
    vi.spyOn(GoogleAuth.prototype, "getAccessToken").mockImplementation(async () => "t");
    vi.spyOn(GoogleAuth.prototype, "getProjectId").mockImplementation(async () => "p");
    const heard = async (text: string) => {
      reply = Response.json({ candidates: [{ content: { parts: [{ text }] } }] });
      return (await hear(parseEar("gemini:gemini-3.5-flash"), ask)).text;
    };
    expect(await heard("00:00 Telma 40 सुबह 00:04 एक")).toBe("Telma 40 सुबह एक");
    expect(await heard("Telma 40 at 8:30, 1-0-1")).toBe("Telma 40 at 8:30, 1-0-1");
    vi.restoreAllMocks();
  });
});

describe("POST /api/listen", () => {
  const post = async (fields: Record<string, string | Blob>, headers: Record<string, string> = {}) => {
    const form = new FormData();
    for (const [k, v] of Object.entries(fields)) form.set(k, v);
    const packed = new Response(form);
    const type = packed.headers.get("content-type") ?? "";
    return POST(new Request("http://localhost/api/listen", { method: "POST", body: await packed.arrayBuffer(), headers: { ...headers, "content-type": type } }));
  };
  const good = () => ({ audio: new Blob([speech(1)]), visitId: "v-1", segmentId: "s-1", hints: '["Dolo", "<script>"]' });
  const code = async (r: Response) => [r.status, (await r.json()).error.code];
  beforeEach(() => {
    vi.stubEnv("LISTENERS", "sarvam:codemix+hints,deepgram:nova-3-medical");
    vi.stubEnv("SARVAM_API_KEY", "k");
    vi.stubEnv("DEEPGRAM_API_KEY", "k");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("returns what was heard and what failed, and logs neither words nor sound", async () => {
    const log = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      if (url.includes("deepgram")) return new Response("{}", { status: 402 });
      const names = JSON.parse(String((init.body as FormData).get("keyterms"))) as string[];
      expect(names[0]).toBe("Dolo");
      expect(names).toHaveLength(50);
      expect(names.join()).not.toContain("script");
      return Response.json({ transcript: "गुप्त शब्द", words: [] });
    });
    const response = await post(good());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      visitId: "v-1", segmentId: "s-1",
      heard: [{ listener: "sarvam", text: "गुप्त शब्द", words: [] }, { listener: "deepgram", text: "", error: "Its credit has run out." }],
    });
    expect(JSON.stringify(log.mock.calls)).toBe('[["listen: deepgram: Its credit has run out."]]');
  });

  it("fails as a whole only when nobody heard", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubGlobal("fetch", async () => new Response("{}", { status: 402 }));
    expect(await code(await post(good()))).toEqual([502, "nobody-heard"]);
  });

  it("turns away anything that isn't a short piece of our own sound", async () => {
    vi.stubGlobal("fetch", hang);
    const wrongRate = speech(1);
    new DataView(wrongRate).setUint32(24, 44_100, true);
    expect(await code(await post({ ...good(), audio: new Blob(["hello there, not sound at all, honestly not a bit"]) }))).toEqual([415, "bad-audio"]);
    expect(await code(await post({ ...good(), audio: new Blob([wrongRate]) }))).toEqual([415, "bad-audio"]);
    expect(await code(await post({ ...good(), audio: new Blob([speech(21)]) }))).toEqual([413, "too-long"]);
    expect(await code(await post({ ...good(), audio: new Blob([new Uint8Array(5_000_000)]) }))).toEqual([413, "too-long"]);
    expect(await code(await post({ ...good(), visitId: "../../etc" }))).toEqual([400, "bad-request"]);
    expect(await code(await post({ ...good(), hints: "nonsense" }))).toEqual([400, "bad-request"]);
    expect(await code(await post({ ...good(), hints: JSON.stringify(Array(51).fill("Dolo")) }))).toEqual([400, "bad-request"]);
    expect(await code(await post(good(), { "sec-fetch-site": "cross-site" }))).toEqual([403, "other-site"]);
  });

  it("tells a visitor plainly when their time is used up", async () => {
    vi.stubEnv("LISTEN_MINUTES_PER_VISITOR", "0.05");
    vi.stubGlobal("fetch", async () => Response.json({ transcript: "", words: [] }));
    const from = { "x-forwarded-for": "203.0.113.9, 10.0.0.1" };
    vi.spyOn(console, "warn").mockImplementation(() => {});
    await post(good(), from);
    expect(await code(await post(good(), from))).toEqual([429, "limit-visitor"]);
  });
});
