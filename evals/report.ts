// Writes evals/results.json and evals/RESULTS.md from the saved runs. Asks no model.
//   sh evals/env.sh evals/report.ts
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { cases } from "./cases";
import { segmentsOf, type Kind } from "./case";
import { MODELS, summary, type Result } from "./run";
import { rescore } from "./rescore";

const CHOSEN = "deepseek-interactive";
const FALLBACK = "gemini-3.5-flash";
const RUNS = 3;
/** The first run's held-back result before the corrections marked in the cases. */
const BEFORE = { right: 74, silent: 3 };
/** Silent mistakes found by reading the first run's pads by eye. */
const FOUND = 4;
const COMPARED = [CHOSEN, "deepseek-1214", "gemma4", "sarvam-105b", FALLBACK, "gemini-3.7-flash", "gemini-3.5-flash-lite", "gemini-3.1-flash-lite"];

const load = (name: string, tag: string): Result[] | null => {
  const file = `evals/.runs/${name}-${tag}.json`;
  return existsSync(file) ? rescore(JSON.parse(readFileSync(file, "utf8")) as Result[]) : null;
};

type Half = "tuning" | "held-back";
const half = (r: Result[], h: Half) => summary(r.filter((x) => x.split === h));
const verdict = (r: Result) => (r.error ? "no answer" : r.problems.some((p) => p.silent) ? "silent" : r.problems.length ? "seen" : "right");

const runs = Array.from({ length: RUNS }, (_, i) => load(CHOSEN, `freeze${i + 1}`)).filter((r) => r !== null);
if (!runs.length) throw new Error("Run the cases first.");
const first = runs[0];
const byId = new Map(cases.map((c) => [c.id, c]));
const each = first.map((r) => {
  const c = byId.get(r.id)!;
  return {
    id: r.id,
    kind: r.kind,
    split: r.split,
    from: c.from,
    input: segmentsOf(c).map((s) => (s.source === "photo" ? `[photo] ${s.text}` : s.text)).join("\n"),
    ...(c.medical ? { medical: c.medical } : {}),
    problems: r.problems,
    reader: r.reader,
    ms: r.ms,
    ...(r.error ? { error: "The model gave no answer." } : {}),
    runs: runs.map((run) => verdict(run.find((x) => x.id === r.id)!)),
  };
});

const models = COMPARED.flatMap((name) => {
  const r = name === CHOSEN ? first : load(name, "freeze1");
  if (!r) return [];
  const m = MODELS[name];
  return [{ name, id: m.id, provider: m.provider, location: m.location ?? null, thinking: m.thinking ?? "off by default", tuning: half(r, "tuning"), heldBack: half(r, "held-back"), all: summary(r) }];
});
const kinds = [...new Set(cases.map((c) => c.kind))].map((kind: Kind) => ({ kind, ...summary(first.filter((r) => r.kind === kind)) }));
const steady = each.filter((r) => new Set(r.runs).size === 1).length;
type PhotoRun = { id: string; problems: Result["problems"]; ms: number | null }[];
const photos: Record<string, PhotoRun[]> = existsSync("evals/.runs/photos.json") ? (JSON.parse(readFileSync("evals/.runs/photos.json", "utf8")) as Record<string, PhotoRun[]>) : {};
const spend = readFileSync("evals/.runs/spend.tsv", "utf8").trim().split("\n").map((l) => l.split("\t"));
const spent = (currency: string) => spend.filter((s) => s[4] === currency).reduce((n, s) => n + Number(s[3]), 0);

const out = {
  version: 1,
  ranAt: spend.at(-1)![0],
  chosen: { name: CHOSEN, ...MODELS[CHOSEN] },
  fallback: { name: FALLBACK, ...MODELS[FALLBACK] },
  totals: { all: summary(first), tuning: half(first, "tuning"), heldBack: half(first, "held-back") },
  repeat: { runs: runs.map((r) => ({ all: summary(r), tuning: half(r, "tuning"), heldBack: half(r, "held-back") })), sameEveryTime: steady },
  models,
  kinds,
  photos: Object.fromEntries(Object.entries(photos).map(([k, v]) => [k, v.map((run) => run.map(({ id, problems, ms }) => ({ id, problems, ms })))])),
  spend: { geminiDollars: Number(spent("USD").toFixed(2)), sarvamCredits: Number(spent("credits").toFixed(1)) },
  results: each,
};
writeFileSync("evals/results.json", JSON.stringify(out, null, 1) + "\n");

