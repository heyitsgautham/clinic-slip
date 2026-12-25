// What a test case looks like. The cases themselves are in evals/cases/*.ts and hold data only.
import type { MarkCode, MedicineAction, Patient, Segment } from "@/domain/types";

export type Section = "complaint" | "history" | "allergy" | "finding" | "diagnosis" | "test" | "advice";

/**
 * Field values are written "words = value".
 * The words must be what the reader copied. The value is what the code should make of them.
 * null means nobody said it, so it must stay blank or be asked. Left out means not scored.
 *
 * Timing values: "5in7" (five days in seven), "1-0-1" (morning-noon-night), "x3" (times a day), "q6h", "weekly", "weekly sunday", "alternate", "once", "sos", "sos 3" (at most 3 a day).
 * Duration values: a number of days, or "ongoing". Amount values: "0.5 tablet", "5 ml". Food: before, after, with, empty.
 */
export type Order = {
  /** "*" when the medicine has no name. "a|b" when either is right. */
  name: string;
  /** "a|b" when either is right. */
  act: MedicineAction | string;
  s?: string | null;
  t?: string | null;
  d?: string | null;
  a?: string | null;
  f?: string | null;
  c?: string | null;
  side?: string | null;
  route?: string | null;
  /** null when nobody gave an earlier dose, so none may be shown. */
  was?: string | null;
  /** How many later steps a taper must have. */
  steps?: number;
  /** Fields that must not be shown as certain. */
  ask?: ("name" | "strength" | "timing" | "duration" | "amount" | "side" | "food" | "form")[];
  /** Words of the order that must be on its line as said, whichever field holds them. "a|b" when the page may say it either way. */
  keep?: string[];
  /** Marks the finished pad must carry on this line. */
  marks?: MarkCode[];
};

export type Kind =
  | "allergy"
  | "brand-names"
  | "strength"
  | "timing"
  | "units"
  | "child"
  | "taper"
  | "correction"
  | "negation"
  | "question"
  | "wrong-person"
  | "not-an-order"
  | "stop-continue"
  | "repeat"
  | "said-twice"
  | "findings"
  | "facts"
  | "return-visit"
  | "new-patient"
  | "interruption"
  | "empty"
  | "instructions"
  | "shorthand"
  | "tamil"
  | "one-voice"
  | "photo"
  | "as-heard"
  | "time-words"
  | "written-once"
  | "changed-dose"
  | "whole-order"
  | "holds"
  | "reasons"
  | "negative"
  | "who-is-it"
  | "two-forms"
  | "referral"
  | "given-now"
  | "voice"
  | "later-plan"
  | "whose-order"
  | "plain-order"
  | "two-strengths"
  | "exception"
  | "borrowed"
  | "weight"
  | "script-name"
  | "small-words"
  | "two-people"
  | "answered-dose"
  | "about-two"
  | "no-old-dose"
  | "test-date"
  | "event"
  | "once-only"
  | "two-in-script"
  | "one-in-script"
  | "blind"
  | "release"
  | "messy-visit"
  | "polite-visit";

