// The blind safety tests of 25 December 2026, replayed. fixtures/blind.json holds what the reader really answered for each input,
// so these tests say what the page does with it. Every patient in them is invented.

import { describe, expect, test } from "vitest";
import raw from "./fixtures/blind.json";
import release from "./fixtures/release.json";
import kept from "./fixtures/kept.json";
import { buildPad } from "./pad";
import { numbersIn, parseDuration, parseFood, parseQuantity, parseSide, parseTiming } from "./parse";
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
    // The second line's words stand on the order itself, and it asks.
    expect([pad.medicines[0].asSaid?.state, pad.medicines[0].asSaid?.text]).toEqual(["check", expect.stringContaining("6 tabs weekly")]);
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
    expect(messages(pad, "amber")).toEqual(["Dolo and Combiflam and Zerodol P all contain paracetamol.", "Combiflam with Zerodol P. The label warns of stomach bleeding."]);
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
    ["at the onset of migraine", "c16", ["Ultracet | Only if needed, up to twice a day | 3 days", 'Naxdom | 500 mg + 10 mg | maximum 2 per week | "at onset of migraine"']],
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
    // The normal dose is plain, and what to do when the pressure is high stands beside it in the doctor's words.
    expect([line.timing.text, line.timing.state, line.condition.text, line.asSaid?.text]).toEqual(["1-0-0", "ok", "", "If BP is above 160 at home, take an extra one in the evening and call me"]);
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
      expect(rows(pad)).toEqual(["Paracetamol | 500 mg | Only if needed, up to 3 times a day | only if the headache is bad"]);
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
      expect([l.condition.text, l.asSaid?.state, l.asSaid?.text]).toEqual(["", "ok", "add third dose at noon if BP stays above 150/100"]);
      expect(l.timing).toMatchObject({ text: "Twice a day", state: "ok" });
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
    expect(rows(build([words], { medicines: both }))).toEqual(["Olmez | 20 mg | 1-0-0 | 30 days", "Omez | 20 mg | 1-0-0 | Before breakfast | 14 days"]);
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
    expect(build([words], { medicines: [med(words, { name: "Naxdom", strength: "500", amount: "ek", timing: "dard ho tab", condition: "dard ho tab", instructions: ["din mein do se zyada nahi"] })] }).medicines[0].timing.text).toBe("Only if needed, up to twice a day");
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
      expect([rows(pad), questions(pad), pad.advice, pad.tray]).toEqual([['Dolo | 650 mg | Only if needed, up to 3 times a day | if fever above 101 | "gap of 6 hours"'], [], [], []]);
    }
  });
});

