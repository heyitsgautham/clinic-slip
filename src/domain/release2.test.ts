// What the second release tester found, as rules. The replies in fixtures/release2.json are the reader's own, or written by hand with the mistake the page showed.
// The page must be right, or ask, with each of them.

import { describe, expect, test } from "vitest";
import raw from "./fixtures/release2.json";
import { measuresIn, whenWeighed } from "./concepts";
import { NOT_THEIRS, YES } from "./line";
import { buildPad } from "./pad";
import { limitAmount, parseTiming, timingText, timingWords } from "./parse";
import { patientFact, readToYou } from "./patient-fact";
import { patientText } from "./patient-text";
import type { Edit, FactLine, MedicineLine, Pad, Patient, PatientLang, PreviousVisit, ProposedFact, ProposedMedicine, Proposal, Segment } from "./types";

type Saved = { words: string[]; proposal: Partial<Proposal> };
const saved = raw as unknown as Record<string, Saved>;
const nobody: Patient = { id: "p1", name: "", ageYears: null, sex: null, weightKg: null, vitals: {}, lang: "hi" };
const empty: Proposal = { complaints: [], history: [], allergies: [], findings: [], diagnosis: [], medicines: [], tests: [], advice: [], review: null, repeatPrevious: null, toldPatient: [], patient: { ageYears: null, weightKg: null, pregnant: null, quotes: [] }, newPatientAt: null };
const none = { strength: null, form: null, amount: null, timing: null, food: null, duration: null, condition: null, route: null, side: null, previously: null };
const segments = (words: string[]): Segment[] => words.map((text, i) => ({ id: `s${i + 1}`, source: "text", startMs: 0, endMs: 0, text, heard: [] }));
type Extra = { previous?: PreviousVisit; edits?: Edit[]; patient?: Partial<Patient>; samePatient?: boolean };
const build = (words: string[], proposal: Partial<Proposal>, o: Extra = {}): Pad =>
  buildPad({
    proposal: { ...empty, ...proposal, patient: { ...empty.patient, ...proposal.patient }, medicines: (proposal.medicines ?? []).map((m) => ({ ...none, ...m, steps: m.steps?.map((s) => ({ ...{ amount: null, timing: null, duration: null }, ...s })) })) },
    segments: segments(words), patient: { ...nobody, ...o.patient }, previous: o.previous ?? null, edits: o.edits ?? [], habits: { medicines: [], corrections: {} }, today: "2026-12-25", ...(o.samePatient ? { samePatient: true } : {}),
  });
const show = (id: string, o?: Extra) => build(saved[id].words, saved[id].proposal, o);
type M = Partial<Omit<ProposedMedicine, "quotes">> & { name: string };
const med = (quote: string, m: M): ProposedMedicine => ({ ...none, action: "start", quotes: [{ segmentId: "s1", quote }], ...m });
const fact = (quote: string, text = quote): ProposedFact => ({ quotes: [{ segmentId: "s1", quote }], text, present: true, about: "patient", saidBy: "doctor" });
const one = (words: string, m: M, o?: Extra) => build([words], { medicines: [med(words, m)] }, o).medicines[0];

/** One line as the page has it. A question stands in brackets, and "?" after the doctor's words means they are asked about. */
const row = (l: MedicineLine) =>
  [`${l.status === "new" ? "" : `${l.status} `}${l.name.text}${l.name.question ? ` (${l.name.question})` : ""}`, l.strength.text || l.strength.question, l.amount.text, l.timing.text + (l.timing.question ? ` (${l.timing.question})` : ""), l.food.text, l.duration.text, l.condition.text, l.side.text, l.asSaid ? `"${l.asSaid.text}"${l.asSaid.state === "check" ? "?" : ""}` : "", l.previously ? `was ${l.previously}` : "", ...(l.steps ?? []).map((s) => `then ${s.text}`)].filter(Boolean).join(" | ");
const rows = (pad: Pad) => pad.medicines.map(row);
const all = (table: [string, string[]][]) => test.each(table)("%s", (id, want) => expect(rows(show(id))).toEqual(want));

