// What three outside reviewers found on the finished app, as rules.

import { describe, expect, test } from "vitest";
import { allergyIn } from "./facts";
import { buildPad } from "./pad";
import { patientText } from "./patient-text";
import { patientFact } from "./patient-fact";
import type { Edit, MedicineLine, Pad, Patient, ProposedMedicine, Proposal, Segment } from "./types";

const empty: Proposal = { complaints: [], history: [], allergies: [], findings: [], diagnosis: [], medicines: [], tests: [], advice: [], review: null, repeatPrevious: null, toldPatient: [], patient: { ageYears: null, weightKg: null, pregnant: null, quotes: [] }, newPatientAt: null };
const pad = (edits: Edit[], who: Partial<Patient> = {}): Pad =>
  buildPad({ proposal: empty, segments: [], patient: { id: "p", name: "", ageYears: null, sex: null, weightKg: null, vitals: {}, lang: "en", ...who }, previous: null, edits, habits: { medicines: [], corrections: {} }, today: "2026-12-25" });
const add = (text: string, id = "x1"): Edit => ({ kind: "add-medicine", id, text });
const typed = (text: string): MedicineLine => pad([add(text)]).medicines[0];
const stops = (p: Pad) => [...new Set([...p.medicines.flatMap((m) => m.marks), ...p.marks].filter((m) => m.level === "stop").map((m) => m.message))];

describe("a line added by hand", () => {
  test.each(["Stop Glycomet 500 twice daily", "Dolo 650 band karo", "Stop Ecosprin"])("%s is a stop", (t) => {
    expect(typed(t).status).toBe("stopped");
    expect(patientText(typed(t), "en")).toBe("Stop taking this medicine.");
  });
  test.each([
    ["Telma 40 once daily, hold if SBP below 100", /hold if SBP below 100/],
    ["Wysolone 10 mg 2 tablets in the morning for 5 days then 1 tablet for 5 days then stop", /then 1 tablet for 5 days then stop/],
    ["Candid cream twice daily on the groin", /on the groin/],
    ["Telma 40 change to Telma H", /change to Telma H/],
  ])("%s keeps every word that changes it", (t, words) => {
    expect(typed(t).asSaid).toMatchObject({ state: "doctor", text: expect.stringMatching(words) });
    expect(patientText(typed(t), "en")).toMatch(words);
  });
  test("keeps the eye and the amount", () => {
    expect(patientText(typed("Ciplox eye drops 1 drop left eye four times a day for 5 days"), "en")).toBe("4 times a day, 1 drop. Left eye. For 5 days.");
    expect(patientText(typed("syp Ascoril LS 5ml tds 5 days"), "en")).toBe("3 times a day, 5 ml. For 5 days.");
  });
  test.each(["Dolo 650 TDS after food 3 days", "Azithral 500 od 3d", "Augmentin 625 1-0-1 x 5 days", "Lantus 12 units at bedtime", "Folitrax 7.5 once a week on Sunday"])("%s needs no words of its own", (t) => expect(typed(t).asSaid).toBeUndefined());
});

describe("a field changed by hand", () => {
  const edited = (field: "timing" | "duration" | "food", text: string) => pad([add("Dolo 650 TDS 3 days"), { kind: "field", lineId: "x1", field, text }]).medicines[0];
  test.each([["timing", "once daily only if fever above 101"], ["timing", "twice daily for 3 days then once daily"], ["duration", "5 days only if pain"], ["food", "after food, not with milk"]] as const)("%s: %s keeps all of it", (field, text) => {
    expect(edited(field, text)[field]).toMatchObject({ value: null, text });
    expect(patientText(edited(field, text), "en")).toContain(text);
  });
  test.each([["timing", "1-0-1-0"], ["timing", "once a week on Sunday"], ["timing", "bd"], ["duration", "2 weeks"], ["food", "khane ke baad"]] as const)("%s: %s is said by the field alone", (field, text) => {
    expect(edited(field, text)[field].value).not.toBeNull();
    expect(edited(field, text).asSaid).toBeUndefined();
  });
});

