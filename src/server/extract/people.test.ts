import { describe, expect, test } from "vitest";
import type { Segment } from "@/domain/types";
import { toLines } from "./locate";
import { bothIll, peopleIn } from "./people";
import { toProposal, type Facts, type Orders } from "./wire";

type Med = Orders["meds"][number];
const med = (act: Med["act"], q: string[], name: string, rest: Partial<Med> = {}, by: Med["by"] = "doctor"): Med => ({ act, by, q, name, ...rest });
const NOTHING: Facts = { lastLine: 99, patient: null, complaints: [], history: [], allergies: [], findings: [], diagnosis: [], tests: [], advice: [], review: null };
const read = (texts: string[], meds: Med[], more: Partial<Orders & Facts> = {}) => {
  const segments = texts.map((text, i): Segment => ({ id: `s${i + 1}`, source: "text", startMs: 0, endMs: 0, heard: [], text }));
  return toProposal({ meds, repeat: null, ...NOTHING, ...more }, toLines(segments)).proposal;
};
const whoseIs = (r: ReturnType<typeof read>) => r.medicines.map((m) => [m.name, m.about ?? "patient"]);
const person = (q: string, name: string, age: string | null = null): Partial<Facts> => ({ patient: { q: [q], name, sex: null, age, weight: null } });

test("people are known by an age, a weight, a title, a relation or 'I am'", () => {
  const none = () => false;
  const names = (...said: string[]) => peopleIn(said, none).map((p) => [p.name, p.age, p.kg]);
  expect(names("I am Naveen, 38, and my wife is Asha, 34.")).toEqual([["Naveen", 38, null], ["Asha", 34, null]]);
  expect(names("For Kabir, 15 kg, Maxtra.", "For Anya, 24 kg, Zyrtec.")).toEqual([["Kabir", null, 15], ["Anya", null, 24]]);
  expect(peopleIn(["Mr Khanna, 64, needs this.", "And for Mrs Khanna, 59, that."], none).map((p) => [p.sex, p.age])).toEqual([["M", 64], ["F", 59]]);
  expect(names("But her brother Arjun has started, he is 5.")).toEqual([["Arjun", 5, null]]);
  expect(names("How is Meera's cough?", "Meera is fine doctor.")).toEqual([["Meera", null, null]]);
  // Capitals alone make nobody a person.
  expect(peopleIn(["Telma, 40 daily.", "For Fever, take rest.", "Give Steam.", "On Monday 10 am.", "Take Two tablets."], (w) => w === "Telma")).toEqual([]);
  expect([bothIll(["Both of us have cold"]), bothIll(["Dono ko bukhar hai"]), bothIll(["Both knees pain"]), bothIll(["Dono ghutno mein dard"])]).toEqual([true, true, false, false]);
});

describe("two people in one conversation", () => {
  test("the second person's orders start where they are named, and the first keeps their own name and age", () => {
    const r = read(["We are both down with cold. I am Naveen, 38, and my wife is Asha, 34.", "Naveen, you take Cetzine 10 at night. Asha, you take Azithral 500 once daily."], [med("start", ["2|Cetzine 10 at night"], "Cetzine", { timing: "at night" }), med("start", ["2|Azithral 500 once daily"], "Azithral", { timing: "once daily" })], person("1|my wife is Asha, 34", "Asha", "34"));
    expect(r.newPatientAt?.quote).toMatch(/^Asha, you take/);
    expect(r.patient).toMatchObject({ name: "Naveen", ageYears: 38 });
  });
  test("two orders in one sentence are cut where the second is named", () => {
    const r = read(["Naveen, 38, and Asha, 34.", "Naveen should take Cetzine daily and Asha should take Azithral daily."], [med("start", ["2|Cetzine daily"], "Cetzine", { timing: "daily" }), med("start", ["2|Azithral daily"], "Azithral", { timing: "daily" })]);
    expect(r.newPatientAt?.quote).toMatch(/^Asha should take/);
    expect(r.medicines.map((m) => m.name)).toContain("Cetzine");
  });
  test("a brother's syrup in the middle of his sister's visit goes to the tray", () => {
    const r = read(["How is Meera's cough now?", "Meera is fine. But her brother Arjun has started, he is 5.", "Give Arjun Ambrodil 5 ml twice a day. Meera can stop her Montair."], [med("start", ["3|Give Arjun Ambrodil 5 ml twice a day"], "Ambrodil", { amount: "5 ml", timing: "twice a day" }), med("stop", ["3|Meera can stop her Montair"], "Montair")], person("2|Meera is fine", "Meera"));
    expect(whoseIs(r)).toEqual([["Ambrodil", "other"], ["Montair", "patient"]]);
    expect(r.newPatientAt).toBeNull();
  });
  test("a parent spoken to by name is not the patient", () => {
    const r = read(["I am Lata, his mother. Vivaan is 3.", "Lata, you give Vivaan Maxtra 2.5 ml twice a day."], [med("start", ["2|Maxtra 2.5 ml twice a day"], "Maxtra", { amount: "2.5 ml", timing: "twice a day" })], person("1|Vivaan is 3", "Vivaan", "3"));
    expect([whoseIs(r), r.newPatientAt]).toEqual([[["Maxtra", "patient"]], null]);
  });
  test("an order after somebody's name goes with it until another is named", () => {
    const r = read(["Kabir is 4 and Anya is 8.", "For Kabir, Maxtra 2.5 ml daily. Calpol 5 ml daily. For Anya, Zyrtec 5 ml daily. Pan 20 daily."], ["Maxtra", "Calpol", "Zyrtec", "Pan"].map((n) => med("start", [`2|${n}`], n, { timing: "daily" })));
    expect(r.newPatientAt?.quote).toMatch(/^For Anya/);
  });
  test("a name nobody introduced is asked about, and a short form of the patient's is theirs", () => {
    const give = (who: string) => whoseIs(read(["Mr Sharma has cough", `Give ${who} Ascoril 10 ml daily`], [med("start", ["2|Ascoril 10 ml daily"], "Ascoril", { timing: "daily" })], person("1|Mr Sharma", "Mr Sharma")))[0][1];
    expect([give("Rakesh"), give("Sharma")]).toEqual(["unclear", "patient"]);
    expect(whoseIs(read(["Devansh has cough", "Give Devansh Ascoril daily"], [med("start", ["2|Ascoril daily"], "Ascoril", { timing: "daily" })], person("1|Devansh", "Devansh")))).toEqual([["Ascoril", "patient"]]);
  });
  test("two are ill and nobody is named, so the page asks whose it is", () => {
    expect(whoseIs(read(["Both my girls have cough.", "Ascoril 5 ml daily."], [med("start", ["2|Ascoril 5 ml daily"], "Ascoril", { timing: "daily" })]))).toEqual([["Ascoril", "unclear"]]);
  });
});