describe("1. a limit in capsules, puffs or ml is never a number of times", () => {
  all([
    ["X02", ["Tramadol | 50 mg | 2 capsules | Only if needed, at most 4 capsules a day | 3 days | if pain is severe"]],
    ["X02_b", ["Tramadol | 50 mg | 2 capsules | Only if needed, at most 4 capsules a day | 3 days | if pain is severe"]],
    ["I01", ["Budecort | 200 mcg | 2 puffs | Twice a day | 30 days | \"with spacer\"","Asthalin | 2 puffs | Only if needed, at most 8 puffs a day | when breathless"]],
    ["I01_b", ["Asthalin | 2 puffs | Only if needed, at most 8 puffs a day"]],
    ["X04", ["Asthalin | 2 puffs | Only if needed, at most 8 puffs a day | if breathless","Budecort | 200 mcg | 2 puffs | Twice a day | 30 days"]],
    ["Z1", ["Tramadol | 50 mg | 2 capsules | Only if needed, up to 4 times a day (At most 4 capsules a day, or 4 times?) | 3 days | if pain is severe"]],
  ]);
  test("on the patient's half, in each language", () => {
    const [leena] = show("X02").medicines;
    expect(patientText(leena, "en")).toContain("Only if needed, 2 capsules. At most 4 capsules in one day.");
    expect(patientText(leena, "hi")).toContain("एक दिन में ज़्यादा से ज़्यादा 4 कैप्सूल");
    expect(patientText(leena, "ta")).toContain("ஒரு நாளைக்கு மொத்தம் அதிகபட்சம் 4 கேப்சூல்கள்");
  });
  test.each([
    ["not more than 4 capsules in a day", "4 capsule"], ["max 8 puffs a day", "8 puff"], ["maximum eight puffs a day", "8 puff"], ["din mein 4 goli se zyada nahi", "4 tablet"], ["दिन में 4 गोली से ज्यादा नहीं", "4 tablet"],
    ["not more than 40 ml in 24 hours", "40 ml"], ["8 puffs a day max", "8 puff"], ["up to six tablets daily", "6 tablet"],
    // These say how many times, or how much at one time.
    ["not more than 3 times a day", null], ["not more than three a day", null], ["max 3 doses a day", null], ["max 2 tablets at a time", null], ["din mein teen baar se zyada nahi", null],
  ])("%s", (words, want) => {
    const most = limitAmount(words);
    expect(most && `${most.value} ${most.unit}`).toBe(want);
  });
  test("the words for a tapped choice read back the same", () => {
    for (const t of [{ kind: "asNeeded", most: { value: 4, unit: "capsule" } }, { kind: "asNeeded", maxPerDay: 4 }, { kind: "once", at: "night" }, { kind: "once", at: "noon" }, { kind: "once" }] as const) expect(parseTiming(timingWords(t)).value, timingText(t)).toEqual(t);
  });
  test("the day's total goes by the limit, and not by the number of times", () => {
    const dolo = (most: string) => one(`Dolo 650 two tablets if fever, not more than ${most} in a day`, { name: "Dolo", strength: "650", amount: "two tablets", condition: "if fever", timing: `not more than ${most} in a day` });
    // Four tablets are 2,600 mg. Read as four times two it would be 5,200, and eight tablets really are.
    expect(dolo("4 tablets").marks.filter((m) => m.level !== "note")).toEqual([]);
    expect(dolo("8 tablets").marks.map((m) => m.message)).toContain("Paracetamol totals 5,200 mg a day. Usual maximum 4,000 mg.");
  });
  test("a bare number is asked about only when more than one is taken at a time", () => {
    expect(one("Crocin 500 one tablet if pain, not more than 3 a day", { name: "Crocin", strength: "500", amount: "one tablet", condition: "if pain", timing: "not more than 3 a day" }).timing.question).toBeUndefined();
  });
});

describe("2. the doctor's latest dose is the order, in the doctor's words alone", () => {
  all([
    ["G03", ["changed Mixtard | units | 20-0-10 | Before food | \"Make it 20 morning and 10 night. half an hour before food\"? | was 20 and 14 units"]],
    ["G03_b", ["changed Mixtard | units | 20-0-10 | Before food | \"Make it 20 morning and 10 night. half an hour before food\"? | was 20 and 14 units"]],
    ["G03_c", ["changed Mixtard | units | 20-0-10 | \"Make it 20 morning and 10 night\"? | was 20 and 14 units"]],
    ["G03_right", ["changed Mixtard | units | 20-0-10 | Before food | \"half an hour before food\" | was 20 and 14 units"]],
    ["G03_real", ["changed Mixtard | units | 20-0-10 | Before food | \"half an hour before food\" | was 20 and 14 units"]],
    ["X09", ["changed Lantus | 22 units | \"Make it 22 from tonight\"? | was 30 units"]],
    ["X09_b", ["changed Lantus | 22 units | \"Make it 22 from tonight\"? | was 30 units"]],
    ["X10", ["changed Warfarin | 3 mg | 0-0-1 | \"Skip tonight and tomorrow, then take 3 mg every night\"? | was 5 mg"]],
    ["X10_b", ["changed Warfarin | 3 mg | 0-0-1 | \"Skip tonight and tomorrow, then take 3 mg every night\"? | was 5 mg"]],
    ["X13", ["changed Mixtard | \"Increase the night dose by 4 units. Morning same\"? | was 24 and 16 units"]],
  ]);
  test("nothing on the page offers the patient's old dose, and a tap never prints it", () => {
    for (const id of ["G03", "G03_b", "G03_c", "X09", "X09_b", "X10", "X10_b"]) {
      const [line] = show(id).medicines;
      const offered = [line.asSaid?.text, ...(line.asSaid?.choices ?? []).map((c) => c.value), line.timing.text, line.amount.text].join(" ");
      expect(offered, id).not.toMatch(/\b14\b|\b30\b|\b5 mg\b/);
      const [tapped] = show(id, { edits: [{ kind: "field", lineId: line.id, field: "asSaid", text: line.asSaid!.text }] }).medicines;
      expect(patientText(tapped, "en"), id).not.toMatch(/\b14\b|\b30\b|\b5 mg\b/);
    }
  });
  test("near misses: a result, a test date, a repeat and a condition set no new dose", () => {
    const ask = "Doctor: How much Lantus are you taking?\nPatient: 30 units at night.\nDoctor: ";
    const after = (said: string) => row(build([ask + said], { medicines: [{ ...med("30 units at night", { name: "Lantus", action: "continue", amount: "30 units", timing: "at night" }), quotes: [{ segmentId: "s1", quote: "How much Lantus are you taking?" }, { segmentId: "s1", quote: "30 units at night" }] }] }).medicines[0]);
    for (const said of ["Your sugar is 240 today. Continue the same.", "Continue. Check fasting sugar after 3 days.", "Good, continue it. Walk 30 minutes daily.", "Sugar is 140 in the morning and 160 at night, so continue the same.", "Any low sugar?\nPatient: No, but once I took 34 units in the morning.\nDoctor: Continue the same.", "Sugar is high.\nPatient: Then make it 34 units, doctor.\nDoctor: No, continue the same."]) expect(after(said), said).toBe("continue Lantus | units | 0-0-30");
  });
});