// ---------- The same numbers for people ----------
const s = (ms: number) => `${(ms / 1000).toFixed(2)} s`;
const pct = (a: number, b: number) => `${a} of ${b} (${Math.round((100 * a) / b)}%)`;
const table = (head: string[], rows: (string | number)[][]) => [`| ${head.join(" | ")} |`, `|${head.map(() => "---").join("|")}|`, ...rows.map((r) => `| ${r.join(" | ")} |`)].join("\n");
const failures = (h: Half) =>
  each
    .filter((r) => r.split === h && r.runs.some((v) => v !== "right"))
    .map((r) => {
      const seen = new Map<string, boolean>();
      for (const run of runs) for (const p of run.find((x) => x.id === r.id)!.problems) seen.set(`${p.type}: ${p.what}`, p.silent);
      return `- **${r.id}** (${r.kind}). Runs: ${r.runs.join(", ")}.${[...seen].map(([what, silent]) => `\n  - ${silent ? "Silent. " : ""}${what.replace(/\|/g, "/")}`).join("")}`;
    })
    .join("\n");
const { all, tuning, heldBack } = out.totals;
const medical = cases.filter((c) => c.medical);
/** Fact problems start with their section, such as "complaint: ...". Anything else silent is about a medicine or the print. */
const medicineSilent = runs.flat().flatMap((x) => x.problems).filter((p) => p.silent && !/^(complaint|history|allergy|finding|diagnosis|test|advice|return visit|unsure)\b/.test(p.what)).length;
const corrected = cases.filter((c) => c.corrected);