describe("the doctor answers an old dose with a new one", () => {
  const visit = ["How much insulin?", "Huminsulin 26 in the morning and 18 at night.", "Make it 26 morning and 12 night. Eat soon after."];
  test.each([
    ["the model's own reading", { act: "change" as const, amount: "26 morning and 12 night", was: "26 in the morning and 18 at night" }],
    ["the old times", { act: "change" as const, timing: "in the morning and at night", amount: "26" }],
    ["no change at all", { act: "continue" as const, timing: "26 in the morning and 18 at night" }],
  ])("from %s, the later dose is the order", (_, rest) => {
    const r = read(visit, [med("change", ["2|Huminsulin 26 in the morning and 18 at night", "3|Make it 26 morning and 12 night"], "Huminsulin", rest)]).medicines[0];
    expect(r).toMatchObject({ action: "change", timing: "26 morning and 12 night", amount: null, previously: "26 in the morning and 18 at night" });
    expect(r.quotes.map((q) => q.quote).join(" | ")).not.toContain("18 at night");
  });
  test("'don't skip dinner' is no part of the timing", () => {
    const r = read(["How much are you taking?", "Mixtard 20 in the morning and 14 at night.", "Make it 20 morning and 10 night. Don't skip dinner."], [med("change", ["2|Mixtard 20 in the morning and 14 at night", "3|Make it 20 morning and 10 night"], "Mixtard", { amount: "20 morning and 10 night", was: "20 in the morning and 14 at night", note: ["Don't skip dinner"] })]).medicines[0];
    expect(r.timing).toBe("20 morning and 10 night");
  });
  test("one number changes and the time still holds", () => {
    const r = read(["What are you taking for sugar?", "Lantus 18 at night.", "From tonight take 14."], [med("change", ["2|Lantus 18 at night", "3|From tonight take 14"], "Lantus", { amount: "14", timing: "at night", was: "18" })]).medicines[0];
    expect(r).toMatchObject({ amount: "14", timing: "at night", previously: "18" });
    expect(r.quotes.map((q) => q.quote)).toEqual(["Lantus", "at night", "From tonight take 14"]);
  });
  test("the name may stand only in the question", () => {
    expect(read(["How many Eptoin do you take?", "One in the morning and two at night.", "From today two in the morning and two at night."], [med("change", ["1|Eptoin", "2|One in the morning and two at night", "3|two in the morning and two at night"], "Eptoin", { timing: "One in the morning and two at night" })]).medicines[0]).toMatchObject({ timing: "two in the morning and two at night", previously: "One in the morning and two at night" });
  });
  test("the doctor's own two sentences are not an answer", () => {
    expect(read(["Huminsulin 26 in the morning and 18 at night.", "Now take it half an hour before food."], [med("start", ["1|Huminsulin 26 in the morning and 18 at night", "2|half an hour before food"], "Huminsulin", { timing: "26 in the morning and 18 at night" })]).medicines[0]).toMatchObject({ action: "start", timing: "26 in the morning and 18 at night" });
  });
});

