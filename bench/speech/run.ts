// Runs speech services over the prepared clips, through the same adapters the app uses, and keeps every answer.
//
//   set -a; . ./.env.local; set +a
//   GOOGLE_APPLICATION_CREDENTIALS=... node --import ./bench/speech/hook.mjs bench/speech/run.ts <listener>@<set>[:limit] ...
//
// <listener> is written as in LISTENERS, for example sarvam:codemix+hints.
// <set> is hindi, english, own, empty, trap or path.
//   trap  gives each clip hints that hold lookalikes but never the right name.
//   path  cuts each clip the way the app does and sends the pieces, over the Hindi conversations, own and empty clips.
//         "path-900-600" tries other pause lengths, in milliseconds, for a short and a long stretch.
// Finished clips are skipped, so a second run only fills gaps. It stops before it passes a spending cap.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { Cutter } from "@/client/audio/cutter";
import { toWav } from "@/client/audio/wav";
import { hear, ListenError, parseEar } from "@/server/listen/listeners";
import { closeness, sound } from "./score";

export type Clip = { id: string; group: string; style: string; seconds: number; text: string; medicines: string[] };
export type Run = { id: string; text: string; ms: number; words: number; pieces?: number[]; error?: string; status?: number };

const CACHE = new URL("./.cache/", import.meta.url);
const latin: Record<string, string> = JSON.parse(readFileSync(new URL("./latin.json", import.meta.url), "utf8"));

// Highest price we could be charged, so the cap errs on the safe side. Sarvam in credits, the others in dollars.
const PER_MINUTE = { sarvam: 0.49, deepgram: 0.0117, gemini: 0.0062 } as Record<string, number>;
const CAP = { sarvam: 300, deepgram: 10, gemini: 10 } as Record<string, number>;

export function clips(): Clip[] {
  return ["eka.json", "own.json"].flatMap((f) => JSON.parse(readFileSync(new URL(f, CACHE), "utf8")).clips as Clip[]);
}

const pool: string[] = (JSON.parse(readFileSync(new URL("eka.json", CACHE), "utf8")).otherNames as string[]).filter((n) =>
  /^[A-Z][a-z]{3,}( [A-Z]{1,3})?$/.test(n),
);

