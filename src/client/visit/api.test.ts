import { expect, it } from "vitest";
import type { Proposal } from "@/domain/types";
import { proposal } from "./api";
import { EMPTY_PROPOSAL } from "./visit";

const medicine = {
  quotes: [{ segmentId: "s", quote: "Thyronorm 50", start: 4 }],
  action: "taking",
  name: "Thyronorm",
  strength: "50",
  form: null,
  amount: null,
  timing: null,
  food: null,
  duration: null,
  condition: null,
  route: null,
  side: null,
  previously: null,
};

it("lets through whose medicine it is, or the daughter's tablet lands on the father's page", () => {
  const read = proposal.parse({ ...EMPTY_PROPOSAL, medicines: [{ ...medicine, about: "other" }] });
  expect(read.medicines[0].about).toBe("other");
  expect(read.medicines[0].quotes[0].start).toBe(4);
});

it("drops nothing it doesn't know, and refuses what it can't use", () => {
  const read = proposal.parse({ ...EMPTY_PROPOSAL, medicines: [{ ...medicine, addedLater: true }] });
  expect(read.medicines[0]).toHaveProperty("addedLater", true);
  expect(proposal.safeParse({ ...EMPTY_PROPOSAL, medicines: [{ ...medicine, name: 5 }] }).success).toBe(false);
  expect(proposal.safeParse({}).success).toBe(false);
});

// Every field the contract has, optional ones too. A field added to the contract later fails the type check here until it is filled in.
type Full<T> = T extends (infer U)[] ? Full<U>[] : T extends object ? { [K in keyof T]-?: Full<Exclude<T[K], undefined>> } : T;
const quotes = [{ segmentId: "s", quote: "words", start: 3 }];
const fact = { quotes, text: "Fever", present: true, about: "patient" as const, saidBy: "relative" as const };
const full: Full<Proposal> = {
  complaints: [fact],
  history: [fact],
  allergies: [fact],
  findings: [fact],
  diagnosis: [fact],
  medicines: [
    {
      quotes,
      action: "change",
      name: "Lantus",
      strength: "100",
      form: "inj",
      amount: "10 units",
      timing: "HS",
      food: "after food",
      duration: "1 month",
      condition: "if sugar is high",
      route: "under the skin",
      side: "left",
      steps: [{ amount: "14 units", timing: "HS", duration: "1 week", quote: quotes[0] }],
      previously: "8 units",
      cancelledBy: quotes[0],
      instructions: ["increase to 14 units after 1 week"],
      about: "patient",
    },
  ],
  tests: [fact],
  advice: [fact],
  review: { quotes, text: "5 days" },
  repeatPrevious: { quotes, exceptNames: ["Telma"] },
  toldPatient: [{ quotes, medicineName: "Lantus", timing: "HS", duration: "1 week" }],
  patient: { ageYears: 60, weightKg: 70, pregnant: false, name: "राम प्रसाद", sex: "M", quotes },
  newPatientAt: quotes[0],
};

it("passes a full proposal through unchanged, with the name and sex that were said", () => {
  expect(proposal.parse(full)).toEqual(full);
});

it("lets a field it has never heard of through at every level", () => {
  const extra = <T extends object>(o: T) => ({ ...o, addedLater: 1 });
  const wide = {
    ...extra(full),
    medicines: full.medicines.map((m) => extra({ ...m, steps: m.steps.map(extra) })),
    review: extra(full.review!),
    repeatPrevious: extra(full.repeatPrevious!),
    toldPatient: full.toldPatient.map(extra),
    patient: extra(full.patient),
  };
  expect(proposal.parse(wide)).toEqual(wide);
});

it("refuses a name, a sex or instructions of the wrong kind", () => {
  const bad = (change: object) => proposal.safeParse({ ...full, ...change }).success;
  expect(bad({ patient: { ...full.patient, sex: "male" } })).toBe(false);
  expect(bad({ patient: { ...full.patient, name: 7 } })).toBe(false);
  expect(bad({ medicines: [{ ...full.medicines[0], instructions: "left knee" }] })).toBe(false);
  // A reader that leaves them out is fine, because they are only there when they were said.
  expect(bad({ patient: { ageYears: 60, weightKg: null, pregnant: null, quotes } })).toBe(true);
});
