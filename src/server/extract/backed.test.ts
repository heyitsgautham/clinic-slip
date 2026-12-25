import { describe, expect, test } from "vitest";
import type { Segment } from "@/domain/types";
import { hasCondition, namesTest, nextVisit, onlyPosing, sayTime, states, unsaid } from "./backed";
import { toLines } from "./locate";
import { toProposal, type Facts, type Orders } from "./wire";

const visit = (...texts: string[]): Segment[] => texts.map((text, i) => ({ id: `s${i + 1}`, source: "mic", startMs: 0, endMs: 0, heard: [], text }));
type Med = Orders["meds"][number];
const med = (act: Med["act"], q: string[], name: string, rest: Partial<Med> = {}): Med => ({ act, by: "doctor", q, name, ...rest });
const NOTHING: Facts = { lastLine: 99, patient: null, complaints: [], history: [], allergies: [], findings: [], diagnosis: [], tests: [], advice: [], review: null };
const read = (texts: string[], meds: Med[], more: Partial<Orders & Facts> = {}) => toProposal({ meds, repeat: null, ...NOTHING, ...more }, toLines(visit(...texts))).proposal;
const seen = (t: string, ...q: string[]) => ({ q, t, absent: false, by: "doctor" as const });

describe("a yes to 'does it hurt' is not a finding", () => {
  test.each([
    [["Yahan dukhta hai?", "Haan"]], [["Does it hurt here?", "Yes, a little."]], [["यहाँ दबाने से दर्द होता है?", "हाँ होता है"]], [["Inga valikkudha?", "Aama valikkudhu"]],
    [["idhar dard hai", "haan ji wahin"]], [["Gehri saans lijiye. Chhodiye."]],
  ])("%j", (said) => expect(states(said)).toBe(false));
  test.each([[["Right iliac fossa mein tenderness hai"]], [["Gala laal hai"]], [["Left theek hai"]], [["No wheeze"]], [["Take a deep breath. Chest is clear."]], [["Dabane par dard hai RIF mein"]]])("%j is one", (said) => expect(states(said)).toBe(true));

  const talk = ["Pet dard hai", "Yahan dukhta hai?", "Haan"];
  test("the model's 'tenderness' goes, wherever it files it", () => {
    for (const section of ["findings", "history", "complaints"] as const) {
      const p = read(talk, [], { [section]: [seen("Tenderness on palpation", "2|Yahan dukhta hai?", "3|Haan")] });
      expect([p.findings, p.history, p.complaints]).toEqual([[], [], []]);
    }
  });
  test("tenderness the doctor states stays", () => {
    const p = read(["RIF mein tenderness hai"], [], { findings: [seen("RIF tenderness", "1|RIF mein tenderness hai")] });
    expect(p.findings.map((f) => f.text)).toEqual(["RIF tenderness"]);
  });
  test("a medical word nobody used gives way to the doctor's own", () => {
    const p = read(["Pair bhaari se lag rahe hain dono"], [], { findings: [seen("Bilateral pedal edema", "1|Pair bhaari se lag rahe hain dono")] });
    expect(p.findings.map((f) => f.text)).toEqual(["Pair bhaari se lag rahe hain dono"]);
  });
  test("'breathe in' is no complaint, and 'I get breathless' is", () => {
    expect(onlyPosing(["Lambi saans lo"])).toBe(true);
    expect(onlyPosing(["Saans phoolti hai"])).toBe(false);
    expect(read(["Lambi saans lo"], [], { complaints: [seen("Long breaths", "1|Lambi saans lo")] }).complaints).toEqual([]);
  });
});

