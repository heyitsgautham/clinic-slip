import { describe, expect, test } from "vitest";
import type { Segment } from "@/domain/types";
import { toLines } from "./locate";
import { ageIn, headerIn, nameSaid, nextHeader, weightIn } from "./person";
import { forbidden, isReason, lostNo, refers } from "./whole";
import { toProposal, type Facts, type Orders } from "./wire";

const visit = (...texts: string[]): Segment[] => texts.map((text, i) => ({ id: `s${i + 1}`, source: "mic", startMs: 0, endMs: 0, heard: [], text }));
type Med = Orders["meds"][number];
const med = (act: Med["act"], q: string[], name: string, rest: Partial<Med> = {}): Med => ({ act, by: "doctor", q, name, ...rest });
const NOTHING: Facts = { lastLine: 99, patient: null, complaints: [], history: [], allergies: [], findings: [], diagnosis: [], tests: [], advice: [], review: null };
const read = (texts: string[], meds: Med[], more: Partial<Orders & Facts> = {}) => toProposal({ meds, repeat: null, ...NOTHING, ...more }, toLines(visit(...texts))).proposal;
/** One sentence, quoted whole, with only the fields the model remembered. */
const line = (text: string, name: string, rest: Partial<Med> = {}, act: Med["act"] = "start") => read([text], [med(act, [`1|${text}`], name, rest)]).medicines[0];

describe("no word of an order is lost, even when the model forgets it", () => {
  test.each<[string, string, Partial<Med>, string[]]>([
    ["Soframycin ointment left cheek twice daily", "Soframycin", { form: "ointment", timing: "twice daily" }, ["left cheek"]],
    ["Monocef 1 g IV BD 5 days after the skin test", "Monocef", { strength: "1 g", route: "IV", timing: "BD", duration: "5 days" }, ["after the skin test"]],
    ["Lantus 10 units raat ko, agle hafte se 14 units", "Lantus", { amount: "10 units", timing: "raat ko" }, ["agle hafte se 14 units"]],
    ["Warf 3 Monday to Friday and 2 on Saturday Sunday", "Warf", { strength: "3", timing: "Monday to Friday" }, ["2 on Saturday Sunday"]],
    ["Isabgol raat ko ek gilaas garam paani mein", "Isabgol", { timing: "raat ko" }, ["ek gilaas garam paani"]],
    ["Restyl 0.5 HS, not more than 3 in a week", "Restyl", { strength: "0.5", timing: "HS" }, ["not more than 3 in a week"]],
    ["Betnovate कोहनी पर सुबह शाम", "Betnovate", { timing: "सुबह शाम" }, ["कोहनी"]],
  ])("%s", (text, name, rest, want) => expect(line(text, name, rest).instructions).toEqual(want));
  test.each<[string, string, Partial<Med>]>([
    ["Tab Dolo 650 TDS x 3 days please", "Dolo", { strength: "650", timing: "TDS", duration: "x 3 days" }], ["Likho Azithral 500 roz ek khaani hai paanch din", "Azithral", { strength: "500", amount: "ek", timing: "roz", duration: "paanch din" }],
    ["I will give you Pan 40 before breakfast", "Pan", { strength: "40", food: "before breakfast" }],
  ])("nothing is added to a plain order: %s", (text, name, rest) => expect(line(text, name, rest).instructions).toBeUndefined());
  test("words belong to the medicine they stand beside", () => {
    const text = "Dolo 650 TDS, Fucidin left knee pe BD";
    const p = read([text], [med("start", ["1|Dolo 650 TDS"], "Dolo", { strength: "650", timing: "TDS" }), med("start", ["1|Fucidin left knee pe BD"], "Fucidin", { timing: "BD" })]);
    expect(p.medicines.map((m) => m.instructions)).toEqual([undefined, ["left knee"]]);
  });
  test("words another line already shows are not repeated", () => {
    const p = read(["Dolo 650 TDS, paani zyada piyo"], [med("start", ["1|Dolo 650 TDS"], "Dolo", { strength: "650", timing: "TDS" })], { advice: [{ q: ["1|paani zyada piyo"], t: "Drink more water" }] });
    expect(p.medicines[0].instructions).toBeUndefined();
  });
  test("how long a patient has taken it is not an instruction", () => {
    const p = read(["Telma 40 leta hoon do saal se", "Telma chalu rakho"], [med("continue", ["1|Telma 40 leta hoon do saal se", "2|Telma chalu rakho"], "Telma", { strength: "40" })]);
    expect(p.medicines[0].instructions).toBeUndefined();
  });
});

