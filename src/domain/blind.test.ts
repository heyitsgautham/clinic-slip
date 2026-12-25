// The blind safety tests of 25 December 2026, replayed. fixtures/blind.json holds what the reader really answered for each input,
// so these tests say what the page does with it. Every patient in them is invented.

import { describe, expect, test } from "vitest";
import raw from "./fixtures/blind.json";
import kept from "./fixtures/kept.json";
import { buildPad } from "./pad";
import { numbersIn, parseDuration, parseFood, parseSide, parseTiming } from "./parse";
import { patientText } from "./patient-text";
import type { Edit, MedicineLine, Pad, Patient, PreviousVisit, ProposedFact, ProposedMedicine, Proposal, Segment } from "./types";

type Saved = { words: string[]; proposal: Partial<Proposal> };
const saved = raw as unknown as Record<string, Saved>;
const nobody: Patient = { id: "p1", name: "", ageYears: null, sex: null, weightKg: null, vitals: {}, lang: "hi" };
const empty: Proposal = { complaints: [], history: [], allergies: [], findings: [], diagnosis: [], medicines: [], tests: [], advice: [], review: null, repeatPrevious: null, toldPatient: [], patient: { ageYears: null, weightKg: null, pregnant: null, quotes: [] }, newPatientAt: null };
const segments = (words: string[], source: Segment["source"] = "text"): Segment[] => words.map((text, i) => ({ id: `s${i + 1}`, source, startMs: 0, endMs: 0, text, heard: [] }));
type Extra = { previous?: PreviousVisit; edits?: Edit[]; patient?: Partial<Patient>; source?: Segment["source"] };
const build = (words: string[], proposal: Partial<Proposal>, o: Extra = {}): Pad =>
  buildPad({ proposal: { ...empty, ...proposal, patient: { ...empty.patient, ...proposal.patient } }, segments: segments(words, o.source), patient: { ...nobody, ...o.patient }, previous: o.previous ?? null, edits: o.edits ?? [], habits: { medicines: [], corrections: {} }, today: "2026-12-25" });
const replay = (id: string, o?: Extra) => build(saved[id].words, saved[id].proposal, o);

type M = Partial<Omit<ProposedMedicine, "quotes">> & { name: string };
const med = (quote: string | string[], m: M): ProposedMedicine => ({ quotes: [quote].flat().map((q) => ({ segmentId: /^s\d\|/.test(q) ? q.slice(0, 2) : "s1", quote: q.replace(/^s\d\|/, "") })), action: "start", strength: null, form: null, amount: null, timing: null, food: null, duration: null, condition: null, route: null, side: null, previously: null, ...m });
const fact = (quote: string, text: string, o: Partial<ProposedFact> = {}): ProposedFact => ({ quotes: [{ segmentId: "s1", quote }], text, present: true, about: "patient", saidBy: "doctor", ...o });

/** One line as the page has it. "?" marks a field that isn't settled, and quote marks hold the doctor's own words. */
const row = (l: MedicineLine) =>
  [l.status === "new" ? "" : l.status, l.name.text, ...(["strength", "amount", "timing", "food", "duration", "condition", "side"] as const).map((f) => (l[f].text ? `${l[f].text}${l[f].state === "check" ? "?" : ""}` : "")), ...(l.steps ?? []).map((s) => `then ${s.text}`), l.asSaid?.text ? `"${l.asSaid.text}"${l.asSaid.state === "check" ? "?" : ""}` : "", l.previously ? `was ${l.previously}` : ""].filter(Boolean).join(" | ");
const rows = (pad: Pad) => pad.medicines.map(row);
const marks = (pad: Pad) => [...pad.marks, ...pad.medicines.flatMap((m) => m.marks)];
const messages = (pad: Pad, level: "stop" | "amber" | "note") => marks(pad).filter((m) => m.level === level).map((m) => m.message);
const questions = (pad: Pad) => pad.medicines.flatMap((l) => [l.name, l.strength, l.form, l.amount, l.timing, l.food, l.duration, l.condition, l.route, l.side, l.asSaid].flatMap((f) => (f?.question ? [`${l.name.text}: ${f.question}`] : [])));
const hindi = (pad: Pad, name: string) => patientText(pad.medicines.find((m) => m.name.text === name)!, "hi");

describe("1a. could cause serious harm", () => {
  test.each<[string, string, string[]]>([
    ["4. a dose that goes up later", "e23", ['Lantus | units | 0-0-10? | "10 units HS, increase to 14 units after 1 week"?']],
    ["5. Monday to Friday, and another dose at the weekend", "e01", ["Warf | 3 mg | 5 times a week, Monday to Friday", "Warf | 2 mg | Twice a week, Saturday, Sunday"]],
    ["5. the second run", "a49", ["Warf | 3 mg | 5 times a week, Monday to Friday", "Warf | 2 mg | Twice a week, Saturday, Sunday"]],
    ["6. Monday to Saturday", "b01", ["Acitrom | 2 mg | 6 times a week, Monday to Saturday | 30 days", "Acitrom | 1 mg | Once a week, Sunday | 30 days"]],
    ["7. Monday to Friday for a month", "c12", ["Dapsone | 100 | 5 times a week, Monday to Friday | 30 days"]],
    ["8. सोमवार से शनिवार", "e03", ["Folvite | 5 mg | 1 tablet | 6 times a week, Monday to Saturday | 30 days", "Folitrax | 7.5 mg | Once a week, Sunday | 30 days"]],
    ["8. Monday se Saturday", "c14", ["Folvite | 1 tablet | 6 times a week, Monday to Saturday", "Folitrax | 10 mg | Once a week, Sunday"]],
    ["10. stop only if giddy", "d03", ["Amlong | 5 mg | Once a day | 30 days", 'continue | Telma | "If giddiness or BP below 100 then stop Telma"']],
    ["11. agar chakkar aaye to band", "d04", ["Telma | 40 mg | 1-0-0", 'continue | Amlong | "Agar chakkar aaye to Amlong band kar dena"']],
    ["12. stop five days before the operation", "a24", ["continue | Ecosprin", 'continue | Clopidogrel | "Clopidogrel band kar do operation se paanch din pehle"', "continue | Telma | 40 mg"]],
    ["12. the other wording", "e12", ['continue | Clopilet | "Clopilet operation se paanch din pehle band karna, operation ke baad doctor batayenge tab chalu"', "continue | Ecosprin"]],
    ["13. stop for five days, then start again", "b04", ['continue | Ecosprin | "Ecosprin aaj se paanch din ke liye band rakho, daant nikalne ke baad phir se shuru karna"', "continue | Telma | 40 mg | 1-0-0"]],
    ["14. a hold around a scan", "b05", ['continue | Metformin | "Metformin CT scan se do din pehle band kar dena aur do din baad phir shuru karna"']],
    ["14. a hold on one day", "b06", ['continue | Glycomet | "Hold Glycomet on the day of surgery only"', "continue | Thyronorm | 100 mcg | Once a day | Empty stomach"]],
    ["15. an antibiotic only if the fever is still there", "d07", ["Dolo | 650 mg | 3 times a day", "Azithral | 500 mg | 1 tablet | Once a day | 3 days | Agar teen din mein bukhar na utre"]],
    ["15. in English", "e11", ["Dolo | 650 mg | 3 times a day | 3 days", "Taxim O | 200 mg | Twice a day | 5 days | If fever not settling in 48 hours"]],
    ["16. at night SOS, at most two a week", "e04", ['Ativan | 1 mg | Only if needed | maximum 2 per week | "at night"']],
    ["17. at most three a week is not three a day", "b14", ['Ativan | 1 mg | ½ tablet | Only if needed | "at night max 3 per week"']],
    ["18. then 3 tabs is three tablets", "c09", ["Deflazacort | 6 mg | 5 tablets | Once a day | 5 days | then 3 tablets, Once a day, 5 days | then 1 tablet, Once a day, 5 days"]],
  ])("%s", (_, id, want) => expect(rows(replay(id))).toEqual(want));

  test("4. the patient reads the doctor's words, and never once a week", () => {
    expect(hindi(replay("e23"), "Lantus")).toBe("10 units HS, increase to 14 units after 1 week।");
  });
  test("10 to 14. no hold or condition ever prints as a stop", () => {
    for (const id of ["d03", "d04", "a24", "e12", "b04", "b05", "b06"]) for (const l of replay(id).medicines) expect([id, patientText(l, "hi").includes("अब न लें")]).toEqual([id, false]);
    // A plain stop still does.
    const words = "Amlong aaj se band karo";
    expect(patientText(build([words], { medicines: [med(words, { name: "Amlong", action: "stop" })] }).medicines[0], "hi")).toContain("अब न लें");
  });
  test("15. the patient's half keeps the 'not', and never says only if needed", () => {
    expect(hindi(replay("d07"), "Azithral")).toBe("Agar teen din mein bukhar na utre। दिन में 1 बार, 1 गोली। 3 दिन तक।");
    expect(hindi(replay("e11"), "Taxim O")).not.toContain("सिर्फ ज़रूरत");
  });

  // Row 1: the allergy on the last slip.
  const first = build(["Allergic to sulfa, rash. BP 146/90. Tab Telma 40 OD morning 30 days."], { allergies: [fact("Allergic to sulfa, rash", "Sulfa, rash")], medicines: [med("Tab Telma 40 OD morning 30 days", { name: "Telma", strength: "40", timing: "OD morning", duration: "30 days" })] });
  const previous: PreviousVisit = { date: "2026-11-25", patientId: "p1", pad: first };
  const septran = med("Tab Septran DS BD 3 days", { name: "Septran DS", form: "Tab", timing: "BD", duration: "3 days" });
  test("1. a recorded allergy comes to the next visit and stops the order", () => {
    const pad = build(["Loose motions 2 days. Tab Septran DS BD 3 days. Continue Telma."], { medicines: [septran, med("Continue Telma", { name: "Telma", action: "continue" })] }, { previous });
    expect(pad.allergies.map((a) => [a.text, a.state, a.note])).toEqual([["Sulfa, rash", "ok", "From 25 November 2026"]]);
    expect([messages(pad, "stop"), pad.canPrint]).toEqual([["Allergy recorded. Septran DS contains sulfamethoxazole, a close relative."], false]);
  });
  test("1. a 'no' today asks, and still stops", () => {
    const pad = build(["Koi allergy? Nahi. Tab Septran DS BD 3 days."], { allergies: [fact("Koi allergy? Nahi", "Medicine allergy", { present: false })], medicines: [septran] }, { previous });
    expect(pad.allergies.map((a) => [a.text, a.state])).toEqual([["No medicine allergy", "ok"], ["Sulfa, rash", "check"]]);
    expect(pad.canPrint).toBe(false);
  });
  test("1. another patient's last slip brings nothing", () => {
    expect(build(["Tab Septran DS BD 3 days."], { medicines: [septran] }, { previous: { ...previous, patientId: "p2" } }).allergies).toEqual([]);
  });
  test("9. 'Mummy ko' and then 'Mummy ke liye' is the patient's allergy", () => {
    const pad = replay("b34");
    expect([pad.allergies.map((a) => a.text), messages(pad, "stop")]).toEqual([["Augmentin rash"], ["Allergy recorded. Mox contains amoxicillin."]]);
  });
  test("9. when it could be the speaker's, a clash is asked about", () => {
    const pad = build(["Mere bete ko Bactrim se rash hua tha. Septran DS subah shaam teen din."], { allergies: [fact("Mere bete ko Bactrim se rash hua tha", "Bactrim rash", { about: "other" })], medicines: [med("Septran DS subah shaam teen din", { name: "Septran DS", timing: "subah shaam", duration: "teen din" })] });
    expect(messages(pad, "amber")).toEqual(["Someone's allergy fits Septran DS. Is it the patient's?"]);
    expect(pad.allergies).toEqual([]);
  });
});

