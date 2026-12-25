import { describe, expect, test } from "vitest";
import { buildPad } from "./pad";
import { PAIRS } from "./rule-tables";
import type { Patient, ProposedMedicine, Proposal } from "./types";

const patient: Patient = { id: "p1", name: "", ageYears: 60, sex: null, weightKg: null, vitals: {}, lang: "en" };
const none = { strength: null, form: null, amount: null, timing: null, food: null, duration: null, condition: null, route: null, side: null, previously: null };
/** "taking Warf 5" is what the patient already takes, "stop X" is stopped, and the rest are orders. */
const pairs = (...said: string[]) => {
  const words = said.map((x) => `${x} once a day.`).join(" ");
  const medicines = said.map((x): ProposedMedicine => {
    const action = x.startsWith("taking ") ? "taking" : x.startsWith("stop ") ? "stop" : "start";
    const [, name, strength, form] = /^(?:taking |stop )?(.+?)(?: (\d+))?(?: (gel|spray))?$/.exec(x)!;
    return { ...none, action, name, strength: strength ?? null, form: form ?? null, timing: "once a day", quotes: [{ segmentId: "s1", quote: x }] };
  });
  const proposal: Proposal = { complaints: [], history: [], allergies: [], findings: [], diagnosis: [], medicines, tests: [], advice: [], review: null, repeatPrevious: null, toldPatient: [], patient: { ageYears: null, weightKg: null, pregnant: null, quotes: [] }, newPatientAt: null };
  const pad = buildPad({ proposal, segments: [{ id: "s1", source: "text", startMs: 0, endMs: 0, text: words, heard: [] }], patient, previous: null, edits: [], habits: { medicines: [], corrections: {} }, today: "2026-12-25" });
  return pad.marks.filter((m) => m.message.includes("The label warns of"));
};

describe("dangerous pairs", () => {
  test("every one has its label's own words", () => {
    for (const p of PAIRS) expect(p.source, p.risk).toMatch(/DailyMed set id .+: ".{30,}/);
  });
  test.each([
    ["Sorbitrate 10", "Manforce 50", "dangerously low blood pressure"],
    ["taking Warf 5", "Voveran 50", "bleeding"],
    ["Warf 5", "Ecosprin 75", "bleeding"],
    ["Acitrom 2", "Flagyl 400", "bleeding"],
    ["Folitrax 10", "Bactrim DS", "bone marrow damage"],
    ["Zerodol MR", "Ciplox 500", "very low blood pressure"],
    ["Deriphyllin", "Ciplox 500", "theophylline poisoning"],
    ["Clopilet 75", "Omez 20", "a weaker clopidogrel effect"],
    ["Ultracet", "Alprax 0.25", "slowed breathing"],
    ["Zerodol P", "Voveran 50", "stomach bleeding"],
  ])("%s with %s", (a, b, risk) => {
    const [mark, ...more] = pairs(a, b);
    expect(mark).toMatchObject({ level: "amber", message: expect.stringContaining(`The label warns of ${risk}.`) });
    expect(mark.lineIds).toHaveLength(2);
    expect(more).toEqual([]);
  });
  test.each([
    [["Clopilet 75", "Pan 40"]],
    [["Ecosprin 75", "Zerodol P"]],
    [["Dolo 650", "Voveran 50"]],
    [["stop Voveran 50", "Zerodol P"]],
    [["taking Warf 5", "taking Voveran 50"]],
    [["Warf 5", "Voveran gel"]],
    [["Voveran 50", "Voveran 50"]],
    [["Telma 40", "Amlong 5", "Glycomet 500"]],
  ])("%s says nothing", (said) => expect(pairs(...said)).toEqual([]));
});