describe("a pause is not a plain stop", () => {
  test("the time stays", () => expect(line("Clopilet operation se paanch din pehle band karna", "Clopilet", {}, "stop").instructions).toEqual(["operation se paanch din pehle"]));
  test("the condition stays", () => expect(line("If you feel giddy stop the Telma", "Telma", {}, "stop").condition).toBe("If you feel giddy"));
  test("a plain stop has neither", () => {
    const m = line("Telma band kar do aaj se", "Telma", {}, "stop");
    expect([m.condition, m.instructions]).toEqual([null, undefined]);
  });
});

describe("why is not when", () => {
  test.each([["for knee pain", "TDS"], ["during periods", "BD"], ["khujli ke liye", "raat ko"]])("%s %s", (c, t) => expect(isReason(c, t)).toBe(true));
  test.each([["for headache", "SOS"], ["if pain", null], ["bukhar ho to", null], ["दर्द हो तो", null], ["when you can't sleep", "at night"], ["after each loose stool", null], ["for pain, only if needed", null]])("%s %s", (c, t) => expect(isReason(c, t)).toBe(false));
  test("a reason leaves the timing alone and shows as a complaint or on the line", () => {
    const text = "Ultracet BD for shoulder pain 5 days";
    const m = med("start", [`1|${text}`], "Ultracet", { timing: "BD", duration: "5 days", condition: "for shoulder pain" });
    expect(read([text], [m]).medicines[0]).toMatchObject({ condition: null, timing: "BD", instructions: ["for shoulder pain"] });
    const shown = read([text], [m], { complaints: [{ q: ["1|shoulder pain"], t: "Shoulder pain", absent: false, by: "doctor" }] });
    expect(shown.medicines[0].instructions).toBeUndefined();
  });
});

describe("'not' stays with what it forbids", () => {
  test.each<[string, Partial<Med>, string]>([
    ["Combiflam BD, do not take on empty stomach", { timing: "BD", food: "empty stomach" }, "do not take on empty stomach"], ["Thyrox nashte ke saath mat lena", { food: "nashte ke saath" }, "nashte ke saath mat lena"],
    ["Doxy subah, दूध के साथ नहीं लेना", { timing: "subah", food: "दूध के साथ" }, "दूध के साथ नहीं लेना"],
  ])("%s", (text, rest, kept) => {
    const m = line(text, text.split(" ")[0], rest);
    expect(m.food).toBeNull();
    expect(m.instructions?.join(" ")).toContain(kept);
  });
  test("a correction is not a ban", () => {
    const text = "raat ko nahi, subah lena";
    expect(forbidden(text, { start: text.indexOf("subah"), end: text.indexOf("subah") + 5 })).toBeNull();
  });
  test("'no beer' never becomes 'beer'", () => {
    expect(lostNo("Beer. Red meat", "no beer, no red meat")).toBe(true);
    expect(lostNo("Avoid beer", "beer bilkul nahi")).toBe(false);
    const p = read(["no pickles 🚫 no papad"], [], { advice: [{ q: ["1|no pickles 🚫 no papad"], t: "Pickles, papad" }] });
    expect(p.advice[0].text).toBe("no pickles 🚫 no papad");
  });
});

describe("who the patient is", () => {
  test.each([["nau mahine", 0.75], ["three and a half", 3.5], ["fifteen, one five", 15], ["6 weeks old", 0.115], ["45F", 45], ["unnees saal", 19], ["saath saal ke", 60], ["ஆறு மாசம்", 0.5]])("age %s", (w, want) => expect(ageIn(w)).toBeCloseTo(want, 2));
  test.each([["22 lbs", 10], ["saadhe saat kilo", 7.5], ["2800 grams", 2.8], ["81 kilos", 81]])("weight %s", (w, want) => expect(weightIn(w)).toBeCloseTo(want, 1));
  test("an unbelievable number is left out", () => expect([ageIn("450"), weightIn("900 kg")]).toEqual([null, null]));
  test.each([["Mrs. Farida Khan", "Name: ", "Farida Khan"], ["Kabir", "Mera beta ", "Kabir"], ["Menon", "Dr. ", null], ["Papa", "", null], ["Ward 4", "", null]])("name %s after '%s'", (w, before, want) => expect(nameSaid(w, before)).toBe(want));
  test("the sex needs a word for it", () => {
    const sex = (text: string) => read([text], [], { patient: { q: [`1|${text}`], sex: "F" } }).patient.sex;
    expect([sex("Lata 61 F knee pain"), sex("Kiran 61 knee pain")]).toEqual(["F", null]);
  });
});