describe("an allergy with a no in it", () => {
  test.each([
    ["Penicillin, rash but no anaphylaxis", "Penicillin, rash but no anaphylaxis"],
    ["Dolo caused rash, no breathing difficulty", "Dolo caused rash, no breathing difficulty"],
    ["No other allergies except aspirin", "aspirin"],
    ["No penicillin allergy", null],
    ["None", null],
    ["NKDA", null],
    ["Penicillin: no", null],
    ["Not allergic to anything", null],
  ])("%s", (text, real) => expect(allergyIn(text)).toBe(real));
  test("still stops the print", () => {
    const with_ = (text: string) => stops(pad([add("Augmentin 625 twice daily for 5 days"), { kind: "add-fact", section: "allergies", id: "a1", text }]));
    expect(with_("Penicillin, rash but no anaphylaxis")).toHaveLength(1);
    expect(with_("No penicillin allergy")).toEqual([]);
  });
});

describe("a child", () => {
  const child = { ageYears: 4, weightKg: 14 };
  test("two brands of paracetamol are added up", () => {
    expect(stops(pad([add("Calpol 250/5 syrup 5 ml TDS 3 days"), add("Dolo 250/5 syrup 5 ml TDS 3 days", "x2")], child))).toEqual(["Paracetamol totals 107 mg/kg a day. Usual maximum 60."]);
    expect(stops(pad([add("Calpol 250/5 syrup 5 ml TDS 3 days")], child))).toEqual([]);
  });
  test("a strength nobody said is named as ours", () => {
    const marks = pad([add("Ibugesic Plus syrup 5 ml twice daily 3 days")], child).medicines[0].marks.map((m) => m.message);
    expect(marks.some((m) => /^Strength not said\. Checked as .+, the only one we list\.$/.test(m))).toBe(true);
  });
});

test.each([["if nausea", /nausea/], ["if wheezing", /wheezing/], ["if gas", /gas/], ["if nausea or vomiting", /nausea or vomiting/]])("%s names the symptom that was said", (text, words) => {
  const m = pad([add("Emeset 4 mg SOS"), { kind: "field", lineId: "x1", field: "condition", text }]).medicines[0];
  expect(patientText(m, "en")).toMatch(words);
  expect(patientText(m, "hi")).not.toMatch(/^उल्टी|सांस लेने में तकलीफ|जलन/);
});

describe("a stated allergy stops the print, whatever the brand is called", () => {
  const check = (allergy: string, order: string) => stops(pad([add(order), { kind: "add-fact", section: "allergies", id: "a1", text: allergy }]));
  test.each([
    ["Mox, rash", "Augmentin 625 BD 5 days"],
    ["Mox", "Novamox 500 TDS 5 days"],
    ["Pan", "Pantocid 40 OD"],
    ["Sumo", "Nise 100 BD"],
    ["Amoxcillin", "Augmentin 625 BD 5 days"],
    ["ऑगमेंटिन", "Mox 500 TDS 5 days"],
    ["Dolo gives rash", "Crocin 650 TDS"],
    ["Septran since childhood", "Bactrim DS BD"],
  ])("%s, then %s", (allergy, order) => expect(check(allergy, order)).toHaveLength(1));
  test.each([["Dust", "Dolo 650 TDS"], ["Mox", "Dolo 650 TDS"], ["Egg and milk", "Azithral 500 OD"], ["Penicillin", "Pan 40 OD"]])("%s has nothing against %s", (allergy, order) => expect(check(allergy, order)).toEqual([]));
  test("one we can't place says that nothing was checked, and food doesn't", () => {
    const marks = (allergy: string) => pad([add("Dolo 650 TDS"), { kind: "add-fact", section: "allergies", id: "a1", text: allergy }]).marks.map((m) => m.message);
    expect(marks("Zyxoral")).toEqual(['Allergy "Zyxoral" fits no medicine we know, so nothing was checked against it.']);
    for (const known of ["Dust", "Peanuts, rash", "Mox", "Sulfa", "No known allergy", "Painkillers"]) expect(marks(known), known).toEqual([]);
  });
});

