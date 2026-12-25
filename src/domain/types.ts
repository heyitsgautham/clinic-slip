// The contract between the four parts of the app. See SPEC.md.

export type Listener = "sarvam" | "deepgram" | "gemini" | "typed" | "photo";

/** One listener's version of a segment. */
export type Heard = {
  listener: Listener;
  text: string;
  /** Milliseconds from the start of the segment, when the service gives them. */
  words?: { text: string; startMs: number; endMs: number }[];
  error?: string;
};

export type SegmentSource = "mic" | "upload" | "text" | "photo";

/** A stretch of speech between two pauses, or a pasted or photographed block. */
export type Segment = {
  id: string;
  source: SegmentSource;
  /** Milliseconds from the start of the visit. Zero-length for text and photos. */
  startMs: number;
  endMs: number;
  /** The words extraction reads. Evidence offsets point into this exact string. */
  text: string;
  heard: Heard[];
  /** Set when the doctor pressed "my order" or typed as the doctor. */
  speakerHint?: "doctor";
};

/** Character offsets into Segment.text. */
export type Evidence = { segmentId: string; start: number; end: number };

/** The model gives a segment and an exact quote. Code turns it into Evidence or rejects it. */
export type Quote = {
  segmentId: string;
  quote: string;
  /** Where the quote starts in Segment.text, for words said more than once. Set by code, not the model. */
  start?: number;
};

// ---------- What the model may return ----------

export type MedicineAction =
  | "start"
  | "continue"
  | "change"
  | "stop"
  /** The patient or a relative says it is being taken. Not an order. */
  | "taking"
  /** Said as an order, then taken back in the same visit. */
  | "cancelled";

export type ProposedMedicine = {
  /** Every quote that belongs to this order, in the order they were said. */
  quotes: Quote[];
  action: MedicineAction;
  /** Exact words, copied from the quotes. Code parses them. Null when not said. */
  name: string;
  strength: string | null;
  form: string | null;
  amount: string | null;
  timing: string | null;
  food: string | null;
  duration: string | null;
  /** "when fever", "if pain". */
  condition: string | null;
  route: string | null;
  side: string | null;
  /** For a taper, each later step in order. */
  steps?: { amount: string | null; timing: string | null; duration: string | null; quote: Quote }[];
  /** For "change", the words for the earlier value, when said. */
  previously: string | null;
  /** The words that cancelled or replaced it. */
  cancelledBy?: Quote | null;
  /**
   * Exact words of the order that fit no field above, such as "left knee", "in a glass of water", "after test dose",
   * "five days before the operation" or "increase to 14 units after 1 week". Never dropped, never summarised.
   */
  instructions?: string[];
  /** Whose medicine it is, when the words say. "other" and "unclear" never reach the pad. */
  about?: "patient" | "other" | "unclear";
};

export type ProposedFact = {
  quotes: Quote[];
  /** Short clinical English, such as "Fever, 3 days". */
  text: string;
  /** False when the words say it is absent, such as "bukhar nahi hai". */
  present: boolean;
  /** Whose fact it is. Another person's fact never reaches the pad. */
  about: "patient" | "other" | "unclear";
  saidBy: "doctor" | "patient" | "relative" | "unclear";
};

export type Proposal = {
  complaints: ProposedFact[];
  history: ProposedFact[];
  allergies: ProposedFact[];
  /** Only what the doctor said or typed. Never inferred. */
  findings: ProposedFact[];
  diagnosis: ProposedFact[];
  medicines: ProposedMedicine[];
  tests: ProposedFact[];
  advice: ProposedFact[];
  /** `text` is when, then any condition after a comma: "5 days", or "3 days, if the fever continues". */
  review: { quotes: Quote[]; text: string } | null;
  /** Said by the doctor, as in "same medicines", "baaki dawai same". */
  repeatPrevious: { quotes: Quote[]; exceptNames: string[] } | null;
  /** Timing the doctor told the patient, separate from the order, for the said-twice check. */
  toldPatient: { quotes: Quote[]; medicineName: string; timing: string | null; duration: string | null }[];
  /** Name and sex only when said. Age in years, so 8 months is 8/12. */
  patient: { ageYears: number | null; weightKg: number | null; pregnant: boolean | null; name?: string | null; sex?: "F" | "M" | "other" | null; quotes: Quote[] };
  /** A new patient seems to have started. */
  newPatientAt: Quote | null;
};

