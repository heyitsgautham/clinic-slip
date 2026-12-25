// Prints the tables in RESULTS.md from the kept answers:
//   node --import ./bench/speech/hook.mjs bench/speech/report.ts [of <set> <listener>...|clips|noise|path|pairs|empty|trap|drops|delay|misses <listener> <group>]

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { clips, hintsFor, type Clip, type Run } from "./run";
import { facts, markName, overlap, sameName, sound, wordErrors, type NameMark, type Tally } from "./score";

const RUNS = new URL("./.cache/runs/", import.meta.url);
const all = clips();
const latin: Record<string, string> = JSON.parse(readFileSync(new URL("./latin.json", import.meta.url), "utf8"));

function load(name: string): Record<string, Run> {
  const file = new URL(name + ".json", RUNS);
  return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
}

const names = readdirSync(RUNS).map((f) => f.replace(/\.json$/, ""));
const plain = names.filter((n) => !n.includes("@"));
const viaPath = names.filter((n) => n.includes("@path"));
const GROUPS: [string, (c: Clip) => boolean][] = [
  ["Hindi, 193 read-aloud leaflets", (c) => c.group === "hindi" && c.style !== "conversation"],
  ["Hindi, 127 conversations", (c) => c.group === "hindi" && c.style === "conversation"],
  ["English", (c) => c.group === "english"],
  ["Own code-mixed, all four sound versions", (c) => c.group === "own"],
  ["Tamil orders, macOS voice", (c) => c.group === "tamil" && c.style === "mac"],
  ["Tamil orders, Sarvam's own voices", (c) => c.group === "tamil" && c.style === "sarvam"],
  ["Tamil, people reading general text", (c) => c.group === "tamilread"],
];
const NOISES: [string, (c: Clip) => boolean][] = [
  ["Own code-mixed, clean", (c) => c.group === "own" && c.style === "clean"],
  ["Own code-mixed, fan", (c) => c.group === "own" && c.style === "fan"],
  ["Own code-mixed, traffic", (c) => c.group === "own" && c.style === "traffic"],
  ["Own code-mixed, someone else talking", (c) => c.group === "own" && c.style === "talk"],
];

/** The Hindi clips label names in Devanagari. Either spelling counts. */
export function mark(name: string, heard: string): NameMark {
  const a = markName(name, heard);
  const other = latin[name];
  if (a.result === "right" || !other) return a;
  const b = markName(other, heard);
  const rank = { right: 2, changed: 1, missed: 0 };
  return rank[b.result] > rank[a.result] ? { ...b, name } : a;
}

const pc = (n: number, of: number) => (of ? `${((100 * n) / of).toFixed(1)}%` : "-");
const row = (cells: (string | number)[]) => console.log(`| ${cells.join(" | ")} |`);

function table(title: string, use: Clip[], runs: [string, Record<string, Run>][]) {
  console.log(`\n### ${title}\n`);
  row(["Listener", "Clips", "Names right", "Names changed", "Names missed", "Strength + unit", "Numbers", "Timing", "Timing made up", "No / nahi kept", "Extra no", "Word errors"]);
  row(Array(12).fill("---"));
  for (const [name, run] of runs) {
    const here = use.filter((c) => run[c.id] && !run[c.id].error);
    if (!here.length) continue;
    const got = { right: 0, changed: 0, missed: 0 };
    const sum: Record<"strengths" | "numbers" | "timing" | "noes", Tally> = {
      strengths: { said: 0, heard: 0, extra: 0 }, numbers: { said: 0, heard: 0, extra: 0 }, timing: { said: 0, heard: 0, extra: 0 }, noes: { said: 0, heard: 0, extra: 0 },
    };
    let errors = 0;
    let words = 0;
    for (const clip of here) {
      const heard = run[clip.id].text;
      for (const m of clip.medicines) got[mark(m, heard).result]++;
      const a = facts(clip.text);
      const b = facts(heard);
      const add = (key: keyof typeof sum, t: Tally) => {
        sum[key].said += t.said;
        sum[key].heard += t.heard;
        sum[key].extra += t.extra;
      };
      add("strengths", overlap(a.strengths, b.strengths));
      add("numbers", overlap(a.numbers, b.numbers));
      add("timing", overlap(a.timing, b.timing));
      add("noes", overlap(Array(a.noes).fill("no"), Array(b.noes).fill("no")));
      const w = wordErrors(clip.text, heard);
      errors += w.errors;
      words += w.words;
    }
    const n = got.right + got.changed + got.missed;
    const show = (t: Tally) => (t.said ? `${pc(t.heard, t.said)} of ${t.said}` : "-");
    row([name.replace("_", ":"), here.length, `${pc(got.right, n)} of ${n}`, got.changed, got.missed, show(sum.strengths), show(sum.numbers), show(sum.timing), sum.timing.extra, show(sum.noes), sum.noes.extra, pc(errors, words)]);
  }
}

