// What is still unsettled on the page, and how the paper says so.
// Whatever the screen marks, both halves of the paper mark. A doubt that prints as plain fact is the fault this file exists to stop.

import { patientLabels, patientText } from "@/domain/patient-text";
import { reasonText } from "@/domain/review";
import type { FactLine, Mark, MarkCode, MedicineLine, Pad, PatientLang } from "@/domain/types";
import { ASKED, visitMarks, whoseElse } from "@/client/visit/visit";

/** Doubts a chemist can act on. The rest are the app talking about itself, so the paper only says "to confirm". */
const CLINICAL = new Set<MarkCode>([
  "allergy",
  "two-medicines",
  "impossible-strength",
  "dose-too-high",
  "weekly-as-daily",
  "child-dose",
  "same-ingredient",
  "unusual",
]);

const isOpen = (m: Mark) => m.level !== "note" && !m.kept;

/** Open marks on a line, with the ones that cover several lines at once. A question about "same medicines" covers each copied line. */
export const openMarks = (pad: Pad, line: MedicineLine): Mark[] => [
  ...line.marks.filter(isOpen),
  ...visitMarks(pad).filter((m) => isOpen(m) && (m.lineIds.includes(line.id) || (!m.lineIds.length && line.status === "continue"))),
];

const inDoubt = (line: MedicineLine) => ASKED.some((key) => line[key]?.state === "check");

export const isUnsettled = (pad: Pad, line: MedicineLine) => inDoubt(line) || openMarks(pad, line).length > 0;

/** What the chemist reads under a line. An empty string means "to confirm" and nothing more. */
export function chemistDoubts(pad: Pad, line: MedicineLine): string[] {
  const marks = openMarks(pad, line);
  const whose = whoseElse(line);
  const told = [...(whose ? [`Said for ${whose.name}`] : []), ...marks.filter((m) => CLINICAL.has(m.code)).map((m) => m.message)];
  if (told.length) return [...new Set(told)];
  return marks.length && !inDoubt(line) ? [""] : [];
}

/** Things marked "Look at this" in "Heard, not used" that nobody has looked at yet. */
export const toLookAt = (pad: Pad) => pad.tray.filter((t) => t.important).length;

/** Something is open that no line can carry: a weight heard two ways, or an order that may have been missed. Both halves say so. */
export const somethingOpen = (pad: Pad) => toLookAt(pad) > 0 || visitMarks(pad).some((m) => isOpen(m) && !m.lineIds.length);

/** A note is printed only when it says who said it. "Is this a yes or a no?" is a question for the doctor, not for the chemist. */
export const printedNote = (fact: FactLine): string =>
  (fact.note ?? "")
    .split(". ")
    .filter((n) => /^said by /i.test(n))
    .join(". ");

/**
 * How the patient is told to take it.
 * While anything on the line is unsettled there is no dose to follow, only "check first", with the doctor's own words beside it.
 */
export function patientLine(pad: Pad, line: MedicineLine, lang: PatientLang): { text: string; words: string[]; settled: boolean } {
  const { condition, timing, duration, asSaid } = line;
  // "Stop it if giddy" and "stop it five days before the operation" are not "stop it".
  // How it was taken until now, such as 1-0-0, changes nothing about the stop.
  const onlyIf =
    line.status === "stopped" ? [asSaid?.text, condition.text, timing.value ? "" : timing.text, duration.text].filter(Boolean) : [];
  const settled = !isUnsettled(pad, line) && !onlyIf.length;
  if (settled) return { text: patientText(line, lang), words: [], settled };
  const words = [...new Set([asSaid?.text, ...onlyIf])].filter((w): w is string => Boolean(w));
  return { text: `${patientLabels(lang).checkFirst}${lang === "hi" ? "।" : "."}`, words, settled };
}

/** A visit that depends on something, in the doctor's own words when no checked phrase covers it. */
export const reviewWords = (review: Pad["review"], lang: PatientLang): string => {
  const reason = review.value?.reason;
  return reason?.startsWith("words:") && lang !== "en" ? reasonText(reason, "en") : "";
};
