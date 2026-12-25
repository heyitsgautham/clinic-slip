import { describe, expect, test } from "vitest";
import type { Segment } from "@/domain/types";
import { exceptionIn, isLength, twoStrengths } from "./dose";
import { toLines } from "./locate";
import { isTodays } from "./person";
import { toProposal, type Facts, type Orders } from "./wire";

type Med = Orders["meds"][number];
const med = (act: Med["act"], q: string[], name: string, rest: Partial<Med> = {}, by: Med["by"] = "doctor"): Med => ({ act, by, q, name, ...rest });
const NOTHING: Facts = { lastLine: 99, patient: null, complaints: [], history: [], allergies: [], findings: [], diagnosis: [], tests: [], advice: [], review: null };
const read = (texts: string[], meds: Med[], more: Partial<Orders & Facts> = {}) => {
  const segments = texts.map((text, i): Segment => ({ id: `s${i + 1}`, source: "text", startMs: 0, endMs: 0, heard: [], text }));
  return toProposal({ meds, repeat: null, ...NOTHING, ...more }, toLines(segments)).proposal;
};
const cut = (text: string, r: { start: number; end: number } | null) => r && text.slice(r.start, r.end);

test.each([
  ["18 units at bedtime, but if the bedtime sugar is below 110 take only 12.", "if the bedtime sugar is below 110 take only 12"],
  ["0.25 one daily, leave it on any day your pulse is under 55.", "leave it on any day your pulse is under 55"],
  ["XL 5 at night, if you feel dizzy on standing take half only.", "if you feel dizzy on standing take half only"],
  ["two at night, one in the morning if nausea is still there.", "one in the morning if nausea is still there"],
  ["10 roz subah, agar pairon mein sujan ho to 5 kar dena", "agar pairon mein sujan ho to 5 kar dena"],
  ["18 units at bedtime, if low take only 12, one month.", "if low take only 12"],
])("the exception in %s", (text, words) => expect(cut(text, exceptionIn(text))).toBe(words));
test.each(["650 TDS if fever", "650, if fever take one", "10 at night, only if you can't sleep", "500 one tablet only if there is fever, not more than three in a day", "40 daily, unless BP is low", "4 jab ulti aaye tab lena, din mein teen se zyada nahi"])("%s has no exception", (text) => expect(exceptionIn(text)).toBeNull());

test.each([
  [" 50 morning, 100 night. Two months", "100 night"],
  [" 75 after lunch and 150 at bedtime for three weeks", "150 at bedtime"],
  [" 300 subah aur 500 raat ko", "500 raat ko"],
  [" subah 300 aur raat ko 500", "raat ko 500"],
])("the second strength in %s", (text, words) => expect(cut(text, twoStrengths(text)?.second ?? null)).toBe(words));
test.each([" 100 morning, 2 at night", " 20 units morning 10 units night", " 40 morning", " 40 morning and night"])("%s has one strength", (text) => expect(twoStrengths(text)).toBeNull());