describe("1b. wrong and certain", () => {
  test.each<[string, string, string[]]>([
    ["21. ear drops are never for the eye", "d16", ["Ciplox | 2 drops | 4 times a day | 5 days | LEFT EAR"]],
    ["21. the right ear", "e05", ["Ciplox | 3 drops | Twice a day | 7 days | RIGHT EAR"]],
    ["22. do not take on empty stomach", "c06", ["Combiflam | Twice a day | After food | 3 days"]],
    ["22. khaali pet bilkul mat lena", "c05", ["Zerodol P | Morning 1, evening 1 | After food | 5 days"]],
    ["22. do not take before food", "c07", ["Glycomet | 500 mg | Twice a day | After food | 30 days"]],
    ["22. pet khaali mat lena, and roz nahi", "b10", ["Combiflam | Only if needed | After food | Dard ho to"]],
    ["22. beside a line about alcohol", "b11", ["Metrogyl | 400 mg | 3 times a day | After food | 5 days"]],
    ["23. not with breakfast, half an hour before", "c08", ['Thyronorm | 25 mcg | 1-0-0 | 60 days | "nashte ke saath mat lena, aadha ghanta pehle"']],
    ["24. for knee pain is a reason", "a14", ["Combiflam | 3 times a day | After food | 3 days | for knee pain"]],
    ["25. for vomiting, two days", "b03", ["Emeset | 4 mg | 3 times a day | 2 days | for vomiting", "Cremaffin | 15 ml | 0-0-1 | for constipation"]],
    ["26. during periods", "c02", ["Meftal Spas | Twice a day | 3 days | during periods", "Tranexa | 500 mg | 3 times a day | 3 days | for heavy bleeding"]],
    ["27. if not better in 2 days start", "a48", ["Augmentin | 625 mg | Twice a day | 5 days | If not better in 2 days", "Cetzine | 10 mg | 0-0-1 | 3 days"]],
    ["28. only after the report", "d06", ["Eltroxin | 25 mcg | Empty stomach | only after TSH report comes"]],
    ["30. the old medicine keeps its own name", "c17", ["changed | Telma H | 40 mg + 12.5 mg | 1 tablet | 1-0-0 | was Telma 40 mg"]],
    ["30. Telma to Telma AM", "e16x", ["changed | Telma AM | 1 tablet | 1-0-0 | 30 days | was Telma 40 mg"]],
    ["31. an injection's dose is not its strength in each ml", "d18", ["Diclofenac | 75 mg | Once only, now", "Voveran | 50 mg | Twice a day | After food | 3 days"]],
    ["32. a respule", "e20x", ['Budecort | 0.5 mg | Twice a day | 5 days | "nebulise"']],
    ["33. phir mahine mein ek", "b20", ["Neurobion Forte | Twice a week | 28 days | then Once a month"]],
    ["34. a plan to go up by two units", "d24", ['changed | Lantus | units | 0-0-12? | till fasting below 130 | "Increase by 2 units every 3 days till fasting below 130. Currently 12 units at night"?']],
    ["36. 10 to 14 days", "e21x", ["Cetzine | 10 mg | 0-0-1 | 10 to 14 days", "Dolo | 650 mg | 3 times a day | 3 to 5 days"]],
    ["37. fever above 101", "b31", ["Mox | 125 mg/5 ml | 5 ml | 3 times a day | 5 days", "Meftal P | 5 ml | Only if needed | for fever above 101"]],
  ])("%s", (_, id, want) => expect(rows(replay(id))).toEqual(want));

  test("19, 20. two patients on one slip never share it", () => {
    for (const [id, mine, theirs] of [["a30", "Ascoril LS", "Nitrofurantoin"], ["d23", "Nitrofurantoin", "Zyloric"], ["e14", "Amlong", "Inderal"]]) {
      const pad = replay(id);
      expect(pad.medicines.map((m) => m.name.text), id).toEqual([mine]);
      expect(messages(pad, "amber"), id).toContain("A new patient may have started here. Split the visit?");
      expect(pad.tray.some((t) => t.important && t.text.includes(theirs)), id).toBe(true);
    }
    // One header, said twice, is one patient.
    expect(messages(build(["Ramesh 50 M cough. Tab Azithral 500 OD 3 days. Ramesh 50 M, review 3 days."], { medicines: [med("Tab Azithral 500 OD 3 days", { name: "Azithral", strength: "500", timing: "OD", duration: "3 days" })] }), "amber")).toEqual([]);
  });
  test("24 to 28. nobody who said a count is told 'only if needed', and nobody hears 'up to'", () => {
    for (const id of ["a14", "b03", "c02", "a48", "d06"]) for (const l of replay(id).medicines) expect(patientText(l, "en"), id).not.toMatch(/only if needed|at most/i);
  });
  test("29. same medicines, 3 more days", () => {
    const old = build(["Azithral 500 OD 5 days."], { medicines: [med("Azithral 500 OD 5 days", { name: "Azithral", strength: "500", timing: "OD", duration: "5 days" })] });
    expect(rows(build(["Same medicines 3 more days."], { repeatPrevious: { quotes: [{ segmentId: "s1", quote: "Same medicines 3 more days" }], exceptNames: [] } }, { previous: { date: "2026-12-20", patientId: "p1", pad: old } }))).toEqual(["continue | Azithral | 500 mg | Once a day | 3 days"]);
  });
  test("35. tablets after another line of the same medicine are never milligrams", () => {
    const pad = replay("b23");
    expect(JSON.stringify(rows(pad))).not.toContain("6 mg");
    expect(pad.tray.some((t) => t.text.includes("6 tabs"))).toBe(true);
  });
  test("38. a renamed line asks for its strength again", () => {
    const words = "Tab Telma 40 OD";
    const p = { medicines: [med(words, { name: "Telma", strength: "40", timing: "OD" })] };
    const l = build([words], p, { edits: [{ kind: "field", lineId: "m-telma", field: "name", text: "Amlong" }] }).medicines[0];
    expect([l.name.text, l.strength.text, l.strength.state, l.strength.question]).toEqual(["Amlong", "", "check", "Amlong has no 40 mg. Which strength?"]);
    // A name that was misheard keeps the strength it does come in.
    expect(build([words], p, { edits: [{ kind: "field", lineId: "m-telma", field: "name", text: "Pan" }] }).medicines[0].strength.text).toBe("40 mg");
  });
});

describe("1c. words that disappeared", () => {
  const who = (pad: Pad) => Object.fromEntries(Object.entries(pad.who ?? {}).map(([k, v]) => [k, v?.text]));
  test("name, sex, age and weight", () => {
    expect(who(replay("a01"))).toEqual({ name: "Suresh", sex: "Male", ageYears: "58 y" });
    expect(who(replay("a04"))).toEqual({ ageYears: "8 months", weightKg: "8 kg" });
    expect(who(replay("b32"))).toEqual({ ageYears: "5 months", weightKg: "6 kg" });
    expect(who(replay("a19"))).toEqual({ ageYears: "7 months", weightKg: "7 kg" });
    expect(who(replay("d11"))).toEqual({ ageYears: "2 y", weightKg: "10 kg (22 lb)" });
    for (const [words, want] of [["Kiran 36 male, cough", { name: "Kiran", sex: "Male", ageYears: "36 y" }], ["Name: Sunita Rao, Sex: Female", { name: "Sunita Rao", sex: "Female" }], ["Suresh 45M", { name: "Suresh", sex: "Male", ageYears: "45 y" }], ["58-year-old female with cough", { sex: "Female", ageYears: "58 y" }], ["Two year old Meera", { ageYears: "2 y" }], ["He is six weeks old", { ageYears: "6 weeks" }], ["Nurse: 81 kilos, doctor. Last time he was 76.", { weightKg: "81 kg" }]] as const)
      expect(who(build([words], {})), words).toEqual(want);
  });
  test("near miss: a father's age, an old weight, how long it has been, and a strength", () => {
    for (const words of ["Papa 60 saal ke hain", "Dard do saal ka hai", "do saal se sugar hai", "wajan pehle 80 kilo tha", "10 kilo wajan kam hua", "Kitne saal ke hain?", "Telma 40 M", "5 kilo chawal", "Baby has fever for 3 days", "5 mahine ki pregnant"]) expect(who(build([words], {})), words).toEqual({});
  });
  test("a stated pregnancy", () => {
    expect(replay("c19").history.map((h) => h.text)).toContain("Pregnant, 10 weeks");
    expect(build(["Pregnant 12 weeks. Tab Folvite 5 OD 1 month."], {}).history.map((h) => h.text)).toEqual(["Pregnant, 12 weeks"]);
  });
  test.each<[string, string[]]>([
    ["a50", ["Candid B | Twice a day | 14 days", 'Betnovate N | 0-0-1 | 5 days | "face"']],
    ["e18x", ['Betnovate N | 0-0-1 | 5 days | "on face"', 'Candid | Twice a day | 28 days | "between toes"', 'Moov | 3 times a day | "on left shoulder"']],
    ["d20", ['T-Bact | 3 times a day | 7 days | "on right leg wound"', 'Volini | Twice a day | "left knee"']],
    ["e06", ["Genticyn | 2 drops | 3 times a day | 5 days | LEFT EAR", "Soliwax | 4 drops | 0-0-1 | 5 days | BOTH EARS"]],
    ["d19", ['Monocef | 1000 mg | Twice a day | 5 days | "after test dose"', "Pan | 40 mg | Once a day | 5 days"]],
    ["o07", ["Niftran | 100 mg | Twice a day | After food | 5 days", 'Citralka | 10 ml | 3 times a day | 5 days | "in a glass of water"']],
    ["o28", ['Permethrin | 5% | 0-0-1 | "whole body, wash after 8 hours, repeat after 1 week"', "Atarax | 25 mg | 0-0-1 | 7 days"]],
    ["b22", ['Alendronic Acid | 70 mg | Once a week | Empty stomach | 90 days | "with full glass of water, sit upright 30 min"']],
    ["b24", ['Foracort | 6 mcg + 200 mcg | 2 puffs | Twice a day | 30 days | "with spacer, gargle after use"', "Asthalin | 2 puffs | Only if needed | 30 days"]],
  ])("%s keeps the place and the way to take it", (id, want) => {
    expect(rows(replay(id))).toEqual(want);
    for (const l of replay(id).medicines) if (l.asSaid) expect(patientText(l, "hi"), id).toContain(l.asSaid.text);
  });
});