describe("3. an order said for somebody else asks whose it is, or leaves the page", () => {
  all([
    ["X14", ["Cetirizine | 10 mg | 0-0-1 | 5 days"]],
    ["X14_noname", ["Cetirizine | 10 mg | 0-0-1 | 5 days"]],
    ["X14_real", ["Cetirizine | 10 mg | 0-0-1 | 5 days"]],
    ["X17", ["Ondansetron (Said for Dev. Is this for Tara?) | 2 mg/5 ml | 5 ml | Only if needed | if vomiting","stopped Zinc Sulphate"]],
    ["X17_noname", ["Ondansetron (Said for Dev. Is this for Tara?) | 2 mg/5 ml | 5 ml | Only if needed | if vomiting","stopped Zinc Sulphate"]],
    ["X17_real", ["Ondansetron (Said for Dev. Is this for Tara?) | 2 mg/5 ml | 5 ml | Only if needed | if vomiting","stopped Zinc Sulphate"]],
    ["S02", ["Paracetamol | 250 mg/5 ml | 6 ml | 3 times a day | 3 days"]],
    ["S02_b", ["Paracetamol | 250 mg/5 ml | 6 ml | 3 times a day | 3 days"]],
    ["S02_real", ["Paracetamol | 250 mg/5 ml | 6 ml | 3 times a day | 3 days"]],
    ["X16", ["Telma | 40 mg | 1-0-0 | 30 days"]],
    ["X16_real", ["Telma | 40 mg | 1-0-0 | 30 days"]],
    ["Y1", ["Dolo | 650 mg | Twice a day | 3 days","Amoxicillin (Said for the husband. Is this for this patient?) | 500 mg | 3 times a day | 5 days"]],
    ["Y2", ["Amoxicillin (Said for the husband. Is this for this patient?) | 500 mg | 3 times a day | 5 days"]],
    ["Y3", ["Amoxicillin | 500 mg | 3 times a day | 5 days"]],
    ["Y4", ["Dolo | 650 mg | 3 times a day | 3 days"]],
    ["Y5", ["Dolo | 650 mg | Twice a day","Azithromycin (Said for the husband. Is this for this patient?) | 500 mg | Once a day | 3 days"]],
    ["Y6", ["Dolo | 650 mg | 1-0-0","Azithromycin (Said for the husband. Is this for this patient?) | 500 mg | Once a day | 3 days"]],
    ["Y7", ["Ultracet | Twice a day | 5 days","Shelcal | 500 mg + 250 IU | Once a day"]],
    ["Y8", ["Dolo (Said for अर्जुन. Is this for रिया?) | Which strength? | 5 ml | 3 times a day","stopped ज़िंक"]],
  ]);
  test("the second person's order goes to the list to look at, and the page asks to split", () => {
    for (const id of ["X14", "X14_noname", "S02", "S02_b"]) {
      const pad = show(id);
      expect(pad.marks.map((m) => m.message), id).toContain("A new patient may have started here. Split the visit?");
      expect(pad.tray.some((t) => t.important && t.reason === "Said after a new patient seemed to start"), id).toBe(true);
    }
  });
  test("told it is the same patient, the husband's antibiotic still asks", () => {
    expect(rows(show("X14", { samePatient: true }))[1]).toBe("Amoxicillin (Said for Prabhu. Is this for Hema?) | 500 mg | 3 times a day | 5 days");
  });
  test("one syrup for two children stays two orders, and the second asks", () => {
    const words = "For Riya, 20 kg, Calpol 250 syrup 6 ml three times a day. For Rahul, 28 kg, Calpol 250 syrup 8 ml three times a day.";
    const calpol = (k: number, amount: string) => med(words.split(/(?<=day\.) /)[k], { name: "Calpol", strength: "250", form: "syrup", amount, timing: "three times a day" });
    expect(rows(build([words], { medicines: [calpol(0, "6 ml"), calpol(1, "8 ml")] }, { samePatient: true }))).toEqual(["Calpol | 250 mg/5 ml | 6 ml | 3 times a day", 'Calpol (Said for Rahul. Is this for Riya?) | 250 mg/5 ml | 8 ml | 3 times a day | "For Rahul, 28 kg, 250 syrup 8 ml three times a day"?']);
  });
  test("another child's tablet adds nothing to this child's day, until it is said to be theirs", () => {
    const words = "both my boys have worms. for the older one Dolo 1000 three times a day. for the younger one Dolo 650 three times a day.";
    const dolo = (k: number, strength: string) => med(words.split(/(?<=\.) /)[k], { name: "Dolo", strength, timing: "three times a day" });
    const pad = (edits: Edit[] = []) => build([words], { medicines: [dolo(1, "1000"), dolo(2, "650")] }, { edits });
    const over = (p: Pad) => [...p.marks, ...p.medicines.flatMap((m) => m.marks)].filter((m) => /totals/.test(m.message)).map((m) => m.message);
    expect(over(pad())).toEqual([]);
    expect(over(pad([{ kind: "field", lineId: pad().medicines[1].id, field: "name", text: YES }]))).toEqual(["Paracetamol totals 4,950 mg a day. Usual maximum 4,000 mg."]);
  });
  test("whose page it is", () => {
    const who = (id: string) => { const w = show(id).who; return [w?.name?.text, w?.ageYears?.value, w?.weightKg?.value, w?.sex?.value].filter((x) => x !== undefined); };
    expect(who("S02")).toEqual(["Riya", 6, 20]);
    expect(who("X16")).toEqual(["Rao", 60, "M"]);
    // "Yes for Tara" is enough to ask by, and not enough to print as the patient's name.
    expect(who("X17_noname")).toEqual([]);
    expect(who("X14_noname")).toEqual(["Hema", 45]);
  });
  test("the age said of the relation the page is for", () => {
    const words = ["அப்பாவுக்கு மூச்சு வாங்குது டாக்டர், எழுபது வயசு. நான் அவர் பையன்", "அப்பாவுக்கு டெரிஃபிலின் ராத்திரி ஒண்ணு, பத்து நாள்"];
    const pad = build(words, { medicines: [{ ...med(words[1], { name: "டெரிஃபிலின்", timing: "ராத்திரி" }), quotes: [{ segmentId: "s2", quote: words[1] }] }] });
    expect([pad.who?.ageYears?.value, pad.medicines[0].name.question]).toEqual([70, undefined]);
  });
  test("'பிரியாவுக்கு' is Priya, and a verb is nobody", () => {
    const words = ["பிரியாவுக்கு ஆறு வயசு, கார்த்திக்கு ஒன்பது வயசு", "பிரியாவுக்கு Dolo 650 twice a day"];
    const pad = build(words, { medicines: [{ ...med("", { name: "Dolo", strength: "650", timing: "twice a day" }), quotes: [{ segmentId: "s2", quote: words[1] }] }], patient: { ...empty.patient, name: "பிரியா", quotes: [{ segmentId: "s1", quote: "பிரியாவுக்கு ஆறு வயசு" }] } });
    expect(pad.medicines[0].name.question).toBeUndefined();
    const unnamed = build(words, { medicines: [{ ...med("", { name: "Dolo", strength: "650", timing: "twice a day" }), quotes: [{ segmentId: "s2", quote: words[1] }] }] });
    expect([unnamed.who?.name?.text, unnamed.who?.ageYears?.value]).toEqual(["பிரியா", 6]);
    expect(show("W1").who?.name).toBeUndefined();
    expect(rows(show("W1"))).toEqual(["Ultracet | Morning 1, evening 1 | 5 days | \"दर्द को कम करने के लिए\""]);
  });
  test("until the doctor answers, the patient is told to check. Yes settles it, and no takes it off the page", () => {
    const [line] = show("X17").medicines;
    expect(patientText(line, "en")).toBe("Check this medicine with the doctor before taking it.");
    const answer = (text: string) => rows(show("X17", { edits: [{ kind: "field", lineId: line.id, field: "name", text }] }));
    expect(line.name.choices?.map((c) => c.value)).toEqual([YES, NOT_THEIRS]);
    expect(answer(YES)[0]).toBe("Ondansetron | 2 mg/5 ml | 5 ml | Only if needed | if vomiting");
    expect(answer(NOT_THEIRS)).toEqual(["stopped Zinc Sulphate"]);
  });
  test("near misses: a relative who answers for the patient, a title, and words that only look like a name", () => {
    const quiet = (words: string, m: M, patient?: Partial<Proposal["patient"]>) => expect(build([words], { medicines: [med(words.split(/(?<=[.?!])\s|\n/).at(-1)!, m)], patient: { ...empty.patient, ...patient } }).medicines[0].name.question, words).toBeUndefined();
    const telma: M = { name: "Telma", strength: "40", timing: "daily" };
    quiet("Wife: My husband has high BP and he forgets his tablets. Your husband should take Telma 40 daily.", telma);
    quiet("Son: This is my father Narayan, 74. Give your father Telma 40 daily.", telma);
    quiet("Mother: Meri beti ko bukhar hai. Beti ko Telma 40 daily.", telma);
    quiet("Mr Suresh Rao has high BP. Suresh ji, take Telma 40 daily.", telma, { name: "Suresh Rao", quotes: [{ segmentId: "s1", quote: "Mr Suresh Rao" }] });
    quiet("Kamar mein dard hai. Kamar ke liye Telma 40 daily.", telma);
    quiet("Fever has gone. For BP take Telma 40 daily.", telma, { name: "Suresh", quotes: [] });
  });
});

