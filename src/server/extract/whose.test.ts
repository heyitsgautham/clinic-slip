import { describe, expect, test } from "vitest";
import type { Segment } from "@/domain/types";
import { toLines } from "./locate";
import { recipients } from "./whose";
import { toProposal, type Facts, type Orders } from "./wire";

type Med = Orders["meds"][number];
const start = (q: string[], name: string, rest: Partial<Med> = {}): Med => ({ act: "start", by: "doctor", q, name, ...rest });
const NOTHING: Facts = { lastLine: 99, patient: null, complaints: [], history: [], allergies: [], findings: [], diagnosis: [], tests: [], advice: [], review: null };
const read = (texts: string[], meds: Med[], more: Partial<Orders & Facts> = {}) => {
  const segments = texts.map((text, i): Segment => ({ id: `s${i + 1}`, source: "mic", startMs: 0, endMs: 0, heard: [], text }));
  return toProposal({ meds, repeat: null, ...NOTHING, ...more }, toLines(segments)).proposal;
};
const whoseIs = (r: ReturnType<typeof read>) => r.medicines.map((m) => [m.name, m.about ?? "patient"]);
const son = (q: string): Partial<Facts> => ({ patient: { q: [q], name: null, sex: null, age: "3 saal", weight: null } });
const ill = (q: string, by: "patient" | "relative" = "patient"): Partial<Facts> => ({ complaints: [{ q: [q], t: "Fever", absent: false, by }] });

test.each([
  ["mummy aap khud ke liye Shelcal lo", "listener"],
  ["and for yourself, Shelcal 500", "listener"],
  ["aap bhi ye le lo", "listener"],
  ["mummy aap Shelcal 500 raat ko lo", "listener"],
  ["ungalukku Livogen raathiri onnu", "listener"],
  ["neengalum idhai saapidunga", "listener"],
  ["நீங்களும் சாப்பிடுங்க", "listener"],
  ["give the father too", "kin"],
  ["husband ko bhi de dena", "kin"],
  ["your husband should also take it", "kin"],
  ["husbandkkum kudunga", "kin"],
  ["கணவருக்கும் குடுங்க", "kin"],
  ["both of you take it", "both"],
  ["aap dono lagana", "both"],
  ["ரெண்டு பேரும் சாப்பிடுங்க", "both"],
])("%s names somebody", (text, kind) => {
  expect(recipients(text).map((f) => f.kind)).toEqual([kind]);
});
test.each(["mummy, aap ise raat ko dena", "papa, you give him 5 ml", "aap bhi de dena", "papa ko bolna", "good for the baby", "not for children", "bachche ko mat dena", "aap dono dawai lena", "ungalukku oru syrup ezhudharen", "sister, injection do", "ek patti roz"])("%s orders nothing for anybody", (text) => {
  expect(recipients(text).filter((f) => f.kind !== "them")).toEqual([]);
});