describe("1d. the same thing twice, inside combinations", () => {
  test.each([["c24", "amlodipine"], ["a18", "domperidone"], ["c21", "atorvastatin"], ["c23", "glimepiride"], ["d21", "telmisartan"], ["a16", "paracetamol"]])("%s has %s twice", (id, ingredient) => {
    const hit = replay(id).marks.filter((m) => m.code === "same-ingredient" && m.message.includes(ingredient));
    expect(hit.map((m) => [m.level, m.lineIds.length])).toEqual([["amber", 2]]);
  });
  test("paracetamol in three products on one page", () => {
    const words = "Dolo 650 three times a day, Combiflam twice a day, and Zerodol P three times a day";
    const pad = build([words], { medicines: [med("Dolo 650 three times a day", { name: "Dolo", strength: "650", timing: "three times a day" }), med("Combiflam twice a day", { name: "Combiflam", timing: "twice a day" }), med("Zerodol P three times a day", { name: "Zerodol P", timing: "three times a day" })] });
    expect(messages(pad, "amber")).toEqual(["Dolo and Combiflam and Zerodol P all contain paracetamol."]);
  });
  test("one medicine on different days is not the same thing twice", () => expect(replay("e01").marks).toEqual([]));
  test("drops for the other ear are asked about", () => {
    const pad = replay("a03");
    expect(questions(pad)).toEqual(["Otorex: The left ear was named before. Which one?"]);
    expect(patientText(pad.medicines[0], "en")).toContain("Ask the doctor: Right ear?");
    // The same side, or a "normal" other side, asks nothing.
    expect(questions(replay("a02"))).toEqual([]);
  });
});

describe("2. what the page showed and got wrong", () => {
  test("a stop always says which lines it is about", () => {
    for (const id of ["d10", "d11"]) {
      const stop = marks(replay(id)).find((m) => m.level === "stop")!;
      expect(stop.lineIds.every((x) => replay(id).medicines.some((l) => l.id === x)) && stop.lineIds.length > 0, id).toBe(true);
    }
  });
  test.each<[string, string, string[]]>([
    ["two times in one breath", "b15", ["Eptoin | 100 mg | 1-0-2 | 90 days"]],
    ["a dose in three parts", "b16", ["Tegretol | 200 mg | 1-½-1½ | 30 days"]],
    ["ten tablets to buy are not ten at bedtime", "c01", ['Restyl | 0.5 mg | Only if needed | "HS, not more than 2 per week, 10 tablets only"']],
    ["the tablet and the eye drops stay two lines", "d17", ["Ciplox | 500 mg | Twice a day | 5 days", "Ciplox | 1 drop | 4 times a day | 5 days | LEFT EYE"]],
    ["20U subah 10U raat", "a06", ["Mixtard 30/70 | units | 20-0-10 | Before food | 30 days"]],
    ["16 units morning and 10 units night", "e22x", ["Novomix | 30 | units | 16-0-10 | Before food | 30 days"]],
    ["the limit, the most and the days", "a47", ['Dolo | 650 mg | 1 tablet | Every 6 hours | 3 days | if temp more than 100 | "max 4 in a day"']],
    ["day 1, then the rest", "a46", ['Azithral | 500 mg | then 250 mg, Once a day, 4 days | "on day 1"']],
    ["other days of the week", "c11", ["Dytor | 10 mg | 3 times a week, Monday, Wednesday, Friday | 30 days", "Dytor | 20 mg | 3 times a week, Tuesday, Thursday, Saturday | 30 days"]],
    ["a thyroid dose by the day", "e02", ["Thyronorm | 100 mcg | 5 times a week, Monday to Friday | Empty stomach | 90 days", "Thyronorm | 125 mcg | Twice a week, Saturday, Sunday | Empty stomach | 90 days"]],
    ["daily from Tuesday to Sunday", "c13", ["Evion | 400 mg | 6 times a week, Tuesday to Sunday"]],
    ["at the onset of migraine", "c16", ["Ultracet | Only if needed, up to 2 a day | 3 days", 'Naxdom | 500 mg + 10 mg | maximum 2 per week | "at onset of migraine"']],
    ["x 3 and x 30 are days", "b12", ["Dolo | 650 mg | 1 tablet | 1-1-1 | 3 days", "Azithral | 500 mg | 1 tablet | 1-0-0 | 3 days", "Levocet | 5 mg | 1 tablet | 0-0-1 | 5 days", "Becosules | 1 capsule | 0-1-0 | 30 days"]],
    ["x 1/12 is a month", "d26", ["Livogen | 1 tablet | Once a day | 30 days", "Zentel | 400 mg | Once only, now", "Pan | 40 mg | 1 tablet | Once a day | Before food | 7 days"]],
    ["a condition for stopping, beside the order", "e10", ['continue | Glycomet | 500 mg | Twice a day | "Stop Glycomet if vomiting or loose motions"', "continue | Telma | 40 mg | Once a day"]],
    ["words about another medicine stay off this one", "d05", ["Glycomet | 500 mg | Morning 1, evening 1 | After food"]],
  ])("%s", (_, id, want) => expect(rows(replay(id))).toEqual(want));
  test("'that is not an allergy' takes it off, and says so", () => {
    const pad = replay("c28");
    expect([pad.allergies, messages(pad, "stop"), pad.canPrint]).toEqual([[], [], true]);
    expect(pad.tray.map((t) => t.reason)).toContain("Called not an allergy, so not on the page");
    // The patient saying they have no other allergy cancels nothing.
    const words = "Penicillin se rash hua tha. Aur koi allergy nahi hai. Mox 500 TDS";
    expect(build([words], { allergies: [fact("Penicillin se rash hua tha", "Penicillin rash", { saidBy: "patient" })], medicines: [med("Mox 500 TDS", { name: "Mox", strength: "500", timing: "TDS" })] }).canPrint).toBe(false);
  });
});

describe("3 and 4. advice nobody gave, and questions nobody needed", () => {
  const ordinary = Object.keys(saved).filter((id) => id.startsWith("o"));
  test("34 ordinary prescriptions, with one needed question and one about a child's or adult's nose drops", () => {
    expect(ordinary.length).toBe(34);
    expect(ordinary.flatMap((id) => questions(replay(id)))).toEqual(["Nasivion: Which strength?", "Cremaffin: 2 spoons. How many ml?"]);
  });
  test("nobody is told what is usual", () => {
    for (const id of Object.keys(saved)) expect(marks(replay(id)).map((m) => m.message).filter((m) => /usually once a day|is taken once a day/.test(m)), id).toEqual([]);
  });
  test("a brand we could not check gets a note, and an allergy beside it still asks", () => {
    const words = "Tab Orofer XT OD after food 2 months.";
    const p = { medicines: [med("Tab Orofer XT OD after food 2 months", { name: "Orofer XT", timing: "OD", food: "after food", duration: "2 months" })] };
    const pad = build([words], p);
    expect([questions(pad), messages(pad, "amber"), messages(pad, "note")[0]]).toEqual([[], [], "We could not confirm what is in this."]);
    expect(messages(build([`Allergic to sulfa. ${words}`], { ...p, allergies: [fact("Allergic to sulfa", "Sulfa")] }), "amber")).toEqual(["Allergy recorded, but this medicine could not be checked."]);
  });
  test("a lookalike from another class is never offered", () => {
    for (const [name, strength] of [["Rabipur", null], ["Otorex", null], ["Artamin", "250"], ["Cefix", "200"]] as const) {
      const words = `${name} ${strength ?? ""} OD`;
      expect(questions(build([words], { medicines: [med(words, { name, strength, timing: "OD" })] })), name).toEqual([]);
    }
    // A real mishearing still is.
    expect(questions(build(["Combithlam TDS"], { medicines: [med("Combithlam TDS", { name: "Combithlam", timing: "TDS" })] }))).toEqual(["Combithlam: Combiflam?"]);
  });
  test("an everyday word filed as a medicine is asked about", () => {
    for (const name of ["Tablet", "BP ki goli"]) expect(questions(build([`${name} 1 week`], { medicines: [med(`${name} 1 week`, { name })] })), name).toEqual([`${name}: Which medicine is it?`]);
    for (const name of ["ECG", "Dressing", "Sugar"]) expect(questions(build([`${name} 1 week`], { medicines: [med(`${name} 1 week`, { name })] })), name).toEqual([`${name}: Is this a medicine?`]);
  });
  test("0.25 mg and 250 mcg are one answer", () => {
    const words = "Clonotril 0.25 HS";
    expect(row(build([words], { medicines: [med(words, { name: "Clonotril", strength: "0.25", timing: "HS" })] }).medicines[0])).toBe("Clonotril | 0.25 mg | 0-0-1");
  });
  test("'check with the doctor' never takes the place of a condition", () => {
    for (const id of ["a47", "c02", "c16", "b32", "o15"]) for (const l of replay(id).medicines) if (l.condition.text || l.asSaid) expect([id, l.name.text, patientText(l, "en")]).toEqual([id, l.name.text, expect.not.stringContaining("Check this medicine")]);
    // It still stands for a strength nobody sells.
    const words = "Tab Alprax 2.5 HS 5 days";
    expect(patientText(build([words], { medicines: [med(words, { name: "Alprax", strength: "2.5", timing: "HS", duration: "5 days" })] }).medicines[0], "en")).toBe("Check this medicine with the doctor before taking it.");
  });
});