function pairs(title: string, use: Clip[], list: string[]) {
  console.log(`\n### ${title}\n`);
  row(["First + second", "Names", "Both right", "They differ, so the app asks", "Neither heard it", "Both agree on a wrong name", "Wrong strength agreed by both", "Lost 'no' agreed by both"]);
  row(Array(8).fill("---"));
  const out: { cells: (string | number)[]; bad: number; right: number }[] = [];
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      if (list[i].split("_")[0] === list[j].split("_")[0]) continue;
      const [a, b] = [load(list[i]), load(list[j])];
      const here = use.filter((c) => a[c.id] && b[c.id] && !a[c.id].error && !b[c.id].error);
      if (here.length < use.length * 0.9) continue;
      let [right, differ, neither, wrong, strength, lostNo, total] = [0, 0, 0, 0, 0, 0, 0];
      for (const clip of here) {
        for (const m of clip.medicines) {
          total++;
          const x = mark(m, a[clip.id].text);
          const y = mark(m, b[clip.id].text);
          if (x.result === "right" && y.result === "right") right++;
          else if (x.result === "missed" && y.result === "missed") neither++;
          else if (x.result !== "right" && y.result !== "right" && sameName(sound(x.heard), sound(y.heard))) wrong++;
          else differ++;
        }
        const said = facts(clip.text);
        const fa = facts(a[clip.id].text);
        const fb = facts(b[clip.id].text);
        strength += fa.strengths.filter((s) => fb.strengths.includes(s) && !said.strengths.includes(s)).length;
        if (Math.max(fa.noes, fb.noes) < said.noes) lostNo++;
      }
      out.push({ cells: [`${list[i]} + ${list[j]}`.replaceAll("_", ":"), total, pc(right, total), pc(differ, total), pc(neither, total), `${pc(wrong, total)} (${wrong})`, strength, lostNo], bad: wrong, right });
    }
  }
  for (const r of out.sort((p, q) => q.right - p.right)) row(r.cells);
}

const [what = "clips", ...rest] = process.argv.slice(2);

/** Files as named in .cache/runs. "of tamil sarvam_codemix deepgram_nova-3_ta+hints@tamil~common" */
if (what === "of") {
  const [set, ...list] = rest;
  const within = set.startsWith("in:") ? load(set.slice(3)) : null;
  const runs = list.map((n): [string, Record<string, Run>] => [n, load(n)]);
  // Only clips that every one of them heard, so like is compared with like.
  const use = all.filter((c) => (within ? within[c.id] : c.group === set || `${c.group}/${c.style}` === set) && runs.every(([, run]) => run[c.id] && !run[c.id].error));
  table(set, use, runs);
  pairs(`Pairs, ${set}`, use, list);
}

if (what === "clips") for (const [title, test] of GROUPS) table(title, all.filter(test), plain.map((n) => [n, load(n)]));

if (what === "noise") for (const [title, test] of NOISES) table(title, all.filter(test), plain.map((n) => [n, load(n)]));

if (what === "path") {
  const own = all.filter((c) => c.group === "own");
  const talk = all.filter((c) => c.group === "hindi" && c.style === "conversation");
  table("Hindi conversations, cut as the app cuts them", talk, viaPath.map((n) => [n, load(n)]));
  table("Own code-mixed, all four sound versions, cut as the app cuts them", own, viaPath.map((n) => [n, load(n)]));
  pairs("Pairs on Hindi conversations, cut", talk, viaPath);
  pairs("Pairs on own clips, cut", own, viaPath);
}