describe("tests and illnesses have to be named", () => {
  test("ruling out an illness is a doubt, not a test", () => {
    const p = read(["Viral ho sakta hai, rule out typhoid"], [], { tests: [{ q: ["1|rule out typhoid"], t: "Typhoid test" }] });
    expect(p.tests).toEqual([]);
    expect(p.diagnosis.map((d) => d.text)).toEqual(["Rule out typhoid"]);
  });
  test.each(["NS1 karwao", "Malaria test kara lijiye", "Send sputum", "पेशाब की जांच", "TSH dobara", "Get a chest film"])("%s", (s) => expect(namesTest(s)).toBe(true));
  test("a cause without an illness stays in the doctor's words", () => {
    const p = read(["It is probably something you both ate"], [], { diagnosis: [seen("Likely food poisoning", "1|It is probably something you both ate")] });
    expect(p.diagnosis.map((d) => d.text)).toEqual(["It is probably something you both ate"]);
  });
  test.each([["Anemia", "Khoon ki kami hai"], ["Likely migraine", "Migraine lag raha hai"], ["Urinary infection", "Peshab ka infection hai"], ["Viral fever", "वायरल है"]])("%s from '%s'", (text, said) => expect(unsaid(text, [said])).toBeNull());
  test("a disease asked about and answered yes is history", () => {
    const p = read(["Dama hai?", "Haan"], [], { diagnosis: [seen("Asthma", "1|Dama hai?", "2|Haan")] });
    expect([p.diagnosis.length, p.history.length]).toEqual([0, 1]);
  });
  test("'Mujhe asthma hai, Papa ko nahi' is not Papa's asthma", () => {
    const p = read(["Dama hai inko?", "Mujhe asthma hai, Papa ko nahi"], [], {
      history: [{ q: ["2|Mujhe asthma hai"], t: "Asthma", absent: false, by: "patient" }, { q: ["1|Dama hai inko?", "2|Papa ko nahi"], t: "Asthma", absent: true, by: "patient" }],
    });
    expect(p.history.map((h) => [h.present, h.about])).toEqual([[true, "other"], [false, "patient"]]);
  });
});

describe("time as it was said", () => {
  test.each([
    ["Cough, 1 day", "Kal se khaansi", "Cough since yesterday"], ["Loose stools, 1 day", "Kal raat se dast", "Loose stools since last night"], ["Red eye for 1 day", "कल से आँख लाल", "Red eye since yesterday"],
    ["Ear pain, 2 days", "Parso se kaan dard", "Ear pain since the day before yesterday"], ["Fever, 1 day", "Ek din se bukhar", "Fever, 1 day"], ["Fever, 3 days", "Teen din se, kal zyada tha", "Fever, 3 days"], ["Fever, 11 days", "Kal se", "Fever, 11 days"], ["Fever since 3 days", "Fever since 3 days", "Fever, 3 days"],
  ])("%s from '%s'", (text, said, want) => expect(sayTime(text, [said])).toBe(want));
  test("a length on its own joins the problem before it", () => {
    const p = read(["Khujli hai", "Kab se", "Do mahine se"], [], { complaints: [seen("Itching", "1|Khujli hai"), seen("2 months", "3|Do mahine se")] });
    expect(p.complaints.map((c) => c.text)).toEqual(["Itching, 2 months"]);
  });
  test("when the last word on it gives another length, both show", () => {
    const p = read(["Bukhar chaar din se", "Do din se hai papa", "Likho, fever four days"], [], { complaints: [seen("Fever, 2 days", "1|Bukhar", "2|Do din se hai")] });
    expect(p.complaints[0].text).toBe('Fever, 2 days (also heard "Likho, fever four days")');
  });
  test("a medicine's length and an 'if' are not the length of the fever", () => {
    const p = read(["Bukhar chaar din se", "Dolo bukhar ke liye teen din", "Bukhar do din mein na utre to aana"], [med("start", ["2|Dolo bukhar ke liye teen din"], "Dolo")], { complaints: [seen("Fever, 4 days", "1|Bukhar chaar din se")] });
    expect(p.complaints[0].text).toBe("Fever, 4 days");
  });
});

describe("come back if", () => {
  const review = (text: string, q: string, t: string) => read([text], [], { review: { q: `1|${q}`, t } }).review;
  test("the condition stays in the text and in the quote", () => {
    expect(review("If the cough stays after ten days, show me.", "after ten days, show me", "10 days, if the cough stays")).toMatchObject({ text: "10 days, if the cough stays", quotes: [{ quote: "If the cough stays after ten days, show me." }] });
  });
  test("a condition the model lost comes back in the doctor's words", () => {
    expect(review("Theek na ho to paanch din baad aana", "paanch din baad aana", "5 days")?.text).toBe('5 days, "Theek na ho to paanch din baad aana"');
  });
  test.each(["Das din baad aana, chahe aaram ho ya na ho", "Ek mahine baad aaiye"])("no condition in '%s'", (s) => expect(hasCondition(s)).toBe(false));
});