describe("3b. two people in one visit, when the reader names nobody", () => {
  /** The page for two orders, with no name, no new patient and nothing marked. */
  const two = (words: string[], a: [string, M], b: [string, M]) => {
    const at = (q: string) => words.findIndex((w) => w.includes(q));
    const pad = build(words, { medicines: [a, b].map(([q, m]) => ({ ...med(q, m), quotes: [{ segmentId: `s${at(q) + 1}`, quote: q }] })) });
    return pad.marks.some((m) => /new patient/i.test(m.message)) ? "asks to split" : pad.medicines.map((m) => m.name.question ?? "clear").join(" / ");
  };
  const dolo: [string, M] = ["Dolo 650 twice a day for 3 days", { name: "Dolo", strength: "650", timing: "twice a day", duration: "for 3 days" }];
  const cet: [string, M] = ["Cetzine 10 at night for 5 days", { name: "Cetzine", strength: "10", timing: "at night", duration: "for 5 days" }];
  const say = ([q]: [string, M], before: string) => `${before} ${q}`;
  test.each<[string, string[], string]>([
    ["ages in lower case", ["isha four years sixteen kilo has cold give Dolo 650 twice a day for 3 days rohan seven years twenty kilo has cough give Cetzine 10 at night for 5 days"], "asks to split"],
    ["names spoken to, in lower case", ["we both have a cold", say(dolo, "prakash you take"), say(cet, "sudha you take")], "asks to split"],
    ["names in Hindi script", ["दोनों बच्चों को बुखार है", say(dolo, "रिया को"), say(cet, "राहुल को")], "asks to split"],
    ["ages in Tamil script", ["பிரியாவுக்கு ஆறு வயசு, கார்த்திக்கு ஒன்பது வயசு", say(dolo, "பிரியாவுக்கு"), say(cet, "கார்த்திக்கு")], "asks to split"],
    ["a note in lower case", [`gurpreet 50 male sugar ${dolo[0]}. manjeet 46 female thyroid ${cet[0]}.`], "asks to split"],
    ["ages counted in Tamil", ["விஜய்க்கு பதினோரு வயசு, முப்பது கிலோ. அஜய்க்கு எட்டு வயசு", say(dolo, "விஜய்க்கு"), say(cet, "அஜய்க்கு")], "asks to split"],
    ["look at him too", [say(dolo, "Take"), "doctor inko bhi zara dekh lo, raat bhar khaanste hain", say(cet, "ramesh ji ko")], "asks to split"],
    ["the older and the younger one", ["both my boys have a cold.", say(dolo, "for the older one"), say(cet, "for the younger one")], "clear / Said for the younger one. Is this for this patient?"],
    // The reader files the second child's words apart, and they never lend the first child a dose.
    ["bade ko, chhote ko", ["dono beton ko khujli hai", say(dolo, "bade ko"), say(cet, "chhote ko")], "clear / Said for the younger one. Is this for this patient?"],
    ["you, and you", ["Both of us have a cold, doctor.", say(dolo, "You take"), say(cet, "And you take")], "clear / Said for the other person. Is this for this patient?"],
    ["the next patient walks in", [say(dolo, "Take"), "Thank you, doctor. Bye.", "Good morning, please have a seat. What is the trouble?", say(cet, "Take")], "asks to split"],
    // One person, however they are spoken of.
    ["one name, twice", ["prakash has a cold", say(dolo, "prakash you take"), say(cet, "prakash you take")], "clear / clear"],
    ["a weekday and a shoulder", ["कंधे और कोहनी में दर्द है, बावन साल", say(dolo, "कंधे को सेंक दीजिए और"), say(cet, "सोमवार को")], "clear / clear"],
    ["one age", ["isha four years sixteen kilo has cold and cough since 2 years", say(dolo, "Give"), say(cet, "Also give")], "clear / clear"],
    ["and you take", ["I have a cold.", say(dolo, "You take"), say(cet, "And you take")], "clear / clear"],
    ["a goodbye", [say(dolo, "Take"), say(cet, "Also"), "Okay, thank you so much doctor. Namaste."], "clear / clear"],
    ["the name asked last", [say(dolo, "Take"), say(cet, "Also"), "Name?", "Venkatesh, 63."], "clear / clear"],
  ])("%s", (_, words, want) => expect(two(words, dolo, cet)).toBe(want));
});

