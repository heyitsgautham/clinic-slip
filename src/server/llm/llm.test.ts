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
test("the two companies back each other up", () => {
  expect(new Set(models().map((m) => m.provider)).size).toBe(2);
  const first = models()[0].provider;
  vi.stubEnv("LLM_ROUTE", first === "gemini" ? "sarvam" : "gemini");
  expect(models()[0].provider).not.toBe(first);
});
test("other sites and endless callers are turned away", async () => {
  const from = (site: string, ip: string) => new Request("http://x/", { headers: { "sec-fetch-site": site, "x-forwarded-for": ip } });
  expect(refuse(from("cross-site", "1"))?.status).toBe(403);
  for (let i = 0; i < 800; i++) expect(refuse(from("same-origin", "2"))).toBeNull();
  expect(refuse(from("same-origin", "2"))?.status).toBe(429);
  expect(refuse(from("same-origin", "3"))).toBeNull();
});