describe("written once", () => {
  const ors = med("start", ["1|ORS thoda thoda"], "ORS");
  test("how to take a medicine is not advice as well, and its words join the line", () => {
    const p = read(["ORS thoda thoda, din bhar peete raho"], [ors], { advice: [{ q: ["1|din bhar peete raho"], t: "Sip ORS through the day" }] });
    expect(p.advice).toEqual([]);
    expect(p.medicines[0].quotes.map((q) => q.quote)).toContain("din bhar peete raho");
  });
  test("the other half of the advice stays", () => expect(read(["ORS thoda thoda aur nariyal paani"], [ors], { advice: [{ q: ["1|ORS thoda thoda aur nariyal paani"], t: "ORS and coconut water" }] }).advice.map((a) => a.text)).toEqual(["Coconut water"]));
  test("a warning about the medicine stays", () => {
    const p = read(["Livogen roz ek, chai ke saath mat lena"], [med("start", ["1|Livogen roz ek"], "Livogen")], { advice: [{ q: ["1|chai ke saath mat lena"], t: "Do not take Livogen with tea" }] });
    expect(p.advice).toHaveLength(1);
  });
});

describe("a new value is a change", () => {
  test.each<[string, string[], Med, string]>([
    ["a new strength", ["Telma 40 leta hoon", "Telma 80 chalu rakho"], med("continue", ["1|Telma 40", "2|Telma 80 chalu rakho"], "Telma", { strength: "80" }), "40"],
    ["instead of", ["Continue Metoprolol 50 mg instead of 25 mg"], med("continue", ["1|Continue Metoprolol 50 mg instead of 25 mg"], "Metoprolol", { strength: "50 mg" }), "25 mg"],
    ["more units", ["Lantus barah unit raat ko", "Usko solah unit karo raat ko"], med("continue", ["1|Lantus barah unit raat ko", "2|solah unit karo raat ko"], "Lantus", { amount: "solah unit", timing: "raat ko" }), "barah unit"],
    ["the old number without the name", ["Metformin kitni lete ho?", "500 do baar", "Metformin 1000 do baar kar do"], med("continue", ["2|500 do baar", "3|Metformin 1000 do baar kar do"], "Metformin", { strength: "1000", timing: "do baar" }), "500"],
    ["another time of day", ["Give Rosuvastatin at night instead of morning"], med("continue", ["1|Rosuvastatin at night instead of morning"], "Rosuvastatin", { timing: "at night" }), "morning"],
    ["fewer times", ["Pantop 40 subah shaam leta hoon", "Pantop ab sirf subah"], med("continue", ["1|Pantop 40 subah shaam", "2|Pantop ab sirf subah"], "Pantop", { strength: "40", timing: "subah" }), "subah shaam"],
  ])("%s", (_, texts, m, was) => expect(read(texts, [m]).medicines[0]).toMatchObject({ action: "change", previously: was }));
  test("the new timing is quoted from the new words", () => {
    const m = read(["Pantop 40 subah shaam leta hoon", "Pantop ab sirf subah"], [med("change", ["1|Pantop 40 subah shaam", "2|Pantop ab sirf subah"], "Pantop", { timing: "subah", was: "subah shaam" })]).medicines[0];
    expect(m.timing).toBe("sirf subah");
  });
  test("'kar do raat ko' does not become two at night", () => {
    const m = read(["Lantus barah unit raat ko", "Usko solah unit kar do raat ko"], [med("change", ["1|Lantus barah unit raat ko", "2|Usko solah unit kar do raat ko"], "Lantus", { amount: "solah unit", timing: "raat ko", was: "barah unit" })]).medicines[0];
    expect(m.timing).toBe("raat ko");
  });
  test("a patient's own line gives the old value to a new order", () => {
    const p = read(["Amlong 5 khati hoon", "Amlong 10 roz"], [{ ...med("taking", ["1|Amlong 5"], "Amlong", { strength: "5" }), by: "patient" }, med("start", ["2|Amlong 10 roz"], "Amlong", { strength: "10", timing: "roz" })]);
    expect(p.medicines).toHaveLength(1);
    expect(p.medicines[0]).toMatchObject({ action: "change", previously: "5" });
  });
  test.each<[string, string[], Med]>([
    ["the same strength", ["Losar 50 leta hoon", "Losar 50 hi chalne do"], med("continue", ["1|Losar 50", "2|Losar 50 hi chalne do"], "Losar", { strength: "50" })],
    ["no new value", ["Losar 50 subah leta hoon", "Losar chalne do"], med("continue", ["1|Losar 50 subah", "2|Losar chalne do"], "Losar", { strength: "50", timing: "subah" })],
  ])("%s is still a continue", (_, texts, m) => expect(read(texts, [m]).medicines[0].action).toBe("continue"));
  test("'ek mg' answers for the model's '1 mg'", () => {
    const m = read(["Glimepiride 2 mg khati hoon", "Ek mg kar do"], [med("change", ["1|Glimepiride 2 mg", "2|Ek mg kar do"], "Glimepiride", { strength: "1 mg", was: "2 mg" })]).medicines[0];
    expect(m.strength).toBe("Ek mg");
  });
});

