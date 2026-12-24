// Three finished visits that work with no microphone and no network.
// The answer to each is stored here in the same shape the live reader returns, then checked by the same code.

import { buildPad } from "@/domain/pad";
import type { MedicineAction, Patient, PreviousVisit, ProposedFact, ProposedMedicine, Proposal, Quote, Segment } from "@/domain/types";
import { EMPTY_PROPOSAL, newVisit, type Visit } from "@/client/visit/visit";
import lengths from "./audio-lengths.json";
import { EARLIER_VISIT, FIRST_VISIT, REPEAT_VISIT, TAMIL_VISIT, wordsOf, type SpokenLine } from "./script";

const SAMPLE_DAY = "2026-12-24";
const GAP_MS = 900;

function segmentsOf(lines: SpokenLine[]): Segment[] {
  const known: Record<string, number> = lengths;
  let at = 0;
  return lines.map((line) => {
    const startMs = at;
    const endMs = startMs + (known[line.id] ?? 3000);
    at = endMs + GAP_MS;
    const text = wordsOf(line);
    return {
      id: line.id,
      source: "mic",
      startMs,
      endMs,
      text,
      heard: [
        { listener: "sarvam", text },
        { listener: "deepgram", text: line.second ?? text },
      ],
    };
  });
}

const q = (segmentId: string, ...quotes: string[]): Quote[] => quotes.map((quote) => ({ segmentId, quote }));

const fact = (quotes: Quote[], text: string, saidBy: ProposedFact["saidBy"], present = true): ProposedFact => ({
  quotes,
  text,
  present,
  about: "patient",
  saidBy,
});

const medicine = (action: MedicineAction, quotes: Quote[], name: string, parts: Partial<ProposedMedicine> = {}): ProposedMedicine => ({
  quotes,
  action,
  name,
  strength: null,
  form: null,
  amount: null,
  timing: null,
  food: null,
  duration: null,
  condition: null,
  route: null,
  side: null,
  previously: null,
  ...parts,
});

const CARRY_ON = [...q("a04", "Glycomet GP1 aur Telma 40, dono subah"), ...q("a13", "Sugar aur BP ki dawai waise hi chalu rakhiye")];

const FIRST: Proposal = {
  ...EMPTY_PROPOSAL,
  complaints: [
    fact(q("a02", "Do din se peshab mein jalan ho rahi hai"), "Burning urination, 2 days", "patient"),
    fact(q("a02", "baar baar jaana padta hai"), "Passing urine often", "patient"),
    fact(q("a02", "Gas bhi bahut banti hai"), "Acidity", "patient"),
    fact(q("a02", "Bukhar nahi hai"), "Fever", "patient", false),
  ],
  history: [
    fact(q("a03", "Sugar aur BP dono hai inko"), "Diabetes", "relative"),
    fact(q("a03", "Sugar aur BP dono hai inko"), "High blood pressure", "relative"),
  ],
  allergies: [fact(q("a05", "sulfa se dane nikal aaye the"), "Sulfa", "patient")],
  findings: [fact(q("a07", "BP 138 by 86"), "BP 138/86", "doctor"), fact(q("a07", "Temperature 98.4"), "Temperature 98.4 °F", "doctor")],
  diagnosis: [fact(q("a08", "Peshab ka infection lag raha hai"), "Urine infection, likely", "doctor")],
  medicines: [
    medicine("cancelled", q("a09", "Septran DS subah shaam, paanch din"), "Septran DS", {
      timing: "subah shaam",
      duration: "paanch din",
      cancelledBy: { segmentId: "a10", quote: "Septran nahi" },
    }),
    medicine("start", q("a10", "Nitrofurantoin 100, subah shaam, khane ke baad, paanch din"), "Nitrofurantoin", {
      strength: "100",
      timing: "subah shaam",
      food: "khane ke baad",
      duration: "paanch din",
    }),
    medicine("start", q("a11", "Dard ho to Dolo 650, din mein teen se zyada nahi"), "Dolo", {
      strength: "650",
      timing: "din mein teen se zyada nahi",
      condition: "Dard ho to",
    }),
    medicine("start", q("a12", "Omez 20, subah khali pet, paanch din"), "Omez", {
      strength: "20",
      timing: "subah",
      food: "khali pet",
      duration: "paanch din",
    }),
    // The husband's own tablet. It must never reach her page.
    medicine("taking", q("a04", "Main khud Pan 40 leta hoon"), "Pan", { strength: "40", about: "other" }),
    medicine("continue", CARRY_ON, "Glycomet GP1", { timing: "subah" }),
    medicine("continue", CARRY_ON, "Telma", { strength: "40", timing: "subah" }),
  ],
  tests: [
    fact(q("a14", "Urine routine"), "Urine routine", "doctor"),
    fact(q("a14", "urine culture"), "Urine culture", "doctor"),
    fact(q("a14", "random sugar"), "Random blood sugar", "doctor"),
  ],
  advice: [fact(q("a14", "Paani zyada pijiye"), "Drink more water", "doctor")],
  review: { quotes: q("a14", "Paanch din baad report leke aaiye"), text: "Paanch din baad report leke aaiye" },
};