test("no earlier dose is made out of a spoken number, a percent or a count", () => {
  const before = (text: string, name: string, rest: Partial<Med>) => read([text], [med("continue", [`1|${text}`], name, rest)]).medicines[0].previously;
  expect(before("continue glycomet five hundred twice daily", "glycomet", { strength: "five hundred", timing: "twice daily" })).toBeNull();
  expect(before("sarla seventy years clopilet seventy five daily", "clopilet", { strength: "seventy five", timing: "daily" })).toBeNull();
  expect(before("Iotim 0.5% one drop twice a day", "Iotim", { strength: "0.5%", amount: "one drop", timing: "twice a day" })).toBeNull();
  expect(before("Iotim one drop twice a day, 0.5%", "Iotim", { strength: "0.5%", amount: "one drop", timing: "twice a day" })).toBeNull();
  // The real thing still counts.
  expect(read(["Telma forty leti hoon", "Telma eighty kar do"], [med("continue", ["1|Telma forty", "2|Telma eighty"], "Telma", { strength: "eighty" })]).medicines[0]).toMatchObject({ action: "change", previously: "forty" });
});

describe("words that need the whole of themselves", () => {
  test("'not together' never becomes 'do not take iron'", () => {
    const text = "Livogen daily, Shelcal daily. Do not take them together.";
    const meds = [med("start", ["1|Livogen daily"], "Livogen", { timing: "daily" }), med("start", ["1|Shelcal daily"], "Shelcal", { timing: "daily", note: ["Do not take them together"] })];
    const advice = (t: string) => read([text], meds, { advice: [{ q: ["1|Do not take them together"], t }] }).advice.map((f) => f.text);
    expect(advice("Do not take Livogen and Shelcal together")).toEqual(["Do not take Livogen and Shelcal together"]);
    expect(advice("Do not take Livogen")).toEqual(["Do not take them together"]);
    expect(read([text], meds).advice.map((f) => f.text)).toEqual(["Do not take them together"]);
  });
  test("'5 days before that' brings the operation with it", () => {
    const r = read(["Your cataract operation is on Thursday. Stop Ecosprin 3 days before that and start again the day after."], [med("stop", ["1|Stop Ecosprin 3 days before that and start again the day after"], "Ecosprin", { note: ["3 days before that", "start again the day after"] })]);
    expect(r.medicines[0].instructions).toEqual(["Your cataract operation is on Thursday", "3 days before that", "start again the day after"]);
  });
  test.each([
    ["Bandy 400 single dose at night", { amount: "single dose", timing: "at night" }, "single dose at night", undefined],
    ["Bandy 400 one tablet at bedtime single dose", { amount: "one tablet", timing: "at bedtime", duration: "single dose" }, "at bedtime single dose", undefined],
    ["Forcan 150 ek goli raat ko, sirf ek baar", { amount: "ek goli", timing: "raat ko" }, "sirf ek baar", ["raat ko"]],
  ])("%s is once", (text, rest, timing, instructions) => {
    expect(read([text], [med("start", [`1|${text}`], text.split(" ")[0], { strength: text.split(" ")[1], ...rest })]).medicines[0]).toMatchObject({ timing, duration: null, ...(instructions ? { instructions } : {}) });
  });
  test("'only once' about a course of two weeks is once a day", () => {
    expect(read(["Pan 20 in the morning, only once, two weeks"], [med("start", ["1|Pan 20 in the morning, only once, two weeks"], "Pan", { strength: "20", timing: "in the morning", duration: "two weeks" })]).medicines[0].timing).toBe("in the morning");
  });
});

describe("dates and small facts", () => {
  const review = (text: string, q: string, t: string) => read([text], [], { review: { q: `1|${q}`, t } });
  test("a test date is no return date", () => {
    const r = review("Repeat HbA1c after three months.", "Repeat HbA1c after three months", "3 months");
    expect([r.review, r.tests.length]).toEqual([null, 1]);
    expect(read(["follow up of thyroid name jyoti age thirty nine increase thyronorm for two months repeat tsh after two months"], []).review).toBeNull();
    expect(review("Come after two months with the TSH report.", "Come after two months with the TSH report", "2 months").review?.text).toBe("2 months, with the TSH report");
  });
  test("an 'if' far away in a dictated line is not the return visit's", () => {
    expect(review("concor daily do not stop it if you feel tired and walk every day also echo review after six months", "echo review after six months", "6 months").review?.text).toBe("6 months");
    expect(review("Come back in 3 days if the fever stays.", "Come back in 3 days", "3 days").review?.text).toContain("if the fever stays");
  });
  test("what was tried, what a test showed and how bad it is are kept", () => {
    const r = read(["I took Digene last night.", "Burn on the hand, second degree. His dengue test is negative."], [med("mention", ["1|I took Digene last night"], "Digene", {}, "patient")], { complaints: [{ q: ["2|Burn on the hand"], t: "Burn on hand", absent: false, by: "doctor" }] });
    expect(r.history.map((f) => f.text)).toEqual(["I took Digene last night"]);
    expect(r.complaints[0].text).toBe("Burn on hand, second degree");
    expect(r.findings.map((f) => f.text).join()).toMatch(/dengue test is negative/i);
  });
});