const md = `# How well the page reads a visit

${out.ranAt.slice(0, 10)}. Written by \`evals/report.ts\` from the saved runs, so don't edit it by hand.

## In short

| | Held back | Tuned on | All |
|---|---|---|---|
| Completely right | ${pct(heldBack.right, heldBack.cases)} | ${pct(tuning.right, tuning.cases)} | ${pct(all.right, all.cases)} |
| Cases with a silent mistake | ${heldBack.casesWithSilent} | ${tuning.casesWithSilent} | ${all.casesWithSilent} |
| Typical delay | ${s(heldBack.msTypical)} | ${s(tuning.msTypical)} | ${s(all.msTypical)} |
| Slowest 1 in 20 | ${s(heldBack.ms95)} | ${s(tuning.ms95)} | ${s(all.ms95)} |

The held-back column is the honest one, because nobody looked at those failures while the instructions were being written.
A silent mistake is a wrong value shown as certain, or something said that is neither on the page nor in the tray.
"Completely right" is strict: one missing complaint or one needless question fails the whole case.
These numbers are the first of three runs, not the best one.
Over all ${runs.length} runs, ${medicineSilent} silent mistakes were in a medicine line. The rest were in complaints, tests or the diagnosis.

## What was tested

- ${cases.length} invented visits as text, from the words to the finished pad. ${heldBack.cases} were held back and ${tuning.cases} were used for tuning.
- ${cases.filter((c) => c.from !== "own").length} come from the four council reports with duplicates merged. The rest were written for this test.
- The messy visits follow what arXiv 2609.18390 measured in real Indian consultations. The polite ones copy the style of AI-written dialogues.
- Every second case of each kind was held back. The first held-back run gave a lower total than the tuned half, so ${cases.filter((c) => c.id.startsWith("practice-")).length} new practice cases were written and tuned on, without opening the held-back failures. ${cases.filter((c) => c.id.startsWith("live-")).length} more come from faults seen on the running app.
- ${cases.filter((c) => c.kind === "as-heard").length} cases are written the way the two listeners write speech: Hindi in Devanagari, and numbers as words.
- After the final runs, ${corrected.length} expected answers turned out to be wrong and were corrected. The instructions and the models' answers were not touched. Before that, the first run had ${BEFORE.right} of ${heldBack.cases} held-back cases right and ${BEFORE.silent} with a silent mistake.
${corrected.map((c) => `  - ${c.id}. ${c.corrected}`).join("\n")}
- After that, every fact in the first run that no expected answer covered was read by eye. That found ${FOUND} more silent mistakes, and the cases and the scoring now count them.
- No doctor has checked the expected answers. ${medical.length} cases need one, listed at the end.
- The same author wrote the cases and the instructions, which flatters the result. Text cases also skip hearing mistakes, which the speech test covers.

## The choice

**${MODELS[CHOSEN].id}** on Sarvam's servers reads both the visit and the photos, with **${MODELS[FALLBACK].id}** on Google Cloud as the fallback.
\`LLM_ROUTE=gemini\` swaps them.

${table(
  ["Model", "Host", "Held back, right", "Held back, silent cases", "Tuned on, right", "Tuned on, silent cases", "No answer", "Typical", "Slowest 1 in 20"],
  models.map((m) => [m.id, m.provider === "gemini" ? `Google, ${m.location}` : "Sarvam", pct(m.heldBack.right, m.heldBack.cases), m.heldBack.casesWithSilent, pct(m.tuning.right, m.tuning.cases), m.tuning.casesWithSilent, m.all.failed, s(m.all.msTypical), s(m.all.ms95)]),
)}

Each model got one try per case here, with no retry on another model, so "no answer" counts against it.
The instructions were tuned mostly on the chosen model, so the others may do a little better with their own. Only the chosen model's pads were also read by eye, so the others may hide a few more silent mistakes.
gemini-3.5-flash is about as accurate and takes twice as long, which is why it is the fallback. gemini-3.7-flash is the most accurate when it answers, but it is far too slow for a live page.
Low thinking on the chosen model was tried once on the tuning half: 5 times slower (2.6 s typical), 13 of 129 with no answer, and not more accurate.

## Settings

- Two questions go out at the same time, one for medicines and one for everything else. The delay is the slower of the two, measured from a laptop in India to the model and back.
- Temperature 0, thinking off, and a fixed answer shape checked with zod. Every quote and value is then found again in the text, and dropped if it isn't there.
- Each try stops after 8 seconds plus 2 ms for each character. A quick failure is tried once more, then the fallback answers.
- The instructions and code were frozen before these runs. One small change came after: advice that only repeats a "stop this medicine" line is dropped. It has its own test and changes no score.
- Spent on all tests: about $${out.spend.geminiDollars.toFixed(2)} of Gemini and ${out.spend.sarvamCredits.toFixed(0)} Sarvam credits, worked out from token counts and list prices.

## Three runs of the same thing

${table(
  ["Run", "Held back, right", "Held back, silent cases", "All, right", "All, silent cases", "Typical"],
  out.repeat.runs.map((r, i) => [i + 1, pct(r.heldBack.right, r.heldBack.cases), r.heldBack.casesWithSilent, pct(r.all.right, r.all.cases), r.all.casesWithSilent, s(r.all.msTypical)]),
)}

${steady} of ${each.length} cases ended the same way every time.

## By kind, first run

${table(["Kind", "Cases", "Right", "With a silent mistake", "Typical", "Slowest"], [...kinds].sort((a, b) => a.right / a.cases - b.right / b.cases).map((k) => [k.kind, k.cases, k.right, k.casesWithSilent, s(k.msTypical), s(k.ms95)]))}

## Photos

Ten drawn photos: two clear strips, a cropped, a blurred and a glare-covered one, two handwritten slips, a lab report, a slip with an instruction written on it, and a picture with no text. They are drawings, so real phone photos will be harder.

${table(
  ["Model", "Runs", "Right in each run", "Silent mistakes"],
  Object.entries(photos).map(([name, r]) => [MODELS[name].id, r.length, r.map((run) => `${run.filter((x) => !x.problems.length).length} of ${run.length}`).join(", "), r.flat().flatMap((x) => x.problems).filter((p) => p.silent).length]),
)}

${Object.entries(photos)
  .flatMap(([name, r]) => r.flat().flatMap((x) => x.problems.map((p) => `- ${MODELS[name].id}, ${x.id}: ${p.silent ? "Silent. " : ""}${p.type}, ${p.what}`)))
  .filter((x, i, a) => a.indexOf(x) === i)
  .join("\n")}

## Every failure, held-back cases

A case is here if any of the three runs got it wrong.

${failures("held-back")}

## Every failure, tuned-on cases

${failures("tuning")}

## Expected answers that need someone with medical training

${medical.map((c) => `- **${c.id}**. ${c.medical}`).join("\n")}
`;
writeFileSync("evals/RESULTS.md", md);
console.log(JSON.stringify(out.totals, null, 1), "steady", steady, "spend", out.spend);
for (const m of models) console.log(m.name, "held", m.heldBack.right, "/", m.heldBack.cases, "silent", m.heldBack.casesWithSilent, "| tuned", m.tuning.right, "/", m.tuning.cases, "silent", m.tuning.casesWithSilent, "| none", m.all.failed, m.all.msTypical, m.all.ms95);
