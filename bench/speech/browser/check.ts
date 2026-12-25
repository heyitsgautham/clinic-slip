// Drives the real hook in real browsers. Chrome hears a WAV file through its fake microphone.
//
//   set -a; . ./.env.local; set +a
//   GOOGLE_APPLICATION_CREDENTIALS=... node --import ./bench/speech/hook.mjs bench/speech/browser/check.ts [real|slow|noise|faults|safari|cuts]
//
// "real" uses the speech services. The others answer from this file and cost nothing.

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { type BrowserContext, chromium, type Page, webkit } from "@playwright/test";
import { createViteServer } from "vitest/node";
import type { Clip } from "../run";
import { markName, withDigits } from "../score";

const HERE = fileURLToPath(new URL("./", import.meta.url));
const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const CACHE = fileURLToPath(new URL("../.cache/", import.meta.url));
const OUT = join(CACHE, "browser");
mkdirSync(OUT, { recursive: true });

let failures = 0;
function check(what: string, ok: boolean, detail: unknown = "") {
  if (!ok) failures++;
  console.log(`${ok ? "ok  " : "FAIL"} ${what}${detail === "" ? "" : `  ${typeof detail === "string" ? detail : JSON.stringify(detail)}`}`);
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Everything that reached the real route, whole requests and all. */
let postedBytes = 0;

const server = await createViteServer({
  root: HERE,
  configFile: false,
  logLevel: "error",
  resolve: { alias: { "@": join(ROOT, "src") } },
  server: { port: 4517, strictPort: true, fs: { allow: [ROOT] }, hmr: false },
  optimizeDeps: { include: ["react", "react-dom/client", "react/jsx-dev-runtime", "zod"] },
  plugins: [
    {
      name: "listen-route",
      configureServer(vite) {
        vite.middlewares.use("/api/listen", (req, res) => {
          const chunks: Buffer[] = [];
          req.on("data", (c: Buffer) => chunks.push(c));
          req.on("end", async () => {
            postedBytes += chunks.reduce((n, c) => n + c.length, 0);
            const { POST } = await import("@/app/api/listen/route");
            const headers = Object.fromEntries(Object.entries(req.headers).filter((h): h is [string, string] => typeof h[1] === "string"));
            const answer = await POST(new Request("http://localhost:4517/api/listen", { method: "POST", headers, body: Buffer.concat(chunks) }));
            if (process.env.TRACE) {
              const body = Buffer.concat(chunks).toString("latin1");
              console.log("   ", /name="segmentId"\r\n\r\n(.{4})/.exec(body)?.[1], `${(body.length / 32_000).toFixed(1)} s`, answer.status, (await answer.clone().text()).replace(/"words":\[.*?\]/g, "").slice(0, 200));
            }
            res.writeHead(answer.status, { "Content-Type": "application/json" });
            res.end(await answer.text());
          });
        });
      },
    },
  ],
});
await server.listen();
const URL_ = "http://localhost:4517/";

const ff = (...args: string[]) => execFileSync("ffmpeg", ["-v", "error", "-y", ...args]);

/** Where the voice stops: the last 20 ms within 40 dB of the loudest. */
function voiceEndMs(sound: Buffer): number {
  const loud: number[] = [];
  for (let i = 0; i + 640 <= sound.length; i += 640) {
    let sum = 0;
    for (let j = i; j < i + 640; j += 2) sum += sound.readInt16LE(j) ** 2;
    loud.push(Math.sqrt(sum / 320));
  }
  const most = Math.max(...loud);
  return (loud.findLastIndex((v) => v > most / 100) + 1) * 20;
}

/** One visit made of invented orders with a gap after each, over a quiet room. Returns where each order ends. */
function visitWav(name: string, ids: string[], gapMs: number) {
  const own = (JSON.parse(readFileSync(join(CACHE, "own.json"), "utf8")).clips as Clip[]).filter((c) => ids.includes(c.id));
  const orders = ids.map((id) => own.find((c) => c.id === id)!);
  const parts: Buffer[] = [Buffer.alloc(32 * 1000)];
  let at = 1000;
  const spoken = orders.map((clip) => {
    const file = readFileSync(join(CACHE, "wav", clip.id + ".wav"));
    const sound = file.subarray(44);
    parts.push(sound, Buffer.alloc(32 * gapMs));
    const startMs = at;
    at += sound.length / 32 + gapMs;
    return { clip, startMs, endMs: startMs + voiceEndMs(sound) };
  });
  const raw = join(OUT, name + ".pcm");
  writeFileSync(raw, Buffer.concat(parts));
  const wav = join(OUT, name + ".wav");
  ff("-f", "s16le", "-ar", "16000", "-ac", "1", "-i", raw, "-f", "lavfi", "-i", "anoisesrc=color=pink:amplitude=0.003:r=16000", "-filter_complex", "amix=2:duration=first:normalize=0", "-ar", "48000", "-c:a", "pcm_s16le", wav);
  return { wav, spoken, ms: at };
}

async function chrome(wav: string, options: { deny?: boolean; userAgent?: string } = {}): Promise<BrowserContext> {
  return chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), "parcha-")), {
    channel: "chrome",
    headless: true,
    userAgent: options.userAgent,
    args: [
      "--use-fake-device-for-media-stream",
      ...(options.deny ? ["--deny-permission-prompts"] : ["--use-fake-ui-for-media-stream"]),
      `--use-file-for-fake-audio-capture=${wav}%noloop`,
      "--autoplay-policy=no-user-gesture-required",
    ],
  });
}