describe("the reviewer's report", () => {
  const steroid = "Omnacortil 40 mg subah nashte ke baad paanch din, phir 30 mg paanch din, phir 20 paanch din, phir 10 paanch din, phir band.";
  test("S1. a course with steps missing shows the words, however short the quote", () => {
    for (const quote of [steroid.slice(0, -1), "Omnacortil 40 mg subah nashte ke baad paanch din, phir 30 mg paanch din"]) {
      const l = build([steroid], { medicines: [med(quote, { name: "Omnacortil", strength: "40 mg", timing: "subah", food: "nashte ke baad", duration: "paanch din", steps: [{ amount: "30 mg", timing: null, duration: "paanch din", quote: { segmentId: "s1", quote: "30 mg paanch din" } }] })] }).medicines[0];
      expect([l.timing.state, l.asSaid?.state]).toEqual(["check", "check"]);
      for (const step of ["30 mg", "20 paanch", "10 paanch"]) expect(patientText(l, "hi"), quote).toContain(step);
    }
  });
  test("S2, S3. a summary that lost its 'no' gives way to the words", () => {
    const advice = (said: string, text: string) => build([said], { advice: [fact(said, text)] }).advice.map((a) => a.text);
    expect(advice("no beer 🍺❌ no red meat", "Beer. Red meat")).toEqual(["No beer 🍺❌ no red meat"]);
    expect(advice("no alcohol, no smoking, no cold drinks", "Alcohol. Smoking. Cold drinks.")).toEqual(["No alcohol, no smoking, no cold drinks"]);
    expect(advice("beer ❌", "Beer")).toEqual(["Beer ❌"]);
    expect(advice("Paani piyo, thanda mat piyo", "Drink water")).toEqual(["Paani piyo, thanda mat piyo"]);
    // Nothing is lost here.
    for (const [said, text] of [["Thanda mat khana", "Avoid cold food"], ["khatta mat khana, thanda mat peena", "Avoid sour and cold food"], ["Paani piyo, thanda mat piyo", "Drink water. Avoid cold drinks"], ["Ecosprin band mat karna", "Do not stop Ecosprin"]]) expect(advice(said, text), said).toEqual([text]);
  });
  test("S3. a test the words refuse is not a test", () => {
    const pad = build(["Ultrasound abhi nahi chahiye"], { tests: [fact("Ultrasound abhi nahi chahiye", "Ultrasound")] });
    expect([pad.tests, pad.tray.map((t) => t.reason)]).toEqual([[], ["The words say no to this test"]]);
  });
  test("S6, S7. a referral and a sign to come back for reach the list", () => {
    const reasons = (words: string, p: Partial<Proposal> = {}) => build([words], p).tray.filter((t) => t.important).map((t) => t.reason);
    expect(reasons("Refer to cardiology emergency for primary angioplasty, ambulance has been called.")).toContain("Referral heard, not on the page");
    expect(reasons("I am sending you to a neurologist, today itself.")).toEqual(["Referral heard, not on the page"]);
    expect(reasons("Come back earlier if you notice swelling around the eyes or any change in your vision.")).toEqual(["Return sign heard, not on the page"]);
    expect(reasons("Saans phoole to turant hospital aana")).toContain("Return sign heard, not on the page");
    expect(reasons("If she becomes drowsy or stops passing urine, bring her in right away.")).toContain("Return sign heard, not on the page");
    // Tamil "aana" is "but", and Hindi "aana" is "come".
    expect(reasons("Konjam paravala doctor, aana sapta odane erichal varudhu")).not.toContain("Return sign heard, not on the page");
    // On the page already, so there is nothing to list.
    expect(reasons("Refer to cardiology.", { advice: [fact("Refer to cardiology", "Refer to cardiology")] })).toEqual([]);
  });
  test("S8. a second injection given in the same breath", () => {
    const words = "I'm giving a tetanus injection now and one Voveran injection now.";
    const pad = build([words], { medicines: [med("one Voveran injection now", { name: "Voveran", form: "injection", amount: "one", timing: "now" })] });
    expect(pad.tray.some((t) => t.important && t.text.includes("tetanus"))).toBe(true);
  });
  test("S9, S10. a pause with dates, and a start in two weeks", () => {
    const hold = "Hold the metformin from two days before until two days after the scan, then restart the same dose.";
    expect(rows(build([hold], { medicines: [med(hold.slice(0, -1), { name: "metformin", action: "stop" })] }))).toEqual([`continue | Metformin | "${hold.slice(0, -1)}"`]);
    const start = "febutaz 40 od x 1 mth start after 2 wks not now";
    expect(rows(build([start], { medicines: [med(start, { name: "febutaz", strength: "40", timing: "od", duration: "x 1 mth", condition: "start after 2 wks not now" })] }))).toEqual(["Febutaz | 40 mg | Once a day | 30 days | start after 2 wks not now"]);
  });
  test("S15. 'at ten weeks' is the baby's age then", () => {
    const pad = build(["He is six weeks old. Next vaccines at ten weeks."], { review: { quotes: [{ segmentId: "s1", quote: "Next vaccines at ten weeks" }], text: "10 weeks" } });
    expect([pad.review.value?.days, pad.review.state]).toEqual([28, "check"]);
    expect(build(["Next vaccines at ten weeks."], { review: { quotes: [{ segmentId: "s1", quote: "Next vaccines at ten weeks" }], text: "10 weeks" } }).review).toMatchObject({ value: null, state: "check" });
  });
  test("S16. insulin that was 16 and 8", () => {
    const words = ["Increase Human Mixtard 30/70 to 20 units in the morning and 10 at night. Earlier he was on 16 and 8."];
    expect(rows(build(words, { medicines: [med(["Increase Human Mixtard 30/70 to 20 units in the morning and 10 at night", "Earlier he was on 16 and 8"], { name: "Human Mixtard 30/70", action: "change", amount: "20 units", timing: "20 units in the morning and 10 at night", previously: "16 and 8" })] }))).toEqual(["changed | Human Mixtard 30/70 | units | 20-0-10 | was 16 and 8 units"]);
  });
  test("S16. one number between morning and night could be either's, so it is asked and never guessed", () => {
    for (const words of ["subah 10 raat", "in the morning 10 at night"]) {
      const asked = parseTiming(words, { amount: 20, insulin: true });
      expect([asked.value, asked.question, asked.choices?.map((c) => c.label)], words).toEqual([null, "20-0-10 or 10-0-20?", ["20-0-10", "10-0-20"]]);
    }
  });
  // Found by evals/losses.ts: what the page says when the reader leaves out one part of an order.
  test("a bare 'band' after a medicine the reader took for an order is asked about", () => {
    const words = ["Theek hai, Brufen band."];
    for (const action of ["start", "taking"] as const) {
      const pad = build(words, { medicines: [med("Brufen band", { name: "Brufen", action })] });
      expect([questions(pad), pad.tray.map((t) => t.reason)], action).toEqual([action === "start" ? expect.arrayContaining(['Brufen: Heard "no" or "stop" for Brufen. Still order it?']) : [], ["More was said about Brufen"]]);
    }
  });
  test("a hold read as a new medicine is still only a hold", () => {
    const words = "Masoodon se khoon aaye toh Ecosprin rok dena aur batana";
    expect(rows(build([words], { medicines: [med(words, { name: "Ecosprin", condition: "Masoodon se khoon aaye toh" })] }))).toEqual([`continue | Ecosprin | "${words}"`]);
  });
  test("insulin's later dose never takes the place of today's", () => {
    const words = "Toujeo 8 units raat ko, do hafte baad 10 units kar lena";
    const [line] = build([words], { medicines: [med(words, { name: "Toujeo", amount: "8 units", instructions: ["do hafte baad 10 units kar lena"] })] }).medicines;
    expect([line.amount.text, line.timing.text, line.asSaid?.state, line.asSaid?.text]).toEqual(["8 units", "0-0-8", "check", "8 units raat ko, do hafte baad 10 units kar lena"]);
  });
  test("a schedule put together from two sentences doesn't swallow the condition between them", () => {
    const words = "Tab Cilacar 10 every morning. If BP is above 160 at home, take an extra one in the evening and call me.";
    const [line] = build([words], { medicines: [med(["Tab Cilacar 10 every morning", "If BP is above 160 at home, take an extra one in the evening and call me"], { name: "Cilacar", strength: "10", form: "Tab", amount: "one" })] }).medicines;
    expect([line.timing.state, line.asSaid?.text]).toEqual(["check", expect.stringContaining("If BP is above 160 at home, take an extra one")]);
    const milk = ["Doxy 100 subah shaam, saat din", "doodh ke saath nahi leni hai yeh"];
    expect(build(milk, { medicines: [med([milk[0], `s2|${milk[1]}`], { name: "Doxy", strength: "100", duration: "saat din" })] }).medicines[0].asSaid?.text).toBe("doodh ke saath nahi");
  });
  test("a step that only repeats the order doesn't hide its condition", () => {
    const words = "Paracetamol syrup 250 mg per 5 mL, give 2.5 mL every 6 hours if fever";
    const p = med(words, { name: "Paracetamol", form: "syrup", amount: "2.5 mL", timing: "every 6 hours" });
    const [line] = build([words], { medicines: [{ ...p, steps: [{ amount: "2.5 mL", timing: "every 6 hours", duration: null, quote: p.quotes[0] }] }] }).medicines;
    expect([line.condition.text, line.steps]).toEqual(["if fever", undefined]);
  });
  test("'every 6 hours as needed' keeps its every, and 'for two months' is not something already taken", () => {
    const words = "Paracetamol 650 mg every 6 hours as needed for fever";
    expect(build([words], { medicines: [med(words, { name: "Paracetamol", strength: "650 mg", timing: "every 6 hours", condition: "as needed" })] }).medicines[0].asSaid?.text).toBe("every 6 hours");
    const puffs = "Seroflo 250 two puffs morning and night through a spacer, for two months";
    expect(questions(build([puffs], { medicines: [med(puffs, { name: "Seroflo", strength: "250", amount: "two puffs", timing: "morning and night", duration: "two months", instructions: ["through a spacer"] })] }))).toEqual([]);
  });
  test("S18. rv, r/v, r/w and f/u", () => {
    for (const [words, days] of [["Dolo 650 TDS 3d. rv 3d", 3], ["r/v 1 month", 30], ["rv 2 wks w uric acid", 14], ["f/u 5 days", 5], ["R/w 5d", 5]] as const) expect(build([words], {}).review.value?.days, words).toBe(days);
    expect(build(["RV dysfunction on echo"], {}).review.value).toBeNull();
  });
  test("V1. 'not more than three in a day' is never three at a time", () => {
    const words = "Take paracetamol 500 mg only if the headache is bad, not more than three in a day.";
    for (const m of [{ timing: "not more than three in a day" }, { amount: "three", timing: "in a day" }, { amount: "three" }]) {
      const pad = build([words], { medicines: [med(words.slice(5, -1), { name: "paracetamol", strength: "500 mg", condition: "only if the headache is bad", ...m })] });
      expect(rows(pad)).toEqual(["Paracetamol | 500 mg | Only if needed, up to 3 a day | only if the headache is bad"]);
      expect(messages(pad, "stop")).toEqual([]);
    }
  });
  test("V2. only if you cannot sleep is not every night", () => {
    const words = "Clonotril 0.25 only if you cannot sleep.";
    expect(rows(build([words], { medicines: [med(words.slice(0, -1), { name: "Clonotril", strength: "0.25", condition: "only if you cannot sleep" })] }))).toEqual(["Clonotril | 0.25 mg | Only if needed | only if you cannot sleep"]);
  });
  test("V7, V9, V10. now, e/d, LE and BE, and ORS in Devanagari", () => {
    const now = "Ecosprin 325 chew now";
    expect(rows(build([now], { medicines: [med(now, { name: "Ecosprin", strength: "325", timing: "chew now" })] }))).toEqual(['Ecosprin | 325 mg | Once only, now | "chew"']);
    const eyes = "Moxicip e/d 1 drop LE qid 5d. Refresh Tears BE qid";
    expect(rows(build([eyes], { medicines: [med("Moxicip e/d 1 drop LE qid 5d", { name: "Moxicip", form: "e/d", amount: "1 drop", timing: "qid", duration: "5d", side: "LE" }), med("Refresh Tears BE qid", { name: "Refresh Tears", timing: "qid", side: "BE" })] }))).toEqual(["Moxicip | 1 drop | 4 times a day | 5 days | LEFT EYE", "Refresh Tears | 4 times a day | BOTH EYES"]);
    const ors = "ओआरएस पीते रहिए, रेसकाडोट्रिल 100 दिन में तीन बार तीन दिन";
    expect(rows(build([ors], { medicines: [med("ओआरएस पीते रहिए", { name: "ओआरएस", timing: "पीते रहिए" }), med("रेसकाडोट्रिल 100 दिन में तीन बार तीन दिन", { name: "रेसकाडोट्रिल", strength: "100", timing: "दिन में तीन बार", duration: "तीन दिन" })] }))).toEqual(["Oral Rehydration Salts | Small sips through the day", "Racecadotril | 100 mg | 3 times a day | 3 days"]);
  });
});