describe("the patient's half", () => {
  test("a mouthwash is spat out", () => {
    const say = (lang: "en" | "hi" | "ta") => patientText(typed("Hexidine mouthwash 10 ml 1-0-1 for 5 days"), lang);
    expect(say("en")).toContain("Rinse or gargle, then spit it out. Do not swallow.");
    expect(say("hi")).toContain("निगलें नहीं");
    expect(say("ta")).toContain("விழுங்க வேண்டாம்");
    expect(patientText(typed("Ascoril LS syrup 5 ml TDS 5 days"), "en")).not.toContain("swallow");
  });
});

test("keeping one stop on a line leaves the others", () => {
  const edits = [add("Calpol syrup 5 ml TDS 3 days")];
  const before = pad(edits, { ageYears: 4 });
  expect(stops(before)).toHaveLength(2);
  const one = [...before.medicines.flatMap((m) => m.marks), ...before.marks].find((m) => m.level === "stop")!;
  const after = pad([...edits, { kind: "keep", lineId: one.lineIds[0], code: one.code, message: one.message, reason: "Seen" }], { ageYears: 4 });
  expect([...after.medicines.flatMap((m) => m.marks), ...after.marks].filter((m) => m.level === "stop" && !m.kept)).toHaveLength(1);
  expect(after.canPrint).toBe(false);
});

test("methotrexate as an injection is weekly too", () => {
  expect(stops(pad([add("Inj Folitrax 15 mg once daily")]))[0]).toMatch(/once a week/);
  expect(stops(pad([add("Inj Folitrax 15 mg once a week")]))).toEqual([]);
});

/** One spoken order, read perfectly, with the doctor's changes after it. */
const spoken = (words: string, m: Partial<ProposedMedicine>, edits: Omit<Extract<Edit, { kind: "field" }>, "kind" | "lineId">[] = [], action: ProposedMedicine["action"] = "start") => {
  const none = { strength: null, form: null, amount: null, timing: null, food: null, duration: null, condition: null, route: null, side: null, previously: null };
  const segments: Segment[] = [{ id: "s1", source: "text", startMs: 0, endMs: 0, text: words, heard: [] }];
  const build = (e: Edit[]) =>
    buildPad({ proposal: { ...empty, medicines: [{ ...none, name: "", action, quotes: [{ segmentId: "s1", quote: words }], ...m }] }, segments, patient: { id: "p", name: "", ageYears: 40, sex: null, weightKg: null, vitals: {}, lang: "en" }, previous: null, edits: e, habits: { medicines: [], corrections: {} }, today: "2026-12-25" });
  const id = build([]).medicines[0].id;
  return build(edits.map((e) => ({ ...e, kind: "field", lineId: id }))).medicines[0];
};

describe("insulin with no number", () => {
  test.each([["Lantus at bedtime", "at bedtime"], ["Mixtard subah shaam", "subah shaam"]])("%s asks how many units", (words, timing) => {
    const m = spoken(words, { name: words.split(" ")[0], timing });
    expect(m.amount).toMatchObject({ value: null, state: "check", question: "How many units?" });
    expect(patientText(m, "en")).not.toMatch(/1 unit/);
  });
  test("typed by hand too, and a number needs no question", () => {
    expect(typed("Lantus at bedtime").amount.question).toBe("How many units?");
    expect(patientText(typed("Lantus 12 units at bedtime"), "en")).toBe("Night 12 units. By injection.");
    expect(patientText(spoken("Lantus at bedtime", { name: "Lantus", timing: "at bedtime" }, [{ field: "amount", text: "10 units" }]), "en")).toBe("Night 10 units. By injection.");
  });
});