async function open(context: BrowserContext, query = ""): Promise<Page> {
  const page = await context.newPage();
  page.on("pageerror", (e) => check("no page errors", false, e.message));
  await page.goto(URL_ + query);
  await page.waitForFunction(() => window.probe?.api);
  return page;
}

/** What the page holds in the end: the last words given for each stretch, in order. */
const segments = (page: Page) =>
  page.evaluate(() => [...new Map(window.probe.arrivals.map((a) => [a.id, a])).values()].sort((a, b) => a.startMs - b.startMs));
const texts = async (page: Page) => (await segments(page)).map((a) => a.text);

/** Counts the seconds of sound the page posts. */
function meter(page: Page) {
  const posted = { seconds: 0, requests: 0 };
  page.on("request", (q) => {
    if (!q.url().endsWith("/api/listen")) return;
    posted.requests++;
    posted.seconds += Math.max(0, (q.postDataBuffer()?.length ?? 0) - 1_500) / 32_000;
  });
  return posted;
}

/** Answers for the speech services, with an off switch. */
async function fakeServices(page: Page) {
  const state = { mode: "ok" as "ok" | "down" | "limit", ids: [] as string[], visits: [] as string[] };
  await page.route("**/api/listen", async (route) => {
    const body = route.request().postDataBuffer()!.toString("latin1");
    const field = (n: string) => new RegExp(`name="${n}"\\r\\n\\r\\n([^\\r]*)`).exec(body)?.[1] ?? "";
    if (state.mode === "down") return route.fulfill({ status: 502, json: { error: { code: "nobody-heard", message: "The listening service didn't answer." } } });
    if (state.mode === "limit") return route.fulfill({ status: 429, json: { error: { code: "limit-day", message: "Used up for today." } } });
    state.ids.push(field("segmentId"));
    state.visits.push(field("visitId"));
    await route.fulfill({ json: { visitId: field("visitId"), segmentId: field("segmentId"), heard: [{ listener: "sarvam", text: `words ${state.ids.length}` }] } });
  });
  return state;
}

// ---------- Real services, start to finish ----------

const VISIT = ["o26-clean", "o01-clean", "o05-clean", "o08-clean", "o11-clean", "o13-clean", "o20-clean", "o07-clean", "o24-clean", "o36-clean"];