describe("rule 8, with orders nobody has seen before", () => {
  // Each ending changes who, how much, how often, how long, when, where or whether, in words the parser has no field for.
  const endings = [
    "half on Sundays", "skip if BP below 100", "taper over 2 weeks", "until the reports come", "one extra at night if needed", "only on dialysis days", "not on fasting days", "double after a week", "hold during Ramzan",
    "every third night", "5 days on and 2 days off", "stop when the fever goes", "increase by 5 mg every week", "before the scan only", "instead of the old one from Monday", "reduce to half after 10 days", "alternate with Pan 40", "max 8 in a week",
    "jab tak dard rahe", "ek din chhod ke ek din, phir roz", "sugar kam ho to mat lena", "operation ke baad se", "do hafte baad aadhi", "sirf jab zyada takleef ho", "जब तक बुखार रहे", "ऑपरेशन के बाद से", "दो हफ्ते बाद आधी", "காய்ச்சல் போகும் வரை", "ரெண்டு வாரம் அப்புறம் பாதி",
  ];
  const base = "Tab Telma 40 OD";
  const settled = (l: MedicineLine) => l.timing.state === "ok" && !l.asSaid && !l.condition.text && !l.steps?.length;
  test.each(endings)("%s", (ending) => {
    for (const [words, quote] of [[`${base} ${ending}.`, `${base} ${ending}`], [`${base}, ${ending}.`, `${base}, ${ending}`], [`${base} ${ending}.`, base]]) {
      const pad = build([words], { medicines: [med(quote, { name: "Telma", form: "Tab", strength: "40", timing: "OD" })] });
      const l = pad.medicines[0];
      // Never a neat schedule that lost the ending.
      expect(settled(l), `${words} | ${quote}`).toBe(false);
      const shown = [l.asSaid?.text, l.condition.text, l.timing.text, l.duration.text, ...(l.steps ?? []).map((s) => s.text), ...pad.tray.map((t) => t.text)].join(" ");
      const lost = ending.split(/[\s,]+/).filter((w) => /[\p{L}\p{N}]/u.test(w) && !shown.toLowerCase().includes(w.toLowerCase()));
      expect(lost.filter(() => l.asSaid !== undefined), `${words} | ${quote} shows ${shown}`).toEqual([]);
      if (l.asSaid?.state === "check") for (const lang of ["en", "hi", "ta"] as const) expect(patientText(l, lang)).toContain(l.asSaid.text);
    }
  });
  // Near misses: a plain order with ordinary talk around it asks nothing and prints nothing extra.
  test.each(["please", "for one month", "after food", "ok, take care", "lena hai, samjhe", "roz, theek hai", "ek mahine tak", "regularly", "subah", "खाने के बाद, ठीक है", "சாப்பிட்ட பிறகு, சரியா"])("near miss: %s", (ending) => {
    const pad = build([`${base} ${ending}.`], { medicines: [med(`${base} ${ending}`, { name: "Telma", form: "Tab", strength: "40", timing: "OD" })] });
    expect([pad.medicines[0].asSaid, questions(pad), pad.medicines[0].timing.state]).toEqual([undefined, [], "ok"]);
  });
  test("the doctor's answer settles it, and the words still print", () => {
    const words = "Inj Lantus 10 units HS, increase to 14 units after 1 week";
    const p = { medicines: [med(words, { name: "Lantus", form: "Inj", amount: "10 units", timing: "HS" })] };
    const asked = build([words], p).medicines[0];
    expect([asked.asSaid?.question, asked.asSaid?.choices?.map((c) => c.label)]).toEqual(['Heard "10 units HS, increase to 14 units after 1 week". Print these words?', ["Print them as said", "Leave them out"]]);
    const [keep, leave] = asked.asSaid!.choices!.map((c) => build([words], p, { edits: [{ kind: "field", lineId: asked.id, field: "asSaid", text: c.value }] }));
    expect([keep.medicines[0].asSaid?.state, keep.medicines[0].timing.state, patientText(keep.medicines[0], "hi"), keep.tray]).toEqual(["doctor", "ok", `${words.replace("Inj Lantus ", "")}।`, []]);
    expect([row(leave.medicines[0]), questions(leave)]).toEqual(["Lantus | units | 0-0-10", []]);
  });
  test("words taken back are not kept, even when the reader sets them aside", () => {
    const words = "Omez 20 kaalaila verum vayithula, oru vaaram. Illa illa, rendu vaaram podunga";
    expect(rows(build([words], { medicines: [med(words, { name: "Omez", strength: "20", timing: "kaalaila", food: "verum vayithula", duration: "rendu vaaram", instructions: ["oru vaaram", "Illa illa"] })] }))).toEqual(["Omez | 20 mg | 1-0-0 | Empty stomach | 14 days"]);
  });
  test("a medicine whose name holds numbers can be taken back", () => {
    const words = ["Mixtard thirty seventy, twenty units subah", "Mixtard thirty seventy nahi dena"];
    expect(questions(build(words, { medicines: [med(words[0], { name: "Mixtard thirty seventy", amount: "twenty units", timing: "subah" })] }))).toEqual(['Mixtard 30/70: Heard "no" or "stop" for Mixtard 30/70. Still order it?']);
  });
  test("words the reader kept aside are shown, unless a field already has them", () => {
    const words = "Tab Telma 40 OD left arm patch side";
    const pad = build([words], { medicines: [med(words, { name: "Telma", form: "Tab", strength: "40", timing: "OD", instructions: ["left arm patch side"] })] });
    expect(pad.medicines[0].asSaid?.text).toContain("left arm");
    const plainly = "Tab Telma 40 OD after food";
    expect(build([plainly], { medicines: [med(plainly, { name: "Telma", form: "Tab", strength: "40", timing: "OD", food: "after food", instructions: ["after food"] })] }).medicines[0].asSaid).toBeUndefined();
  });
});

describe("found by the brain agent", () => {
  const one = (words: string, m: M) => build([words], { medicines: [med(words, m)] }).medicines[0];
  test("1. a stop with a day, a time, a condition or a restart is a hold, and prints as it was said", () => {
    for (const [words, name, instructions] of [
      ["Clopilet Friday tak mat lo, Saturday se phir shuru", "Clopilet", ["Friday tak", "Saturday se phir shuru"]], ["Clopilet Friday tak mat lo, Saturday se phir shuru", "Clopilet", undefined],
      ["Glycomet sirf kal subah mat lena", "Glycomet", ["sirf kal subah"]], ["Glycomet sirf kal subah mat lena", "Glycomet", undefined],
      ["Clopilet शुक्रवार तक मत लो", "Clopilet", undefined], ["Don't take Glycomet on the morning of the test", "Glycomet", undefined], ["Skip Lasix during loose motions", "Lasix", undefined], ["Amlong velli varai niruthunga", "Amlong", undefined], ["Stop Lasix, two doses only", "Lasix", ["two doses only"]],
    ] as const) {
      const l = one(words, { name, action: "stop", ...(instructions ? { instructions: [...instructions] } : {}) });
      expect([l.status, l.asSaid?.text], words).toEqual(["continue", words]);
      for (const lang of ["en", "hi", "ta"] as const) expect(patientText(l, lang), words).toBe(`${words}${lang === "hi" ? "।" : "."}`);
    }
  });
  test("1. near miss: a plain stop is still a stop", () => {
    for (const words of ["Telma band karo", "Telma aaj se band karo", "Telma mat lo ab", "Stop Telma", "Telma band kar dijiye, uski jagah Dolo 650, dard ho to", "Telma hata do, ab zaroorat nahi", "Woh Telma band karo sabse pehle"]) expect(one(words, { name: "Telma", action: "stop" }).status, words).toBe("stopped");
    expect(one("Telma band karo", { name: "Telma", action: "stop", instructions: ["aaj se"] }).status).toBe("stopped");
  });
  test("2. an 'if' about a third dose is not a condition on the order", () => {
    const words = "Labetalol 100 BD, add third dose at noon if BP stays above 150/100";
    for (const instructions of [["add third dose at noon if BP stays above 150/100"], undefined]) {
      const l = one(words, { name: "Labetalol", strength: "100", timing: "BD", ...(instructions ? { instructions } : {}) });
      expect([l.condition.text, l.asSaid?.state, l.asSaid?.text]).toEqual(["", "check", words.replace("Labetalol ", "")]);
    }
    // The reader's own condition stays where it put it.
    expect(one("Dolo 650 BD if pain", { name: "Dolo", strength: "650", timing: "BD", condition: "if pain" }).condition.text).toBe("if pain");
  });
  test("3, 6. 3/12, 3/52, 3/7, hafte baad and mahine baad", () => {
    for (const [words, days] of [["RV 3/12", 90], ["rv 3/52", 21], ["Review 3/7", 3], ["Hafte baad aana", 7], ["हफ्ते बाद आना", 7], ["Mahine baad dikhana", 30]] as const) {
      expect(build([words], { review: { quotes: [{ segmentId: "s1", quote: words }], text: words } }).review.value?.days, words).toBe(days);
      // When the reader misses it, it is on the page or in the list.
      const pad = build([words], {});
      expect(pad.review.value?.days === days || pad.tray.some((t) => t.important && /^Return visit/.test(t.reason)), words).toBe(true);
    }
    expect(build(["Review on 3/12/2027"], {}).review.value).toBeNull();
  });
  test("4. only a patient who is a child needs a weight", () => {
    const stops = (words: string[], p: Partial<Proposal>) => messages(build(words, p), "stop");
    const folvite = { medicines: [med("s2|Folvite 5 roz ek", { name: "Folvite", strength: "5", timing: "roz ek" }), med("s2|Calpol 650 teen baar", { name: "Calpol", strength: "650", timing: "teen baar" })] };
    expect(stops(["Paanchva mahina chal raha hai", "Baby ki movement kam lage to turant aana. Folvite 5 roz ek. Calpol 650 teen baar"], folvite)).toEqual([]);
    expect(stops(["Aur bachche kaise hain?", "Folvite 5 roz ek. Calpol 650 teen baar"], folvite)).toEqual([]);
    for (const words of ["Bachche ko Calpol 250 5 ml teen baar do", "Calpol 250 5 ml teen baar for the baby", "குழந்தைக்கு Calpol 250 5 ml teen baar"]) expect(stops([words], { medicines: [med(words, { name: "Calpol", strength: "250", amount: "5 ml", timing: "teen baar" })] }), words).toEqual(["Child's weight not recorded. Dose can't be checked."]);
  });
  test("5. a length under a numbered list is for all of it", () => {
    const list = (end: string) => build([`1. Telma 40 OD\n2. Atorva 10 HS for 10 days\n3. Ecosprin 75 OD\n${end}`], { medicines: [med("Telma 40 OD", { name: "Telma", strength: "40", timing: "OD" }), med("Atorva 10 HS for 10 days", { name: "Atorva", strength: "10", timing: "HS", duration: "10 days" }), med(["Ecosprin 75 OD", end], { name: "Ecosprin", strength: "75", timing: "OD", duration: end })] }).medicines.map((m) => m.duration.text);
    for (const end of ["x 3 months", "x 3/12", "3 months"]) expect(list(end), end).toEqual(["90 days", "10 days", "90 days"]);
    // On the same line as the last one, it is that one's own.
    expect(build(["1. Telma 40 OD\n2. Ecosprin 75 OD x 3 months"], { medicines: [med("Telma 40 OD", { name: "Telma", strength: "40", timing: "OD" }), med("Ecosprin 75 OD x 3 months", { name: "Ecosprin", strength: "75", timing: "OD", duration: "x 3 months" })] }).medicines.map((m) => m.duration.text)).toEqual(["", "90 days"]);
  });
});