// ---------- What code builds ----------

export type FieldState =
  /** Heard, matched and checked. Shown in black. */
  | "ok"
  /** Look here. Shown in amber with a question. */
  | "check"
  /** Nobody said it. Shown as a visible gap. */
  | "blank"
  /** Entered or confirmed by the doctor. */
  | "doctor";

export type Choice = { label: string; detail?: string; value: string };

export type Field<T> = {
  value: T | null;
  /** What to print, or an empty string when blank. */
  text: string;
  state: FieldState;
  evidence: Evidence[];
  /** Asked in a few plain words, such as "Omez or Olmez?". */
  question?: string;
  choices?: Choice[];
};

/** Number of units at each point of the day. 0.5 is half a tablet. */
export type Timing =
  | { kind: "daily"; morning: number; noon: number; evening: number; night: number }
  | { kind: "times"; perDay: number }
  | { kind: "every"; hours: number }
  | { kind: "weekly"; day?: string }
  | { kind: "alternate" }
  /**
   * `times` doses in every `days` days, for anything slower than daily that isn't weekly or alternate.
   * Three times a week is 3 in 7, once in 3 days is 1 in 3, once a month is 1 in 30.
   * `per` keeps the word that was said, and `on` the weekdays.
   */
  | { kind: "spaced"; times: number; days: number; per?: "week" | "month"; on?: string[] }
  /** `at` is set for "single dose at night". Without it the one dose is for now. */
  | { kind: "once"; at?: "morning" | "noon" | "evening" | "night" }
  /** Rehydration drinks, sipped through the day. It has no count, so nothing is added up. */
  | { kind: "sips" }
  /** `maxPerDay` is a number of times. `most` is a limit in tablets, puffs or ml: "not more than 4 capsules a day" is never 4 times. */
  | { kind: "asNeeded"; maxPerDay?: number; most?: Amount };

export type Amount = { value: number; unit: "tablet" | "capsule" | "ml" | "drop" | "puff" | "respule" | "unit" | "sachet" | "application" | "spoon"; /** Set when the words were spoons: 1 teaspoon is { value: 5, unit: "ml", spoons: 1, spoon: "tea" }. */ spoons?: number; spoon?: "tea" | "table" };

/** `from` is set for a range, so "10 to 14 days" is { days: 14, from: 10 }. */
export type Duration = { days: number; from?: number } | { ongoing: true };

export type MarkCode =
  // The five that stop a print.
  | "allergy"
  | "two-medicines"
  | "impossible-strength"
  | "dose-too-high"
  | "weekly-as-daily"
  | "child-dose"
  // Amber only.
  | "listeners-differ"
  | "not-in-list"
  | "same-ingredient"
  | "said-twice-differs"
  | "unusual"
  | "unclear"
  | "not-checked";

export type Mark = {
  code: MarkCode;
  level: "stop" | "amber" | "note";
  /** Under 12 words, no advice on what to give instead. */
  message: string;
  lineIds: string[];
  evidence: Evidence[];
  /** The source of the rule, for the "why" view. */
  source?: string;
  /** Set when the doctor chose to keep it. */
  kept?: { reason: string };
};

export type MedicineStatus = "new" | "continue" | "changed" | "stopped" | "taking" | "cancelled";

export type MedicineLine = {
  /** Stable between builds for the same medicine in the same visit. */
  id: string;
  status: MedicineStatus;
  name: Field<string>;
  /** Ingredients in capitals, from the medicine list. Empty when not matched. */
  generic: string;
  strength: Field<string>;
  form: Field<string>;
  amount: Field<Amount>;
  timing: Field<Timing>;
  food: Field<"before" | "after" | "with" | "empty">;
  duration: Field<Duration>;
  condition: Field<string>;
  route: Field<string>;
  side: Field<"left" | "right" | "both">;
  /** `said` holds a step's own words that fit no field, such as "if tolerated". `text` already ends with them. */
  steps?: { amount: Amount | null; timing: Timing | null; duration: Duration | null; text: string; said?: string; evidence: Evidence[] }[];
  /** "40 mg" on a line that changed to 80 mg. */
  previously?: string;
  /**
   * The doctor's own words for whatever the fields don't cover, printed on both halves exactly as said.
   * State "check" when code couldn't tell what they change, and then the timing must not print as a settled pattern.
   */
  asSaid?: Field<string>;
  /** The words in `asSaid` are the whole order, and nothing read from them stands beside it. Unset, they only add to it, as "30 minutes before breakfast" does. */
  ownWords?: boolean;
  /** "Hold it till the vomiting stops." Its status is "continue", because it is not stopped for good, but it is not to be taken as before. */
  hold?: boolean;
  marks: Mark[];
  /** True when the doctor told the patient the same timing. */
  saidTwice?: boolean;
  evidence: Evidence[];
};