async function real() {
  const visit = visitWav("visit", VISIT, 1600);
  const hints = "Dolo,Azithral,Augmentin,Pan D,Zerodol SP,Glycomet GP,Mixtard,Calpol,Norflox TZ,Ondem,Meftal Spas,Moxikind CV,Penicillin,Telma,Ecosprin AV,Montair LC,Omez,Shelcal,Thyronorm,Amlong";
  const context = await chrome(visit.wav);
  const page = await open(context, `?hints=${encodeURIComponent(hints)}`);
  postedBytes = 0;
  await page.click("#start");
  await page.waitForFunction(() => window.probe.api!.recording);
  await sleep(visit.ms - 1400);
  const before = Date.now();
  await page.click("#finish");
  await page.waitForFunction(() => window.probe.finished !== null, null, { timeout: 40_000 });
  const drainMs = Date.now() - before;
  const seconds = postedBytes / 32_000;
  const levels = await page.evaluate(() => window.probe.levels);
  const calls = await page.evaluate(() => window.probe.arrivals);
  const arrivals = await segments(page);
  const all = arrivals.map((a) => a.text).join(" ");
  const names = visit.spoken.flatMap((s) => s.clip.medicines).map((m) => markName(m, all));
  check("every order's medicine reached the page", names.every((n) => n.result === "right"), names.filter((n) => n.result !== "right"));
  check("two listeners answered for every stretch", arrivals.every((a) => a.heard.filter((h) => !h.error).length === 2), arrivals.flatMap((a) => a.heard.filter((h) => h.error)));
  check("the meter moved", Math.max(...levels) > 0.3 && Math.min(...levels) < 0.2, [Math.min(...levels), Math.max(...levels)]);
  for (const a of arrivals) for (const h of a.heard) console.log(`       ${h.listener.padEnd(8)} ${h.error ?? h.text}`);
  // The recorder says when each last word ended. The WAV knows the truth, so the gaps between them must agree.
  const said = calls.map((c) => c.saidAt!).filter((t, i, list) => list.indexOf(t) === i);
  const worst = (zero: number) => Math.max(...visit.spoken.map((o) => Math.min(...said.map((t) => Math.abs(t - zero - o.endMs)))));
  const off = Math.min(...said.map((t) => worst(t - visit.spoken[0].endMs)));
  check("knows when each last word ended", off < 400, `at most ${Math.round(off)} ms off`);
  const delays = calls.map((c) => c.at - c.saidAt!).sort((x, y) => x - y);
  const ratio = seconds / (visit.ms / 1000);
  console.log(`     delay: middle ${delays[delays.length >> 1]} ms, worst ${delays.at(-1)} ms. Stop to last words: ${drainMs} ms. ${ratio.toFixed(2)} times the sound was sent`);
  writeFileSync(join(OUT, "real.json"), JSON.stringify({ delays, drainMs, ratio, calls }, null, 1));

  // The same visit again as an iPhone voice memo.
  const memo = join(OUT, "visit.m4a");
  ff("-i", visit.wav, memo);
  await page.evaluate(() => void (window.probe.arrivals.length = 0));
  const uploadedAt = Date.now();
  await page.setInputFiles("#file", memo);
  await page.waitForFunction(() => window.probe.uploaded !== null, null, { timeout: 120_000 });
  const again = (await texts(page)).join(" ");
  const missed = visit.spoken.flatMap((s) => s.clip.medicines).map((m) => markName(m, again)).filter((n) => n.result !== "right");
  check(`the same ${Math.round(visit.ms / 1000)} seconds uploaded as M4A`, missed.length === 0, { missed, tookMs: Date.now() - uploadedAt });

  // Replay by time, from the browser's own store.
  const replay = await page.evaluate(async () => {
    const a = window.probe.arrivals[0];
    const whole = await window.probe.soundOf(a.id);
    const part = await window.probe.soundOf(a.id, 500, 1500);
    const started = performance.now();
    const played = await window.probe.playSound(a.id, 0, 700);
    return { whole: whole!.size, part: part!.size, want: a.endMs - a.startMs, played, ms: performance.now() - started };
  });
  check("replays a stretch by time", replay.part === 44 + 32_000 && Math.abs((replay.whole - 44) / 32 - replay.want) < 2 && replay.played && replay.ms > 600, replay);
  await context.close();
}