test.each([
  ["Pan 40 subah khali pet do hafte", { name: "Pan", strength: "40", timing: "subah", food: "khali pet", duration: "do hafte" }, { field: "duration", text: "1 month" }],
  ["Azee 500 roz ek, teen din", { name: "Azee", strength: "500", amount: "ek", timing: "roz", duration: "teen din" }, { field: "strength", text: "250 mg" }],
  ["Azee 500 roz ek, teen din", { name: "Azee", strength: "500", amount: "ek", timing: "roz", duration: "teen din" }, { field: "duration", text: "5 days" }],
] as const)("%s, corrected by hand, keeps none of the old words", (words, m, edit) => {
  const line = spoken(words, m, [edit]);
  expect(line.asSaid).toBeUndefined();
  expect([line.timing, line.amount, line.duration, line.strength].map((f) => f.state)).not.toContain("check");
});

test("advice said in Hindi in English letters prints in Hindi letters when a checked phrase says it", () => {
  const segments: Segment[] = [{ id: "s1", source: "text", startMs: 0, endMs: 0, text: "Paani zyada pijiye", heard: [] }];
  const fact = { id: "f", text: "Drink more water", state: "ok" as const, evidence: [{ segmentId: "s1", start: 0, end: 18 }] };
  expect(patientFact(fact, "hi", segments)).toMatch(/^[\u0900-\u097F, ।]+$/);
});

test("one dose is checked for a child when nobody said how many a day", () => {
  const of = (ml: number, when: string) => stops(pad([add(`Calpol 250/5 syrup ${ml} ml ${when}`)], { ageYears: 4, weightKg: 14 }));
  expect(of(10, "SOS")).toEqual([expect.stringMatching(/^Paracetamol is 36 mg\/kg a dose/)]);
  expect(of(10, "only if fever")).toHaveLength(1);
  expect(of(3, "SOS")).toEqual([]);
});

test("the 1 of 1-0-1 is no strength", () => {
  const { strength } = typed("Dolo 650 1-0-1 for 3 days");
  expect([strength.text, strength.question]).toEqual(["650 mg", undefined]);
});

describe("how much at each time is part of the order", () => {
  test("a typed dose keeps all four times", () => {
    expect(typed("Dolo 650 2-2-2-2 3 days").timing.value).toMatchObject({ morning: 2, noon: 2, evening: 2, night: 2 });
    expect(stops(pad([add("Dolo 650 2-2-2-2 3 days")]))).toHaveLength(1);
  });
  test("a mixture is part of the insulin's name", () => {
    const m = typed("Human Mixtard 30/70 20-0-10");
    expect([m.name.text, m.strength.text, m.timing.text, m.asSaid?.text]).toEqual(["Human Mixtard 30/70", "", "20-0-10", undefined]);
  });
  test("two listeners who heard different doses are asked about", () => {
    const words = "Mixtard 20 units morning 10 units night";
    const segments: Segment[] = [{ id: "s1", source: "mic", startMs: 0, endMs: 9000, text: words, heard: [{ listener: "gemini", text: words }, { listener: "deepgram", text: "Mixtard 20 units morning 14 units night" }] }];
    const medicine: ProposedMedicine = { quotes: [{ segmentId: "s1", quote: words }], action: "start", name: "Mixtard", strength: null, form: null, amount: null, timing: "20 units morning 10 units night", food: null, duration: null, condition: null, route: null, side: null, previously: null };
    const p = buildPad({ proposal: { ...empty, medicines: [medicine] }, segments, patient: { id: "p", name: "", ageYears: 50, sex: null, weightKg: null, vitals: {}, lang: "en" }, previous: null, edits: [], habits: { medicines: [], corrections: {} }, today: "2026-12-25" });
    expect(p.medicines[0].timing.state).toBe("check");
  });
  test("two teaspoons are counted once", () => {
    const m = spoken("Calpol 250 syrup 2 teaspoons morning and 2 teaspoons night", { name: "Calpol", strength: "250", form: "syrup", amount: "2 teaspoons", timing: "2 teaspoons morning and 2 teaspoons night" });
    expect([m.timing.text, m.amount.text]).toEqual(["1-0-1", "2 teaspoons (10 ml)"]);
  });
});

