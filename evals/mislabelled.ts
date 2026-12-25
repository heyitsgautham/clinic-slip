// What if the model makes the two mistakes nobody would see? Takes saved replies, makes the mistake in each one,
// and counts how often the reader's own code puts it right. Asks no model.
import { toLines } from "@/server/extract/locate";
import { toProposal } from "@/server/extract/wire";
import type { Case } from "./case";
import { segmentsOf } from "./case";
import type { Result } from "./run";

export type Caught = { tried: number; caught: number; missed: string[] };

export function mislabelled(results: Result[], cases: Case[]): { change: Caught; newPatient: Caught } {
  const byId = new Map(cases.map((c) => [c.id, c]));
  const change: Caught = { tried: 0, caught: 0, missed: [] };
  const newPatient: Caught = { tried: 0, caught: 0, missed: [] };
  for (const r of results) {
    const c = byId.get(r.id);
    if (!c || !r.reply) continue;
    const lines = toLines(segmentsOf(c));
    const reply = r.reply;
    reply.meds.forEach((m, i) => {
      if (m.act !== "change") return;
      // Only a change whose old value was said in this visit can be seen from the words.
      const asSaid = toProposal(reply, lines).proposal.medicines.find((x) => x.action === "change" && x.previously && x.name === m.name);
      if (!asSaid) return;
      const meds = reply.meds.map((x, j) => (i === j ? { ...x, act: "continue" as const, was: null } : x));
      const now = toProposal({ ...reply, meds }, lines).proposal.medicines.find((x) => x.name === asSaid.name);
      change.tried++;
      if (now?.action === "change") change.caught++;
      else change.missed.push(r.id);
    });
    if (c.newPatient) {
      newPatient.tried++;
      if (toProposal({ ...reply, lastLine: lines.length }, lines).proposal.newPatientAt) newPatient.caught++;
      else newPatient.missed.push(r.id);
    }
  }
  return { change, newPatient };
}