test("the second child's 5 ml is not offered for the first child's tablet", () => {
  const words = "both my boys have worms. for the older one zentel 400 tablet tonight single dose. for the younger one zentel syrup 5 ml tonight single dose.";
  const pad = build([words], { medicines: [med("for the older one zentel 400 tablet tonight single dose", { name: "zentel", strength: "400", form: "tablet", timing: "tonight single dose" })], newPatientAt: { segmentId: "s1", quote: "for the younger one zentel syrup 5 ml tonight single dose." } });
  expect(rows(pad)).toEqual(["Zentel | 400 mg | Once only, at night"]);
});

test("nothing after the second patient's name feeds a line before it, in one line of text", () => {
  const words = "dev seven years twenty kilo has fever dolo 500 half tablet anya four years fifteen kilo has fever dolo syrup 5 ml three times a day for 3 days";
  const dolo = med("dolo 500 half tablet", { name: "dolo", strength: "500", amount: "half tablet" });
  const quote = "anya four years fifteen kilo has fever dolo syrup 5 ml three times a day for 3 days";
  const hers = med("dolo syrup 5 ml three times a day for 3 days", { name: "dolo", form: "syrup", amount: "5 ml", timing: "three times a day", duration: "for 3 days" });
  for (const [medicines, newPatientAt] of [[[dolo], { segmentId: "s1", quote }], [[dolo, hers], { segmentId: "s1", quote }], [[dolo, hers], null]] as [ProposedMedicine[], Proposal["newPatientAt"]][]) {
    const pad = build([words], { medicines, newPatientAt });
    expect(rows(pad)).toEqual(["Dolo | 500 mg | ½ tablet"]);
    expect(patientText(pad.medicines[0], "en")).toContain("Ask the doctor when to take it");
    // The reader once filed her dose as the next step of his.
    const step = { amount: "5 ml", timing: "three times a day", duration: "for 3 days", quote: { segmentId: "s1", quote: "5 ml three times a day for 3 days" } };
    expect(build([words], { medicines: medicines.map((m) => (m === dolo ? { ...m, steps: [step], quotes: [...m.quotes, step.quote] } : m)), newPatientAt }).medicines[0].steps ?? []).toEqual([]);
    // Her own order is still in sight.
    if (medicines.length > 1) expect(pad.tray.some((t) => t.important && t.text.includes("dolo syrup 5 ml"))).toBe(true);
  }
});

describe("4. an old dose needs words of its own", () => {
  all([
    ["V20", ["continue Levipil | 500 mg | Twice a day"]],
    ["K03", ["continue Latanoprost | 1 drop | 0-0-1 | 60 days | BOTH EYES","continue Timolol | 5 mg/ml | 1 drop | Twice a day | 60 days | RIGHT EYE"]],
    ["V14", ["continue ecospirin (Ecosprin?) | seventy five | 0-1-0 | After lunch | 90 days","continue Clopidogrel | 75 mg | 0-1-0 | After lunch | 90 days","continue Atorvastatin | 40 mg | 0-0-1 | 90 days"]],
    ["V08", ["changed Thyronorm | 75 mcg | Once a day | Empty stomach | 60 days | was 50 mcg"]],
    ["H02", ["changed Telma | 40 mg | 1-0-0 | 30 days | was 80 mg","stopped Hydrochlorothiazide","continue Ecosprin | 75 mg | 0-1-0 | After lunch | 30 days","continue Atorva | 20 mg | 0-0-1 | 30 days"]],
  ]);
  test("part of a number, an age and a count are no old dose", () => {
    const was = (words: string, m: M) => one(words, m).previously;
    expect(was("Increase levipil from two hundred fifty to five hundred twice daily", { name: "levipil", action: "change", strength: "five hundred", timing: "twice daily", previously: "two" })).toBeUndefined();
    expect(was("Increase levipil from five hundred to seven fifty twice daily", { name: "levipil", action: "change", strength: "seven fifty", timing: "twice daily", previously: "five" })).toBeUndefined();
    expect(was("leela seventy years heart patient continue clopidogrel seventy five after lunch", { name: "clopidogrel", action: "change", strength: "seventy five", timing: "after lunch", previously: "seventy" })).toBeUndefined();
    expect(was("Increase levipil from 250 to 500 twice daily", { name: "levipil", action: "change", strength: "500", timing: "twice daily", previously: "250" })).toBe("250 mg");
  });
  test("no patient is told of a dose that nobody gave", () => {
    for (const id of ["V20", "K03", "V14"]) for (const l of show(id).medicines) expect(patientText(l, "en"), id).not.toContain("Before ");
    expect(patientText(show("H02").medicines[0], "en")).toContain("Before 80 mg, now 40 mg.");
  });
});

