// Scores saved proposals again without asking a model: sh evals/env.sh evals/rescore.ts evals/.runs/name.json [tuning|held-back] [quiet]
import { readFileSync } from "node:fs";
import { cases } from "./cases";
import { padFor, scorePad } from "./pad";
import { summary, type Result } from "./run";
import { scoreProposal } from "./score";

const byId = new Map(cases.map((c) => [c.id, c]));
export const rescore = (results: Result[]): Result[] =>
  results.map((r) => {
    const c = byId.get(r.id);
    return c && r.proposal ? { ...r, problems: scorePad(c, padFor(c, r.proposal)), reader: scoreProposal(c, r.proposal) } : r;
  });

if (process.argv[1]?.endsWith("rescore.ts")) {
  const [file, half, quiet] = process.argv.slice(2);
  const results = rescore(JSON.parse(readFileSync(file, "utf8")) as Result[]).filter((r) => !half || half === "all" || r.split === half);
  if (!quiet) {
    for (const r of results.filter((r) => r.problems.length)) {
      console.log(`${r.problems.some((p) => p.silent) ? "SILENT" : "      "} ${r.id}`);
      for (const p of r.problems) console.log(`         ${p.silent ? "!" : "-"} ${p.type}: ${p.what}`);
    }
  }
  console.log(JSON.stringify(summary(results)));
}
