import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { GET, mayShare } from "./route";

const ask = (headers: Record<string, string> = {}) => GET(new Request("http://localhost/api/medicines?v=1", { headers }));

/** The full list stays out of the public repo, so a clone skips what needs it. */
const haveList = existsSync("data/medicines/national.json");

describe("the national list goes to India only", () => {
  test("who may have it", () => {
    expect(mayShare("IN", true)).toBe(true);
    expect(mayShare("US", true)).toBe(false);
    expect(mayShare("", true)).toBe(false);
    expect(mayShare(null, true), "a missing country in production").toBe(false);
    expect(mayShare(null, false), "a developer's machine").toBe(true);
    expect(mayShare("SG", false)).toBe(false);
  });
  test.runIf(haveList)("India gets the list, kept privately for a year", async () => {
    const r = await ask({ "x-vercel-ip-country": "IN" });
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("private, max-age=31536000, immutable");
    const body = (await r.json()) as { rows: string };
    expect(body.rows.split("\n").length).toBeGreaterThan(70000);
  });
  test("anywhere else gets nothing, without an error or a cache", async () => {
    const r = await ask({ "x-vercel-ip-country": "US" });
    expect([r.status, r.headers.get("cache-control"), await r.text()]).toEqual([204, "private, no-store", ""]);
  });
  test("another website can't pull it", async () => expect((await ask({ "x-vercel-ip-country": "IN", "sec-fetch-site": "cross-site" })).status).toBe(403));
  test("only this route and tests touch the file", () => {
    const users = execFileSync("grep", ["-rl", "medicines/national.json", "src", "evals", "bench", "--include=*.ts", "--include=*.tsx", "--exclude-dir=.runs"], { encoding: "utf8" }).trim().split("\n");
    expect(users.filter((f) => !f.endsWith(".test.ts"))).toEqual(["src/app/api/medicines/route.ts"]);
  });
});

describe("loadFullList", () => {
  beforeEach(() => vi.resetModules());
  afterEach(() => vi.unstubAllGlobals());
  const load = async (reply: () => Promise<Response>) => {
    const fetched = vi.fn(reply);
    vi.stubGlobal("fetch", fetched);
    const { loadFullList } = await import("@/domain/national");
    const { commonList } = await import("@/domain/medicines");
    return { fetched, loadFullList, commonList };
  };
  test.runIf(haveList)("reads the route once and gives the long list", async () => {
    const { fetched, loadFullList, commonList } = await load(() => ask({ "x-vercel-ip-country": "IN" }));
    const list = await loadFullList();
    expect(list.size).toBeGreaterThan(commonList.size * 10);
    expect(await loadFullList()).toBe(list);
    expect(fetched).toHaveBeenCalledTimes(1);
  });
  test("outside India it quietly gives the common set and doesn't ask again", async () => {
    const { fetched, loadFullList, commonList } = await load(() => ask({ "x-vercel-ip-country": "US" }));
    expect(await loadFullList()).toBe(commonList);
    await loadFullList();
    expect(fetched).toHaveBeenCalledTimes(1);
  });
  test("offline or with a broken answer it gives the common set and tries again later", async () => {
    for (const bad of [() => Promise.reject(new Error("offline")), async () => new Response("{}"), async () => new Response("no", { status: 500 })]) {
      vi.resetModules();
      const { fetched, loadFullList, commonList } = await load(bad);
      expect(await loadFullList()).toBe(commonList);
      await loadFullList();
      expect(fetched).toHaveBeenCalledTimes(2);
    }
  });
});