/** A repeatable shuffle, so every service gets the same hints for the same clip. */
function shuffled<T>(items: T[], seed: string): T[] {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  const next = () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** 50 names. Normally the clip's own names hidden among others. For a trap, its closest lookalikes instead. */
export function hintsFor(clip: Clip, trap: boolean): string[] {
  const own = clip.medicines.map((m) => latin[m] ?? m);
  const others = pool.filter((n) => own.every((o) => closeness(sound(n), sound(o)) < 0.8));
  const lookalikes = own.flatMap((o) =>
    others
      .map((n) => ({ n, c: closeness(sound(n), sound(o)) }))
      .sort((a, b) => b.c - a.c)
      .slice(0, 3)
      .map((x) => x.n),
  );
  const first = [...new Set(trap ? lookalikes : own)].slice(0, 25);
  return shuffled([...first, ...shuffled(others.filter((n) => !first.includes(n)), clip.id).slice(0, 50 - first.length)], clip.id);
}

function pick(set: string, limit: number): Clip[] {
  const all = clips();
  if (set === "path") return all.filter((c) => c.group === "own" || c.group === "empty" || c.style === "conversation" && c.group === "hindi").slice(0, limit);
  const found =
    set === "trap"
      ? all.filter((c) => c.medicines.length && (c.group === "own" ? c.style === "clean" : c.group === "english"))
      : all.filter((c) => c.group === set);
  return (set === "trap" ? found.sort((a, b) => Number(b.group === "own") - Number(a.group === "own")) : found).slice(0, limit);
}

/** The clip as the app would send it. */
function cut(wav: Uint8Array, [pauseMs, minPauseMs]: number[]): Uint8Array<ArrayBuffer>[] {
  const view = new DataView(wav.buffer, wav.byteOffset + 44);
  const sound = Float32Array.from({ length: view.byteLength / 2 }, (_, i) => view.getInt16(i * 2, true) / 32768);
  const cutter = new Cutter(pauseMs ? { pauseMs, minPauseMs } : {});
  const cuts = [];
  for (let i = 0; i < sound.length; i += 640) cuts.push(...cutter.push(sound.subarray(i, i + 640)));
  return [...cuts, ...cutter.flush()].map((c) => new Uint8Array(toWav(c.samples)));
}

async function main() {
  mkdirSync(new URL("runs/", CACHE), { recursive: true });
  const spendFile = new URL("spend.json", CACHE);
  const spend: Record<string, number> = existsSync(spendFile) ? JSON.parse(readFileSync(spendFile, "utf8")) : {};

  await Promise.all(
    process.argv.slice(2).map(async (arg) => {
      const [spec, target] = arg.split("@");
      const [name, limit] = target.split(":");
      const [set, ...pauses] = name.split("-");
      const ear = parseEar(spec);
      const file = new URL(`runs/${spec.replaceAll(":", "_")}${set === "trap" || set === "path" ? `@${name}` : ""}.json`, CACHE);
      const done: Record<string, Run> = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
      const todo = pick(set, limit ? Number(limit) : Infinity).filter((c) => !done[c.id] || done[c.id].error);
      let stopped = "";
      const worker = async () => {
        for (let clip = todo.shift(); clip && !stopped; clip = todo.shift()) {
          const cost = (clip.seconds / 60) * PER_MINUTE[ear.listener];
          if ((spend[ear.listener] ?? 0) + cost > CAP[ear.listener]) {
            stopped = "spending cap";
            break;
          }
          spend[ear.listener] = (spend[ear.listener] ?? 0) + cost;
          const wav = new Uint8Array(readFileSync(new URL(`wav/${clip.id}.wav`, CACHE)));
          for (let attempt = 0; attempt < 4; attempt++) {
            const started = performance.now();
            try {
              const hints = hintsFor(clip, set === "trap");
              const said = [];
              const pieces: number[] = [];
              for (const piece of set === "path" ? cut(wav, pauses.map(Number)) : [wav]) {
                const from = performance.now();
                said.push(await hear(ear, { wav: piece, hints, signal: AbortSignal.timeout(set === "path" ? 10_000 : 60_000) }));
                pieces.push(Math.round(performance.now() - from));
              }
              const ms = Math.round(performance.now() - started);
              done[clip.id] = { id: clip.id, text: said.map((x) => x.text).join(" ").trim(), ms, words: said.reduce((n, x) => n + (x.words?.length ?? 0), 0), pieces };
              break;
            } catch (e) {
              const known = e instanceof ListenError ? e : new ListenError(String(e), false);
              done[clip.id] = { id: clip.id, text: "", ms: Math.round(performance.now() - started), words: 0, error: known.message, status: known.status };
              if (!known.retry) {
                if ([401, 402, 403].includes(known.status)) stopped = known.message;
                break;
              }
              await new Promise((r) => setTimeout(r, 2000 * 2 ** attempt));
            }
          }
        }
      };
      const mine = new Set(todo.map((c) => c.id));
      const save = () => {
        // Two sets for one listener can run side by side, so only this set's answers are replaced.
        const kept: Record<string, Run> = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
        for (const id of mine) if (done[id]) kept[id] = done[id];
        writeFileSync(file, JSON.stringify(kept));
        const others = existsSync(spendFile) ? JSON.parse(readFileSync(spendFile, "utf8")) : {};
        writeFileSync(spendFile, JSON.stringify({ ...others, [ear.listener]: spend[ear.listener] }));
      };
      const saving = setInterval(save, 5000);
      await Promise.all(Array.from({ length: ear.listener === "sarvam" ? 2 : 5 }, worker));
      clearInterval(saving);
      save();
      const failed = Object.values(done).filter((r) => r.error);
      console.log(arg, Object.keys(done).length, "kept,", failed.length, "failed", stopped, [...new Set(failed.map((f) => `${f.status} ${f.error}`))].join(" | "));
    }),
  );
  console.log("most it could have cost so far", spend);
}

if (process.argv[1] === new URL(import.meta.url).pathname) await main();