const EARLIER: Proposal = {
  ...EMPTY_PROPOSAL,
  history: [fact(q("p01", "Hypertension"), "High blood pressure", "doctor"), fact(q("p01", "diabetes"), "Diabetes", "doctor")],
  findings: [fact(q("p01", "BP 158 by 96"), "BP 158/96", "doctor")],
  medicines: [
    medicine("start", q("p01", "Telma 40 roz subah ek", "Teeno ek mahina"), "Telma", {
      strength: "40",
      amount: "ek",
      timing: "roz subah",
      duration: "ek mahina",
    }),
    medicine("start", q("p01", "Glycomet 500 subah raat, khane ke baad", "Teeno ek mahina"), "Glycomet", {
      strength: "500",
      timing: "subah raat",
      food: "khane ke baad",
      duration: "ek mahina",
    }),
    medicine("start", q("p01", "Atorva 10 raat ko ek", "Teeno ek mahina"), "Atorva", {
      strength: "10",
      amount: "ek",
      timing: "raat ko",
      duration: "ek mahina",
    }),
  ],
  advice: [fact(q("p01", "Namak kam"), "Less salt", "doctor")],
  review: { quotes: q("p01", "Ek mahine baad dikhana"), text: "Ek mahine baad" },
};

const REPEAT: Proposal = {
  ...EMPTY_PROPOSAL,
  complaints: [fact(q("b01", "Chakkar ab kam hai"), "Giddiness, less than before", "patient")],
  findings: [fact(q("b02", "BP 152 by 94"), "BP 152/94", "doctor")],
  medicines: [medicine("change", q("b03", "Telma 80, one month"), "Telma", { strength: "80", duration: "one month" })],
  repeatPrevious: { quotes: q("b03", "Same medicines", "one month"), exceptNames: ["Telma"] },
  toldPatient: [
    { quotes: q("b04", "BP ki goli ab assi wali hai, roz subah ek"), medicineName: "Telma", timing: "roz subah ek", duration: null },
  ],
  tests: [fact(q("b03", "HbA1c karana"), "HbA1c", "doctor")],
  review: { quotes: q("b04", "Ek mahine baad dikhana"), text: "Ek mahine baad" },
};

const TAMIL: Proposal = {
  ...EMPTY_PROPOSAL,
  complaints: [
    fact(q("c01", "Fever moonu naala irukku"), "Fever, 3 days", "patient"),
    fact(q("c01", "thondai valikkudhu"), "Throat pain", "patient"),
    fact(q("c01", "Vaandhi illa"), "Vomiting", "patient", false),
  ],
  findings: [
    fact(q("c02", "Temperature 101"), "Temperature 101 °F", "doctor"),
    fact(q("c02", "Throat congested"), "Throat congested", "doctor"),
  ],
  medicines: [
    medicine("start", q("c03", "Dolo 650, moonu velai, saapitta piragu, anju naal"), "Dolo", {
      strength: "650",
      timing: "moonu velai",
      food: "saapitta piragu",
      duration: "anju naal",
    }),
    medicine("start", q("c04", "Cetirizine 10, raathiri onnu, anju naal"), "Cetirizine", {
      strength: "10",
      amount: "onnu",
      timing: "raathiri",
      duration: "anju naal",
    }),
  ],
  advice: [fact(q("c05", "Vennir niraya kudinga"), "Drink plenty of warm water", "doctor")],
  review: { quotes: q("c05", "Anju naal kazhichu vaanga"), text: "Anju naal kazhichu" },
};