describe("on the line", () => {
  test("an exception never becomes the condition, whatever the model did with its words", () => {
    const text = "Prazopress XL 5 at night, if you feel dizzy on standing take half only.";
    const words = "if you feel dizzy on standing take half only";
    for (const rest of [{ amount: "half", condition: "if you feel dizzy on standing", note: ["take half only"] }, { condition: words }, { note: [words] }, {}]) {
      const r = read([text], [med("start", [`1|${text}`], "Prazopress XL", { strength: "5", timing: "at night", ...rest })], { advice: [{ q: [`1|${words}`], t: "Take half if dizzy" }] });
      expect(r.medicines[0]).toMatchObject({ strength: "5", timing: "at night", amount: null, condition: null, instructions: [words] });
      expect(r.advice).toEqual([]);
    }
  });
  test("one that comes a sentence later is kept too, and two of them", () => {
    const r = read(["Lantus 16 units at night. Check sugar daily. If it is above 150 go up by 2 units. If it is below 80 take 4 units less."], [med("start", ["1|Lantus 16 units at night"], "Lantus", { amount: "16 units", timing: "at night" })]);
    expect(r.medicines[0].instructions).toEqual(["If it is above 150 go up by 2 units", "If it is below 80 take 4 units less"]);
  });
  test("a second strength is on the line, not lost", () => {
    const text = "Lamitor 50 morning, 100 night. Two months.";
    for (const rest of [{ timing: "morning, night" }, { timing: "morning, 100 night" }, { timing: "morning", steps: [{ q: "1|100 night", amount: "100", timing: "night" }] }])
      expect(read([text], [med("start", ["1|Lamitor 50 morning, 100 night"], "Lamitor", { strength: "50", ...rest })]).medicines[0]).toMatchObject({ strength: "50", timing: "morning", duration: "Two months", instructions: ["100 night"] });
  });
  test("a length no field can read keeps the whole later part as said", () => {
    const text = "Inj Vitcofol alternate days five, then weekly four, then once a month.";
    const r = read([text], [med("start", [`1|${text}`], "Vitcofol", { timing: "alternate days", steps: [{ q: "1|weekly four", timing: "weekly", duration: "four" }, { q: "1|once a month", timing: "once a month" }] })]).medicines[0];
    expect(r.steps).toBeUndefined();
    expect(r.instructions?.join(" ")).toContain("weekly four, then once a month");
  });
  test("a quote that runs into the next medicine is cut back", () => {
    const text = "ORS, Zinconia 5 ml OD 14 days.";
    const r = read([text], [med("start", [`1|${text}`], "ORS"), med("start", ["1|Zinconia 5 ml OD 14 days"], "Zinconia", { amount: "5 ml", timing: "OD", duration: "14 days" })]);
    expect(r.medicines.map((m) => m.quotes.map((q) => q.quote))).toEqual([["ORS"], ["Zinconia 5 ml OD 14 days"]]);
  });
  test("advice with an 'if' is never cut in half", () => {
    const text = "Lantus 16 units at night. Call me if sugar is above 300, increase Lantus slowly.";
    expect(read([text], [med("start", ["1|Lantus 16 units at night"], "Lantus", { amount: "16 units", timing: "at night" })], { advice: [{ q: ["1|Call me if sugar is above 300"], t: "Call if sugar is above 300, increase Lantus slowly" }] }).advice[0].text).toContain("increase Lantus");
  });
});

describe("an order, or an old medicine", () => {
  const act = (texts: string[], q: string, name: string, rest: Partial<Med>, by: Med["by"] = "unclear") => read(texts, [med("taking", [q], name, rest, by)]).medicines[0].action;
  test("a dose or a frequency written down is an order", () => {
    expect(act(["Olmin 20 daily. Less salt."], "1|Olmin 20 daily", "Olmin", { strength: "20", timing: "daily" })).toBe("start");
    expect(act(["Takes no medicines. Olmin 20 daily."], "1|Olmin 20 daily", "Olmin", { strength: "20", timing: "daily" })).toBe("start");
    expect(act(["Any medicines?", "No.", "Olmin 20 daily"], "3|Olmin 20 daily", "Olmin", { strength: "20", timing: "daily" })).toBe("start");
  });
  test.each([
    ["On Olmin 20 daily for five years."],
    ["Takes Olmin 20 daily."],
    ["k/c/o HTN on Olmin 20 daily."],
    ["Current medicines: Olmin 20 daily."],
    ["Known diabetic on Olmin 20 daily"],
  ])("%s is already taken", (text) => expect(act([text], "1|Olmin 20 daily", "Olmin", { strength: "20", timing: "daily" })).toBe("taking"));
  test("an answer to what they take is already taken", () => {
    expect(act(["Kaunsi dawai chal rahi hai?", "Olmin 20 roz"], "2|Olmin 20 roz", "Olmin", { strength: "20", timing: "roz" }, "patient")).toBe("taking");
    expect(act(["Patient: Olmin 20 roz"], "1|Olmin 20 roz", "Olmin", { strength: "20", timing: "roz" }, "patient")).toBe("taking");
  });
  test("'achha' after the answer is not an order to go on, and 'chalne do' is", () => {
    const go = (last: string, q: string[]) => read(["Kaunsi dawai chal rahi hai?", "Olmin 20 roz subah", last], [med("continue", q, "Olmin", { strength: "20", timing: "roz subah" })]).medicines[0].action;
    expect([go("Achha.", ["2|Olmin 20 roz subah"]), go("Achha.", ["2|Olmin 20 roz subah", "3|Achha"]), go("Theek hai, chalne do.", ["2|Olmin 20 roz subah", "3|chalne do"])]).toEqual(["taking", "taking", "continue"]);
  });
  test("a name with no dose is not made an order", () => expect(act(["BP. Olmin."], "1|Olmin", "Olmin", {})).toBe("taking"));
  test("'Two months.' is for the whole list, and 'three days.' only for the last", () => {
    const list = (length: string) => read([`Olmin 20 daily. Cilacar 10 daily. ${length}. Less salt.`], [med("start", ["1|Olmin 20 daily"], "Olmin", { strength: "20", timing: "daily" }), med("start", ["1|Cilacar 10 daily"], "Cilacar", { strength: "10", timing: "daily" })]).medicines.map((m) => m.duration);
    expect(list("Two months")).toEqual(["Two months", "Two months"]);
    expect(list("Three days")).toEqual([null, "Three days"]);
    expect([isLength("एक महीने तक।"), isLength("Review after one month")]).toEqual([true, false]);
  });
});

