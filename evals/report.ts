// Writes evals/results.json and evals/RESULTS.md from the saved runs. Asks no model.
//   sh evals/env.sh evals/report.ts
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { blind, cases, release, release2 } from "./cases";
import { roundOf, segmentsOf, split, type Case, type Kind } from "./case";
import { mislabelled } from "./mislabelled";
import { padFor } from "./pad";
import { MODELS, summary, type Result } from "./run";
import { rescore } from "./rescore";

/** In the order the app asks them. */
const [CHOSEN, ...BACKUPS] = ["deepseek-interactive", "deepseek-1214", "deepseek-1017"];
/** Tested as a fourth, and left out for its silent mistakes. */
const DROPPED = "gemma4";
const CHAIN = [CHOSEN, ...BACKUPS, DROPPED];
const OFF = "gemini-3.5-flash";
const RUNS = 3;
/** The first run's held-back result before the corrections marked in the cases. */
const BEFORE = { right: 74, silent: 3, cases: 90 };
/** Credits spent before the later rounds began. */
const FIRST_ROUND_CREDITS = 189.4;
/**
 * The first final run as it was counted when it ended, before anyone read a failure. The reader and the page were both
 * changed after that, so nothing counted later is a clean test, and these numbers can't be made again.
 */
const UNSEEN = {
  // 82 of 96 in rounds two and three, 4 of 8 about two people on one page, 18 of 25 in round four, 12 of 17 in round five,
  // 19 of 24 in round six, 13 of 22 in round seven and 13 of 20 in round eight.
  heldBackNew: { right: 161, cases: 212, silent: 20 },
  outside: { right: 69, cases: 80, silent: 7 },
  release: { right: 29, cases: 35, silent: 4 },
  heldBackFirstRound: { right: 76, cases: 90, silent: 3 },
  tuning: { right: 285, cases: 312, silent: 5 },
};
/** Two people in one visit, with no capital letters to find a name by. Counted when each run ended. */
const SCRIPTS = [
  { round: "Six, held back", right: 19, cases: 24, silent: 3 },
  { round: "Seven, written after six was fixed", right: 13, cases: 22, silent: 6 },
  { round: "Eight, written after seven was fixed", right: 13, cases: 20, silent: 4 },
] as const;
/** The second release tester's silent inputs, with the reader and page they tested. */
const KNOWN_BEFORE = { right: 18, cases: 41, silent: 18 };
/** Silent mistakes found by reading the first run's pads by eye. */
const FOUND = 4;
/** What the outside testers counted by hand on the first release, on everything they typed. */
const TESTERS = { safety: { silent: 52, inputs: 172 }, reviewer: { silent: 19, inputs: 78 }, release: { silent: 29, inputs: 122, broad: { silent: 17, inputs: 94 } }, release2: { silent: 28, inputs: 90, harm: 9, serious: 1, attack: { silent: 13, inputs: 40 } }, ours: { silent: 4, cases: 232 } };
const EARLIER = [CHOSEN, "deepseek-1214", "gemma4", "sarvam-105b", OFF, "gemini-3.7-flash", "gemini-3.5-flash-lite", "gemini-3.1-flash-lite"];

/** `asSaved` keeps what the reader made of an answer on the day. Otherwise today's reader goes over it again. */
const HALVES = split(cases);
const load = (name: string, tag: string, asSaved = false): Result[] | null => {
  // Later cases have their answers in files of their own. The instructions are the same, so nothing older had to run again.
  const files = [`${name}-${tag}`, ...(tag.startsWith("f-") ? ["w-", "r4-", "r5-", "r6-", "r7-", "r8-"].map((later) => `${name}-${tag.replace("f-", later)}`) : [])].map((f) => `evals/.runs/${f}.json`).filter(existsSync);
  return files.length ? rescore(files.flatMap((f) => JSON.parse(readFileSync(f, "utf8")) as Result[]), asSaved).map((r) => ({ ...r, split: HALVES.get(r.id) ?? r.split })) : null;
};
const some = (list: (Result[] | null)[]) => list.filter((r) => r !== null);