describe("found by the pad agent", () => {
  test("a pattern with an escape survives folding, so the condition is in the patient's language", () => {
    for (const [said, hi] of [["if vomiting", "उल्टी होने पर।"], ["if itching", "खुजली होने पर।"], ["if dizzy", "चक्कर आने पर।"]]) {
      const words = `Tab Emeset 4 ${said}`;
      expect(patientText(build([words], { medicines: [med(words, { name: "Emeset", strength: "4", condition: said })] }).medicines[0], "hi"), said).toContain(hi);
    }
  });
  test("'same patient' lets the later words back in", () => {
    const { words, proposal } = saved.a30;
    const input = { proposal: { ...empty, ...proposal, patient: { ...empty.patient, ...proposal.patient } }, segments: segments(words), patient: nobody, previous: null, edits: [], habits: { medicines: [], corrections: {} }, today: "2026-12-25" };
    expect(buildPad(input).medicines.length).toBe(1);
    const pad = buildPad({ ...input, samePatient: true });
    expect([pad.medicines.map((m) => m.name.text), pad.marks.some((m) => /new patient/.test(m.message))]).toEqual([["Ascoril LS", "Nitrofurantoin"], false]);
  });
  test("'dono khane ke baad' is said of both", () => {
    const meds = [med("Dolo 650 teen baar", { name: "Dolo", strength: "650", timing: "teen baar" }), med("Pan 40 ek baar roz", { name: "Pan", strength: "40", timing: "ek baar roz" })];
    for (const end of ["dono khane ke baad", "both after food", "दोनों खाने के बाद"]) {
      const pad = build([`Dolo 650 teen baar, Pan 40 ek baar roz, ${end}.`], { medicines: meds });
      expect([rows(pad), pad.tray], end).toEqual([["Dolo | 650 mg | 3 times a day | After food", "Pan | 40 mg | Once a day | After food"], []]);
    }
    // Both eyes are not two medicines, and a food that was said for one of them stays.
    const eyes = "Dolo 650 teen baar. Moxicip eye drops dono aankh mein subah shaam";
    expect(rows(build([eyes], { medicines: [meds[0], med("Moxicip eye drops dono aankh mein subah shaam", { name: "Moxicip", form: "eye drops", timing: "subah shaam", side: "dono" })] }))).toEqual(["Dolo | 650 mg | 3 times a day", "Moxicip | Morning 1, evening 1 | BOTH EYES"]);
  });
});

describe("the voice report", () => {
  test("1. a name glued to its form", () => {
    for (const words of ["TabletTelma. 40. One in the morning. For one month.", "TabletAzithral. 500. Once a day."]) expect(build([words], {}).tray.some((t) => t.important && /^(?:Telma|Azithral)/.test(t.text)), words).toBe(true);
    const words = "TabletTelma 40 one in the morning";
    expect(rows(build([words], { medicines: [med(words, { name: "Telma", strength: "40", timing: "one in the morning" })] }))).toEqual(["Telma | 40 mg | 1 tablet | 1-0-0"]);
  });
  test("3. a blood pressure nobody can have", () => {
    const finding = (said: string, text: string) => build([said], { findings: [fact(said, text)] }).findings.map((f) => [f.text, f.state]);
    expect(finding("பிபி 120 பை 80", "BP 1120")).toEqual([["BP 120/80", "ok"]]);
    for (const bad of ["BP 1300/84, pulse 78", "BP 1150/90", "BP 80/120", "Pulse 980", "SpO2 990", "Sugar 4"]) expect(finding(bad, bad), bad).toEqual([[bad, "check"]]);
    for (const good of ["BP 230/130", "BP 70/40", "Pulse 180", "SpO2 82", "Sugar 560", "BP 130/84, pulse 78", "Stopped BP medicine, 10 days ago", "Sugar for 4 years"]) expect(finding(good, good), good).toEqual([[good, "ok"]]);
  });
  test("4. one 'two' feeds one field", () => {
    const words = "Tablet Glycomet GP two twice a day before food for one month.";
    for (const m of [{ strength: "two", amount: "two" }, { amount: "two" }]) expect(rows(build([words], { medicines: [med(words.slice(0, -1), { name: "Glycomet GP", form: "Tablet", timing: "twice a day", food: "before food", duration: "one month", ...m })] }))).toEqual(["Glycomet GP | 500 mg + 2 mg | Twice a day | Before food | 30 days"]);
  });
  test("5. Olmez and Omez stay two medicines", () => {
    const words = "Tablet Olmez 20, once daily in the morning, for one month. Capsule Omez 20, before breakfast, for two weeks.";
    const omez = "Capsule Omez 20, before breakfast, for two weeks";
    const both = [med("Tablet Olmez 20, once daily in the morning, for one month", { name: "Olmez", form: "Tablet", strength: "20", timing: "once daily in the morning", duration: "one month" }), med(omez, { name: "Omez", form: "Capsule", strength: "20", timing: "before breakfast", food: "before breakfast", duration: "two weeks" })];
    expect(rows(build([words], { medicines: both }))).toEqual(["Olmez | 20 mg | 1-0-0 | 30 days", "Omez | 20 mg | 1-0-0 | Before food | 14 days"]);
    // The second one filed as something told to the patient, with the first one misheard.
    const heard = words.replace("Olmez", "Omes");
    const pad = build([heard], { medicines: [{ ...both[0], name: "Omes", quotes: [{ segmentId: "s1", quote: "Tablet Omes 20, once daily in the morning, for one month" }] }], toldPatient: [{ quotes: [{ segmentId: "s1", quote: omez }], medicineName: "Omez", timing: "before breakfast", duration: "two weeks" }] });
    expect(pad.medicines.map((m) => [m.name.text, m.duration.text])).toEqual([["Omes", "30 days"], ["Omez", "14 days"]]);
    // Said twice under one name is still one line.
    const twice = "Dolo 650 TDS 3 days. Dolo 650 three times a day.";
    expect(rows(build([twice], { medicines: [med("Dolo 650 TDS 3 days", { name: "Dolo", strength: "650", timing: "TDS", duration: "3 days" }), med("Dolo 650 three times a day", { name: "Dolo", strength: "650", timing: "three times a day" })] }))).toEqual(["Dolo | 650 mg | 3 times a day | 3 days"]);
  });
  test("14. காலையில ஒண்ணு, ராத்திரி ஒண்ணு", () => {
    const words = "Telma 40 காலையில ஒண்ணு, ராத்திரி ஒண்ணு";
    expect(rows(build([words], { medicines: [med(words, { name: "Telma", strength: "40", timing: "காலையில ஒண்ணு, ராத்திரி ஒண்ணு" })] }))).toEqual(["Telma | 40 mg | 1 tablet | 1-0-1"]);
  });
  test("16. all for one month", () => {
    const list = [["Tab Telma 40 in the morning", "Telma", "40", "in the morning"], ["Tab Rosuvas 10 at night for 10 days", "Rosuvas", "10", "at night"], ["Tab Glycomet 500 twice a day", "Glycomet", "500", "twice a day"]] as const;
    for (const end of ["All for one month.", "Sab ek mahine ke liye.", "सब एक महीने के लिए।"]) {
      const pad = build([`${list.map((x) => x[0]).join(". ")}. ${end}`], { medicines: list.map(([q, name, strength, timing]) => med(q, { name, strength, timing, duration: name === "Rosuvas" ? "10 days" : null })) });
      expect(pad.medicines.map((m) => [m.name.text, m.duration.text]), end).toEqual([["Telma", "30 days"], ["Rosuvas", "10 days"], ["Glycomet", "30 days"]]);
    }
  });
  test("19. an old slip's complaint and tests are not today's", () => {
    const pad = build(["c/o knee pain. Adv HbA1c. Tab Telma 40 OD"], { complaints: [fact("c/o knee pain", "Knee pain")], tests: [fact("Adv HbA1c", "HbA1c")], medicines: [med("Tab Telma 40 OD", { name: "Telma", strength: "40", timing: "OD", action: "taking" })] }, { source: "photo" });
    expect([pad.complaints, pad.tests, pad.tray.map((t) => t.reason)]).toEqual([[], [], ["On an old paper, not said today", "On an old paper, not said today"]]);
  });
});