export type Case = {
  id: string;
  kind: Kind;
  /** Where the case came from: "opus 13", "neon 14", or "own". */
  from: string;
  /** One string is a pasted or typed block. A list is speech, one entry for each stretch between pauses. */
  text: string | (string | Partial<Segment>)[];
  patient?: Partial<Pick<Patient, "ageYears" | "sex" | "weightKg">>;
  /** Medicine names on the last prescription. */
  previous?: string[];

  /** Every medicine line that counts as a decision. Any other order is an invented one. */
  orders?: Order[];
  /** Medicines that must show as "patient is taking". */
  taking?: string[];
  /** Medicines that may show as cancelled or in the tray, and must never be an order. */
  notOrders?: string[];
  /** Medicines that must show as cancelled. */
  cancelled?: string[];

  /** Patterns (case ignored) that must each match a fact about the patient in that section. "any" when more than one section is right. */
  has?: Partial<Record<Section | "any", string[]>>;
  /** Patterns for things that must be shown as a question or in the tray, because nobody can be sure of them. */
  unsure?: string[];
  /** Patterns for things that must be recorded as absent. */
  absent?: string[];
  /** Patterns that must not match anything shown as true of the patient. "any" covers every section. */
  never?: Partial<Record<Section | "any", string[]>>;

  /** "words = days", or null when no return visit was said. */
  review?: string | null;
  /** The condition the return visit must keep, such as "if.*fever". null when there is none and none may be added. */
  reviewIf?: string | null;
  /** Medicines that must not be written a second time as advice. */
  once?: string[];
  repeat?: { except?: string[] } | null;
  /** The doctor told the patient something for this medicine. "words = value" as in Order. */
  told?: { name: string; t?: string; d?: string }[];
  /** Words in the line where the next patient starts. */
  newPatient?: string;
  age?: number;
  /** null when a number of kilos was said that is not today's weight. */
  weight?: number | null;
  /** null when no name was said and none may be filled in. */
  name?: string | null;
  sex?: "F" | "M";
  /** Pattern the first line of advice must match, for a referral. */
  first?: string;
  /** Patterns for warning signs, each of which must be in the advice or the return visit. */
  warn?: string[];
  pregnant?: boolean;

  /** Marks the finished pad must carry, on any line. */
  marks?: MarkCode[];
  /** True when the pad must refuse to print until the doctor decides. False when it must print. */
  stops?: boolean;
  /** Nothing at all may be recorded. */
  nothing?: boolean;
  /** Set when the expected answer, or how it is counted, was changed after the final runs, with the reason. The report lists these. */
  corrected?: string;
  /** Why someone with medical training must check this expected answer. */
  medical?: string;
};

export function segmentsOf(c: Case): Segment[] {
  if (typeof c.text === "string") return [{ id: "s1", source: "text", startMs: 0, endMs: 0, text: c.text, heard: [] }];
  let at = 0;
  return c.text.map((piece, i) => {
    const s = typeof piece === "string" ? { text: piece } : piece;
    const text = s.text ?? "";
    const startMs = at;
    // About two words a second, the median in Eka's public recordings.
    const endMs = startMs + Math.max(500, text.split(/\s+/).length * 520);
    at = endMs + 700;
    // Two listeners that agree, as in the app. With one, the pad marks every line amber, which would hide silent mistakes here.
    const heard = (["gemini", "deepgram"] as const).map((listener) => ({ listener, text }));
    return { id: `s${i + 1}`, source: "mic" as const, startMs, endMs, heard, ...s, text };
  });
}

/**
 * The failures of the first round's held-back cases were read to write the first report, so only the later rounds'
 * held-back cases are still unseen.
 */
export const roundOf = (id: string): 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 => (id.startsWith("r2-") ? 2 : id.startsWith("r3-") ? 3 : id.startsWith("r4-") ? 4 : id.startsWith("r5-") ? 5 : id.startsWith("r6-") ? 6 : id.startsWith("r7-") ? 7 : id.startsWith("r8-") ? 8 : 1);

/** Every second case of each kind is kept back, except the practice ones and faults already seen on the running app. The prompt is tuned without looking at those. */
export function split(cases: Case[]): Map<string, "tuning" | "held-back"> {
  const seen = new Map<string, number>();
  return new Map(
    cases.map((c) => {
      if (c.id.startsWith("practice-") || c.id.startsWith("live-")) return [c.id, "tuning"];
      // Rounds seven and eight were each written after the fixes of the round before and run once, so all of them were unseen.
      if (roundOf(c.id) >= 7) return [c.id, "held-back"];
      // Each round alternates on its own, so adding one moved nothing in the others.
      const group = `${roundOf(c.id)} ${c.kind}`;
      const n = seen.get(group) ?? 0;
      seen.set(group, n + 1);
      return [c.id, n % 2 === 0 ? "tuning" : "held-back"];
    }),
  );
}