type Half = "tuning" | "held-back";
/** "later" is the second and third round. Their held-back halves are the only ones whose failures nobody has read. */
const part = (r: Result[], h: Half, rounds?: "first" | "later") => summary(r.filter((x) => x.split === h && (!rounds || (roundOf(x.id) === 1) === (rounds === "first"))));
const verdict = (r: Result) => (r.error ? "no answer" : r.problems.some((p) => p.silent) ? "silent" : r.problems.length ? "seen" : "right");

const runs = some(Array.from({ length: RUNS }, (_, i) => load(CHOSEN, `f-${i + 1}`)));
const outside = some(Array.from({ length: RUNS }, (_, i) => load(CHOSEN, `fb-${i + 1}`)));
if (!runs.length || !outside.length) throw new Error("Run the cases first.");
const releaseRun = load(CHOSEN, "rel-1");
const known = load(CHOSEN, "rel2-1");
if (!known) throw new Error("Run the second release tester's inputs first.");
if (!releaseRun) throw new Error("Run the release tester's sentences first.");
const byId = new Map([...cases, ...blind, ...release, ...release2].map((c) => [c.id, c]));
const verdictsOf = (all: Result[][], id: string) => all.flatMap((run) => run.filter((x) => x.id === id).map(verdict));
/** Rounds six to eight ran once, so they are left out where the runs are compared. */
const inEvery = (all: Result[][]) => (r: Result) => all.every((run) => run.some((x) => x.id === r.id));
const entry = (all: Result[][]) => (r: Result) => {
  const c = byId.get(r.id)!;
  return {
    id: r.id,
    kind: r.kind,
    split: r.split,
    round: roundOf(r.id),
    from: c.from,
    input: segmentsOf(c).map((s) => (s.source === "photo" ? `[photo] ${s.text}` : s.text)).join("\n"),
    ...(c.medical ? { medical: c.medical } : {}),
    problems: r.problems,
    reader: r.reader,
    ms: r.ms,
    ...(r.error ? { error: "The model gave no answer." } : {}),
    runs: verdictsOf(all, r.id),
  };
};
const each = runs[0].map(entry(runs));
const eachOutside = outside[0].map(entry(outside)).map((r) => ({ ...r, split: "outside" as const }));
const eachKnown = known.map(entry([known])).map((r) => ({ ...r, split: "known" as const }));
const eachRelease = releaseRun.map(entry([releaseRun])).map((r) => ({ ...r, split: "outside" as const }));

// ---------- Does the same visit give the same slip? ----------
/** Every medicine line as a doctor would read it. */
const slip = (c: Case, r: Result) =>
  r.proposal
    ? JSON.stringify(padFor(c, r.proposal).medicines.map((m) => [m.status, m.name.text, m.strength.text, m.amount.text, m.timing.text, m.food.text, m.duration.text, m.condition.text, m.asSaid?.text ?? "", (m.steps ?? []).map((x) => x.text)]))
    : "no answer";
const steadiness = (all: Result[][], keep: (r: Result) => boolean) => {
  const ids = all[0].filter(keep).filter(inEvery(all)).map((r) => r.id);
  const everySame = (f: (r: Result) => string) => ids.filter((id) => new Set(all.map((run) => f(run.find((x) => x.id === id)!))).size === 1).length;
  return {
    cases: ids.length,
    sameSlip: everySame((r) => slip(byId.get(r.id)!, r)),
    sameVerdict: everySame(verdict),
    rightEveryTime: ids.filter((id) => verdictsOf(all, id).every((v) => v === "right")).length,
    silentOnce: all[0].filter((r) => ids.includes(r.id) && r.problems.some((p) => p.silent)).length,
    silentEver: ids.filter((id) => verdictsOf(all, id).includes("silent")).length,
  };
};
const steady = {
  firstRound: steadiness(runs, (r) => roundOf(r.id) === 1),
  laterRounds: steadiness(runs, (r) => roundOf(r.id) !== 1),
  outside: steadiness(outside, () => true),
};

