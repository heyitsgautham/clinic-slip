// Runs the cases. Examples:
//   sh evals/env.sh evals/run.ts --split=tuning --round=2
//   sh evals/env.sh evals/run.ts --id=tamil-fever --show
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import type { Proposal } from "@/domain/types";
import { extract } from "@/server/extract";
import type { Facts, Orders } from "@/server/extract/wire";
import { LlmError, type Model } from "@/server/llm";
import { blind, cases, release, release2 } from "./cases";
import { roundOf, segmentsOf, split, type Case } from "./case";
import { padFor, scorePad } from "./pad";
import { scoreProposal, type Problem } from "./score";

/** Prices per million tokens, read on 24 December 2026. Gemini in dollars, Sarvam in rupees, which are its credits. */
export const MODELS: Record<string, Model & { in: number; cached: number; out: number; perMinute: number }> = {
  "gemini-3.5-flash-lite": { provider: "gemini", id: "gemini-3.5-flash-lite", location: "asia-south1", thinking: "MINIMAL", in: 0.33, cached: 0.033, out: 2.75, perMinute: 400 },
  "gemini-3.1-flash-lite": { provider: "gemini", id: "gemini-3.1-flash-lite", location: "global", thinking: "MINIMAL", in: 0.25, cached: 0.025, out: 1.5, perMinute: 90 },
  "gemini-3.5-flash": { provider: "gemini", id: "gemini-3.5-flash", location: "asia-south1", thinking: "MINIMAL", in: 1.65, cached: 0.165, out: 9.9, perMinute: 400 },
  "gemini-3.7-flash": { provider: "gemini", id: "gemini-3.7-flash", location: "global", thinking: "LOW", in: 0.75, cached: 0.075, out: 3.75, perMinute: 400 },
  "gemini-3.8-flash": { provider: "gemini", id: "gemini-3.8-flash", location: "global", thinking: "LOW", in: 0.75, cached: 0.075, out: 3.75, perMinute: 400 },
  "deepseek-interactive": { provider: "sarvam", id: "deepseekv4.1-flash-1017-interactive", thinking: "none", in: 25, cached: 0.5, out: 105, perMinute: 60 },
  "deepseek-interactive-low": { provider: "sarvam", id: "deepseekv4.1-flash-1017-interactive", thinking: "low", in: 25, cached: 0.5, out: 105, perMinute: 44 },
  "deepseek-1214": { provider: "sarvam", id: "deepseekv4.1-flash-1214", thinking: "none", in: 14, cached: 0.25, out: 55, perMinute: 60 },
  "deepseek-1017": { provider: "sarvam", id: "deepseekv4.1-flash-1017", thinking: "none", in: 14, cached: 0.25, out: 55, perMinute: 60 },
  gemma4: { provider: "sarvam", id: "gemma4", in: 35, cached: 10, out: 90, perMinute: 60 },
  "sarvam-105b": { provider: "sarvam", id: "sarvam-105b", thinking: "none", in: 10, cached: 0.25, out: 25, perMinute: 54 },
};

export type Result = {
  id: string;
  kind: Case["kind"];
  split: "tuning" | "held-back";
  /** What is wrong on the finished pad. */
  problems: Problem[];
  /** What was wrong in the reader's answer, before code checked it. */
  reader: Problem[];
  ms: number | null;
  attempts: number;
  dropped: string[];
  error?: string;
  proposal?: Proposal;
  /** The model's own words. evals/rescore.ts turns them into a proposal again after a code change, at no cost. */
  reply?: Orders & Facts;
};

/** Each model takes about 72 requests a minute from this account, and other work shares them, so a "too many requests" waits and asks again. */
async function patiently<T>(ask: () => Promise<T>): Promise<T> {
  for (let tries = 0; ; tries++) {
    try {
      return await ask();
    } catch (e) {
      if (tries >= 12 || !(e instanceof LlmError && e.kind === "limited")) throw e;
      await new Promise((r) => setTimeout(r, 15_000 + Math.random() * 15_000));
    }
  }
}

/** The answer was paid for, so a page that can't be built is a problem of its own and never loses it. */
function scored(c: Case, p: Proposal): Problem[] {
  try {
    return scorePad(c, padFor(c, p), p);
  } catch (e) {
    return [{ type: "missed", silent: false, what: `no page: ${e}`.slice(0, 200) }];
  }
}