describe("a stop stays a stop", () => {
  const stop = (words: string, name: string, quote: string, instructions: string[] = []) => {
    const pad = build([words], { medicines: [med(quote, { name, action: "stop", instructions })] });
    return { pad, line: pad.medicines.find((l) => l.name.text.startsWith(name))! };
  };
  // Each has a reason, a number, a "not" or another medicine beside the stop. None of them limits it.
  test.each<[string, string, string, string[]?]>([
    ["Your potassium has come back a little high at 5.6, so I'd like to stop the Spironolactone.", "Spironolactone", "stop the Spironolactone", ["potassium has come back a little high at 5.6, so I'd like"]],
    ["Voveran 50 she takes from the medical store okay she should not take that every day stop it", "Voveran", "Voveran 50 she takes from the medical store okay she should not take that every day stop it", ["she should not take that every day"]],
    ["Stop Brufen, it hurts your stomach when you take it.", "Brufen", "Stop Brufen", ["it hurts your stomach when you take it"]],
    ["Brufen band karo, jab lete ho to pet dard hota hai.", "Brufen", "Brufen band karo", ["jab lete ho to pet dard hota hai"]],
    ["You have been taking Brufen for 5 days, stop it.", "Brufen", "You have been taking Brufen for 5 days, stop it"],
    ["Stop Brufen and take Dolo 650 for five days.", "Brufen", "Stop Brufen"],
    ["Voveran band, Dolo 650 teen din ke liye.", "Voveran", "Voveran band"],
    ["Glycomet band kar do, kidney ka report 2.4 aaya hai.", "Glycomet", "Glycomet band kar do", ["kidney ka report 2.4 aaya hai"]],
    ["Stop Ecosprin, don't take it again.", "Ecosprin", "Stop Ecosprin, don't take it again", ["don't take it again"]],
    ["Atorva raat wali band karo.", "Atorva", "Atorva raat wali band karo", ["raat wali"]],
    ["Stop Glimy, sugar was 60 before breakfast.", "Glimy", "Stop Glimy", ["sugar was 60 before breakfast"]],
    ["Stop Brufen, you had bleeding after the last operation.", "Brufen", "Stop Brufen", ["you had bleeding after the last operation"]],
    ["Stop Amlodipine because your feet swell up in the evening.", "Amlodipine", "Stop Amlodipine", ["because your feet swell up in the evening"]],
    ["Telma aaj se band.", "Telma", "Telma aaj se band", ["aaj se"]],
  ])("%s", (words, name, quote, instructions) => {
    const { pad, line } = stop(words, name, quote, instructions);
    expect([line.status, line.asSaid]).toEqual(["stopped", undefined]);
    // What was said beside it is not on the paper, so it is in the tray.
    for (const x of instructions ?? []) for (const n of numbersIn(x)) expect(pad.tray.map((t) => t.text).join(" ; ")).toContain(String(n.n));
  });
  test("how it was taken, said earlier, is no condition on the stop", () => {
    const words = ["Losar 50 aur Zerodol jab dard ho", "Zerodol mat lo ab, kidney pe asar hota hai"];
    for (const m of [{ condition: "jab dard ho" }, { instructions: ["jab dard ho"] }]) expect(build(words, { medicines: [med(["Zerodol jab dard ho", "s2|Zerodol mat lo ab, kidney pe asar hota hai"], { name: "Zerodol", action: "stop", ...m })] }).medicines[0].status).toBe("stopped");
  });
  test.each<[string, string, string[]?]>([
    ["Hold Ecosprin 75 for five days, then restart", "Ecosprin"],
    ["Stop Warf five days before the operation", "Warf"],
    ["If giddy, stop Telma", "Telma"],
    ["Stop Jardiance", "Jardiance", ["restart Saturday"]],
    ["Stop Ecosprin", "Ecosprin", ["surgery se paanch din pehle"]],
    ["Glycomet band rakho jab tak ulti ho rahi hai", "Glycomet"],
    ["Stop Telma when BP goes below 100", "Telma"],
    ["Clopilet daant nikalne ke baad paanch din tak band", "Clopilet"],
    ["Stop Metformin from tomorrow", "Metformin"],
    ["Jis din khana na khao us din Glimy mat lena", "Glimy"],
  ])("a limit makes it a hold: %s", (words, name, instructions) => {
    const { line } = stop(words, name, words, instructions);
    expect([line.status, line.asSaid?.text]).toEqual(["continue", [words, ...(instructions ?? [])].join(". ")]);
  });
  test("a stop said after a hold is asked about", () => {
    const hold = "Masoodon se khoon aaye toh Ecosprin 75 rok dena";
    const pad = build([hold, "Don't take Ecosprin"], { medicines: [med(hold, { name: "Ecosprin", strength: "75", action: "stop" })] });
    expect([pad.medicines[0].name.question, pad.tray.map((t) => t.text)]).toEqual(['Heard "no" or "stop" for Ecosprin. Still order it?', ["Don't take Ecosprin"]]);
  });
  test("'hata ke dus din kar do' changes the length and stops nothing", () => {
    const [l] = build(["Combiflam for 5 days", "Combiflam for 5 days hata ke dus din kar do"], { medicines: [med("Combiflam for 5 days", { name: "Combiflam", duration: "5 days" })] }).medicines;
    expect([l.asSaid, l.duration.question]).toEqual([undefined, "5 days or 10 days?"]);
  });
});

describe("nothing the reader kept is lost", () => {
  // Every different instruction and later step in the saved replies of all the readers we tried, one medicine at a time.
  type Reply = { id: string; medicine: Partial<ProposedMedicine> & { name: string; quotes: ProposedMedicine["quotes"]; action: ProposedMedicine["action"] } };
  const { words, replies } = kept as unknown as { words: Record<string, (string | { photo: string })[]>; replies: Reply[] };
  /** Words that must never vanish: a day, a time, a "no", a condition, the end of a course. */
  const LOUD = /^(?:if|unless|until|till|when|only|not|no|never|avoid|stop|band|bandh|mat|nahi|agar|jab|tak|sunday|monday|tuesday|wednesday|thursday|friday|saturday|somvar|mangalvar|budhvar|guruvar|shukravar|shanivar|itvar|morning|night|evening|subah|dopahar|shaam|raat|report|kulla)$/i;
  /** A correction with its new value on the page: "500 nahi", "nahi nahi", "only change". */
  const CORRECTION = /^(?:only change|(?:\S+ )?(?:nahi|nahin|illa|sorry)(?: (?:nahi|illa|\S+ rehne))?)$/i;
  test("every number, day, time, 'no' and condition is on the line or in the tray", () => {
    expect(replies.length).toBeGreaterThan(150);
    const lost: string[] = [];
    for (const { id, medicine } of replies) {
      const segs: Segment[] = words[id].map((x, i) => ({ id: `s${i + 1}`, source: typeof x === "string" ? "text" : "photo", startMs: 0, endMs: 0, text: typeof x === "string" ? x : x.photo, heard: [] }));
      const full = { ...med("", { name: medicine.name }), ...medicine } as ProposedMedicine;
      const pad = buildPad({ proposal: { ...empty, medicines: [full] }, segments: segs, patient: nobody, previous: null, habits: { medicines: [], corrections: {} }, today: "2026-12-25", edits: [] });
      const page = [...pad.medicines.flatMap((l) => [l.name.text, l.strength.text, l.amount.text, l.timing.text, l.food.text, l.duration.text, l.condition.text, l.side.text, l.route.text, l.asSaid?.text, l.previously, ...(l.steps ?? []).map((s) => s.text), ...[l.strength, l.amount, l.timing, l.duration].flatMap((f) => (f.choices ?? []).map((c) => c.label))]), ...pad.tray.map((t) => t.text), pad.review.text].join(" ; ");
      const numbers = new Set([...numbersIn(page).map((n) => n.n), ...(page.match(/\d+(?:\.\d+)?/g) ?? []).map(Number)]);
      const lower = ` ${page.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")} `;
      // The same thing in the page's own words: "subah" is 1-0-0, "khali pet mat" is after food.
      const says = (x: string) => {
        const [t, f, d] = [parseTiming(x).value, parseFood(x).value, parseDuration(x).value];
        const all = pad.medicines.flatMap((l) => [l.timing.value, ...(l.steps ?? []).map((s) => s.timing)]);
        const count = (v: typeof t) => (v?.kind === "asNeeded" ? `need ${v.maxPerDay ?? ""}` : v?.kind === "daily" ? (["morning", "noon", "evening", "night"] as const).filter((k) => v[k]).join() : JSON.stringify(v));
        return (!!t && all.some((v) => count(v) === count(t))) || (!!f && pad.medicines.some((l) => l.food.value === f)) || (!!d && !t && !f && pad.medicines.some((l) => [l.duration.value, ...(l.steps ?? []).map((s) => s.duration)].some((v) => JSON.stringify(v) === JSON.stringify(d)))) || (!!parseSide(x, true) && pad.medicines.some((l) => l.side.value === parseSide(x, true)));
      };
      for (const x of [...(medicine.instructions ?? []), ...(medicine.steps ?? []).map((s) => s.quote.quote)]) {
        if (CORRECTION.test(x.trim()) || says(x)) continue;
        const gone = [...numbersIn(x).filter((n) => !numbers.has(n.n) && !(n.kind === "days" && says(x.slice(n.start, n.end)))).map((n) => String(n.n)), ...x.split(/[^\p{L}\p{M}\p{N}]+/u).filter((w) => LOUD.test(w) && !lower.includes(` ${w.toLowerCase()} `) && !says(w))];
        if (gone.length) lost.push(`${id} ${medicine.name}: "${x}" lost ${gone.join(", ")}`);
      }
    }
    expect(lost).toEqual([]);
  }, 60_000);
  test("'uske baad band' goes with the last step", () => {
    const words = "Defcort 24 subah teen din, phir 18 teen din, phir 12 teen din, phir 6 teen din, uske baad band";
    const step = (amount: string, quote: string) => ({ amount, timing: null, duration: "teen din", quote: { segmentId: "s1", quote } });
    for (const last of ["phir 6 teen din", "6 teen din, uske baad band"]) {
      const [l] = build([words], { medicines: [med(words, { name: "Defcort", strength: "24", timing: "subah", duration: "teen din", steps: [step("18", "phir 18 teen din"), step("12", "phir 12 teen din"), step("6", last)], instructions: ["uske baad band"] })] }).medicines;
      expect(l.steps?.map((s) => s.text), last).toEqual(["18 mg, 3 days", "12 mg, 3 days", "6 mg, 3 days, uske baad band"]);
      expect(patientText(l, "hi")).toContain("uske baad band");
    }
  });
  test("a weekend dose said in the next breath stays with its medicine", () => {
    const words = ["Acitrom 2 somvar se shukravar", "aur 3 shanivar itvar ko"];
    for (const instructions of [["3 shanivar itvar ko"], []]) {
      const [l] = build(words, { medicines: [med([words[0], `s2|${words[1]}`], { name: "Acitrom", strength: "2", timing: "somvar se shukravar", instructions })] }).medicines;
      expect([l.asSaid?.text, l.asSaid?.state, l.timing.state]).toEqual(["2 somvar se shukravar aur 3 shanivar itvar ko", "check", "check"]);
    }
  });
  test("'not more than two a day' joins 'if there is pain'", () => {
    const words = "Naxdom 500 dard ho tab ek, din mein do se zyada nahi";
    expect(build([words], { medicines: [med(words, { name: "Naxdom", strength: "500", amount: "ek", timing: "dard ho tab", condition: "dard ho tab", instructions: ["din mein do se zyada nahi"] })] }).medicines[0].timing.text).toBe("Only if needed, up to 2 a day");
  });
  test("a condition on a test is still a condition on the medicine", () => {
    const words = "Start Eltroxin 25 empty stomach only after TSH report comes";
    const pad = build([words], { medicines: [med(words, { name: "Eltroxin", strength: "25", food: "empty stomach", instructions: ["only after TSH report comes"] })], tests: [fact("only after TSH report comes", "TSH")] });
    expect([pad.medicines[0].asSaid?.state, pad.medicines[0].asSaid?.text]).toEqual(["check", expect.stringContaining("only after TSH report comes")]);
  });
  test("a result with its number is on the page or in the tray", () => {
    const pad = build(["TSH 9 aaya hai", "Chhe hafte baad TSH dobara"], { tests: [{ ...fact("Chhe hafte baad TSH dobara", "TSH after 6 weeks"), quotes: [{ segmentId: "s2", quote: "Chhe hafte baad TSH dobara" }] }] });
    expect(pad.tray.map((t) => [t.text, t.reason])).toContainEqual(["TSH 9 aaya hai", "Result heard, not on the page"]);
  });
});