describe("the release test of 25 December", () => {
  // The tester's own words, with what the reader answered on that day. The page must hold even where the reader was wrong.
  const all = release as unknown as Record<string, Saved>;
  const show = (id: string, o?: Extra) => build(all[id].words, { ...all[id].proposal, medicines: (all[id].proposal.medicines ?? []).map((m) => ({ ...med("", { name: m.name }), ...m, steps: m.steps?.map((x) => ({ ...{ amount: null, timing: null, duration: null }, ...x })) })) }, o);
  const EXPECTED: Record<string, string[]> = {
    "a04": ["Dytor | 10 mg | 1 tablet | 1-0-0 | \"if your weight goes up two kilos in two days take two that day\"","Lanoxin | 0.25 mg | ½ tablet | 5 times a week? | \"0.25 half tablet, five days a week, leave Saturday and Sunday\"?"],
    "a05": ["continue | Ecosprin | 75 mg | \"tooth is coming out on Saturday. Ecosprin 75 leave it from today, begin again the day after the extraction\"","Amoxil | 500 | 3 times a day? | 5 days | \"500 TDS 5 days, start Friday night\"?"],
    "a09": ["continue | Telma | 40 mg | \"Telma 40 mat lo jab tak ulti dast band na ho jaye, uske baad roz ek\"","Oral Rehydration Salts | after every motion","Emeset | 4 mg | Only if needed"],
    "a16": ["continue | Levipil | 500 mg | 1-0-0 | 30 days","continue | Levipil | 750 mg | 0-0-1 | 30 days"],
    "a26": ["Mixtard 30/70 | units | 20-0-12 | Before breakfast and dinner | \"half hour before breakfast\"","Glycomet | 500 mg | 0-1-0 | With lunch"],
    "a30": ["Vigamox | 1 drop | Every 2 hours | 2 days | RIGHT EYE | then 4 times a day, 7 days","Pred Forte | 4 times a day | 7 days | RIGHT EYE | then 3 times a day, 7 days | then Twice a day, 7 days | then Once a day, 7 days"],
    "b31": ["Timolol | 5 mg/ml | Morning 1, evening 1 | BOTH EYES","Latanoprost | 0-0-1 | LEFT EYE | \"Wait ten minutes between the two\""],
    "b32": ["Ciplox | 3 drops | 3 times a day | 5 days | LEFT EAR | \"written eye/ear on bottle\"","Otrivin adult | 2 drops | 0-0-1? | 5 days | \"two drops each nostril at night, not beyond 5 days\"?"],
    "b34": ["Duolin | Every 8 hours | 3 days | \"Nebulise\"","Budecort | 0.5 mg | Every 12 hours | 3 days","Tiova | 18 mcg | 1 puff | Once a day | \"capsule not to be swallowed\""],
    "b39": ["Tetanus Toxoid | 0.5 ml | \"given in the left arm\"","Cefadroxil | 500 mg | Twice a day | 5 days"],
    "b41": ["Mecobalamin | 1500 mcg? | Every other day | then weekly four | then Once a month | \"five injections\""],
    "c65": ["Glycomet | 500 mg | 1-0-2 | 30 days","Telma | 40 mg | 1 tablet | 1-0-0 | 30 days"],
    "c69": ["Glycomet | 1000 mg | 1-0-0 | After food | 30 days","Glycomet | 500 mg | 0-0-1 | After food | 30 days"],
    "c71": ["Gabapin | 100 mg | 1-0-0 | After breakfast | 15 days","Gabapin | 300 mg | 0-0-1 | 15 days"],
    "c72": ["Lasix | 40 mg | 1-0-0 | \"If feet swell up more, take one extra at 2 pm that day\""],
    "c73": ["Amlong | 5 mg | 1 tablet | 1-0-0 | \"agar upar wala BP 160 se zyada aaye to us din do le lena\""],
    "c75": ["Glycomet | 500 mg | Twice a day | 30 days"],
    "c83": ["Paracetamol | 500 mg | 1 tablet | 3 times a day | 3 days","CPM | 4mg | 0-0-1 | 3 days","Benadryl | 2 teaspoons (10 ml) | 4 times a day"],
    "c85": ["Doxinate | 0-0-2 | \"one in the morning if still nausea\"","Folvite | 5 mg | Once a day"],
    "c86": ["Budecort | 200 mcg | 1 puff | Twice a day","Asthalin | 2 puffs | before football only"],
    "c90": ["Librium | 25 | 3 times a day | then Twice a day, day 3 and 4 | then 0-0-1, day 5 and 6, stop | \"day 1 and 2\"","Benalgis | 100 | Twice a day | 15 days"],
    "d01": ["Eptoin | 100 mg | 1-0-1? | 30 days | \"100 morning, 200 at night, one month\"?"],
    "d04": ["Dytor | 20 mg | 1-0-0 | \"on days your legs swell take two\""],
    "d05": ["Minipress XL | 5 mg | 0-0-1 | \"if you feel giddy on getting up take half only\""],
    "d06": ["Lantus | units | 0-0-20 | \"if bed time sugar is under 100 take only 14\""],
    "d07": ["Meftal P | 1 teaspoon (5 ml) | 3 times a day | 3 days","Augmentin DDS | 1 teaspoon (5 ml) | Twice a day | 5 days"],
    "d08": ["Telma | 40 mg | Once a day | 30 days"],
    "d09": ["Thyronorm | 75 mcg | Empty stomach | 60 days"],
    "d10": ["Crocin | 1 ml | Every 6 hours | 3 days | if fever"],
    "d15": ["Metolar XL | 50 | 1-0-0 | \"skip it if pulse is under 55\"","Telma H | Once a day"],
    "e01": ["Novomix | 30 | units | 16-0-0? | Before food? | \"30 16 units before breakfast, only 10 if she is not eating properly. 12 units before dinner\"?"],
    "e02": ["Amlong | 10 mg | Once a day | 30 days | \"cut to 5 if feet swell\""],
    "e03": ["Digoxin | 0.25 mg | 1 tablet | Once a day | \"leave it on any day the pulse is below 60\""],
    "e04": ["Ecosprin | 75 mg | Once a day","Telma H | Once a day","Rosuvas | 10 mg | Once a day"],
    "e05": ["Calpol | 250 mg/5 ml | 1 teaspoon (5 ml) | Only if needed | \"6 hrly\"","Ambrodil S | ½ teaspoon (2.5 ml) | 3 times a day | 5 days"],
    "e06": ["Eliquis | 5 mg | Twice a day | \"In case of any bleeding from gums only 2.5 twice daily and come to me\""],
    "f01": ["Telma | 40 mg | Once a day | 30 days","Amlong | 5 mg | Once a day | 30 days"],
    "f02": ["Mixtard | units | 24-0-0 | Before breakfast | \"if fasting sugar comes below 90 take 16 only\""],
    "f03": ["Wysolone | 20 mg | 1-0-0 | 5 days","Wysolone | 10 mg | Evening 1 | 5 days"],
    "o02": ["Pan | 40 mg | 1-0-0 | Before breakfast | 14 days","Mucaine | 10 ml | 3 times a day | Before food | 7 days"],
    "o06": ["Naxdom | 500 mg + 10 mg | Only if needed","Flunarin | 10 | 0-0-1 | 30 days"],
    "o08": ["Oral Rehydration Salts","Zinc Sulphate | 20 mg | Once a day | 10 days","Sporlac DS | Twice a day | 5 days"],
  };
  test.each(Object.entries(EXPECTED))("%s", (id, expected) => expect(rows(show(id)), all[id].words.join(" ")).toEqual(expected));
  test("every input that went wrong is in the table", () => expect(Object.keys(EXPECTED).sort()).toEqual(Object.keys(all).sort()));

  const order = (words: string | string[], m: M, o?: Extra) => build([words].flat(), { medicines: [med([words].flat().map((w, i) => `s${i + 1}|${w}`), m)] }, o);

  test("1. a number in an order's words is on its line, or the whole order is shown and asked about", () => {
    // The reader says one thing, and the words hold a number it left out.
    for (const [words, m, lost] of [
      ["Eptoin 100 morning, 250 at night", { name: "Eptoin", strength: "100", timing: "morning, 250 at night" }, "250"],
      ["Dytor 10 one daily, four before the scan", { name: "Dytor", strength: "10", amount: "one", timing: "daily" }, "four"],
      ["Lasix 40 one daily, total three on Sunday", { name: "Lasix", strength: "40", amount: "one", timing: "daily" }, "three"],
    ] as [string, M, string][]) {
      const [l] = order(words, m).medicines;
      expect([l.asSaid?.state, l.timing.state === "ok"], words).toEqual(["check", false]);
      expect(l.asSaid?.text).toContain(lost);
      for (const lang of ["en", "hi", "ta"] as const) expect(patientText(l, lang)).toContain(lost);
    }
    // Nor does it vanish because the reader filed the same words as told to the patient, or as the next visit.
    const twice = "Valparin 200 subah aur 500 raat ko, do mahine";
    const quotes = [{ segmentId: "s1", quote: twice }];
    for (const extra of [{ toldPatient: [{ quotes, medicineName: "Valparin", timing: "subah", duration: "do mahine" }] }, { review: { quotes, text: "do mahine" } }]) expect(build([twice], { medicines: [med(twice, { name: "Valparin", strength: "200", timing: "subah", duration: "do mahine" })], ...extra }).medicines[0].asSaid).toMatchObject({ state: "check", text: expect.stringContaining("500 raat ko") });
    // A limit is no correction, though it has a "se" and a "nahi" in it, or a "than".
    for (const [words, quote, most] of [["Crocin 500 dard ho to ek goli, din mein teen se zyada nahi", "Crocin 500 dard ho to ek goli, din mein", "teen se zyada nahi"], ["Crocin 500 one tablet if pain, never more than three in a day", "Crocin 500 one tablet if pain", "more than three in a day"]] as const) {
      const l = build([words], { medicines: [med(quote, { name: "Crocin", strength: "500", amount: quote.includes("ek goli") ? "ek goli" : "one tablet", condition: quote.includes("dard") ? "dard ho to" : "if pain" })] }).medicines[0];
      expect(`${l.timing.text} ${l.asSaid?.text ?? ""}`, words).toMatch(new RegExp(`up to 3 times a day|${most}`));
    }
    // The reader stops early, and files the whole order as advice too. The limit is still on the line.
    const fever = "Crocin 500 dard ho to ek goli, din mein teen se zyada nahi";
    const [short] = build([fever], { medicines: [med("Crocin 500 dard ho to ek goli, din mein", { name: "Crocin", strength: "500", amount: "ek goli", condition: "dard ho to" })], advice: [fact(fever, "Not more than 3 a day")] }).medicines;
    expect(`${short.timing.text} ${short.asSaid?.text ?? ""}`).toMatch(/up to 3 times a day|teen se zyada nahi/);
    // The number stands beside the first of two mentions, and the reader pointed at the second.
    const two2 = "Amoxyclav 625 BD for seven days.\nTake this antibiotic, Amoxyclav, morning and evening for five days.";
    expect(build([two2], { medicines: [{ ...med("Amoxyclav, morning and evening for five days", { name: "Amoxyclav", strength: "625", timing: "BD", duration: "five days" }), quotes: [{ segmentId: "s1", quote: "Amoxyclav, morning and evening for five days" }, { segmentId: "s1", quote: "Amoxyclav 625 BD for seven days" }] }] }).medicines[0].asSaid?.text).toContain("seven days");
    // So does one filed as a finding, and Lantus once printed "2 at night" out of these words.
    const told = "Amoxyclav 625 BD for seven days. Take this antibiotic, Amoxyclav, morning and evening for five days.";
    expect(build([told], { medicines: [{ ...med(told, { name: "Amoxyclav", strength: "625", timing: "BD", duration: "five days" }) }], findings: [fact("Amoxyclav 625 BD for seven days", "Amoxyclav 625 BD")] }).medicines[0].asSaid?.text).toContain("seven days");
    const lantus = "Increase Lantus by 2 units every 3 days till fasting below 130. Currently 12 units at night.";
    expect(build([lantus], { medicines: [med(lantus, { action: "change", name: "Lantus", amount: "2 units", timing: "at night", condition: "till fasting below 130" })], advice: [fact(lantus.split(". ")[0], "Increase Lantus")] }).medicines[0].asSaid?.text).toContain("12 units");
    // Told 3 times and then twice a day, the schedule asks. The words don't ask a second time.
    const dolo = ["Azithral 500 OD teen din, Dolo 650 TDS teen din", "Dekho, Dolo din mein do baar khani hai, khane ke baad. Azithral roz ek"];
    const again = [{ segmentId: "s2", quote: "Dolo din mein do baar khani hai" }];
    const asked = build(dolo, { medicines: [med("Azithral 500 OD teen din", { name: "Azithral", strength: "500", timing: "OD", duration: "teen din" }), { ...med("Dolo 650 TDS teen din", { name: "Dolo", strength: "650", timing: "TDS", duration: "teen din", food: "khane ke baad" }), quotes: [{ segmentId: "s1", quote: "Dolo 650 TDS teen din" }, { segmentId: "s2", quote: "Dolo din mein do baar khani hai, khane ke baad" }] }], toldPatient: [{ quotes: again, medicineName: "Dolo", timing: "din mein do baar", duration: null }] }).medicines[1];
    expect([asked.timing.question, asked.asSaid]).toEqual(["3 times a day or twice a day?", undefined]);
    // What the patient tells of the past is no part of the new order.
    const back = "Eltroxin toh maine chhod di do mahine se. Phir se shuru karo, Eltroxin 50 subah khali pet.";
    expect(build([back], { medicines: [med(back, { name: "Eltroxin", strength: "50", timing: "subah", food: "khali pet" })], history: [fact("Eltroxin toh maine chhod di do mahine se", "Stopped Eltroxin 2 months ago")] }).medicines[0].asSaid).toBeUndefined();
    // Two lengths with no word of correction are both shown. A strength picked from "raat ko ek" is not one.
    expect(order(["Amoxyclav 625 BD for seven days.", "Take Amoxyclav for five days."], { name: "Amoxyclav", strength: "625", timing: "BD", duration: "five days" }).medicines[0].asSaid?.text).toContain("seven days");
    expect(order("Alprazolam 0.5 raat ko ek, tees din", { name: "Alprazolam", strength: "1", timing: "raat ko", duration: "tees din" }).medicines[0].strength.text).toBe("0.5 mg");
    // Not when it was put right, belongs to the next medicine or the next visit, or is there in other units.
    for (const [words, m] of [
      ["Azithral 500 OD teen din, nahi, paanch din kar do", { name: "Azithral", strength: "500", timing: "OD", duration: "paanch din" }],
      ["Dolo 650 TDS 2 weeks", { name: "Dolo", strength: "650", timing: "TDS", duration: "2 weeks" }],
      ["Glycomet 1 g OD x 1/12", { name: "Glycomet", strength: "1 g", timing: "OD", duration: "x 1/12" }],
    ] as [string, M][]) expect(order(words, m).medicines[0].asSaid, words).toBeUndefined();
    const two = build(["Pan 40 OD 5 days, Dolo 650 TDS 3 days. Review after 10 days"], { medicines: [med("Pan 40 OD 5 days, Dolo 650 TDS 3 days", { name: "Pan", strength: "40", timing: "OD", duration: "5 days" }), med("Dolo 650 TDS 3 days", { name: "Dolo", strength: "650", timing: "TDS", duration: "3 days" })] });
    expect(rows(two)).toEqual(["Pan | 40 mg | Once a day | 5 days", "Dolo | 650 mg | 3 times a day | 3 days"]);
  });
  test("1. two strengths at two times are two lines, however the reader filed them", () => {
    const words = "Medrol 8 subah, 4 shaam ko, 5 days";
    for (const m of [{ strength: "8", timing: "subah, 4 shaam ko", duration: "5 days" }, { strength: "8", timing: "subah", duration: "5 days", instructions: ["4 shaam ko"] }, { strength: "8", timing: "subah", steps: [{ amount: "4", timing: "shaam ko", duration: null, quote: { segmentId: "s1", quote: "4 shaam ko" } }], duration: "5 days" }, { strength: "4", timing: "subah", duration: "5 days" }]) {
      const pad = order(words, { name: "Medrol", ...m });
      expect([rows(pad), questions(pad), pad.tray, pad.marks], JSON.stringify(m)).toEqual([["Medrol | 8 mg | 1-0-0 | 5 days", "Medrol | 4 mg | Evening 1 | 5 days"], [], [], []]);
    }
    // A count of tablets is no strength, and a strength nobody sells stays in the doctor's words.
    expect(rows(order("Glycomet 500 subah ek, raat ko do", { name: "Glycomet", strength: "500", timing: "subah ek, raat ko do" }))).toEqual(["Glycomet | 500 mg | 1-0-2"]);
    expect(rows(order("Dolo 650 morning, 700 night", { name: "Dolo", strength: "650", timing: "morning, 700 night" }))[0]).toContain('"650 morning, 700 night"?');
  });
  test("2. the normal dose first, then what to do 'if', and the two never mix", () => {
    for (const [words, m, dose, said] of [
      ["Basalog 18 units at night, but if sugar is below 110 give only 12", { name: "Basalog", amount: "18 units", timing: "at night", condition: "if sugar is below 110", instructions: ["give only 12"] }, "0-0-18", "if sugar is below 110 give only 12"],
      ["Lanoxin 0.25 once daily, skip it if the pulse is under 55", { name: "Lanoxin", strength: "0.25", timing: "once daily", condition: "if the pulse is under 55" }, "Once a day", "skip it if the pulse is under 55"],
      ["Concor 5 roz subah ek, agar chakkar aaye to aadhi lena", { name: "Concor", strength: "5", amount: "aadhi", timing: "roz subah", condition: "agar chakkar aaye to" }, "1-0-0", "agar chakkar aaye to aadhi lena"],
      ["Tryptomer 25 at night, one more at noon if pain is bad", { name: "Tryptomer", strength: "25", timing: "at night, one more at noon", condition: "if pain is bad" }, "0-0-1", "one more at noon if pain is bad"],
      ["Telma 40 daily, unless BP is under 100, then leave it", { name: "Telma", strength: "40", timing: "daily", condition: "unless BP is under 100" }, "Once a day", "unless BP is under 100, then leave it"],
    ] as [string, M, string, string][]) {
      const [l] = order(words, m).medicines;
      expect([l.condition.text, l.timing.text, l.timing.state, l.asSaid?.text, l.asSaid?.state, l.name.question], words).toEqual(["", dose, "ok", said, "ok", undefined]);
      for (const lang of ["en", "hi", "ta"] as const) expect(patientText(l, lang).indexOf(said)).toBeGreaterThan(0);
    }
    // The speaker stops for breath in the middle, and the reader quotes only the first half.
    const halves = ["Lantus 20 units at bedtime", "but if sugar is under 100", "take only 14"];
    const broken = build(halves, { medicines: [med(halves[0], { name: "Lantus", amount: "20 units", timing: "at bedtime" })] }).medicines[0];
    expect([broken.timing.text, broken.asSaid?.text]).toEqual(["0-0-20", "if sugar is under 100 take only 14"]);
    // One dose, and a condition on it, stays as it was.
    for (const words of ["Crocin 500 one tablet every 6 hours if fever", "Emeset 4 one tablet if vomiting"]) {
      const [l] = order(words, { name: words.split(" ")[0], strength: words.split(" ")[1], amount: "one tablet", ...(words.includes("every") ? { timing: "every 6 hours" } : {}), condition: words.includes("fever") ? "if fever" : "if vomiting" }).medicines;
      expect([l.condition.text, l.asSaid], words).toEqual([words.includes("fever") ? "if fever" : "if vomiting", undefined]);
    }
    // An exception is about its own medicine only.
    const next = "Lasix 40 OD, if BP is low skip it. Pan 40 OD";
    expect(rows(build([next], { medicines: [med("Lasix 40 OD, if BP is low skip it", { name: "Lasix", strength: "40", timing: "OD" }), med("Pan 40 OD", { name: "Pan", strength: "40", timing: "OD" })] }))).toEqual(['Lasix | 40 mg | Once a day | "if BP is low skip it"', "Pan | 40 mg | Once a day"]);
  });
  test("3. a teaspoon is 5 ml, a tablespoon is 15, and a bare spoon is asked about", () => {
    for (const [words, text, ml] of [["1 tsf", "1 teaspoon (5 ml)", 5], ["1tsf", "1 teaspoon (5 ml)", 5], ["2 tsp", "2 teaspoons (10 ml)", 10], ["1/2 tsf", "½ teaspoon (2.5 ml)", 2.5], ["one teaspoon", "1 teaspoon (5 ml)", 5], ["1 tbsp", "1 tablespoon (15 ml)", 15], ["ek chhota chammach", "1 teaspoon (5 ml)", 5]] as const) {
      const [l] = order(`Syp Ascoril ${words} TDS`, { name: "Ascoril", form: "Syp", amount: words, timing: "TDS" }).medicines;
      expect([l.amount.text, l.amount.value?.value, l.amount.value?.unit, l.amount.state], words).toEqual([text, ml, "ml", "ok"]);
      for (const lang of ["en", "hi", "ta"] as const) expect(patientText(l, lang)).toContain(`(${ml} ml)`);
    }
    for (const words of ["1 spoon", "2 chamach", "ek chammach"]) expect(parseQuantity(words, "syrup"), words).toMatchObject({ value: { unit: "spoon" }, question: expect.stringContaining("How many ml?") });
    // A word nobody knows after the number is never ml.
    expect(parseQuantity("1 xyz", "syrup")).toEqual({ value: null, question: 'Heard "1 xyz". How many ml?' });
  });
  test("4. a dose is an order, whatever the reader calls it, unless the words say it is taken already", () => {
    const taken = (words: string[], at: number) => build(words, { medicines: [med(`s${at + 1}|${words[at]}`, { name: "Telma", strength: "40", timing: "daily", action: "taking" })] }).medicines[0];
    expect([taken(["Telma 40 daily"], 0).status, taken(["Telma 40 daily"], 0).name.state]).toEqual(["new", "ok"]);
    for (const words of [["Telma 40 daily le rahe hain"], ["She is on Telma 40 daily"], ["Telma 40 daily, do saal se"], ["Which medicines do you take?", "Telma 40 daily"]]) expect(taken(words, words.length - 1).status, words.join(" ")).toBe("taking");
    // In doubt it asks, and the patient's half still tells them to check.
    for (const l of [build(["Telma 40"], { medicines: [med("Telma 40", { name: "Telma", strength: "40", action: "taking" })] }).medicines[0], taken(["Mera Telma 40 daily"], 0)]) {
      expect([l.status, l.name.question]).toEqual(["new", "Order Telma? It may only be something already taken."]);
      for (const lang of ["en", "hi", "ta"] as const) expect(patientText(l, lang)).not.toBe("");
    }
    // Taken already, and ordered too: it asks, and stands with the orders so that the patient's half has it.
    const both = build(["Telma 40 roz leti hoon", "Telma 40 likh do, ek mahina"], { medicines: [med(["Telma 40 roz leti hoon", "s2|Telma 40 likh do, ek mahina"], { name: "Telma", strength: "40", timing: "roz", duration: "ek mahina", action: "taking" })] }).medicines[0];
    expect([both.status, both.name.state, patientText(both, "en")]).toEqual(["new", "check", "Check this medicine with the doctor before taking it."]);
    const asked = build(["Kaunsi dawai chal rahi hai?", "Telma 40 roz", "Achha"], { medicines: [med("s2|Telma 40 roz", { name: "Telma", strength: "40", timing: "roz", action: "continue" })] }).medicines[0];
    expect(asked.status).toBe("taking");
  });
  test("5. no word crosses from one medicine to the next", () => {
    const words = "Lactocalamine lotion, Zorvexin 20 mg OD 10 days, Atarax 10 SOS, Flunarin 10 HS";
    const pad = build([words], { medicines: [med(words, { name: "Lactocalamine", form: "lotion" }), med("Zorvexin 20 mg OD 10 days", { name: "Zorvexin", strength: "20 mg", timing: "OD", duration: "10 days" }), med("Atarax 10 SOS", { name: "Atarax", strength: "10", timing: "SOS" }), med("Flunarin 10 HS", { name: "Flunarin", strength: "10", timing: "HS" })] });
    expect(pad.medicines.map((l) => [l.timing.text, l.condition.text])).toEqual([["", ""], ["Once a day", ""], ["Only if needed", ""], ["0-0-1", ""]]);
    const pain = "Naxdom 500 dard ho to, Pan 40 OD";
    expect(build([pain], { medicines: [med("Naxdom 500 dard ho to", { name: "Naxdom", strength: "500", condition: "dard ho to" }), med("Pan 40 OD", { name: "Pan", strength: "40", timing: "OD" })] }).medicines.map((l) => l.condition.text)).toEqual(["dard ho to", ""]);
  });
  test("6. a step keeps its own days and its own count", () => {
    const words = "Librium 10 TDS day 1 to 3, BD day 4 and 5, then weekly six";
    const step = (timing: string, quote: string) => ({ amount: null, timing, duration: null, quote: { segmentId: "s1", quote } });
    const [l] = order(words, { name: "Librium", strength: "10", timing: "TDS", steps: [step("BD", "BD day 4 and 5"), step("weekly", "then weekly six")] }).medicines;
    expect(l.steps?.map((s) => s.text)).toEqual(["Twice a day, day 4 and 5", "weekly six"]);
    expect(patientText(l, "hi")).toContain("day 4 and 5");
    expect(patientText(l, "hi")).toContain("weekly six");
  });
  test("7. the ear is the ear, whatever is printed on the bottle", () => {
    for (const words of ["Ciplox eye/ear drops 2 drops in the right ear BD, not in the eye", "Ciplox drops 2 drops right ear BD, never put it in your eyes", "Ciplox drops 2 boond right kaan mein BD, aankh mein nahi"]) {
      const [l] = order(words, { name: "Ciplox", form: "drops", amount: words.includes("boond") ? "2 boond" : "2 drops", timing: "BD", side: "right" }).medicines;
      expect([l.form.value, l.side.text], words).toEqual(["ear", "RIGHT EAR"]);
      expect(patientText(l, "en")).not.toContain("Put in the eye");
    }
    expect(order("Ciplox drops 2 drops right eye BD, not in the ear", { name: "Ciplox", form: "drops", amount: "2 drops", timing: "BD", side: "right" }).medicines[0].form.value).toBe("eye");
  });
  test("8. only today's weight is the patient's weight, and a child's dose waits for it", () => {
    const weigh = (words: string, weightKg: number | null) => build([words], { patient: { ...empty.patient, weightKg, quotes: [{ segmentId: "s1", quote: words }] } }).who?.weightKg?.value ?? null;
    for (const [words, kg] of [["birth weight 3.1 kg", 3.1], ["Don't lift more than 8 kg", 8], ["has lost 6 kg", 6], ["68 kg earlier", 68], ["If your weight goes up two kilos in two days, call", 2], ["Paida hote waqt teen kilo tha", 3], ["bag of 10 kg not to be lifted", 10]] as const) for (const heard of [kg, null]) expect(weigh(words, heard), `${words}, reader says ${heard}`).toBeNull();
    for (const [words, kg] of [["Weight 71 kg today, it was 74 last visit", 71], ["Kuzhandhaikku moonu vayasu, padhinaalu kilo", 14], ["Ravi, 45 male, 72 kg", 72]] as const) expect(weigh(words, kg), words).toBe(kg);
    expect(build(["Weight 71 kg today, it was 74 last visit"], { patient: { ...empty.patient, weightKg: 71, quotes: [{ segmentId: "s1", quote: "Weight 71 kg today" }] } }).marks).toEqual([]);
    // Nobody of 70 weighs 2 kg.
    expect(build(["Gopal 70 M, 2 kg"], { patient: { ...empty.patient, ageYears: 70, weightKg: 2, quotes: [{ segmentId: "s1", quote: "Gopal 70 M, 2 kg" }] } }).who?.weightKg).toBeUndefined();
    // Through to the dose check: with only a birth weight there is no weight to go by, so the print stops.
    const words = "Baby Anika, birth weight 3.1 kg, now 7 months old. Calpol syrup 120 mg per 5 ml, 5 ml TDS";
    for (const weightKg of [3.1, null]) {
      const pad = build([words], { medicines: [med("Calpol syrup 120 mg per 5 ml, 5 ml TDS", { name: "Calpol", form: "syrup", strength: "120 mg per 5 ml", amount: "5 ml", timing: "TDS" })], patient: { ...empty.patient, ageYears: 7 / 12, weightKg, quotes: [{ segmentId: "s1", quote: "Baby Anika, birth weight 3.1 kg, now 7 months old" }] } });
      expect([messages(pad, "stop"), pad.canPrint]).toEqual([["Child's weight not recorded. Dose can't be checked."], false]);
    }
  });
  test("9, 10. drops are offered in drop strengths, and a mother-to-be is not weighed as a child", () => {
    const drops = show("d10").medicines[0];
    expect([drops.strength.question, drops.strength.choices?.map((c) => c.label)]).toEqual(["How many mg in each ml?", ["100 mg/ml"]]);
    const words = "Pregnant 5 months. Folvite 5 mg OD, baby ke liye achha hai";
    expect(build([words], { medicines: [med("Folvite 5 mg OD, baby ke liye achha hai", { name: "Folvite", strength: "5 mg", timing: "OD" })] }).marks.filter((m) => m.level === "stop")).toEqual([]);
    for (const [said, n] of [["padhinaalu", 14], ["padhinanju", 15], ["padhinettu", 18], ["pannendu", 12], ["பதினாலு", 14], ["பதினெட்டு", 18]] as const) expect(numbersIn(said).map((x) => x.n), said).toEqual([n]);
  });
  test("11. waits, lengths on their own, nebulisers and injections already given", () => {
    expect(rows(order(["Iotim one drop both eyes BD.", "Wait 10 minutes before the next drop."], { name: "Iotim", amount: "one drop", timing: "BD", side: "both eyes" }))[0]).toBe('Iotim | 1 drop | Twice a day | BOTH EYES | "Wait 10 minutes before the next drop"');
    // "One month" after two orders is for both. "5 days" is the last one's, and the first is asked about.
    const pair = (length: string) => { const words = `Telma 40 OD. Amoxil 500 TDS. ${length}.`; return build([words], { medicines: [med("Telma 40 OD", { name: "Telma", strength: "40", timing: "OD" }), med("Amoxil 500 TDS", { name: "Amoxil", strength: "500", timing: "TDS" })] }).medicines.map((l) => [l.duration.text, l.duration.state]); };
    expect([pair("One month"), pair("5 days")]).toEqual([[["30 days", "ok"], ["30 days", "ok"]], [["5 days", "check"], ["5 days", "ok"]]]);
    const given = order("Inj Rabipur 1 ml given today in the left arm", { name: "Rabipur", form: "Inj", amount: "1 ml", timing: "today" }).medicines[0];
    expect([given.timing.text, given.asSaid?.text]).toEqual(["", "given today in the left arm"]);
    expect(patientText(given, "en")).not.toContain("Ask the doctor when");
  });
  test("two people's orders in one breath are two patients", () => {
    const two = (a: string, b: string) => build([`${a}. ${b}.`], { medicines: [med(a, { name: "Telma", strength: "40", timing: "daily" }), med(b, { name: "Pan", strength: "40", timing: "daily" })] });
    for (const [a, b] of [["Father Telma 40 daily one month", "Daughter Pan 40 daily 5 days"], ["For him Telma 40 daily one month", "For her Pan 40 daily 5 days"]]) expect([rows(two(a, b)).length, two(a, b).marks.map((m) => m.message)], a).toEqual([1, ["A new patient may have started here. Split the visit?"]]);
    expect(two("Telma 40 daily one month", "Pan 40 daily 5 days").marks).toEqual([]);
  });
  test("a stop until something ends is a hold, and 'begin again' too", () => {
    expect(rows(show("a09"))[0]).toBe('continue | Telma | 40 mg | "Telma 40 mat lo jab tak ulti dast band na ho jaye, uske baad roz ek"');
    expect(patientText(show("a05").medicines[0], "en")).toBe("tooth is coming out on Saturday. Ecosprin 75 leave it from today, begin again the day after the extraction.");
  });
});
