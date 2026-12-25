// Reads the two results files as they are on disk. A missing or broken file reads as "not measured", never as a pass.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";

const problem = z.object({ type: z.string(), silent: z.boolean(), what: z.string() });
const result = z.object({
  id: z.string(),
  kind: z.string().optional(),
  split: z.string().optional(),
  title: z.string().optional(),
  input: z.string().optional(),
  problems: z.array(problem),
  ms: z.number().nullable(),
  error: z.string().optional(),
});
const results = z.union([z.array(result), z.object({ results: z.array(result) }).transform((r) => r.results)]);

export type Result = z.infer<typeof result>;

const load = (path: string): string | null => {
  try {
    // The page is drawn once, at build time, so the server never needs these files.
    return readFileSync(join(/*turbopackIgnore: true*/ process.cwd(), path), "utf8");
  } catch {
    return null;
  }
};

export function caseResults(): Result[] | null {
  const text = load("evals/results.json");
  if (!text) return null;
  try {
    const parsed = results.safeParse(JSON.parse(text));
    return parsed.success && parsed.data.length ? parsed.data : null;
  } catch {
    return null;
  }
}

const tally = z.object({ right: z.number(), cases: z.number(), silent: z.number() });
const honest = z.object({
  whenTheRunEnded: z.object({ heldBackNew: tally, outside: tally }),
  outside: z.object({
    counted: z.object({
      safety: z.object({ silent: z.number(), inputs: z.number() }),
      reviewer: z.object({ silent: z.number(), inputs: z.number() }),
    }),
  }),
});

export type Tally = z.infer<typeof tally>;

/** What was counted before anyone read a failure. This is the test. Today's counts come after we fixed what it found. */
export function firstCounts() {
  const text = load("evals/results.json");
  if (!text) return null;
  try {
    const parsed = honest.safeParse(JSON.parse(text));
    if (!parsed.success) return null;
    const { whenTheRunEnded: run, outside } = parsed.data;
    const { safety, reviewer } = outside.counted;
    return { heldBack: run.heldBackNew, testers: run.outside, outside: { silent: safety.silent + reviewer.silent, inputs: safety.inputs + reviewer.inputs } };
  } catch {
    return null;
  }
}

const loss = z.object({ kind: z.string(), canHurt: z.boolean(), tried: z.number(), silent: z.number() });
const losses = z.object({ replies: z.number(), kinds: z.array(loss) });

export type Loss = z.infer<typeof loss>;

/** What the page lets through when the reader misses one thing. Only losses that could hurt, worst first. */
export function lossResults(): { replies: number; kinds: Loss[] } | null {
  const text = load("evals/losses.json");
  if (!text) return null;
  try {
    const parsed = losses.safeParse(JSON.parse(text));
    if (!parsed.success) return null;
    const kinds = parsed.data.kinds.filter((k) => k.canHurt && k.tried > 0).sort((a, b) => b.silent / b.tried - a.silent / a.tried);
    return { replies: parsed.data.replies, kinds };
  } catch {
    return null;
  }
}

/** The choice and what still goes wrong come first. The long tables behind them open on a tap, and nothing is left out. */
export function splitReport(text: string): { first: string; rest: string } {
  const OPEN_SECTIONS = 2;
  const sections = text.replace(/^# .*\n/, "").split(/^(?=## )/m);
  return { first: sections.slice(0, OPEN_SECTIONS + 1).join(""), rest: sections.slice(OPEN_SECTIONS + 1).join("") };
}

export function speechResults() {
  const text = load("bench/speech/RESULTS.md");
  return text && splitReport(text);
}

export type Verdict = "silent" | "no-answer" | "seen" | "right";

/** Worst first. No answer at all is a failure, but nobody could mistake it for a finished page. */
export const VERDICTS: Verdict[] = ["silent", "no-answer", "seen", "right"];

export const verdictOf = (r: Result): Verdict =>
  r.error ? "no-answer" : r.problems.some((p) => p.silent) ? "silent" : r.problems.length ? "seen" : "right";

const at = (sorted: number[], q: number) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];

export function sums(list: Result[]) {
  const ms = list.flatMap((r) => (r.ms === null ? [] : [r.ms])).sort((a, b) => a - b);
  const count = (v: Verdict) => list.filter((r) => verdictOf(r) === v).length;
  return {
    total: list.length,
    right: count("right"),
    silent: count("silent"),
    seen: count("seen"),
    noAnswer: count("no-answer"),
    typicalMs: ms.length ? at(ms, 0.5) : null,
    slowMs: ms.length ? at(ms, 0.95) : null,
  };
}