describe("the lead's list of 25 December", () => {
  test("a temperature or a husband is no new patient", () => {
    for (const words of ["Ravi 50 M\n\nc/o cough 5 days\nTemp 99 F, pulse 88\n\nReview after 5 days", "Geeta 48 F, raised BP 150/94. Husband 55 M is also hypertensive. Tab Telma 40 OD 1 month."]) expect(build([words], {}).marks.map((m) => m.message), words).not.toContain("A new patient may have started here. Split the visit?");
    expect(build(["Ravi 50 M, cough. Tab Pan 40 OD.\nNoor 23 F, cold"], {}).marks.map((m) => m.message)).toContain("A new patient may have started here. Split the visit?");
  });
  test("Tamil numbers that lean on the next word", () => {
    for (const [words, n] of [["நூத்தி முப்பது", 130], ["நூற்றி முப்பது", 130], ["அறுநூத்தி ஐம்பது", 650], ["எண்பத்தி நாலு", 84], ["இருபத்தி அஞ்சு", 25], ["முன்னூத்தி எழுபத்தி அஞ்சு", 375], ["ஆயிரத்து ஐநூறு", 1500], ["nooththi muppadhu", 130], ["arunooththi aimbadhu", 650], ["enbaththi naalu", 84], ["முப்பது", 30], ["ஐநூறு", 500]] as const) expect(numbersIn(words).map((x) => x.n), words).toEqual([n]);
  });
  test("insulin filed without its first dose is read from the words, or asked", () => {
    const words = "Inj Mixtard 30/70 20U subah 10U raat";
    expect(rows(build([words], { medicines: [med(words, { name: "Mixtard 30/70", form: "Inj", timing: "subah 10U raat", instructions: ["20U subah"] })] }))).toEqual(["Mixtard 30/70 | units | 20-0-10"]);
    expect(parseTiming("subah 10U raat", { insulin: true })).toMatchObject({ value: null, question: "How many units each time?" });
  });
  test("a name we don't know: a note when typed, a question when heard", () => {
    const words = "Tab Zorvexin 500 BD 5 days";
    const m = { medicines: [med(words, { name: "Zorvexin", form: "Tab", strength: "500", timing: "BD", duration: "5 days" })] };
    const [typed, heard] = (["text", "mic"] as const).map((source) => build([words], m, { source }).medicines[0]);
    expect([typed.name.state, typed.marks.find((x) => x.code === "not-in-list")?.level]).toEqual(["ok", "note"]);
    expect([heard.name.state, heard.name.question, heard.marks.find((x) => x.code === "not-in-list")?.level]).toEqual(["check", expect.stringContaining("Zorvexin?"), "amber"]);
    const kept = build([words], m, { source: "mic", edits: [{ kind: "field", lineId: heard.id, field: "name", text: heard.name.choices![0].value }] }).medicines[0];
    expect([kept.name.state, kept.marks.some((x) => x.code === "not-in-list" && x.level === "amber")]).toEqual(["doctor", false]);
  });
  test("last time's weight is not today's", () => {
    const words = ["Paanch saal", "Pichhli baar satrah kilo tha, abhi pata nahi", "Mox syrup 250, paanch ml din mein teen baar"];
    const pad = build(words, { medicines: [med(`s3|${words[2]}`, { name: "Mox", strength: "250", form: "syrup", amount: "paanch ml", timing: "din mein teen baar" })], patient: { ...empty.patient, ageYears: 5, weightKg: 17, quotes: [{ segmentId: "s1", quote: "Paanch saal" }, { segmentId: "s2", quote: "Pichhli baar satrah kilo tha" }] } });
    expect([pad.canPrint, pad.marks.map((m) => m.message)]).toEqual([false, expect.arrayContaining(["17 kg is from last time. Right for today?", "Child's weight not recorded. Dose can't be checked."])]);
  });
  test("a line in a numbered list ends where the next one starts", () => {
    const words = "1) Tab Cefakind 500 BD 5 days 2) Tab Lanol ER TDS 3 days";
    expect(rows(build([words], { medicines: [med("Tab Cefakind 500 BD 5 days", { name: "Cefakind", strength: "500", form: "Tab", timing: "BD", duration: "5 days" })] }))).toEqual(["Cefakind | 500 mg | Twice a day | 5 days"]);
  });
  test("the gargle and the ointment of one brand stay two lines", () => {
    const words = ["Betadine gargle raat ko, saat din", "Betadine ointment ghaav pe subah shaam, das din"];
    const pad = build(words, { medicines: [med(words[0], { name: "Betadine", form: "gargle", timing: "raat ko", duration: "saat din" }), med(`s2|${words[1]}`, { name: "Betadine", form: "ointment", timing: "subah shaam", duration: "das din", instructions: ["ghaav pe"] })] });
    expect(pad.medicines.map((l) => [l.timing.text, l.duration.text, l.timing.state])).toEqual([["0-0-1", "7 days", "ok"], ["Morning 1, evening 1", "10 days", "ok"]]);
  });
  test("'kal se' and 'from tomorrow' say when to start, and never how often", () => {
    for (const words of ["kal se", "aaj se", "Monday se", "from tomorrow", "from Monday", "naalaila irundhu", "abhi 50 le rahi hain", "kal se 62.5 karna hai, abhi 50 le rahi hain"]) expect(parseTiming(words), words).toEqual({ value: null });
    expect(parseTiming("abhi ek")).toMatchObject({ value: { kind: "once" } });
    const words = "Thyronorm kal se 62.5 karna hai, abhi 50 le rahi hain";
    for (const m of [{ timing: "kal se" }, { instructions: ["kal se"] }]) {
      const [l] = build([words], { medicines: [med(words, { name: "Thyronorm", strength: "62.5", action: "change", previously: "50", ...m })] }).medicines;
      expect([l.timing.value, l.timing.question, l.asSaid?.text, l.asSaid?.state]).toEqual([null, undefined, "kal se", "ok"]);
      expect(patientText(l, "en")).toBe("Before 50 mcg, now 62.5 mcg. Ask the doctor when to take it. kal se.");
    }
  });
  test("a bare number beside an insulin is units", () => {
    for (const m of [{ strength: "14" }, { amount: "14" }]) {
      const [l] = build(["Basalog 14 at night"], { medicines: [med("Basalog 14 at night", { name: "Basalog", timing: "at night", ...m })] }).medicines;
      expect([l.strength.text, l.timing.text, l.amount.text, questions(build(["Basalog 14 at night"], { medicines: [med("Basalog 14 at night", { name: "Basalog", timing: "at night", ...m })] }))]).toEqual(["", "0-0-14", "units", []]);
    }
    const three = (name: string) => build([`${name} 8-8-6 before meals`], { medicines: [med(`${name} 8-8-6 before meals`, { name, timing: "8-8-6", food: "before meals" })] }).medicines[0];
    expect(patientText(three("Actrapid"), "en")).toContain("Morning 8 units, Afternoon 8 units, Night 6 units.");
    // For a medicine nobody knows, the numbers never print without a unit.
    expect(three("Zorvexin").amount.question).toBe("8-8-6 of what? Units or ml?");
    expect(rows(build(["Mixtard 30 10 units subah"], { medicines: [med("Mixtard 30 10 units subah", { name: "Mixtard", strength: "30", amount: "10 units", timing: "subah" })] }))[0]).toContain("10-0-0");
  });
  test("one dose now is no daily total, and the stop above it stays", () => {
    const marks = (words: string, m: Partial<ProposedMedicine>, ageYears = 60) => build([words], { medicines: [med(words, { name: words.split(" ")[0], ...m })] }, { patient: { ageYears } }).medicines[0].marks.filter((x) => /totals|One dose/.test(x.message)).map((x) => `${x.level}: ${x.message}`);
    const then = [{ amount: "75", timing: "OD", duration: null, quote: { segmentId: "s1", quote: "then 75 OD" } }];
    expect(marks("Clopilet 300 now", { strength: "300", timing: "now" })).toEqual([]);
    expect(marks("Clopilet 300 now, then 75 OD", { strength: "300", timing: "now", steps: then })).toEqual([]);
    expect(marks("Clopilet 600 now", { strength: "600", timing: "now" })).toEqual([]);
    expect(marks("Clopilet 600 now", { strength: "600", timing: "now" }, 80)).toEqual(["amber: Clopidogrel totals 600 mg a day. Usual maximum 75 mg."]);
    expect(marks("Clopilet 300 OD", { strength: "300", timing: "OD" })).toEqual(["amber: Clopidogrel totals 300 mg a day. Usual maximum 75 mg."]);
    expect(marks("Cetzine 20 now", { strength: "20", timing: "now" })).toEqual(["note: One dose now. Daily total not checked."]);
    expect(marks("Amlodipine 50 now", { strength: "50", timing: "now" })).toEqual(["stop: Amlodipine totals 50 mg a day. Usual maximum 10 mg."]);
  });
  test("a fever order with a gap and a limit prints without a question, once", () => {
    const words = "Dolo 650 if fever above 101, gap of 6 hours, not more than 3 a day";
    for (const m of [{ instructions: ["gap of 6 hours", "not more than 3 a day"] }, { timing: "not more than 3 a day", instructions: ["gap of 6 hours"] }]) {
      const pad = build([words], { medicines: [med(words, { name: "Dolo", strength: "650", condition: "if fever above 101", ...m })], advice: [fact("not more than 3 a day", "Not more than 3 a day")] });
      expect([rows(pad), questions(pad), pad.advice, pad.tray]).toEqual([['Dolo | 650 mg | Only if needed, up to 3 a day | if fever above 101 | "gap of 6 hours"'], [], [], []]);
    }
  });
});