describe("an order for somebody else", () => {
  test("the mother's tablet stays off her son's slip, and the tray says who it is for", () => {
    const text = "Bete ko Crocin syrup 5 ml, aur mummy aap khud ke liye Shelcal 500 raat ko lo ek mahina. Beta 3 saal ka hai.";
    const r = read([text], [start(["1|Bete ko Crocin syrup 5 ml"], "Crocin", { amount: "5 ml" }), start(["1|Shelcal 500 raat ko lo ek mahina"], "Shelcal", { strength: "500", timing: "raat ko" })], son("1|Beta 3 saal ka hai"));
    expect(whoseIs(r)).toEqual([["Crocin", "patient"], ["Shelcal", "other"]]);
    expect(r.medicines[1].quotes[0].quote).toBe("mummy aap khud ke liye Shelcal 500 raat ko lo ek mahina");
    expect(r.medicines[0].instructions).toBeUndefined();
  });
  test("a parent told how to give it is still told about the child's", () => {
    const text = "Beta 3 saal ka hai. Mummy, aap ise Ascoril 2.5 ml raat ko dena.";
    expect(whoseIs(read([text], [start(["1|Ascoril 2.5 ml raat ko dena"], "Ascoril", { amount: "2.5 ml", timing: "raat ko" })], son("1|Beta 3 saal ka hai")))).toEqual([["Ascoril", "patient"]]);
  });
  test("when Mummy is the patient, hers is the one that stays", () => {
    const r = read(["Mummy ko bukhar hai", "Mummy ke liye Dolo 650 teen baar", "Aap khud ke liye Shelcal roz ek"], [start(["2|Mummy ke liye Dolo 650 teen baar"], "Dolo", { strength: "650", timing: "teen baar" }), start(["3|Shelcal roz ek"], "Shelcal", { timing: "roz" })], ill("1|Mummy ko bukhar hai", "relative"));
    expect(whoseIs(r)).toEqual([["Dolo", "patient"], ["Shelcal", "other"]]);
  });
  test("Amma, brought by her daughter, keeps hers in Tamil too", () => {
    const r = read(["Amma ku 70 vayasu, mootu vali", "Ammavukku Zerodol P kaalaila raathiri", "Neengalum oru Shelcal podunga daily"], [start(["2|Zerodol P kaalaila raathiri"], "Zerodol P", { timing: "kaalaila raathiri" }), start(["3|oru Shelcal podunga daily"], "Shelcal", { timing: "daily" })], { patient: { q: ["1|Amma ku 70 vayasu"], name: null, sex: null, age: "70 vayasu", weight: null } });
    expect(whoseIs(r)).toEqual([["Zerodol P", "patient"], ["Shelcal", "other"]]);
  });
  test("the quote may leave Mummy out, and the sentence still says so", () => {
    const r = read(["Mummy ko BP ki dawai likhni hai doctor, 58 saal ki hain", "Mummy ke liye Olmin 20 subah ek"], [start(["2|Olmin 20 subah ek"], "Olmin", { strength: "20", timing: "subah" })], { patient: { q: ["1|58 saal ki hain"], name: null, sex: null, age: "58 saal", weight: null } });
    expect(whoseIs(r)).toEqual([["Olmin", "patient"]]);
  });
  test("'for yourself' said to the patient is the patient's", () => {
    expect(whoseIs(read(["Mujhe bukhar hai", "Aap khud ke liye Dolo 650 lo"], [start(["2|Dolo 650 lo"], "Dolo", { strength: "650" })], ill("1|Mujhe bukhar hai")))).toEqual([["Dolo", "patient"]]);
  });
  test("the only order of a visit is never taken off without asking", () => {
    expect(whoseIs(read(["Mujhe bukhar hai", "Papa ke liye Telma 40 roz"], [start(["2|Telma 40 roz"], "Telma", { strength: "40", timing: "roz" })], ill("1|Mujhe bukhar hai")))).toEqual([["Telma", "unclear"]]);
    expect(whoseIs(read(["Mummy ke liye Mox 500 teen baar"], [start(["1|Mox 500 teen baar"], "Mox", { strength: "500", timing: "teen baar" })]))).toEqual([["Mox", "patient"]]);
  });
  test("'for the child, ... for the mother' goes with the medicine before it", () => {
    const text = "Syrup Zincovit 5 ml daily for the child, Tab Shelcal 500 at night for the mother. The child is 5 years.";
    const r = read([text], [start(["1|Syrup Zincovit 5 ml daily"], "Zincovit", { timing: "daily" }), start(["1|Tab Shelcal 500 at night"], "Shelcal", { strength: "500", timing: "at night" })], { patient: { q: ["1|The child is 5 years"], name: null, sex: null, age: "5 years", weight: null } });
    expect(whoseIs(r)).toEqual([["Zincovit", "patient"], ["Shelcal", "other"]]);
  });
  test("a second medicine in the same breath may be the mother's too", () => {
    const text = "Mummy ko Shelcal 500 raat ko aur Becosules subah. Beta 3 saal ka hai. Bete ko Crocin 5 ml.";
    const r = read([text], [start(["1|Shelcal 500 raat ko"], "Shelcal", { timing: "raat ko" }), start(["1|Becosules subah"], "Becosules", { timing: "subah" }), start(["1|Crocin 5 ml"], "Crocin", { amount: "5 ml" })], son("1|Beta 3 saal ka hai"));
    expect(whoseIs(r)).toEqual([["Shelcal", "other"], ["Becosules", "unclear"], ["Crocin", "patient"]]);
  });
});

describe("one medicine for two people", () => {
  test("stays on the slip, with the words", () => {
    const text = "Candiforce 200 once daily for seven days, both of you take it.";
    const r = read([text], [start(["1|Candiforce 200 once daily for seven days"], "Candiforce", { strength: "200", timing: "once daily", duration: "seven days" })]);
    expect(whoseIs(r)).toEqual([["Candiforce", "patient"]]);
    expect(r.medicines[0].instructions).toEqual(["both of you take it"]);
  });
  test.each([[["Forcan 150 ek goli", "Husband ko bhi de dena"]], [["Forcan 150 ek goli, Husband ko bhi de dena"]]])("%s is written once, beside its medicine's name", (texts) => {
    const last = `${texts.length}|Husband ko bhi de dena`;
    for (const extra of [[], [start([last], "Forcan")], [{ ...start([last], "Forcan"), act: "other" as const }]]) {
      const r = read(texts, [start(["1|Forcan 150 ek goli"], "Forcan", { strength: "150", amount: "ek goli" }), ...extra], ill("1|Forcan 150 ek goli"));
      expect(whoseIs(r)).toEqual([["Forcan", "patient"]]);
      expect(r.advice.map((f) => f.text)).toEqual(["Forcan: Husband ko bhi de dena"]);
    }
  });
});

test("'Give the father too' is written once as well", () => {
  const r = read(["Tab Bandy 400 one tablet tonight.", "Give the father too."], [start(["1|Tab Bandy 400 one tablet tonight"], "Bandy", { strength: "400" }), { ...start(["2|Give the father too"], "Bandy"), act: "other" }]);
  expect(whoseIs(r)).toEqual([["Bandy", "patient"]]);
  expect(r.advice.map((f) => f.text)).toEqual(["Bandy: Give the father too"]);
});
test("a symptom at the start of a line is nobody's name", () => {
  expect(read(["Fever 3 days, 28 F."], []).patient).toMatchObject({ ageYears: 28, sex: "F" });
  expect(read(["Fever 3 days, 28 F."], []).patient.name ?? null).toBeNull();
  expect(read(["Cough 45 M"], []).patient.name ?? null).toBeNull();
});