export type FactLine = {
  id: string;
  text: string;
  state: FieldState;
  /** "said by husband". */
  note?: string;
  /** ISO date of the visit it was first recorded in, when that wasn't this one. Shown as "from 25 Dec". */
  since?: string;
  evidence: Evidence[];
};

/** Heard but not on the pad, with the reason. */
export type TrayItem = {
  id: string;
  text: string;
  reason: string;
  /** True when it looks like an order, number or allergy the pad may have missed. */
  important: boolean;
  evidence: Evidence[];
};

export type Pad = {
  /** Said in this visit. The patient box fills from these, and the doctor's own entry always wins. */
  who?: { name?: Field<string>; ageYears?: Field<number>; sex?: Field<"F" | "M" | "other">; weightKg?: Field<number> };
  complaints: FactLine[];
  history: FactLine[];
  allergies: FactLine[];
  findings: FactLine[];
  diagnosis: FactLine[];
  medicines: MedicineLine[];
  tests: FactLine[];
  advice: FactLine[];
  /**
   * `reason` is set when the visit is only "if", as in "come back if the fever continues".
   * Show `reasonText(reason, lang)` from review.ts beside the date. `text` already ends with it in English.
   */
  review: Field<{ days: number; date: string; reason?: string }>;
  tray: TrayItem[];
  /** Marks that belong to the visit, not one line. */
  marks: Mark[];
  /** True when no stop is open. */
  canPrint: boolean;
};

export type Patient = {
  id: string;
  name: string;
  ageYears: number | null;
  sex: "F" | "M" | "other" | null;
  weightKg: number | null;
  vitals: { bp?: string; pulse?: string; tempF?: string; spo2?: string; sugar?: string };
  /** Language of the patient's half. */
  lang: PatientLang;
};

export type PatientLang = "hi" | "ta" | "en";

export type PreviousVisit = { date: string; patientId: string; pad: Pad };

/** The doctor's own changes. They always win over a later extraction. */
export type Edit =
  | { kind: "field"; lineId: string; field: keyof MedicineLine; text: string }
  | { kind: "fact"; section: FactSection; lineId: string; text: string }
  | { kind: "add-fact"; section: FactSection; id: string; text: string }
  | { kind: "add-medicine"; id: string; text: string }
  | { kind: "remove"; lineId: string }
  /** `message` says which mark was kept, because one line can have two with the same code. */
  | { kind: "keep"; lineId: string; code: MarkCode; reason: string; message?: string; /** Every line the mark was about. A new order that joins them was never looked at. */ lineIds?: string[] }
  | { kind: "review"; text: string }
  | { kind: "dismiss-tray"; id: string };

export type FactSection = "complaints" | "history" | "allergies" | "findings" | "diagnosis" | "tests" | "advice";

/** What this doctor's pad has learned, only from their own corrections. */
export type Habits = {
  /** Names the doctor uses, most used first. Sent to the listeners as hints. */
  medicines: string[];
  /** "heard" to "meant", from the doctor's corrections. A match still asks the first time. */
  corrections: Record<string, string>;
};

export type PadInput = {
  proposal: Proposal;
  segments: Segment[];
  patient: Patient;
  previous: PreviousVisit | null;
  edits: Edit[];
  habits: Habits;
  /** ISO date, passed in so builds are repeatable. */
  today: string;
  /** The doctor said nobody else sat down, so nothing said later is held back. */
  samePatient?: boolean;
};

export type ExtractRequest = {
  visitId: string;
  revision: number;
  segments: Segment[];
  patient: Pick<Patient, "ageYears" | "sex" | "weightKg">;
  /** Names on the last prescription, so "same medicines" and "BP ki goli" make sense. */
  previousMedicines: string[];
};

export type ExtractResponse = { visitId: string; revision: number; proposal: Proposal; ms: number };

export type PhotoMedicine = { text: string; readable: boolean };