test.each([
  ["Baby Anika, birth weight 3.1 kg, now 5 months", "3.1", false],
  ["has lost 6 kg in two months, 68 kg earlier", "68", false],
  ["Do not lift more than 8 kg", "8", false],
  ["if your weight goes up two kilos in two days", "two kilos", false],
  ["Weight 64 kg today, was 70 kg in June", "64", true],
  ["Weight 64 kg today, was 70 kg in June", "70", false],
  ["81 kilos, doctor", "81", true],
])("in '%s', %s is today's weight: %s", (text, at, today) => expect(isTodays(text, text.indexOf(at))).toBe(today));

describe("two people dictated one after the other", () => {
  const two = (text: string, a: [string, string], b: [string, string], by: Med["act"] = "start") => read([text], [med(by, [`1|${a[1]}`], a[0], { timing: "daily" }), med(by, [`1|${b[1]}`], b[0], { timing: "daily" })]);
  test.each([
    ["Pan 40 daily. Next patient, Meena Joshi, 33 F. Naxdom daily.", ["Pan", "Pan 40 daily"], ["Naxdom", "Naxdom daily"], "Next patient"],
    ["For him, Sunil 49, Stamlo daily. For her, Latha 45, Eltroxin daily.", ["Stamlo", "Stamlo daily"], ["Eltroxin", "Eltroxin daily"], "For her, Latha"],
    ["Father Olmin 20 daily. Daughter Zyrtec daily.", ["Olmin", "Olmin 20 daily"], ["Zyrtec", "Zyrtec daily"], "Daughter Zyrtec"],
  ] as [string, [string, string], [string, string], string][])("%s", (text, a, b, at) => {
    for (const act of ["start", "other"] as const) {
      if (act === "other" && at === "Next patient") continue;
      const r = two(text, a, b, act);
      expect(r.newPatientAt?.quote.startsWith(at)).toBe(true);
      expect(r.medicines[0]).toMatchObject({ action: "start" });
      expect(r.medicines[0].about).toBeUndefined();
    }
  });
  test("the first one's name, age and sex are read", () => expect(two("For him, Sunil 49, Stamlo daily. For her, Latha 45, Eltroxin daily.", ["Stamlo", "Stamlo daily"], ["Eltroxin", "Eltroxin daily"]).patient).toMatchObject({ name: "Sunil", ageYears: 49, sex: "M" }));
  test("a word to the desk about the next patient is not a new visit", () => expect(two("Pan 40 daily. Next patient ko bolo ruke. Naxdom daily.", ["Pan", "Pan 40 daily"], ["Naxdom", "Naxdom daily"]).newPatientAt).toBeNull());
});

test("what somebody must do is on the page even with no line to stand on", () => {
  const r = read(["Iotim twice a day. Travatan at night. Keep a gap of fifteen minutes between the two. The teacher should keep a spare Levolin. Weight kam karna hai, roz chalna hai."], [
    med("start", ["1|Iotim twice a day"], "Iotim", { timing: "twice a day", note: ["Keep a gap of fifteen minutes between the two"] }),
    med("start", ["1|Travatan at night"], "Travatan", { timing: "at night", note: ["Keep a gap of fifteen minutes between the two"] }),
    med("mention", ["1|a spare Levolin"], "Levolin"),
  ], { complaints: [{ q: ["1|Weight kam karna hai"], t: "Wants to lose weight", absent: false, by: "patient" }] });
  expect(r.advice.map((f) => f.text)).toEqual(["Keep a gap of fifteen minutes between the two", "The teacher should keep a spare Levolin", "Weight kam karna hai"]);
  expect(r.medicines.map((m) => m.instructions)).toEqual([undefined, undefined]);
  expect(r.complaints).toEqual([]);
});