test("saying no to an allergy today does not wipe the one written last time", () => {
  const last = pad([{ kind: "add-fact", section: "allergies", id: "a", text: "Penicillin, rash" }]);
  const now = buildPad({ proposal: empty, segments: [], patient: { id: "p", name: "", ageYears: 40, sex: null, weightKg: null, vitals: {}, lang: "en" }, previous: { date: "2026-11-25", patientId: "p", pad: last }, edits: [add("Augmentin 625 BD 5 days"), { kind: "add-fact", section: "allergies", id: "b", text: "No penicillin allergy" }], habits: { medicines: [], corrections: {} }, today: "2026-12-25" });
  expect(now.allergies.map((a) => a.text)).toContain("Penicillin, rash");
  expect(stops(now)).toHaveLength(1);
});

test("dust leaves an unlisted medicine in no doubt", () => {
  const p = pad([add("Zyxoral 5 mg OD"), { kind: "add-fact", section: "allergies", id: "a", text: "Dust" }]);
  expect(p.medicines[0].marks.filter((m) => m.level === "amber")).toEqual([]);
});

describe("part of a tablet", () => {
  test.each([
    ["quarter tablet", "0-0-¼"],
    ["three fourth tablet", "0-0-¾"],
    ["paun goli", "0-0-¾"],
    ["half tablet", "0-0-½"],
  ])("%s at night is %s", (amount, timing) => {
    const m = spoken(`Clonazepam 0.5 mg, ${amount} at night for 2 weeks`, { name: "Clonazepam", strength: "0.5 mg", amount, timing: "at night", duration: "2 weeks" });
    expect(m.timing.text).toBe(timing);
    expect(typed(`Clonazepam 0.5 ${amount} at night`).timing.text).toBe(timing);
  });
  test("an amount nobody can count is asked about, and never one tablet", () => {
    const m = spoken("Telma 40 a couple of tablets in the morning", { name: "Telma", strength: "40", amount: "a couple of tablets", timing: "in the morning" });
    expect(m.amount.question).toBe('Heard "a couple of tablets". How much each time?');
    expect(patientText(m, "en")).not.toMatch(/1 tablet/);
  });
});

test("a gargle is spat out, whichever way it was said", () => {
  const m = spoken("Betadine se garare kijiye din mein teen baar", { name: "Betadine", timing: "din mein teen baar" });
  expect(m.route.text).toBe("Gargle");
  // The reader may quote only the name and the time for the order, and file the gargling as advice.
  const words = "Betadine se garare kijiye din mein teen baar.";
  const none = { strength: null, form: null, amount: null, timing: null, food: null, duration: null, condition: null, route: null, side: null, previously: null };
  const apart = buildPad({ proposal: { ...empty, medicines: [{ ...none, action: "start", name: "Betadine", timing: "din mein teen baar", quotes: [{ segmentId: "s1", quote: "Betadine" }, { segmentId: "s1", quote: "din mein teen baar" }] }] }, segments: [{ id: "s1", source: "text", startMs: 0, endMs: 0, text: words, heard: [] }], patient: { id: "p", name: "", ageYears: 40, sex: null, weightKg: null, vitals: {}, lang: "hi" }, previous: null, edits: [], habits: { medicines: [], corrections: {} }, today: "2026-12-25" });
  expect(patientText(apart.medicines[0], "hi")).toContain("निगलें नहीं");
  expect(patientText(m, "hi")).toContain("निगलें नहीं");
});

test("a second step filed inside the time is not lost", () => {
  const m = spoken("Wysolone 10 twice daily for 5 days then once daily", { name: "Wysolone", strength: "10", timing: "twice daily for 5 days then once daily" });
  expect(`${m.asSaid?.text ?? ""} ${(m.steps ?? []).map((s) => s.text).join()}`).toMatch(/once daily|Once a day/);
});