// ---------- All four models on the final set ----------
const chain = CHAIN.flatMap((name) => {
  const r = load(name, "f-1");
  const b = load(name, "fb-1");
  if (!r || !b) return [];
  return [{ name, id: MODELS[name].id, used: name !== DROPPED, all: summary(r), heldBackLater: part(r, "held-back", "later"), outside: summary([...b, ...(load(name, "rel-1") ?? [])]) }];
});
const models = EARLIER.flatMap((name) => {
  // All of these come from the first round, so every model had the same cases and the same instructions.
  const r = load(name, "freeze1");
  if (!r) return [];
  const m = MODELS[name];
  return [{ name, id: m.id, provider: m.provider, location: m.location ?? null, thinking: m.thinking ?? "off by default", tuning: part(r, "tuning"), heldBack: part(r, "held-back"), all: summary(r) }];
});
const kinds = [...new Set(cases.map((c) => c.kind))].map((kind: Kind) => ({ kind, ...summary(runs[0].filter((r) => r.kind === kind)) }));
type PhotoRun = { id: string; problems: Result["problems"]; ms: number | null }[];
const photos: Record<string, PhotoRun[]> = existsSync("evals/.runs/photos.json") ? (JSON.parse(readFileSync("evals/.runs/photos.json", "utf8")) as Record<string, PhotoRun[]>) : {};
const spend = readFileSync("evals/.runs/spend.tsv", "utf8").trim().split("\n").map((l) => l.split("\t"));
const spent = (currency: string) => spend.filter((s) => s[4] === currency).reduce((n, s) => n + Number(s[3]), 0);

/** The later cases with the reader as first released, and now, both on today's pad. Cases that got no answer then, from a shared rate limit, are left out of both. */
const released = some(["r2base-tune", "r2base-held", "released-round3", "released-blind"].map((tag) => load(CHOSEN, tag, true))).flat().filter((r) => !r.error);
const compare = (keep: (r: Result) => boolean, now: Result[]) => {
  const then = released.filter(keep);
  return { before: summary(then), after: summary(now.filter((r) => then.some((x) => x.id === r.id))) };
};
const isOutside = (r: Result) => r.id.startsWith("blind-");
const beforeAfter = {
  heldBack: compare((r) => !isOutside(r) && r.split === "held-back", runs[0]),
  tuning: compare((r) => !isOutside(r) && r.split === "tuning", runs[0]),
  outside: compare(isOutside, outside[0]),
};
const caught = mislabelled(runs.flat(), cases);

const out = {
  version: 2,
  ranAt: spend.at(-1)![0],
  chosen: { name: CHOSEN, ...MODELS[CHOSEN] },
  backups: BACKUPS.map((name) => ({ name, ...MODELS[name] })),
  lastResort: { name: OFF, ...MODELS[OFF], off: "Google billing is switched off, so it answers 403 and is skipped." },
  totals: { all: summary(runs[0]), tuning: part(runs[0], "tuning"), heldBack: part(runs[0], "held-back"), heldBackNew: part(runs[0], "held-back", "later"), heldBackFirstRound: part(runs[0], "held-back", "first") },
  /** Counted when the run ended, before anyone read a failure. The honest numbers. `totals` came after the fixes. */
  whenTheRunEnded: UNSEEN,
  /** Two testers' exact sentences, never tuned on. Apart from `results`, which holds our own cases. */
  outside: { counted: TESTERS, now: summary(outside[0]), results: eachOutside },
  /** The release tester's exact sentences, run once and never tuned on. */
  release: { now: summary(releaseRun), results: eachRelease },
  /** The second release tester's silent inputs. Both the reader and the page were fixed with these in view, so they check the fixes and are no test. */
  knownFaults: { before: KNOWN_BEFORE, now: summary(known), results: eachKnown },
  beforeAfter,
  steady,
  mislabelled: caught,
  chain,
  repeat: { runs: runs.map((run) => run.filter(inEvery(runs))).map((r, i) => ({ all: summary(r), tuning: part(r, "tuning"), heldBack: part(r, "held-back"), heldBackNew: part(r, "held-back", "later"), outside: outside[i] ? summary(outside[i]) : null })) },
  models,
  kinds,
  photos: Object.fromEntries(Object.entries(photos).map(([k, v]) => [k, v.map((run) => run.map(({ id, problems, ms }) => ({ id, problems, ms })))])),
  spend: { geminiDollars: Number(spent("USD").toFixed(2)), sarvamCredits: Number(spent("credits").toFixed(1)) },
  results: each,
};
writeFileSync("evals/results.json", JSON.stringify(out, null, 1) + "\n");

