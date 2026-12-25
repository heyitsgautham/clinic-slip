// Scores saved proposals again without asking a model: sh evals/env.sh evals/rescore.ts evals/.runs/name.json [tuning|held-back] [quiet]
import { readFileSync } from "node:fs";
import { toLines } from "@/server/extract/locate";
import { toProposal } from "@/server/extract/wire";
import { segmentsOf } from "./case";
import { blind, cases, release, release2 } from "./cases";
import { padFor, scorePad } from "./pad";
import { summary, type Result } from "./run";
import { scoreProposal } from "./score";

const byId = new Map([...cases, ...blind, ...release, ...release2].map((c) => [c.id, c]));
/** `asSaved` keeps the proposal the reader's code made at the time, to compare it with today's. */
export const rescore = (results: Result[], asSaved = false): Result[] =>
  results.map((r) => {
    const c = byId.get(r.id);
    // Older runs saved only the finished proposal.
    const proposal = c && r.reply && !asSaved ? toProposal(r.reply, toLines(segmentsOf(c))).proposal : r.proposal;
    return c && proposal ? { ...r, proposal, problems: scorePad(c, padFor(c, proposal), proposal), reader: scoreProposal(c, proposal) } : r;
  });

if (process.argv[1]?.endsWith("rescore.ts")) {
  const [file, half, quiet] = process.argv.slice(2);
  // "reader" in place of "quiet" lists what the reader got wrong, before the pad.
  const reader = quiet === "reader";
  const results = rescore(JSON.parse(readFileSync(file, "utf8")) as Result[]).filter((r) => !half || half === "all" || r.split === half);
  if (!quiet || reader) {
    for (const r of results.filter((r) => (reader ? r.reader : r.problems).length)) {
      console.log(`${r.problems.some((p) => p.silent) ? "SILENT" : "      "} ${r.id}`);
      for (const p of reader ? r.reader : r.problems) console.log(`         ${p.silent ? "!" : "-"} ${p.type}: ${p.what}`);
    }
  }
  console.log(JSON.stringify(summary(results)));
}