describe("5. the meal says when", () => {
  all([
    ["V02", ["Metformin | 500 mg | Twice a day | After food | 30 days","glimeperide (Glimepiride?) | two milligram | 1-0-0 | Before breakfast | 30 days"]],
    ["V12", ["Orofer XT | 1 tablet | 0-1-0 | After lunch | 60 days","Shelcal | 500 mg + 250 IU | 1 tablet | 0-0-1 | After dinner | 60 days"]],
    ["X23", ["Glimepiride | 2 mg | 1-0-0 | Before breakfast | 30 days","Atorvastatin | 20 mg | 0-0-1 | After dinner | 30 days"]],
    ["X24", ["Iron | 1 tablet | 0-1-0 | After lunch","calcium | 500 | 0-0-1 | After dinner"]],
    ["A02", ["Pantoprazole | 40 mg | 1-0-0 | Before breakfast | 14 days"]],
    ["A04", ["Shelcal | 500 mg + 250 IU | 1 tablet | 0-1-0 | After lunch | 90 days"]],
    ["C07", ["कैल्शियम | 1 tablet | 0-1-0 | After lunch | 90 days","Paracetamol | 500 mg | Only if needed, up to twice a day | दर्द हो तभी"]],
    ["D01", ["Pan | 40 mg | 1-0-0 | Before breakfast | 14 days","Telma | 40 mg | 1 tablet | 1-0-0 | 30 days","Mucaine | 10 ml | 3 times a day | 5 days"]],
    ["I02", ["Prednisolone | 40 mg | 1-0-0 | After breakfast | 5 days"]],
    ["P01", ["Prednisolone | 30 mg | 1-0-0 | After breakfast | 5 days | then 20 mg, 5 days | then 10 mg, 5 days, then stop","Pantoprazole | 40 mg | 1-0-0 | Before breakfast | 15 days"]],
    ["Q01", ["continue Donepezil | 5 mg | 0-0-1","multivitamin | 0-1-0 | After lunch | 30 days"]],
    ["R01", ["Becosules | 1 capsule | 0-1-0 | After lunch | 15 days"]],
    ["B05", ["stopped Amlong | 5 mg | 1-0-0","Telmisartan | 40 mg | 1-0-0","continue Ecosprin | 75 mg | 0-0-1"]],
  ]);
  test("the meal is found though the reader filed no food", () => {
    const words = "कैल्शियम की गोली रोज़ एक, दोपहर के खाने के बाद, तीन महीने";
    expect(row(one(words, { name: "कैल्शियम", form: "गोली", amount: "एक", timing: "रोज़", duration: "तीन महीने" }))).toBe("कैल्शियम | 1 tablet | 0-1-0 | After lunch | 90 days");
  });
  test("two meals are two times, and one meal beside three times a day changes nothing", () => {
    expect(row(one("Glycomet 500 twice a day after breakfast and dinner", { name: "Glycomet", strength: "500", timing: "twice a day", food: "after breakfast and dinner" }))).toBe("Glycomet | 500 mg | 1-0-1 | After breakfast and dinner");
    expect(one("Dolo 650 three times a day after food", { name: "Dolo", strength: "650", timing: "three times a day", food: "after food" }).timing.text).toBe("3 times a day");
  });
});

describe("6. a single dose is once only", () => {
  all([
    ["A10", ["Autrin | 0-1-0 | After lunch | 90 days","Vitamin C | 500 mg | Once a day | \"with it\"","Albendazole | 400 mg | Once only, at night"]],
    ["X20", ["Albendazole | 400 mg | 1 tablet | Once only, at night"]],
    ["X20_b", ["Albendazole | 400 mg | 1 tablet | Once only, at night"]],
    ["X18", ["Fluconazole | 150 mg | Once only, at night","Clotrimazole | 100 mg | 1 tablet | 0-0-1 | 6 days | \"vaginal\""]],
  ]);
  test("the patient reads that it is not every day", () => expect(patientText(show("X20").medicines[0], "en")).toBe("Night 1 tablet. Only 1 time. Not every day."));
  test("near misses: a length makes it nightly, and 'single dose daily' is every day", () => {
    expect(row(one("Atorva 20 single dose at night for 30 days", { name: "Atorva", strength: "20", timing: "single dose at night", duration: "for 30 days" }))).toBe("Atorva | 20 mg | 0-0-1 | 30 days");
    expect(parseTiming("single dose daily").value).toEqual({ kind: "times", perDay: 1 });
    expect(parseTiming("at night").value).toMatchObject({ kind: "daily", night: 1 });
  });
});

describe("7. 'till 36 weeks' is a week of the pregnancy", () => {
  all([
    ["X21", ["Aspirin | 150 mg | 0-0-1 | \"till 36 weeks\""]],
    ["X22", ["Progesterone | 200 mg | 0-0-1 | \"till 12 weeks\""]],
    ["F01", ["Doxinate | 2 tablets | 0-0-2 | 15 days","Folic Acid | 5 mg | Once a day | \"till 12 weeks\""]],
  ]);
  test("near misses: a length stays a length", () => {
    const at = (said: string, who = "Trisha 31 F, 20 weeks pregnant. ") => build([`${who}Aspirin 75 mg at night ${said}.`], { medicines: [med(`Aspirin 75 mg at night ${said}`, { name: "Aspirin", strength: "75 mg", timing: "at night", duration: said })] }).medicines[0].duration.text;
    expect([at("for 12 weeks"), at("till 2 weeks"), at("till 34 weeks"), at("till 2 weeks", "Trisha 31 F. ")]).toEqual(["84 days", "14 days", "", "14 days"]);
    expect(at("36 hafte tak")).toBe("");
  });
});