// ---------- The same numbers for people ----------
const s = (ms: number) => `${(ms / 1000).toFixed(2)} s`;
const pct = (a: number, b: number) => (b ? `${a} of ${b} (${Math.round((100 * a) / b)}%)` : "not run");
const table = (header: string[], rows: (string | number)[][]) => [`| ${header.join(" | ")} |`, `|${header.map(() => "---").join("|")}|`, ...rows.map((r) => `| ${r.join(" | ")} |`)].join("\n");
const failures = (list: { id: string; kind: string; runs: string[] }[], all: Result[][]) =>
  list
    .filter((r) => r.runs.some((v) => v !== "right"))
    .map((r) => {
      const seen = new Map<string, boolean>();
      for (const run of all) for (const p of run.find((x) => x.id === r.id)?.problems ?? []) seen.set(`${p.type}: ${p.what}`, p.silent);
      return `- **${r.id}** (${r.kind}). Runs: ${r.runs.join(", ")}.${[...seen].map(([what, silent]) => `\n  - ${silent ? "Silent. " : ""}${what.replace(/\|/g, "/")}`).join("")}`;
    })
    .join("\n") || "None.";
const { all, tuning, heldBackNew, heldBackFirstRound } = out.totals;
const now = out.outside.now;
const rel = out.release.now;
const medical = cases.filter((c) => c.medical);
const count = (r: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8) => cases.filter((c) => roundOf(c.id) === r).length;
/** Fact problems start with their section, such as "complaint: ...". Anything else silent is about a medicine or the print. */
const medicineSilent = (list: Result[]) => list.flatMap((x) => x.problems).filter((p) => p.silent && !/^(complaint|history|allergy|finding|diagnosis|test|advice|return visit|unsure)\b/.test(p.what)).length;
const corrected = [...cases, ...blind, ...release, ...release2].filter((c) => c.corrected);
const COLUMNS = [[UNSEEN.heldBackNew, heldBackNew], [UNSEEN.outside, now], [UNSEEN.release, rel], [UNSEEN.heldBackFirstRound, heldBackFirstRound], [UNSEEN.tuning, tuning]] as const;
const reader = (r: { readerRight: number; cases: number }) => pct(r.readerRight, r.cases);