export async function runCase(c: Case, half: Result["split"], model: Model): Promise<{ result: Result; usage?: { input: number; cached: number; output: number } }> {
  const base = { id: c.id, kind: c.kind, split: half };
  try {
    const r = await patiently(() => extract(
      {
        segments: segmentsOf(c),
        patient: { ageYears: c.patient?.ageYears ?? null, sex: c.patient?.sex ?? null, weightKg: c.patient?.weightKg ?? null },
        previousMedicines: c.previous ?? [],
      },
      [model],
    ));
    return {
      result: {
        ...base,
        problems: scored(c, r.proposal),
        reader: scoreProposal(c, r.proposal),
        ms: r.answer?.ms ?? null,
        attempts: r.answer?.attempts ?? 0,
        dropped: r.dropped.map((d) => `${d.what}: ${d.words}`),
        proposal: r.proposal,
        reply: r.reply,
      },
      usage: r.answer?.usage,
    };
  } catch (e) {
    return { result: { ...base, problems: [{ type: "missed", silent: false, what: "no answer" }], reader: [], ms: null, attempts: 0, dropped: [], error: `${e} ${e instanceof LlmError ? e.detail : ""}`.trim().slice(0, 300) } };
  }
}

const quantile = (xs: number[], q: number) => (xs.length ? [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(q * xs.length))] : 0);

export function summary(results: Result[]) {
  const problems = results.flatMap((r) => r.problems);
  const ms = results.flatMap((r) => (r.ms === null ? [] : [r.ms]));
  return {
    cases: results.length,
    right: results.filter((r) => !r.problems.length).length,
    silent: problems.filter((p) => p.silent).length,
    casesWithSilent: results.filter((r) => r.problems.some((p) => p.silent)).length,
    problems: problems.length,
    readerRight: results.filter((r) => !r.reader.length && !r.error).length,
    readerSilent: results.flatMap((r) => r.reader).filter((p) => p.silent).length,
    failed: results.filter((r) => r.error).length,
    msTypical: quantile(ms, 0.5),
    ms95: quantile(ms, 0.95),
  };
}

export async function runAll(list: Case[], name: string): Promise<{ results: Result[]; cost: number }> {
  const model = MODELS[name];
  const halves = split(cases);
  // The first call opens the connection and fetches a token, which no doctor would wait for twice.
  await runCase(cases[0], "tuning", model);
  const results: Result[] = [];
  let cost = 0;
  const gap = (60_000 / model.perMinute) * 2;
  const running: Promise<void>[] = [];
  const started = Date.now();
  for (const [i, c] of list.entries()) {
    const wait = started + i * gap - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    running.push(
      runCase(c, halves.get(c.id) ?? "held-back", model).then(({ result, usage }) => {
        results.push(result);
        if (usage) cost += ((usage.input - usage.cached) * model.in + usage.cached * model.cached + usage.output * model.out) / 1e6;
      }),
    );
  }
  await Promise.all(running);
  const order = new Map(list.map((c, i) => [c.id, i]));
  results.sort((a, b) => order.get(a.id)! - order.get(b.id)!);
  mkdirSync("evals/.runs", { recursive: true });
  appendFileSync("evals/.runs/spend.tsv", [new Date().toISOString(), name, list.length, cost.toFixed(4), model.provider === "gemini" ? "USD" : "credits"].join("\t") + "\n");
  return { results, cost };
}

if (process.argv[1]?.endsWith("run.ts")) {
  const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, "").split("=")).map(([k, v]) => [k, v ?? "true"]));
  const halves = split(cases);
  // The testers' own sentences are never tuned on, so they run only when asked for by name.
  const list = (args.blind ? blind : args.release ? release : args.release2 ? release2 : cases).filter(
    (c) => (!args.id || args.id.split(",").includes(c.id)) && (!args.kind || c.kind === args.kind) && (!args.round || String(roundOf(c.id)) === args.round) && (!args.split || args.split === "all" || halves.get(c.id) === args.split),
  );
  for (const name of (args.model ?? "deepseek-interactive").split(",")) {
    const { results, cost } = await runAll(list, name);
    if (!args.quiet) {
      for (const r of results.filter((r) => r.problems.length || (args.reader && r.reader.length) || args.show)) {
        console.log(`${r.problems.some((p) => p.silent) ? "SILENT" : "      "} ${r.id} ${r.error ?? ""}`);
        for (const p of r.problems) console.log(`         ${p.silent ? "!" : "-"} ${p.type}: ${p.what}`);
        if (args.reader) for (const p of r.reader) console.log(`   reader ${p.silent ? "!" : "-"} ${p.type}: ${p.what}`);
        if (r.dropped.length) console.log(`         dropped ${r.dropped.join(" ; ")}`);
        if (args.show) console.log(JSON.stringify(r.proposal, null, 1));
      }
    }
    console.log(name, JSON.stringify(summary(results)), "cost", cost.toFixed(3));
    writeFileSync(`evals/.runs/${name}-${args.tag ?? args.split ?? "all"}.json`, JSON.stringify(results, null, 1));
  }
}