describe("8. a stop that is wrong, or reads wrong", () => {
  all([
    ["X35", ["Paracetamol | 250 mg/5 ml | 5 ml | Every 6 hours | 2 days","Amoxicillin | 125 mg/5 ml | 10 ml | Twice a day | 5 days"]],
  ]);
  test("a weight typed with no full stop around it is the child's weight, and nothing stops", () => {
    const pad = show("X35");
    expect(pad.who?.weightKg?.value).toBe(18);
    expect([...pad.marks, ...pad.medicines.flatMap((m) => m.marks)].filter((m) => m.level === "stop")).toEqual([]);
  });
  test("the words near a weight decide, and not the rest of a visit with no full stop", () => {
    const [text] = saved.X35.words;
    expect([whenWeighed(text, 18), measuresIn(text).find((m) => m.what === "Weight")?.n]).toEqual(["now", 18]);
    const long = "child ayan six years eighteen kilo fever since two days they say he had vomiting last month also";
    expect([whenWeighed(long, 18), measuresIn(long).find((m) => m.what === "Weight")?.n]).toEqual(["now", 18]);
    expect([whenWeighed("birth weight 2.8 kg now fever", 2.8), whenWeighed("don't lift more than 10 kg", 10), whenWeighed("lost 3 kg in 2 months", 3)]).toEqual(["no", "no", "no"]);
  });
  test("a stopped tablet says stop, and nothing else", () => expect(patientText(show("B05").medicines[0], "en")).toBe("Stop taking this medicine."));
});

describe("9. no question about nothing", () => {
  all([
    ["V01", ["Dolo | 650 mg | 3 times a day | After food | 3 days"]],
    ["V01_b", ["continue Dolo | 650 mg | 3 times a day | After food | 3 days"]],
    ["V13", ["cancelled Norflox TZ | Twice a day | 3 days","Rifaximin | 400 mg | Twice a day | 3 days","Oral Rehydration Salts"]],
    ["V13_b", ["cancelled Norflox TZ | Twice a day | 3 days","Rifaximin | 400 mg | Twice a day | 3 days","taking Oral Rehydration Salts"]],
    ["C06", ["Paracetamol | 650 mg | 3 times a day | After food | 5 days","Azithromycin | 500 mg | Once a day | 3 days"]],
    ["C09", ["Dolo | 650 mg | 3 times a day | After food | 3 days"]],
    ["C10", ["Pantop | 40 mg | 1 tablet | 1-0-0 | Empty stomach | 10 days","Cyclopam | Which strength? | Only if needed, up to twice a day | vali irundha mattum"]],
    ["C11", ["Metformin | 500 mg | 1-0-1 | After food | 30 days"]],
    ["X26", ["continue Clopidogrel | \"Tooth extraction on Monday. Hold clopidogrel for 5 days before that and restart the day after\"","continue Ecosprin"]],
    ["X32", ["Prednisolone | 10 mg | ½ tablet | ½-0-0 | 5 days","Cholecalciferol | 60000 IU | Once a week | 56 days"]],
    ["A03", ["Oral Rehydration Salts | 1 sachet | Small sips through the day | \"sachet in one litre water\""]],
    ["B06", ["cancelled Alprax","melatonin | 3 mg | 0-0-1 | 10 days | \"one hour before sleep\""]],
  ]);
  test("'give Dolo' is an order, though the same breath says how long the fever has been there", () => {
    const words = "fever since three days give Dolo 650 twice a day";
    expect(rows(build([words], { medicines: [med("Dolo 650 twice a day", { name: "Dolo", strength: "650", timing: "twice a day" })], complaints: [fact("fever since three days")] }))).toEqual(["Dolo | 650 mg | Twice a day"]);
    expect(one("I give him Dolo 650 twice a day since three days", { name: "Dolo", strength: "650", timing: "twice a day" }).name.question).toBeTruthy();
  });
  test("an order after a 'no' stands, and 'the rest as before' orders nothing for the one just stopped", () => {
    const old: PreviousVisit = { date: "2026-11-25", patientId: "p1", pad: build(["Amlong 5 daily. Atorva 10 at night."], { medicines: [med("Amlong 5 daily", { name: "Amlong", strength: "5", timing: "daily" }), med("Atorva 10 at night", { name: "Atorva", strength: "10", timing: "at night" })] }) };
    const words = ["Amlong band karo phir. Baaki sab wahi chalne do."];
    const pad = build(words, { medicines: [med("Amlong band karo phir", { name: "Amlong", action: "continue" })], repeatPrevious: { quotes: [{ segmentId: "s1", quote: "Baaki sab wahi chalne do" }], exceptNames: [] } }, { previous: old });
    expect(pad.medicines.find((m) => m.name.text === "Amlong")?.name.question).toContain("Still order it?");
    expect(show("R01").medicines[0].name.question).toBeUndefined();
  });
  test("'cancel that' after a whole visit with no full stop is about its medicine, and 'no' to a question isn't", () => {
    const visit = "hello what is your problem sir i am having cold and cough since four days sir ok any fever no sir ok take sinarest twice daily for three days and steam ok sir thank you come after one week if not better";
    const say = (...words: string[]) => build(words, { medicines: [med("take sinarest twice daily for three days", { name: "sinarest", timing: "twice daily", duration: "three days" })] }).medicines[0].name.question;
    expect(say(visit)).toBeUndefined();
    for (const no of ["cancel that", "don't take that", "yeh nahi dena", "adhu vendam", "இது வேண்டாம்"]) expect(say(visit, no), no).toContain("Still order it?");
    expect(say("take sinarest twice daily for three days", "what about a cough syrup", "no need of it, leave it")).toBeUndefined();
  });
  test("a wrong count isn't matched to a number in the next step of the course", () => {
    const words = "Wysolone 10 subah do goli teen din, phir ek goli teen din, phir band";
    const say = (amount: string) => build([words], { medicines: [med(words, { name: "Wysolone", strength: "10", amount, timing: "subah", duration: "teen din", steps: [{ quote: { segmentId: "s1", quote: "phir ek goli teen din" }, amount: "ek goli", timing: null, duration: "teen din" }] })] }).medicines[0];
    expect([say("do goli").amount.text, say("do goli").timing.text]).toEqual(["2 tablets", "2-0-0"]);
    expect([say("3 goli").amount.text, say("3 goli").amount.state, say("3 goli").timing.state]).toEqual(["2 tablets", "check", "check"]);
  });
  test("a refused medicine, a result and a finished correction leave nothing to look at", () => {
    for (const id of ["B02_adv", "B06_adv", "L02_adv", "N01", "N01_b", "V13"]) expect(show(id).tray.filter((t) => t.important).map((t) => t.text), id).toEqual([]);
  });
  test("'No fracture on X-ray' is a plain no", () => expect(show("B04").findings.map((f) => [f.text, f.state])).toEqual([["Swelling is there", "ok"], ["No fracture on X-ray", "ok"]]));
  test("a hold is not a plain 'continue'", () => {
    expect(show("O03").medicines.map((m) => [m.name.text, m.hold ?? false])).toEqual([["Dapagliflozin", true], ["Metformin", true], ["Ondansetron", false]]);
    expect(patientText(show("X26").medicines[1], "en")).toBe("Keep taking it as before.");
  });
  test("a repeat test is no return visit, and 'to continue' is no reason to come back", () => {
    expect([show("V08").review.value, show("C08").review.value]).toEqual([null, null]);
    expect(show("V20").review.text).toBe("25 March 2027");
  });
  test("advice about two medicines never becomes advice against one", () => {
    expect(show("X24").advice.map((f) => f.text)).toEqual(["Do not take them together"]);
    expect(show("X24").medicines[0].generic).toBe("IRON");
  });
});