const KAMLA: Patient = {
  id: "sample-kamla",
  name: "Kamla B.",
  ageYears: 52,
  sex: "F",
  weightKg: 68,
  vitals: {},
  lang: "hi",
};
export const HARISH: Patient = {
  id: "sample-harish",
  name: "Harish T.",
  ageYears: 58,
  sex: "M",
  weightKg: 71,
  vitals: {},
  lang: "hi",
};
const SELVI: Patient = {
  id: "sample-selvi",
  name: "Selvi A.",
  ageYears: 34,
  sex: "F",
  weightKg: 56,
  vitals: {},
  lang: "ta",
};

const NO_HABITS = { medicines: [], corrections: {} };

/** The made-up patient's slip from a month before. */
export const HARISH_BEFORE: PreviousVisit = {
  date: "2026-11-24",
  patientId: HARISH.id,
  pad: buildPad({
    proposal: EARLIER,
    segments: segmentsOf(EARLIER_VISIT),
    patient: HARISH,
    previous: null,
    edits: [],
    habits: NO_HABITS,
    today: "2026-11-24",
  }),
};

function sample(id: string, patient: Patient, lines: SpokenLine[], proposal: Proposal, previous?: PreviousVisit): Visit {
  return {
    ...newVisit({ id: `sample-${id}`, date: SAMPLE_DAY, patient, previous }),
    sampleId: id,
    segments: segmentsOf(lines),
    proposal,
    revision: 1,
    applied: 1,
  };
}

export type Sample = { id: string; title: string; about: string; visit: Visit };

export const SAMPLES: Sample[] = [
  {
    id: "first",
    title: "First visit",
    about: "Hindi and English. A husband who names his own tablet too, a changed mind, and one name heard two ways.",
    visit: sample("first", KAMLA, FIRST_VISIT, FIRST),
  },
  {
    id: "repeat",
    title: "Repeat visit",
    about: "“Same medicines, Telma 80, one month” writes the whole slip and marks the change.",
    visit: sample("repeat", HARISH, REPEAT_VISIT, REPEAT, HARISH_BEFORE),
  },
  {
    id: "tamil",
    title: "Tamil visit",
    about: "Spoken in Tamil. The chemist reads English and the patient reads Tamil.",
    visit: sample("tamil", SELVI, TAMIL_VISIT, TAMIL),
  },
];

/** The same visit as it stood after so many lines, for watching it being written. */
export function sampleAfter(visit: Visit, lines: number): Visit {
  const segments = visit.segments.slice(0, lines);
  const known = new Set(segments.map((s) => s.id));
  const said = (quotes: Quote[]) => quotes.some((quote) => known.has(quote.segmentId));
  const p = visit.proposal;
  const facts = (list: ProposedFact[]) => list.filter((f) => said(f.quotes));
  return {
    ...visit,
    segments,
    proposal: {
      ...p,
      complaints: facts(p.complaints),
      history: facts(p.history),
      allergies: facts(p.allergies),
      findings: facts(p.findings),
      diagnosis: facts(p.diagnosis),
      tests: facts(p.tests),
      advice: facts(p.advice),
      medicines: p.medicines
        .filter((m) => said(m.quotes))
        .map((m) => {
          const quotes = m.quotes.filter((quote) => known.has(quote.segmentId));
          // Before the later words are said, a cancelled order is still an order, and a continued one is only being taken.
          if (m.action === "cancelled" && m.cancelledBy && !known.has(m.cancelledBy.segmentId)) {
            return { ...m, quotes, action: "start", cancelledBy: null };
          }
          if (m.action === "continue" && quotes.length < m.quotes.length) return { ...m, quotes, action: "taking" };
          return { ...m, quotes };
        }),
      review: p.review && said(p.review.quotes) ? p.review : null,
      repeatPrevious: p.repeatPrevious && said(p.repeatPrevious.quotes) ? p.repeatPrevious : null,
      toldPatient: p.toldPatient.filter((t) => said(t.quotes)),
    },
  };
}