describe("the doctor's own words, and what was read from them", () => {
  test.each([
    ["Lantus 10 units at bedtime, increase by 2 units every 3 days", /increase by 2 units every 3 days/],
    ["Duolin 1 respule with 2 ml normal saline every 8 hours for 3 days", /1 respule with 2 ml normal saline every 8 hours for 3 days/],
    ["Duolin 1 respule in 2 ml NS TDS", /1 respule in 2 ml NS TDS/],
  ])("%s prints in those words alone", (t, words) => {
    const m = typed(t);
    expect([m.timing.text, m.amount.text, m.duration.text]).toEqual(["", "", ""]);
    expect(patientText(m, "en")).toMatch(words);
  });
  test("words that only add to the order leave the dose and the days", () => {
    const m = typed("Thyronorm 50 mcg one tablet 30 minutes before breakfast for 30 days");
    expect(patientText(m, "en")).toMatch(/^Morning 1 tablet\..*30 minutes before breakfast.*For 30 days\.$/);
  });
  test("while awake is part of when to take it", () => {
    expect(patientText(typed("Moxicip 1 drop right eye every 2 hours while awake for 3 days"), "en")).toMatch(/while awake/);
    const m = spoken("Moxicip eye drops, one drop in the right eye every two hours while awake for three days", { name: "Moxicip", form: "eye drops", amount: "one drop", side: "right eye", timing: "every two hours", duration: "three days" });
    expect(m.asSaid?.text).toMatch(/while awake/);
  });
  test("a new time typed over the doctor's own words is asked about", () => {
    const edits: Edit[] = [add("Atorva 10 every alternate night for 14 days"), { kind: "field", lineId: "x1", field: "timing", text: "every morning" }];
    const m = pad(edits).medicines[0];
    expect(typed("Atorva 10 every alternate night for 14 days").ownWords).toBe(true);
    expect([m.timing.text, m.asSaid?.state]).toEqual(["1-0-0", "check"]);
    const left = pad([...edits, { kind: "field", lineId: "x1", field: "asSaid", text: "" }]).medicines[0];
    expect(patientText(left, "en")).toMatch(/^Morning/);
  });
  test("a dose hidden behind the doctor's words is still checked", () => {
    expect(stops(pad([add("Dolo 650 2 tablets 4 times a day, reduce when better")]))).toHaveLength(1);
  });
});

test("nausea and vomiting is not nausea or vomiting, and both is no side", () => {
  const m = typed("Ondem 4 mg only if both nausea and vomiting");
  expect(m.side.text).toBe("");
  expect(patientText(m, "en")).toMatch(/nausea and vomiting/);
  expect(patientText(m, "hi")).toMatch(/और/);
});

test("saying one old allergy again keeps the other one on its line", () => {
  const last = pad([{ kind: "add-fact", section: "allergies", id: "a", text: "Penicillin and aspirin" }]);
  const now = buildPad({ proposal: empty, segments: [], patient: { id: "p", name: "", ageYears: 40, sex: null, weightKg: null, vitals: {}, lang: "en" }, previous: { date: "2026-11-25", patientId: "p", pad: last }, edits: [add("Ecosprin 75 HS 30 days"), { kind: "add-fact", section: "allergies", id: "b", text: "Penicillin" }], habits: { medicines: [], corrections: {} }, today: "2026-12-25" });
  expect(stops(now)).toHaveLength(1);
});

