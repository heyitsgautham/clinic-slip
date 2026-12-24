// Drives the real hook in real browsers. Chrome hears a WAV file through its fake microphone.
//
//   set -a; . ./.env.local; set +a
//   GOOGLE_APPLICATION_CREDENTIALS=... node --import ./bench/speech/hook.mjs bench/speech/browser/check.ts [real|faults|safari]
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
import { markName } from "../score";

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
            const { POST } = await import("@/app/api/listen/route");
            const headers = Object.fromEntries(Object.entries(req.headers).filter((h): h is [string, string] => typeof h[1] === "string"));
            const answer = await POST(new Request("http://localhost:4517/api/listen", { method: "POST", headers, body: Buffer.concat(chunks) }));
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

const texts = (page: Page) => page.evaluate(() => window.probe.arrivals.toSorted((a, b) => a.startMs - b.startMs).map((a) => a.text));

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

async function real() {
  const visit = visitWav("visit", ["o26-clean", "o01-clean", "o05-clean", "o08-clean", "o11-clean", "o13-clean", "o20-clean", "o07-clean", "o24-clean", "o36-clean"], 1600);
  const hints = "Dolo,Azithral,Augmentin,Pan D,Zerodol SP,Glycomet GP,Mixtard,Calpol,Norflox TZ,Ondem,Meftal Spas,Moxikind CV,Penicillin,Telma,Ecosprin AV,Montair LC,Omez,Shelcal,Thyronorm,Amlong";
  const context = await chrome(visit.wav);
  const page = await open(context, `?hints=${encodeURIComponent(hints)}`);
  await page.click("#start");
  await page.waitForFunction(() => window.probe.api!.recording);
  await sleep(visit.ms - 1400);
  const before = Date.now();
  await page.click("#finish");
  await page.waitForFunction(() => window.probe.finished !== null, null, { timeout: 40_000 });
  const drainMs = Date.now() - before;
  const { arrivals, openedMs, levels } = await page.evaluate(() => ({ arrivals: window.probe.arrivals, openedMs: window.probe.openedMs, levels: window.probe.levels }));
  arrivals.sort((a, b) => a.startMs - b.startMs);
  const all = arrivals.map((a) => a.text).join(" ");
  const names = visit.spoken.flatMap((s) => s.clip.medicines).map((m) => markName(m, all));
  check("every order's medicine reached the page", names.every((n) => n.result === "right"), names.filter((n) => n.result !== "right"));
  check("two listeners answered for every stretch", arrivals.every((a) => a.heard.filter((h) => !h.error).length === 2), arrivals.flatMap((a) => a.heard.filter((h) => h.error)));
  check("the meter moved", Math.max(...levels) > 0.3 && Math.min(...levels) < 0.2, [Math.min(...levels), Math.max(...levels)]);
  const { sounds, sends } = await page.evaluate(async () => ({
    sounds: await Promise.all(
      window.probe.arrivals.toSorted((x, y) => x.startMs - y.startMs).map(async (a) => Array.from(new Uint8Array(await (await window.probe.soundOf(a.id))!.arrayBuffer()).slice(44))),
    ),
    sends: performance.getEntriesByType("resource").filter((r) => r.name.endsWith("/api/listen")).map((r) => ({ from: r.startTime, to: (r as PerformanceResourceTiming).responseEnd })),
  }));
  const delays: number[] = [];
  arrivals.forEach((a, i) => {
    // Everything on the page's own clock, from the moment the voice stops in the recorded sound.
    const stop = openedMs + a.startMs + voiceEndMs(Buffer.from(sounds[i]));
    const request = sends.filter((r) => r.to <= a.atMs && r.from > stop - 100).sort((x, y) => y.to - x.to)[0];
    delays.push(Math.round(a.atMs - stop));
    console.log(`     words back ${delays[i]} ms after the last word${request ? `: sent after ${Math.round(request.from - stop)}, answered in ${Math.round(request.to - request.from)}, shown ${Math.round(a.atMs - request.to)} later` : ""}`);
    for (const h of a.heard) console.log(`       ${h.listener.padEnd(8)} ${h.error ?? h.text}`);
  });
  delays.sort((a, b) => a - b);
  console.log(`     delay: middle ${delays[Math.floor(delays.length / 2)]} ms, worst ${delays.at(-1)} ms. Stop to last words: ${drainMs} ms. ${sends.length} requests for ${arrivals.length} stretches`);
  writeFileSync(join(OUT, "real.json"), JSON.stringify({ delays, drainMs, requests: sends.length, arrivals }, null, 1));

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
    check("no stretch was sent under two ids", new Set(services.ids).size === (await page.evaluate(() => window.probe.arrivals.length)));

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
    check("a late reply stays with the visit it was recorded in", first.length > 0 && second.length > 0 && second[0][1] < 2_000 && new Set(services.visits).size === 2, visits);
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
  const visit = visitWav("faults", ["o01-clean", "o02-clean", "o03-clean", "o04-clean", "o07-clean", "o08-clean"], 1400);
  const context = await chrome(visit.wav);
  const page = await open(context);
  await fakeServices(page);
  await page.click("#start");
  await page.waitForFunction(() => window.probe.api!.recording);
  await sleep(visit.ms);
  const got = await page.evaluate(() => window.probe.arrivals.map((a) => ({ startMs: a.startMs, endMs: a.endMs, atMs: Math.round(a.atMs - window.probe.openedMs) })));
  console.log("voices stop at", visit.spoken.map((s) => s.endMs));
  console.log(got);
  await context.close();
}

const which = process.argv[2] ?? "all";
if (which === "cuts") await cuts();
if (which === "real" || which === "all") await real();
if (which === "faults" || which === "all") await faults();
if (which === "safari" || which === "all") await safari();
await server.close();
console.log(failures ? `${failures} FAILED` : "all passed");
process.exit(failures ? 1 : 0);