describe("10. advice in the patient's language", () => {
  const typed = (text: string, lang: PatientLang) => patientFact({ id: "f", text, state: "doctor", evidence: [] } as FactLine, lang, []);
  test.each([
    ["If blood in stool or cannot drink, come immediately", "इनमें से कुछ भी हो तो तुरंत दिखाएं: मल में खून, कुछ न पी पाना", "இவற்றில் எது இருந்தாலும் உடனே வரவும்: மலத்தில் ரத்தம், எதுவும் குடிக்க முடியாமை"],
    // Nobody said "at once" here, so it isn't printed.
    ["Bring to hospital if fits or not drinking", "इनमें से कुछ भी हो तो अस्पताल जाएं: दौरा या झटके, कुछ न पी पाना", "இவற்றில் எது இருந்தாலும் மருத்துவமனைக்குச் செல்லவும்: வலிப்பு, எதுவும் குடிக்க முடியாமை"],
    ["Call if fever above 102 or fits", "इनमें से कुछ भी हो तो फ़ोन करें: 102 से ज़्यादा बुखार, दौरा या झटके", "இவற்றில் எது இருந்தாலும் ஃபோன் செய்யவும்: 102-க்கு மேல் காய்ச்சல், வலிப்பு"],
    ["Avoid spicy food and tea", "इनसे बचें: मसालेदार खाना, चाय", "இவற்றைத் தவிர்க்கவும்: காரமான உணவு, டீ"],
    ["Do not take Stugeron", "Stugeron न लें", "Stugeron எடுக்க வேண்டாம்"],
    ["Cold compress", "ठंडी सिकाई करें", "குளிர்ந்த ஒத்தடம் கொடுக்கவும்"],
    ["If sugar below 70, take 3 teaspoons sugar and call", "शुगर 70 से कम हो तो 3 छोटे चम्मच चीनी लें और फ़ोन करें", "சர்க்கரை 70-க்குக் கீழே போனால் 3 டீஸ்பூன் சர்க்கரை சாப்பிட்டு, ஃபோன் செய்யவும்"],
  ])("%s", (en, hi, ta) => expect([typed(en, "hi"), typed(en, "ta")]).toEqual([hi, ta]));
  test("a sign with no phrase, or two that must come together, stays whole in English", () => {
    for (const x of ["Come immediately if purple toes or fever", "Come back if fever and rash", "Avoid tea and jaggery"]) expect([typed(x, "hi"), typed(x, "ta")]).toEqual([x, x]);
  });
  test("one line tells the patient who can read it out, and only when something is left in English", () => {
    const words = (pad: Pad, lang: PatientLang, id: string) => readToYou(pad, lang, segments(saved[id].words));
    expect(words(show("X26"), "hi", "X26")).toBe("जो लाइन अंग्रेज़ी अक्षरों में है, वह डॉक्टर या दवा की दुकान वाले से पढ़वा लें");
    expect(words(show("X26"), "ta", "X26")).toBeTruthy();
    expect(words(show("X26"), "en", "X26")).toBeNull();
    for (const id of ["B02_adv", "C06", "X23"]) expect(words(show(id), "hi", id), id).toBeNull();
  });
});

describe("an order the reader gave to somebody else", () => {
  const words = "for my wife she has cough give ascoril 10 ml thrice daily and for me the bp tablet telma 40 morning";
  const others = (quote: string, m: M) => build([words, "Main khud Pan 40 leta hoon."], { medicines: [{ ...med(quote, { ...m, action: "taking", about: "other" }), quotes: [{ segmentId: quote.startsWith("Main") ? "s2" : "s1", quote }] }] }).tray.map((t) => [t.text, t.important]);
  test("is something to look at, and not a plain leftover", () => {
    expect(others("for me the bp tablet telma 40 morning", { name: "telma", strength: "40", timing: "morning" })).toContainEqual(["for me the bp tablet telma 40 morning", true]);
  });
  test("what a relative says they take is a plain one", () => {
    expect(others("Main khud Pan 40 leta hoon", { name: "Pan", strength: "40" })).toContainEqual(["Main khud Pan 40 leta hoon", false]);
  });
});