describe("the next patient", () => {
  const at = (...texts: string[]) => read(texts, [med("start", [`1|${texts[0]}`], texts[0].split(" ")[0])]).newPatientAt?.segmentId ?? null;
  test.each([
    ["a new complaint asked for", ["Dolo le lo", "Do din baad aana", "Haan aap, kya dikkat hai?", "Khujli"], "s3"], ["called in", ["Dolo le lo", "Do din baad aana", "Agle ko bulao", "Khujli hai"], "s3"],
    ["a greeting with a name", ["Dolo le lo", "Theek hai, dhanyavaad", "Namaste doctor", "Main Kavita hoon"], "s3"], ["a greeting with a problem", ["Dolo le lo", "See you after a week", "Good evening doctor", "I have a bad headache"], "s3"],
    ["Hindi letters", ["Dolo ले लो", "दो दिन बाद आइए", "बैठिए, क्या हुआ?"], "s3"], ["Tamil", ["Dolo podunga", "Rendu naal kazhichu vaanga", "Vanakkam", "Enna aachu?"], "s3"],
  ])("%s", (_, texts, want) => expect(at(...texts)).toBe(want));
  test.each([
    ["any other trouble", ["Dolo le lo", "Do din baad aana", "Aur koi takleef hai?", "Khujli hoti hai"]], ["one more thing", ["Dolo le lo", "Do din baad aana", "Ek baat aur doctor", "Haan bataiye", "Neend nahi aati"]],
    ["a goodbye", ["Dolo le lo", "Do din baad aana", "Thank you doctor, namaste", "Namaste"]], ["a phone call", ["Dolo le lo", "Do din baad aana", "Hello? Haan baad mein karta hoon"]], ["the first greeting", ["Namaste, aaiye baithiye", "Kya hua?", "Bukhar", "Do din baad aana"]],
    ["thanks before anything was decided", ["Thank you for seeing me", "What brings you in today?", "Headache"]], ["wait outside", ["Dolo le lo", "Do din baad aana", "Bahar baithiye, sister injection degi"]],
  ])("not from %s", (_, texts) => expect(at(...texts)).toBeNull());
  test("two visits that open with the same words are split at the second", () => {
    const text = "Good morning, please have a seat. My knee hurts. Take Dolo. See me after a week. Good morning, please have a seat. My ear hurts.";
    const p = toProposal({ meds: [med("start", ["1|Take Dolo"], "Dolo")], repeat: null, ...NOTHING }, toLines([{ ...visit(text)[0] }])).proposal;
    expect(p.newPatientAt?.quote).toBe("Good morning, please have a seat. My ear hurts.");
  });
  test("a model that ends the visit at a goodbye is not believed", () => {
    const p = read(["Dolo le lo", "Hafte baad aana", "Namaste, say hello at home"], [med("start", ["1|Dolo le lo"], "Dolo")], { lastLine: 2 });
    expect(p.newPatientAt).toBeNull();
  });
  test("nothing closes, nothing splits", () => expect(nextVisit(["Kya hua?", "Bukhar", "Baithiye"], () => false, () => true)).toBeNull());
});