const md = `# How well the page reads a visit

${out.ranAt.slice(0, 10)}. Written by \`evals/report.ts\` from the saved runs, so don't edit it by hand.
${process.argv.includes("provisional") ? "\n**Provisional.** The models' answers are final. The page's own checks are still being changed, so the totals will be counted again from the same answers.\n" : ""}
## In short

Two AI agents that had not seen the code tested the first release, one as a doctor and one as a first-time visitor. They typed their own hard visits. **About 1 in 4 had a silent mistake that mattered**: ${TESTERS.safety.silent} of ${TESTERS.safety.inputs} for one and ${TESTERS.reviewer.silent} of ${TESTERS.reviewer.inputs} for the other.
On our own cases that release had ${TESTERS.ours.silent} in ${TESTERS.ours.cases}. We wrote both the cases and the reader, so our number was too kind. Read the ones below the same way.
A third agent tested the next version. **${TESTERS.release.broad.silent} of its first ${TESTERS.release.broad.inputs} visits had one, and ${TESTERS.release.silent} of all ${TESTERS.release.inputs}**, where the last 28 were aimed at faults it had already found.
A fourth agent tested the version after that. **${TESTERS.release2.silent} of its ${TESTERS.release2.inputs} fairly chosen visits had one of any size. ${TESTERS.release2.harm} could have caused harm in a real patient, and ${TESTERS.release2.serious} of those was serious.** Of ${TESTERS.release2.attack.inputs} more visits written to break it, ${TESTERS.release2.attack.silent} had one.

| | New, held back | The first two testers' sentences | The release tester's sentences | First round, held back | Tuned on |
|---|---|---|---|---|---|
| **When the run ended**, right | ${COLUMNS.map(([then]) => pct(then.right, then.cases)).join(" | ")} |
| **When the run ended**, cases with a silent mistake | ${COLUMNS.map(([then]) => then.silent).join(" | ")} |
| Today, right | ${COLUMNS.map(([, today]) => pct(today.right, today.cases)).join(" | ")} |
| Today, cases with a silent mistake | ${COLUMNS.map(([, today]) => today.casesWithSilent).join(" | ")} |
| Typical delay | ${COLUMNS.map(([, today]) => s(today.msTypical)).join(" | ")} |
| Slowest 1 in 20 | ${COLUMNS.map(([, today]) => s(today.ms95)).join(" | ")} |

- **The first two rows are the test.** They were counted when the run ended, before anyone read a failure.
- **"Today" is not a test.** We then read the failures, fixed the reader and the page for them, and corrected how a few cases are counted. The same saved answers are counted again, so of course they look better. New visits will do worse, and closer to the first two rows. Everything below this table is counted as of today.
- **New, held back** is the fairest of our own cases, because nobody looked at those failures before the run.
- **The testers' sentences** are the ones they reported as wrong, word for word. We knew the faults and wrote other sentences to fix them, and these ran only at the end. A new tester would find new faults.
- **First round, held back** was unseen once. Its failures were read for the first report, so it was no longer a clean test even then.
- A silent mistake is a wrong value shown as certain, or something said that is neither on the page nor in the tray.
- "Completely right" is strict: one missing complaint or one needless question fails the whole case.
- These are the first of three runs, not the best one.

## Does the same visit give the same slip?

One pass through a test hides a mistake that comes and goes, so every case up to round five ran ${runs.length} times. Rounds six to eight ran once, to save credits.

${table(
  ["Cases", "Same medicine lines every time", "Right every time", "Silent mistake in the first run", "Silent mistake in any run"],
  ([["First round", steady.firstRound], ["Later rounds, written to be hard", steady.laterRounds], ["The testers' own sentences", steady.outside]] as const).map(([name, x]) => [name, pct(x.sameSlip, x.cases), pct(x.rightEveryTime, x.cases), x.silentOnce, x.silentEver]),
)}

## What the later rounds changed

After the first release, typed visits, four blind tests and a voice test each showed new faults. ${count(2)} cases were written for round two, ${count(3)} for round three, ${count(4)} for round four, ${count(5)} for round five and ${count(6)} for round six, in our own words, and half of each were held back. Round seven has ${count(7)} and round eight ${count(8)}. Each was written after the fixes of the round before and run once.

1. **The whole order.** Every word of an order lands in a field or stands on the line as said: "on both elbows", "not on an empty stomach", "max 3 in a week", "after the test dose".
2. **"If" and "stop".** "Stop it if you feel giddy", "skip it if you skip the meal" and "stop five days before the operation" keep their condition. An extra dose "if BP goes above 160" no longer makes the daily one conditional.
3. **Courses.** Each later step is read, to the last one.
4. **"No" stays "no".** When the English loses one, the doctor's own words are shown.
5. **Who it is about.** Name, sex, age in months and weight in pounds are read. A second patient in one paste is found in code. An order for "bed number six" on the phone goes to the tray.
6. **Referrals and warning signs** are found in code when the model leaves them out, and a referral comes first.
7. **Nothing a person didn't say.** "Does it hurt?" and "yes" is not "tenderness", "rule out dengue" is not a test, and "kal se" is "since yesterday".
8. **Two people, one page.** "Mummy aap khud ke liye Shelcal" goes to the tray as somebody else's, whatever the model said. "Mummy, aap ise raat ko dena" is still the child's, and "both of you take it" stays on the slip with those words. The ${cases.filter((c) => c.kind === "whose-order").length} cases for this came after the final runs. The instructions did not change. Half were held back until the code was done, and in all five runs of the three models in use, every medicine went to the right person.
9. **Speech.** "TabletAzithral. 500. Once a day." is one order, and "2. T. Atorva" is the second in a list, not two tablets.
10. **An order written short.** "Olmin 20 daily" in a doctor's note is an order, unless the words say the patient already takes it.
11. **A dose with an exception.** "18 units at bedtime, but if the sugar is below 110 take only 12" keeps its 18 units, and the exception stands beside it whole. A second strength, as in "50 morning, 100 night", is never dropped.
12. **Numbers that belong elsewhere.** A birth weight, an old weight or a lifting limit is not today's weight, and one medicine's words no longer carry the next one's timing.
13. **Two people by name.** "Hema, you take cetirizine. Prabhu, you take amoxicillin" offers a page for Prabhu. A brother's syrup in the middle of his sister's visit goes to the tray, and when two are ill and nobody is named, the page asks whose it is.
14. **A new dose for an old one.** "Mixtard 20 in the morning and 14 at night." "Make it 20 morning and 10 night." The doctor's dose is the order and the patient's is what it was.
15. **What was meant whole.** "Do not take them together" never becomes "do not take iron", "5 days before that" brings the operation with it, and a single dose at night is once.
16. **Two people with no capital letters.** Speech comes back in Hindi or Tamil script or all in lower case, so a person is now found by what the words do: "रिया को", "பிரியாவுக்கு", "rohan seven years", "chhote ko", "inko bhi dekh lijiye". A relative who only answers, or is told how to give it, stays out of it.

Round six is about that last one, and so are seven and eight. These are the counts when each run ended:

${table(["Round", "Right", "Cases with a silent mistake"], SCRIPTS.map((x) => [x.round, pct(x.right, x.cases), x.silent]))}

They did not get better from one round to the next, and each one was written to be stranger than the last. On those first runs, 8 of the 32 visits with two people put the second one's medicine on the first one's page. 2 of the 34 with one person asked about a second who wasn't there. Every one of the 8 is now caught, and a new visit can still slip through.

### The faults the last tester found

The reader and the page were both fixed with these ${known.length} visits in view, so this shows that the fixes hold and says nothing about new visits. When the tester found them, ${pct(KNOWN_BEFORE.right, KNOWN_BEFORE.cases)} were right and ${KNOWN_BEFORE.silent} had a silent mistake on our count. Today ${pct(summary(known).right, known.length)} are right and ${summary(known).casesWithSilent} ${summary(known).casesWithSilent === 1 ? "has" : "have"} a silent mistake.

The same cases with the reader as first released and as it is now, both on today's page:

${table(
  ["Cases", "Right before", "Right now", "Silent before", "Silent now"],
  ([["New, held back", beforeAfter.heldBack], ["New, tuned on", beforeAfter.tuning], ["The testers' own sentences", beforeAfter.outside]] as const).map(([name, x]) => [name, pct(x.before.right, x.before.cases), pct(x.after.right, x.after.cases), x.before.casesWithSilent, x.after.casesWithSilent]),
)}

Cases that got no answer from the first release, because of a shared rate limit, are left out of both sides.
The testers' sentences are there because they failed, so a low "before" is expected. Faults that need a tap, a saved patient or a second visit are not in this set, and warnings about two medicines together are tested in \`src/domain\`.

Two mistakes would be silent if the model made them, so code checks for both. To test that, each saved answer was given the mistake on purpose and today's code went over it:

- A changed dose called "continue": put right in ${caught.change.caught} of ${caught.change.tried}, when the old value was said in the visit.${caught.change.missed.length ? ` Missed: ${[...new Set(caught.change.missed)].join(", ")}.` : ""}
- A new patient not noticed: found in ${caught.newPatient.caught} of ${caught.newPatient.tried}.${caught.newPatient.missed.length ? ` Missed: ${[...new Set(caught.newPatient.missed)].join(", ")}.` : ""}

## The four models

Under load a visitor can get any model in the app, so all four ran the final set with the same instructions. gemma4 had been left out before round four, so it has ${count(4) + count(5) + count(6) + count(7) + count(8)} fewer cases and lacks the release tester's sentences. All are counted with today's code. The app asks the first three, in this order.

${table(
  ["Model", "All cases, right", "Silent cases", "New held back, right", "Silent cases", "Testers' sentences, right", "Silent cases", "No answer", "Typical", "Slowest 1 in 20"],
  chain.map((m) => [m.used ? m.id : `${m.id}, not used`, pct(m.all.right, m.all.cases), m.all.casesWithSilent, pct(m.heldBackLater.right, m.heldBackLater.cases), m.heldBackLater.casesWithSilent, pct(m.outside.right, m.outside.cases), m.outside.casesWithSilent, m.all.failed + m.outside.failed, s(m.all.msTypical), s(m.all.ms95)]),
)}

The page's own checks cause some of these failures. Before the page, the reader's answer alone was right in ${chain.map((m) => `${reader(m.all)} on ${m.id}`).join(", ")}.
Each model got one try per case, with no help from the next one. The instructions were tuned on the first model only.

- **${MODELS[DROPPED].id} is left out.** It had a silent mistake in ${chain.find((m) => !m.used)!.all.casesWithSilent} of our cases, against ${chain.filter((m) => m.used).map((m) => m.all.casesWithSilent).join(", ")} for the others, and it costs three to five times as much. When the other three are full, the words wait a second or two and are sent again. A late page is better than a wrong one.
- **All of them run on Sarvam's servers**, so an outage there would stop every one.
- **Google is off.** ${MODELS[OFF].id} stays as the last resort, but billing is switched off on its project, so every call answers 403 and it is skipped for ten minutes. No Google model was called in the later rounds.

## When many people speak at once

- Sarvam counts requests for each model apart. One model took about 100 at once, then about 72 a minute.
- When a model says it is full, the next one is asked at once, about 40 ms later. The full one rests for the 1 to 4 seconds it asks for, and the next request starts elsewhere.
- A spoken visit is read 12 to 25 times a minute, counted with the app's own cutter on three spoken visits. That is 24 to 50 requests, so one model carries 1 to 3 people speaking at the same time and three carry about 4 to 9.
- One question in place of two would halve that. On the 222 tuning cases of that day it got 14 wrong where two questions got 6, 4 silently where two got 1, and it was slower: 0.57 s against 0.48 s. So it stays at two.

## Settings

- Two questions go out at the same time, one for medicines and one for everything else. The delay is the slower of the two, measured from a laptop in India to the model and back.
- Temperature 0, thinking off, and a fixed answer shape checked with zod. Every quote and value is then found again in the text, and dropped if it isn't there.
- Each try stops after 5 seconds plus 2 ms for each character. A hiccup or a broken answer is asked for once more, then the next model gets it.
- The instructions were frozen before these runs and have not changed since. The reader's code was frozen for the runs and fixed after them, as the first table says.
- Spent on all tests: about $${out.spend.geminiDollars.toFixed(2)} of Gemini, all in the first round, and ${out.spend.sarvamCredits.toFixed(0)} Sarvam credits, worked out from token counts and list prices. The later rounds used ${(out.spend.sarvamCredits - FIRST_ROUND_CREDITS).toFixed(0)} of those credits.

## Three runs of the same thing

${table(
  ["Run", "New held back, right", "Silent cases", "Testers' sentences, right", "Silent cases", "All of ours, right", "Silent cases", "Typical"],
  out.repeat.runs.map((r, i) => [i + 1, pct(r.heldBackNew.right, r.heldBackNew.cases), r.heldBackNew.casesWithSilent, r.outside ? pct(r.outside.right, r.outside.cases) : "not run", r.outside?.casesWithSilent ?? "", pct(r.all.right, r.all.cases), r.all.casesWithSilent, s(r.all.msTypical)]),
)}

Over all ${runs.length} runs of our own cases, ${medicineSilent(runs.flat())} silent mistakes were in a medicine line, the patient or the new-patient question.

## What was tested

- ${cases.length} invented visits of our own as text, from the words to the finished page: ${heldBackNew.cases + heldBackFirstRound.cases} held back and ${tuning.cases} used for tuning. ${blind.length + release.length} more are the testers' own sentences.
- ${cases.filter((c) => /opus|fable|astra|neon|scope/.test(c.from)).length} come from four design reports with duplicates merged. The rest were written for this test.
- The messy visits follow what arXiv 2609.18390 measured in real Indian consultations. The polite ones copy the style of AI-written dialogues.
- Every second case of each kind was held back. In the first round, the first held-back run gave a lower total than the tuned half, so ${cases.filter((c) => c.id.startsWith("practice-")).length} new practice cases were written and tuned on, without opening the held-back failures. ${cases.filter((c) => c.id.startsWith("live-")).length} more come from faults seen on the running app.
- ${cases.filter((c) => c.kind === "as-heard").length} cases are written the way the two listeners write speech: Hindi in Devanagari, and numbers as words.
- After final runs, ${corrected.length} cases were corrected, either in the expected answer or in how it is counted, with the models' answers left as they were. Before the first of these, the first round had ${BEFORE.right} of ${BEFORE.cases} held-back cases right and ${BEFORE.silent} with a silent mistake.
${corrected.map((c) => `  - ${c.id}. ${c.corrected}`).join("\n")}
- In the first round, every fact in the first run that no expected answer covered was read by eye. That found ${FOUND} more silent mistakes, and the cases and the scoring now count them.
- No doctor has checked the expected answers. ${medical.length} cases need one, listed at the end.
- Text cases skip hearing mistakes, which the speech test covers.

## By kind, first run

${table(["Kind", "Cases", "Right", "With a silent mistake", "Typical", "Slowest 1 in 20"], [...kinds].sort((a, b) => a.right / a.cases - b.right / b.cases).map((k) => [k.kind, k.cases, k.right, k.casesWithSilent, s(k.msTypical), s(k.ms95)]))}

## The first comparison, with Google

The first round's ${models[0].all.cases} cases and the instructions of that time, scored with today's page. This is how the models were chosen, before Google was switched off.

${table(
  ["Model", "Host", "Held back, right", "Held back, silent cases", "Tuned on, right", "Tuned on, silent cases", "No answer", "Typical", "Slowest 1 in 20"],
  models.map((m) => [m.id, m.provider === "gemini" ? `Google, ${m.location}` : "Sarvam", pct(m.heldBack.right, m.heldBack.cases), m.heldBack.casesWithSilent, pct(m.tuning.right, m.tuning.cases), m.tuning.casesWithSilent, m.all.failed, s(m.all.msTypical), s(m.all.ms95)]),
)}

Low thinking on the chosen model was tried once on the tuning half: 5 times slower (2.6 s typical), 13 of 129 with no answer, and not more accurate.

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

## Every failure, the testers' own sentences

A case is here if any of the three runs got it wrong.

${failures(eachOutside, outside)}

## Every failure, the release tester's sentences

These ran once.

${failures(eachRelease, [releaseRun])}

## Every failure, the faults the last tester found

${failures(eachKnown, [known])}

## Every failure, held-back cases

${failures(each.filter((r) => r.split === "held-back"), runs)}

## Every failure, tuned-on cases

${failures(each.filter((r) => r.split === "tuning"), runs)}

## Expected answers that need someone with medical training

${medical.map((c) => `- **${c.id}**. ${c.medical}`).join("\n")}
`;
writeFileSync("evals/RESULTS.md", md);
const line = (x: ReturnType<typeof summary>) => `${x.right}/${x.cases} right, ${x.casesWithSilent} silent`;
console.log("known faults", line(summary(known)), "| new held back", line(heldBackNew), "| release tester", line(rel), "| testers' sentences", line(now), "| first held back", line(heldBackFirstRound), "| tuned", line(tuning), "| all", line(all));
for (const m of chain) console.log(m.name, "| all", line(m.all), "reader", m.all.readerRight, "| new held back", line(m.heldBackLater), "| testers", line(m.outside), "|", m.all.msTypical, m.all.ms95, "ms");
console.log("same slip", JSON.stringify(steady), "credits", out.spend.sarvamCredits);