/** The two orders that vanished in the blind test, spoken with 3 to 4 seconds between the pieces. */
async function slow() {
  for (const [name, medicine, strength] of [["t01slow", "Telma", "40"], ["s06", "Azithral", "500"]]) {
    const context = await chrome(blind(name));
    const page = await open(context);
    await page.click("#start");
    await page.waitForFunction(() => window.probe.api!.recording);
    await sleep(name === "s06" ? 20_000 : 15_500);
    await page.click("#finish");
    await page.waitForFunction(() => window.probe.finished !== null, null, { timeout: 40_000 });
    const got = await segments(page);
    for (const a of got) for (const h of a.heard) console.log(`       ${h.listener.padEnd(8)} ${h.error ?? h.text}`);
    const first = got[0]?.heard.map((h) => withDigits(h.text).join(" ")) ?? [];
    check(`a slow "${medicine} ${strength}" is one stretch with its strength in it`, first.length === 2 && first.every((t) => t.includes(strength)) && first.some((t) => markName(medicine, t).result === "right"), first);
    await context.close();
  }
}

/** One of the blind test's recordings, kept in .cache/blind. */
function blind(name: string): string {
  const wav = join(OUT, `blind-${name}.wav`);
  if (!existsSync(wav)) ff("-i", join(CACHE, "blind", name + ".wav"), "-ar", "48000", wav);
  return wav;
}

// ---------- Noise and cost, with made-up answers ----------

async function noise() {
  const marks = JSON.parse(readFileSync(join(CACHE, "blind", "marks.json"), "utf8")) as Record<string, { dur: number; last: number }>;
  for (const name of ["n02traffic", "t05nahitraffic", "n07hifan", "f01"]) {
    const context = await chrome(blind(name));
    const page = await open(context);
    const posted = meter(page);
    await fakeServices(page);
    await page.click("#start");
    await page.waitForFunction(() => window.probe.api!.recording);
    const { dur, last } = marks[name];
    // Nobody taps Finish. The words must come by themselves.
    await sleep(dur * 1000 + 3500);
    const got = await page.evaluate(() => ({ endMs: Math.max(...window.probe.arrivals.map((a) => a.endMs)), atMs: Math.max(...window.probe.arrivals.map((a) => a.atMs)) - window.probe.openedMs }));
    check(`${name}: the last line comes without Finish`, got.endMs > last * 1000 - 300 && got.atMs < last * 1000 + 2_200, `${Math.round(got.atMs - last * 1000)} ms after the last word`);
    check(`${name}: posts under 1.6 times the sound`, posted.seconds / dur < 1.6, `${(posted.seconds / dur).toFixed(2)} times ${dur} s, in ${posted.requests} requests`);
    await context.close();
  }
}

// ---------- Things going wrong, with made-up answers ----------