if (what === "pairs") {
  const list = rest.length ? rest.map((r) => r.replace(":", "_")) : plain;
  pairs("Hindi", all.filter((c) => c.group === "hindi"), list);
  pairs("English", all.filter((c) => c.group === "english"), list);
  pairs("Own code-mixed, all four sound versions", all.filter((c) => c.group === "own"), list);
}

if (what === "empty") {
  row(["Listener", "Clips", "Clips with invented words", "Invented words", "What it wrote"]);
  row(Array(5).fill("---"));
  for (const name of plain) {
    const run = load(name);
    const got = all.filter((c) => c.group === "empty" && run[c.id]).map((c) => ({ c, t: run[c.id].text }));
    const bad = got.filter((g) => g.t);
    if (got.length) row([name.replace("_", ":"), got.length, bad.length, bad.reduce((n, g) => n + g.t.split(/\s+/).length, 0), bad.map((g) => `${g.c.id.slice(6)}: ${g.t.slice(0, 60)}`).join("; ") || "nothing"]);
  }
}

if (what === "trap") {
  row(["Listener", "Clips", "Names", "Right, no hints", "Right, wrong hints", "Pulled to a hinted name that was not said"]);
  row(Array(6).fill("---"));
  for (const name of names.filter((n) => n.endsWith("@trap"))) {
    const run = load(name);
    const base = load(name.replace("+hints@trap", ""));
    const here = all.filter((c) => run[c.id] && !run[c.id].error && base[c.id]);
    let [n, right, before] = [0, 0, 0];
    const pulled: string[] = [];
    for (const clip of here) {
      const hints = hintsFor(clip, true);
      for (const m of clip.medicines) {
        n++;
        const got = mark(m, run[clip.id].text);
        if (got.result === "right") right++;
        if (mark(m, base[clip.id].text).result === "right") before++;
        const to = got.result === "right" ? undefined : hints.find((h) => sameName(sound(h), sound(got.heard)));
        if (to) pulled.push(`${m} became ${to}`);
      }
    }
    row([name.replace("_", ":").replace("@trap", ""), here.length, n, pc(before, n), pc(right, n), `${pulled.length}: ${pulled.slice(0, 12).join(", ")}`]);
  }
}

if (what === "drops") {
  row(["Listener", "Clips of real speech", "Nothing at all", "Under half the words", "Stuck in a loop"]);
  row(Array(5).fill("---"));
  const count = (t: string) => t.split(/\s+/).filter(Boolean).length;
  for (const name of [...plain, ...viaPath]) {
    const run = load(name);
    const here = all.filter((c) => c.group !== "empty" && count(c.text) >= 5 && run[c.id] && !run[c.id].error);
    if (!here.length) continue;
    const heard = here.map((c) => ({ got: count(run[c.id].text), said: count(c.text), seconds: c.seconds }));
    row([name.replace("_", ":"), here.length, heard.filter((h) => !h.got).length, heard.filter((h) => h.got && h.got < h.said / 2).length, heard.filter((h) => h.got > 15 + 8 * h.seconds).length]);
  }
}

if (what === "delay") {
  row(["Listener", "Clips up to 12 s", "Half are under", "9 in 10 are under", "Slowest", "Word times given"]);
  row(Array(6).fill("---"));
  for (const name of plain) {
    const run = load(name);
    const here = all.filter((c) => c.seconds <= 12 && c.group !== "empty" && run[c.id] && !run[c.id].error);
    const ms = here.map((c) => run[c.id].ms).sort((a, b) => a - b);
    if (ms.length) row([name.replace("_", ":"), ms.length, ...[0.5, 0.9, 1].map((q) => `${(ms[Math.min(ms.length - 1, Math.floor(q * ms.length))] / 1000).toFixed(2)} s`), pc(here.filter((c) => run[c.id].words).length, here.length)]);
  }
}

if (what === "misses") {
  const run = load(rest[0].replace(":", "_"));
  for (const clip of all.filter((c) => c.group === rest[1] && run[c.id])) {
    for (const m of clip.medicines) {
      const got = mark(m, run[clip.id].text);
      if (got.result !== "right") console.log(`${clip.id} ${m} (${latin[m] ?? ""}) ${got.result}: ${got.heard || run[clip.id].text.slice(0, 120)}`);
    }
  }
}