describe("two patients in one paste", () => {
  const at = (...texts: string[]) => nextHeader(texts.map((text) => ({ text, opensLine: true })));
  test.each([[["Arjun 29 M fever", "Tab Dolo", "Lata 61 F knee pain"], 2], [["Patient 1: cough", "Dolo", "Patient 2: rash"], 2], [["Cough. Dolo", "Next: Imran, piles"], 1]])("%j", (texts, want) => expect(at(...texts)).toBe(want));
  test.each([[["Ravi 50 M", "Temp 99 F", "Review 5 days"]], [["Geeta 48 F", "Husband 55 M also has BP"]], [["Ravi 50 M cough", "Ravi 50 M, Dolo 650"]], [["Patient: I have a cough", "Patient: Since 2 days"]], [["Next week I travel", "Next, open your mouth"]]])("one patient: %j", (texts) => expect(at(...texts)).toBeNull());
  test("a fever of 101 F is nobody", () => expect(headerIn("101 F since morning")).toBeNull());
});

describe("things the page must not lose", () => {
  test.each(["Refer to ENT", "Surgeon ko abhi dikhao", "You need to be admitted", "Calling an ambulance now", "आँखों के डॉक्टर को दिखाइए"])("%s is a referral", (s) => expect(refers(s)).toBe(true));
  test.each(["The eye doctor said it was fine", "Do din baad dikhana", "I was a surgeon"])("%s is not", (s) => expect(refers(s)).toBe(false));
  test("a referral the model missed comes first, in the doctor's words", () => {
    const p = read(["Paani piyo. I'm sending you to the chest specialist, Dr. Bose."], [], { advice: [{ q: ["1|Paani piyo"], t: "Drink water" }] });
    expect(p.advice.map((a) => a.text)).toEqual(["I'm sending you to the chest specialist, Dr. Bose", "Drink water"]);
  });
  test("a sign to come back sooner is kept", () => {
    const p = read(["See me in ten days. Come earlier if your eyes swell."], [], { review: { q: "1|See me in ten days", t: "10 days" } });
    expect(p.advice.map((a) => a.text)).toEqual(["Come earlier if your eyes swell"]);
  });
  test.each(["Paanch din baad dikhana, bukhar na utre to pehle aa jana", "Review after 5 days or SOS", "Review after one week or if symptoms worsen", "Review in 5 days, or come back in 2 days if fever persists", "Review after 5 days SOS", "Review after 5 days (SOS)", "R/V 5 days or SOS"])("%s keeps what brings them back sooner", (text) => {
    expect(read([text], [], { review: { q: `1|${text}`, t: "x" } }).advice.map((a) => a.text)).toEqual([text]);
  });
  test("a medicine taken twice daily or if pain is not a visit", () => expect(read(["Dolo 650 twice daily or if pain"], [med("start", ["1|Dolo 650 twice daily or if pain"], "Dolo 650")]).advice).toEqual([]));
  test("the next vaccine is not the next visit", () => {
    const p = read(["Agla teeka chhe hafte baad lagega, tab aana"], [], { review: { q: "1|chhe hafte baad", t: "6 weeks" } });
    expect([p.review, p.advice.length]).toEqual([null, 1]);
  });
  test("every step of a course is read, though the model stopped at two", () => {
    const text = "Omnacortil 40 subah paanch din, phir 30 paanch din, phir 20 paanch din, phir 10 paanch din, phir band";
    const m = line(text, "Omnacortil", { strength: "40", timing: "subah", duration: "paanch din", steps: [{ q: "1|phir 30 paanch din", amount: "30", duration: "paanch din" }] });
    expect(m.steps?.map((s) => s.amount)).toEqual(["30", "20", "10"]);
    expect(m.instructions).toEqual(["phir band"]);
  });
  test("a corrected length is not a step", () => expect(line("Dolo 650 TDS teen din, nahi paanch din", "Dolo", { strength: "650", timing: "TDS", duration: "paanch din" }).steps).toBeUndefined());
  test("what the doctor calls a side effect is history, not an allergy", () => {
    const p = read(["Cefixime se dast lage the", "Woh allergy nahi hoti"], [], { allergies: [{ q: ["1|Cefixime se dast lage the"], t: "Cefixime, loose stools", absent: false, by: "patient" }] });
    expect([p.allergies.length, p.history.length]).toEqual([0, 1]);
  });
  test("the daughter's 'Mummy ko' is the patient, and 'mujhe' is not", () => {
    const allergy = (first: string) => read([first, "Mummy ke liye Azee likh raha hoon"], [], { allergies: [{ q: [`1|${first}`], t: "Augmentin, rash", absent: false, who: "other", by: "relative" }] }).allergies[0].about;
    expect([allergy("Mummy ko Augmentin se rash hua tha"), allergy("Mujhe Augmentin se rash hua tha")]).toEqual(["patient", "other"]);
  });
});