async function faults() {
  const visit = visitWav("faults", ["o01-clean", "o02-clean", "o03-clean", "o04-clean", "o07-clean", "o08-clean"], 1400);

  {
    const context = await chrome(visit.wav);
    const page = await open(context);
    const services = await fakeServices(page);
    await page.click("#start");
    await page.waitForFunction(() => window.probe.arrivals.length > 0, null, { timeout: 12_000 });
    const early = (await texts(page)).length;
    await context.setOffline(true);
    await sleep(9_000);
    const mid = await page.evaluate(() => ({ n: window.probe.arrivals.length, waiting: window.probe.api!.waiting, offline: window.probe.api!.offline, recording: window.probe.api!.recording }));
    check("offline: keeps recording and queues", mid.recording && mid.offline && mid.waiting >= 1 && early >= 1, { early, ...mid });
    await context.setOffline(false);
    await page.waitForFunction(() => window.probe.api!.waiting === 0 && !window.probe.api!.offline, null, { timeout: 10_000 }).catch(() => {});
    const after = await page.evaluate(() => ({ n: window.probe.arrivals.length, waiting: window.probe.api!.waiting }));
    check("back online: everything queued is sent", after.waiting === 0 && after.n >= mid.n + mid.waiting, after);

    services.mode = "down";
    await page.waitForFunction(() => window.probe.api!.failed > 0, null, { timeout: 30_000 }).catch(() => {});
    const failed = await page.evaluate(() => ({ failed: window.probe.api!.failed, trouble: window.probe.api!.trouble }));
    check("a broken server: says so and keeps the sound", failed.failed > 0 && Boolean(failed.trouble), failed);
    services.mode = "ok";
    await sleep(500);
    await page.evaluate(() => window.probe.api!.retry());
    await page.click("#finish");
    await page.waitForFunction(() => window.probe.finished !== null, null, { timeout: 30_000 });
    const retried = await page.evaluate(() => ({ failed: window.probe.api!.failed, waiting: window.probe.api!.waiting, n: window.probe.arrivals.length }));
    check("retry sends it", retried.failed === 0 && retried.waiting === 0 && retried.n > after.n, retried);
    check("no stretch was sent under two ids", new Set(services.ids).size === (await segments(page)).length);

    const gone = await page.evaluate(async () => {
      const id = window.probe.arrivals[0].id;
      const had = Boolean(await window.probe.soundOf(id));
      await window.probe.deleteSound({ visitId: "visit-1" });
      const db = await new Promise<IDBDatabase>((r) => { const q = indexedDB.open("parcha-sound"); q.onsuccess = () => r(q.result); });
      const left = await new Promise<number>((r) => { const q = db.transaction("clips").objectStore("clips").count(); q.onsuccess = () => r(q.result); });
      return { had, now: Boolean(await window.probe.soundOf(id)), played: await window.probe.playSound(id), left };
    });
    check("sign-off deletes every sound", gone.had && !gone.now && !gone.played && gone.left === 0, gone);
    await context.close();
  }

  {
    // The tab closes in the middle of a sentence.
    const context = await chrome(visit.wav);
    const first = await open(context);
    await first.route("**/api/listen", (r) => r.abort());
    await first.click("#start");
    await sleep(4_600);
    await first.close();
    const second = await context.newPage();
    const services = await fakeServices(second);
    await sleep(3_500);
    await second.goto(URL_);
    await second.waitForFunction(() => window.probe?.arrivals.length > 0, null, { timeout: 10_000 }).catch(() => {});
    const saved = await second.evaluate(() => window.probe.arrivals.map((a) => a.endMs - a.startMs));
    check("a tab closed mid-sentence: the sentence comes back on reopening", saved.length === 1 && saved[0] > 2_000, { ms: saved, sent: services.ids.length });
    await context.close();
  }

  {
    // A refresh in the middle of speaking, as in the blind test that lost 9.5 seconds.
    const context = await chrome(blind("s02"));
    const page = await open(context);
    const services = await fakeServices(page);
    await page.click("#start");
    await page.waitForFunction(() => window.probe.api!.recording);
    await sleep(9_500);
    const before = await segments(page);
    await page.reload();
    await page.waitForFunction(() => window.probe?.api?.cut, null, { timeout: 5_000 }).catch(() => {});
    const cut = await page.evaluate(() => window.probe.api!.cut);
    await page.waitForFunction(() => window.probe.api!.cut?.reading === false, null, { timeout: 5_000 }).catch(() => {});
    const after = await segments(page);
    const heardMs = Math.max(0, ...before.map((a) => a.endMs), ...after.map((a) => a.endMs));
    check("a refresh mid-sentence: loses under 1.5 seconds and says so", Boolean(cut) && after.length > 0 && heardMs > 8_000, { cut, lostMs: 9_500 - heardMs, sent: services.ids.length });
    await page.evaluate(() => window.probe.api!.clearCut());
    await page.reload();
    await page.waitForFunction(() => window.probe?.api);
    await sleep(500);
    check("the note does not come back on the next reload", await page.evaluate(() => window.probe.api!.cut === null));
    await context.close();
  }

  {
    // Two patients left without words by a closed browser. The page that opens is a third one's.
    const context = await chrome(visit.wav);
    const first = await open(context, "?visit=visit-1");
    await first.route("**/api/listen", (r) => r.abort());
    await first.click("#start");
    await sleep(8_500);
    await first.evaluate(() => window.setVisit("visit-2"));
    await sleep(6_000);
    await first.close();
    const next = await context.newPage();
    await fakeServices(next);
    await next.goto(URL_ + "?visit=visit-3");
    await next.waitForFunction(() => window.probe?.api);
    await sleep(700);
    const quiet = await next.evaluate(() => window.probe.arrivals.length);
    await next.evaluate(() => window.probe.resendSaved(["visit-3", "visit-1", "visit-2"]));
    await next.waitForFunction(() => window.probe.arrivals.length > 0 && Object.keys(window.probe.api!.unheard).length === 0, null, { timeout: 15_000 }).catch(() => {});
    // The unfinished sentence belongs to a tab that only just closed, so it follows a moment later.
    await next.waitForFunction(() => window.probe.arrivals.some((a) => a.visitId === "visit-2"), null, { timeout: 8_000 }).catch(() => {});
    const visits = await next.evaluate(() => window.probe.arrivals.map((a) => a.visitId));
    await next.waitForFunction(() => window.probe.api!.cut, null, { timeout: 8_000 }).catch(() => {});
    check("and the one being recorded is named", (await next.evaluate(() => window.probe.api!.cut?.visitId)) === "visit-2", await next.evaluate(() => window.probe.api!.cut));
    check("waiting visits get their own words back", quiet === 0 && new Set(visits).size === 2 && !visits.includes("visit-3"), visits);
    await context.close();
  }

  {
    // The next patient starts while the first one's last words are still being heard.
    const context = await chrome(visit.wav);
    const page = await open(context);
    let release = () => {};
    const held = new Promise<void>((r) => (release = r));
    const services = await fakeServices(page);
    await page.route("**/api/listen", async (route) => { await held; await route.fallback(); });
    await page.click("#start");
    await sleep(5_000);
    await page.evaluate(() => window.setVisit("visit-2"));
    await sleep(5_000);
    release();
    await page.click("#finish");
    await page.waitForFunction(() => window.probe.finished !== null);
    await sleep(500);
    const visits = await page.evaluate(() => window.probe.arrivals.map((a) => [a.visitId, a.startMs, a.endMs] as const));
    const first = visits.filter((v) => v[0] === "visit-1");
    const second = visits.filter((v) => v[0] === "visit-2");
    check("a late reply stays with the visit it was recorded in", first.length > 0 && second.length > 0 && second[0][1] < 2_500 && new Set(services.visits).size === 2, visits);
    await context.close();
  }

  for (const [what, options, want] of [
    ["permission refused", { deny: true }, /allow/i],
    ["an in-app browser", { deny: true, userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Instagram 400.0" }, /Chrome or Safari/],
  ] as const) {
    const context = await chrome(visit.wav, options);
    const page = await open(context);
    await page.click("#start");
    await page.waitForFunction(() => window.probe.api!.trouble, null, { timeout: 5_000 }).catch(() => {});
    const { trouble, recording } = await page.evaluate(() => window.probe.api!);
    check(`${what}: says so plainly`, !recording && want.test(`${trouble?.title} ${trouble?.text}`), `${trouble?.title} ${trouble?.text}`);
    await context.close();
  }

  await uploads(await chrome(visit.wav), visit.wav, "Chrome");
}

async function uploads(context: BrowserContext, wav: string, browser: string) {
  const page = await open(context);
  await fakeServices(page);
  const make = (name: string, ...args: string[]) => {
    const path = join(OUT, name);
    if (!existsSync(path)) ff("-i", wav, ...args, path);
    return path;
  };
  const long = (name: string, minutes: number) => {
    const path = join(OUT, name);
    if (!existsSync(path)) ff("-stream_loop", "-1", "-i", wav, "-t", String(minutes * 60), "-b:a", "48k", path);
    return path;
  };
  const files: [string, string][] = [
    ["MP3", make("a.mp3")], ["M4A, as iPhone voice memos", make("a.m4a")], ["Ogg Opus, as WhatsApp voice notes", make("a.ogg", "-c:a", "libopus")],
    ["WebM", make("a.webm", "-c:a", "libopus")], ["stereo 44.1 kHz WAV", make("a.wav", "-ar", "44100", "-ac", "2")], ["FLAC", make("a.flac")], ["AAC", make("a.aac")],
    ["15 minutes of MP3", long("long.mp3", 15)],
  ];
  for (const [kind, path] of files) {
    const from = await page.evaluate(() => ((window.probe.uploaded = null), (window.probe.arrivals.length = 0), performance.now()));
    await page.setInputFiles("#file", path);
    await page.waitForFunction(() => window.probe.uploaded !== null, null, { timeout: 120_000 });
    const got = await page.evaluate(() => ({ ok: window.probe.uploaded, n: window.probe.arrivals.length, trouble: window.probe.api!.trouble?.text, longest: Math.max(...window.probe.arrivals.map((a) => a.endMs - a.startMs)), ms: Math.round(performance.now()) }));
    check(`${browser}: upload ${kind}`, got.ok === true && got.n >= 6 && got.longest <= 12_001, { stretches: got.n, longestMs: got.longest, tookMs: Math.round(got.ms - from), trouble: got.trouble });
  }
  const junk = join(OUT, "junk.mp3");
  writeFileSync(junk, "this is not sound");
  for (const [kind, path, want] of [["16 minutes", long("toolong.mp3", 16.5), /17 minutes/], ["a broken file", junk, /can’t open/]] as const) {
    await page.setInputFiles("#file", path);
    await page.waitForFunction(() => window.probe.uploaded === false, null, { timeout: 60_000 });
    const text = await page.evaluate(() => window.probe.api!.trouble?.text ?? "");
    check(`${browser}: refuses ${kind}`, want.test(text), text);
  }
  await context.close();
}

// ---------- Safari's engine ----------

async function safari() {
  const visit = visitWav("faults", ["o01-clean", "o02-clean", "o03-clean", "o04-clean", "o07-clean", "o08-clean"], 1400);
  const context = await webkit.launchPersistentContext(mkdtempSync(join(tmpdir(), "parcha-")), { headless: true });
  const page = await context.newPage();
  page.on("pageerror", (e) => check("no page errors", false, e.message));
  const services = await fakeServices(page);
  await page.route("**/visit.wav", (r) => r.fulfill({ path: visit.wav, contentType: "audio/wav" }));
  // This engine has no fake microphone, so the file is played into a stream that stands in for one.
  await page.addInitScript(() => {
    const media = { getUserMedia: async () => {
      const context = new AudioContext();
      await context.resume();
      const sound = await context.decodeAudioData(await (await fetch("/visit.wav")).arrayBuffer());
      const source = context.createBufferSource();
      source.buffer = sound;
      const out = context.createMediaStreamDestination();
      source.connect(out);
      source.start();
      return out.stream;
    } };
    Object.defineProperty(navigator, "mediaDevices", { value: media, configurable: true });
  });
  await page.goto(URL_);
  await page.waitForFunction(() => window.probe?.api);
  await page.click("#start");
  await page.waitForFunction(() => window.probe.api!.recording, null, { timeout: 10_000 }).catch(() => {});
  await sleep(17_000);
  await page.click("#finish");
  await page.waitForFunction(() => window.probe.finished !== null, null, { timeout: 30_000 }).catch(() => {});
  const got = await page.evaluate(() => ({ n: window.probe.arrivals.length, trouble: window.probe.api!.trouble, spans: window.probe.arrivals.map((a) => [a.startMs, a.endMs]) }));
  check("Safari's engine: records, cuts and sends", got.n >= 2 && !got.trouble, { ...got, sent: services.ids.length });
  await page.close();
  await uploads(context, visit.wav, "Safari's engine");
}

/** How soon after a voice stops the cut is made, with answers that take no time. Costs nothing. */
async function cuts() {
  const visit = visitWav("visit", VISIT, 1600);
  const context = await chrome(visit.wav);
  const page = await open(context);
  await fakeServices(page);
  await page.click("#start");
  await page.waitForFunction(() => window.probe.api!.recording);
  await sleep(visit.ms - 1400);
  await page.click("#finish");
  await page.waitForFunction(() => window.probe.finished !== null);
  const got = await page.evaluate(() => window.probe.arrivals.map((a) => ({ id: a.id.slice(0, 4), startMs: a.startMs, endMs: a.endMs, atMs: Math.round(a.atMs - window.probe.openedMs) })));
  console.log("voices stop at", visit.spoken.map((s) => s.endMs));
  console.log(got);
  await context.close();
}

const which = process.argv[2] ?? "all";
if (which === "cuts") await cuts();
if (which === "real" || which === "all") await real();
if (which === "slow" || which === "all") await slow();
if (which === "noise" || which === "all") await noise();
if (which === "faults" || which === "all") await faults();
if (which === "safari" || which === "all") await safari();
await server.close();
console.log(failures ? `${failures} FAILED` : "all passed");
process.exit(failures ? 1 : 0);
