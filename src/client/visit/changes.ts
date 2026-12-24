// What is different from the last prescription, in a few words.

import type { Pad, Patient, PreviousVisit } from "@/domain/types";

const BP = /\b(\d{2,3})\s*\/\s*(\d{2,3})\b/;

const bpOf = (pad: Pad, vitals?: Patient["vitals"]): string | null => {
  const text = vitals?.bp || pad.findings.find((f) => /\bBP\b/i.test(f.text))?.text || "";
  const found = BP.exec(text);
  return found ? `${found[1]}/${found[2]}` : null;
};

export function changesSince(previous: PreviousVisit, pad: Pad, vitals: Patient["vitals"]): string[] {
  const changes: string[] = [];
  const before = bpOf(previous.pad);
  const now = bpOf(pad, vitals);
  if (before && now && before !== now) changes.push(`BP ${before} to ${now}`);
  for (const line of pad.medicines) {
    const name = line.name.text;
    if (line.status === "changed") {
      changes.push(line.previously ? `${name} ${line.previously} to ${line.strength.text || "a new dose"}` : `${name} changed`);
    }
    if (line.status === "stopped") changes.push(`${name} stopped`);
    if (line.status === "new") changes.push(`${name} added`);
  }
  return changes;
}