describe("every dose with every schedule says the same number on both halves", () => {
  const DOSES: [string, number][] = [["", 1], ["1 tablet", 1], ["2 tablets", 2], ["half tablet", 0.5], ["quarter tablet", 0.25], ["one and a half tablets", 1.5], ["1 and 1/2 tablets", 1.5], ["1 1/4 tablets", 1.25], ["one and three fourth tablets", 1.75]];
  const DAILY: [string, number[]][] = [["1-0-0", [1, 0, 0, 0]], ["0-0-1", [0, 0, 0, 1]], ["1-0-1", [1, 0, 0, 1]], ["1-1-1", [1, 1, 0, 1]], ["1-1-1-1", [1, 1, 1, 1]], ["in the morning", [1, 0, 0, 0]], ["morning and night", [1, 0, 0, 1]], ["at night", [0, 0, 0, 1]], ["subah shaam", [1, 0, 1, 0]]];
  const RATE = ["once a day", "BD", "TDS", "every 8 hours", "SOS"];
  const both = (dose: string, when: string) => {
    const words = `Mox 500 ${dose ? `${dose} ` : ""}${when} for 5 days`;
    return [typed(words), spoken(words, { name: "Mox", strength: "500", form: "tablet", amount: dose || null, timing: when, duration: "5 days" })];
  };
  const shown = (n: number) => ({ 0.25: "quarter|¼", 0.5: "half \\(½\\)", 1.25: "1¼", 1.5: "1½", 1.75: "1¾" })[n] ?? String(n);
  test.each(DAILY)("%s", (when, slots) => {
    for (const [dose, n] of DOSES)
      for (const m of both(dose, when)) {
        const t = m.timing.value;
        expect(t?.kind === "daily" && [t.morning, t.noon, t.evening, t.night], `${dose} ${when}`).toEqual(slots.map((s) => s * n));
        const said = patientText(m, "en").match(new RegExp(`(?:${shown(n)}) (?:tablet|capsule)s?`, "g"));
        expect(said, `${dose} ${when}: ${patientText(m, "en")}`).toHaveLength(slots.filter(Boolean).length);
      }
  });
  test.each(RATE)("%s", (when) => {
    for (const [dose, n] of DOSES.slice(1)) for (const m of both(dose, when)) {
      expect(m.amount.value?.value, `${dose} ${when}`).toBe(n);
      expect(patientText(m, "en")).toMatch(new RegExp(`(?:${shown(n)}) (?:tablet|capsule)`));
    }
  });
});

test("the day's total counts the tablets that were ordered", () => {
  expect(stops(pad([add("Dolo 650 2 tablets 1-1-1-1 for 3 days")]))).toEqual([expect.stringMatching(/5,200 mg/)]);
});

test("a tablet with no count is one tablet in a child's check too", () => {
  expect(stops(pad([add("Tab Dolo 650 SOS")], { ageYears: 2, weightKg: 10 }))).toEqual([expect.stringMatching(/65 mg\/kg a dose/)]);
});

test.each([["Crocin 240/5 10 ml TDS 3 days", "240 mg/5 ml", 10], ["Calpol 250/5 5 ml TDS 3 days", "250 mg/5 ml", 5], ["Calpol 250 mg/5 ml 5 ml TDS", "250 mg/5 ml", 5]])("%s keeps the ml", (t, strength, ml) => {
  const m = typed(t);
  expect([m.strength.text, m.amount.value]).toEqual([strength, expect.objectContaining({ value: ml, unit: "ml" })]);
});

test("a typed stop with only a strength needs no words of its own", () => {
  for (const t of ["Stop Ecosprin 75 mg", "Stop Telma 40"]) expect([typed(t).status, typed(t).asSaid]).toEqual(["stopped", undefined]);
});

test("a new name does not keep the old strength", () => {
  const renamed = pad([add("Taxim O 200 BD 5 days"), { kind: "field", lineId: "x1", field: "name", text: "Azithral" }]).medicines[0];
  expect([renamed.strength.text, renamed.strength.state]).toEqual(["", "check"]);
});

test("a visit that depends on something keeps its if when typed by hand", () => {
  expect(pad([{ kind: "review", text: "if fever continues, 3 days" }]).review.text).toMatch(/if the fever continues/i);
});

test("a whole and a part are one number for spoons, months and years too", () => {
  expect(patientText(typed("Telma 40 OD for 1 and 1/2 months"), "en")).toContain("For 45 days");
  expect(stops(pad([add("Syp Calpol 250/5 1 and 1/2 tsp four times a day")], { ageYears: 4, weightKg: 16 }))).toHaveLength(1);
});
