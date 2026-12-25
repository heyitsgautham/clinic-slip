import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { z } from "zod";
import { askJson, LlmError, models, type Model } from "./index";
import { refuse } from "./guard";

const A: Model = { provider: "sarvam", id: "first" };
const B: Model = { provider: "sarvam", id: "second" };
const ask = { system: "s", prompt: "p", schema: z.object({ n: z.number() }), timeoutMs: 50 };
const reply = (content: string) => Response.json({ choices: [{ message: { content }, finish_reason: "stop" }], usage: { prompt_tokens: 5, completion_tokens: 2 } });

let asked: string[] = [];
/** Answers each call in turn. */
const serve = (...answers: (() => Response | Promise<Response>)[]) =>
  vi.stubGlobal("fetch", vi.fn(async (_url: string, init: RequestInit) => {
    asked.push((JSON.parse(String(init.body)) as { model: string }).model);
    return answers[asked.length - 1]();
  }));

beforeEach(() => {
  asked = [];
  vi.stubEnv("SARVAM_API_KEY", "k");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const hang = () => Promise.reject(new DOMException("too long", "TimeoutError"));

test("a good answer is checked and counted", async () => {
  serve(() => reply('```json\n{"n":1}\n```'));
  expect(await askJson(ask, [A, B])).toMatchObject({ value: { n: 1 }, model: "first", attempts: 1, usage: { input: 5, output: 2 } });
});
test("a broken answer is asked for once more, then the fallback answers", async () => {
  serve(() => reply("sorry"), () => reply('{"n":"two"}'), () => reply('{"n":3}'));
  expect(await askJson(ask, [A, B])).toMatchObject({ value: { n: 3 }, model: "second" });
  expect(asked).toEqual(["first", "first", "second"]);
});
test("a model that hangs or refuses is not asked twice", async () => {
  serve(hang, () => reply('{"n":3}'));
  await askJson(ask, [A, B]);
  expect(asked).toEqual(["first", "second"]);
  asked = [];
  serve(() => new Response("bad", { status: 400 }), () => reply('{"n":3}'));
  await askJson(ask, [A, B]);
  expect(asked).toEqual(["first", "second"]);
});
test("when everything fails, the message doesn't repeat what the service said", async () => {
  serve(() => new Response("echo: patient words", { status: 400 }), () => new Response("echo: patient words", { status: 500 }));
  const e = await askJson(ask, [A, B]).catch((x: unknown) => x);
  expect(e).toBeInstanceOf(LlmError);
  expect(String(e)).not.toContain("patient words");
});
test("a broken Google key never shows up in the error", async () => {
  vi.stubEnv("GOOGLE_SERVICE_ACCOUNT_JSON", "not json, private-key-text");
  const e = (await askJson(ask, [{ provider: "gemini", id: "g" }]).catch((x: unknown) => x)) as LlmError;
  expect(`${e.message} ${e.detail}`).not.toContain("private-key-text");
  expect(e.kind).toBe("refused");
});
test("a model whose account says no is left alone for ten minutes", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  const closed: Model = { provider: "sarvam", id: "closed" };
  serve(() => new Response("no", { status: 403 }), () => reply('{"n":1}'), () => reply('{"n":2}'), () => reply('{"n":3}'));
  await askJson(ask, [closed, B]);
  await askJson(ask, [closed, B]);
  expect(asked).toEqual(["closed", "second", "second"]);
  vi.advanceTimersByTime(10 * 60_000);
  await askJson(ask, [closed, B]);
  expect(asked.at(-1)).toBe("closed");
  vi.useRealTimers();
});
test("a closed backup is skipped, and the next one answers", async () => {
  const [one, shut, spare] = ["one", "shut", "spare"].map((id): Model => ({ provider: "sarvam", id }));
  const down = () => new Response("", { status: 400 });
  serve(down, () => new Response("", { status: 401 }), () => reply('{"n":1}'), down, () => reply('{"n":2}'));
  expect((await askJson(ask, [one, shut, spare])).model).toBe("spare");
  expect((await askJson(ask, [one, shut, spare])).model).toBe("spare");
  expect(asked).toEqual(["one", "shut", "spare", "one", "spare"]);
});
test("when every account has said no, they are still asked", async () => {
  const only: Model = { provider: "sarvam", id: "only" };
  serve(() => new Response("", { status: 403 }), () => reply('{"n":1}'));
  await askJson(ask, [only]).catch(() => null);
  expect((await askJson(ask, [only])).value).toEqual({ n: 1 });
});
test("a rate limit goes straight to the next model, and the next request starts there", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  const [full, free]: Model[] = [{ provider: "sarvam", id: "full" }, { provider: "sarvam", id: "free" }];
  serve(() => new Response("", { status: 429, headers: { "retry-after": "3" } }), () => reply('{"n":1}'), () => reply('{"n":2}'), () => reply('{"n":3}'));
  const waited = vi.spyOn(globalThis, "setTimeout");
  expect((await askJson(ask, [full, free])).attempts).toBe(2);
  expect(waited.mock.calls.filter(([, ms]) => (ms ?? 0) >= 100)).toEqual([]);
  await askJson(ask, [full, free]);
  expect(asked).toEqual(["full", "free", "free"]);
  vi.advanceTimersByTime(3000);
  await askJson(ask, [full, free]);
  expect(asked.at(-1)).toBe("full");
  vi.useRealTimers();
});
test("four full models in a row still end in an answer", async () => {
  const ids = ["w", "x", "y", "z"];
  serve(...ids.slice(0, 3).map(() => () => new Response("", { status: 429 })), () => reply('{"n":1}'));
  expect((await askJson(ask, ids.map((id): Model => ({ provider: "sarvam", id })))).model).toBe("z");
});
test("when one company hangs, the other is asked before its other models", async () => {
  vi.stubEnv("GOOGLE_SERVICE_ACCOUNT_JSON", "broken");
  const [p, q]: Model[] = [{ provider: "sarvam", id: "p" }, { provider: "sarvam", id: "q" }];
  serve(hang, () => reply('{"n":1}'));
  const answer = await askJson(ask, [p, q, { provider: "gemini", id: "g" }]);
  // Three tries: the one that hung, the other company, then the second model.
  expect([answer.model, answer.attempts]).toEqual(["q", 3]);
});
test("two models that hang are enough to give up", async () => {
  serve(hang, hang, () => reply('{"n":1}'));
  await expect(askJson(ask, ["h1", "h2", "h3"].map((id): Model => ({ provider: "sarvam", id })))).rejects.toMatchObject({ kind: "timeout" });
  expect(asked).toEqual(["h1", "h2"]);
});
test("two companies stand behind each other, with three models that are counted apart", () => {
  expect(new Set(models().map((m) => m.provider)).size).toBe(2);
  expect(new Set(models().map((m) => m.id)).size).toBe(4);
  const first = models()[0].provider;
  vi.stubEnv("LLM_ROUTE", first === "gemini" ? "sarvam" : "gemini");
  expect(models()[0].provider).not.toBe(first);
});
test("other sites and endless callers are turned away", async () => {
  const from = (site: string, ip: string) => new Request("http://x/", { headers: { "sec-fetch-site": site, "x-forwarded-for": ip } });
  expect(refuse(from("cross-site", "1"))?.status).toBe(403);
  expect(refuse(from("none", "1"))?.status).toBe(403);
  // An older browser says only where it comes from, and a script says nothing.
  const old = (origin?: string) => refuse(new Request("http://x/", { headers: { host: "x", "x-forwarded-for": "4", ...(origin ? { origin } : {}) } }));
  vi.stubEnv("VERCEL", "1");
  expect(old("https://x")).toBeNull();
  expect(old("https://y")?.status).toBe(403);
  expect(old()?.status).toBe(403);
  for (let i = 0; i < 300; i++) expect(refuse(from("same-origin", "2"))).toBeNull();
  expect(refuse(from("same-origin", "2"))?.status).toBe(429);
  expect(refuse(from("same-origin", "3"))).toBeNull();
});
