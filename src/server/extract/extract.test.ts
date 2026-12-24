import { describe, expect, test } from "vitest";
import type { Segment } from "@/domain/types";
import { extract, extractRequest } from "./index";
import { locate, locateMost, toLines } from "./locate";
import { imageKind } from "./photo";
import { toProposal, type Facts, type Orders } from "./wire";

const visit = (...texts: (string | Partial<Segment>)[]): Segment[] =>
  texts.map((t, i) => ({ id: `s${i + 1}`, source: "mic", startMs: 0, endMs: 0, heard: [], text: "", ...(typeof t === "string" ? { text: t } : t) }));

type Med = Orders["meds"][number];
const start = (q: string[], name: string, rest: Partial<Med> = {}): Med => ({ act: "start", by: "doctor", q, name, ...rest });
const NOTHING: Facts = { lastLine: 99, patient: null, complaints: [], history: [], allergies: [], findings: [], diagnosis: [], tests: [], advice: [], review: null };
const read = (segments: Segment[], meds: Med[], more: Partial<Orders & Facts> = {}) => toProposal({ meds, repeat: null, ...NOTHING, ...more }, toLines(segments));

describe("finding the words", () => {
  const at = (text: string, words: string) => {
    const hit = locate(words, toLines(visit(text)));
    return hit && text.slice(hit.start, hit.end);
  };
  test("half a number is never a match", () => {
    expect(at("Dolo 650", "50")).toBeNull();
    expect(at("Clonazepam 0.5 mg", "5 mg")).toBeNull();
    expect(at("take 1/2 tab", "2 tab")).toBeNull();
    expect(at("give .5 mg", "5 mg")).toBeNull();
    expect(at("2.5 mL every day", "2")).toBeNull();
  });
  test("case, spacing and punctuation don't matter, and the text's own words come back", () => {
    expect(at("Tab. DOLO  650mg, TDS", "dolo 650 mg tds")).toBe("DOLO  650mg, TDS");
    expect(at("टेल्मा 40 रोज़ सुबह", "टेल्मा 40")).toBe("टेल्मा 40");
    expect(at("band kar do", "ban")).toBeNull();
  });
  test("the line the model named wins when the words come twice", () => {
    const lines = toLines(visit("Dolo leti hoon", "Dolo 650 teen baar"));
    expect(locate("Dolo", lines, 2)?.segmentId).toBe("s2");
  });
  test("a long quote with one wrong word keeps the part that was said", () => {
    const text = "I can see some redness and white patches on your tonsils";
    const hit = locateMost("I can see some redness and white patches on my tonsils", toLines(visit(text)), 1)!;
    expect(text.slice(hit.start, hit.end)).toBe("I can see some redness and white patches on");
    expect(locateMost("take morphine for the pain now", toLines(visit("take rest for the day now")), 1)).toBeNull();
  });
  test("a long pasted paragraph is cut at sentence ends", () => {
    const text = `${"The patient has had a cough for four days. ".repeat(8)}Dolo 2.5 mg.`;
    const lines = toLines(visit(text));
    expect(lines).toHaveLength(9);
    for (const l of lines) expect(text.slice(l.start, l.start + l.text.length)).toBe(l.text);
    expect(lines[8].text).toBe("Dolo 2.5 mg.");
  });
});

describe("what the model may not do", () => {
  test("words nobody said are dropped", () => {
    const r = read(visit("Fever two days"), [start(["1|Dolo 650 TDS"], "Dolo", { strength: "650" })]);
    expect(r.proposal.medicines).toEqual([]);
    expect(r.dropped).not.toEqual([]);
  });
  test("a translated or filled-in value stays blank", () => {
    const m = read(visit("Dolo teen baar"), [start(["1|Dolo teen baar"], "Dolo", { strength: "650", timing: "TDS", form: "Tab" })]).proposal.medicines[0];
    expect(m).toMatchObject({ name: "Dolo", strength: null, timing: null, form: null });
  });
  test("a number from another medicine's line is not borrowed", () => {
    const m = read(visit("Dolo 650 TDS", "Telma subah ek"), [start(["2|Telma subah ek"], "Telma", { strength: "650" })]).proposal.medicines[0];
    expect(m.strength).toBeNull();
  });
  test("only the doctor orders", () => {
    const r = read(visit("Mujhe Alprax 0.5 likh do"), [start(["1|Alprax 0.5"], "Alprax", { by: "patient" })]);
    expect(r.proposal.medicines[0].action).toBe("taking");
  });
  test("a photo never orders", () => {
    const r = read(visit({ source: "photo", text: "Tab Augmentin 625 1-0-1" }), [start(["1|Tab Augmentin 625 1-0-1"], "Augmentin", { strength: "625" })]);
    expect(r.proposal.medicines[0].action).toBe("taking");
  });
  test("a refused request is no line at all", () => {
    expect(read(visit("Azithral le loon? Bilkul nahi"), [{ ...start(["1|Azithral le loon? Bilkul nahi"], "Azithral"), act: "mention" }]).proposal.medicines).toEqual([]);
  });
  test("someone else's medicine is marked as theirs", () => {
    const r = read(visit("Main Thyronorm 50 leti hoon"), [{ ...start(["1|Thyronorm 50"], "Thyronorm"), act: "other", by: "relative" }]);
    expect(r.proposal.medicines[0]).toMatchObject({ action: "taking", about: "other" });
  });
  test("nothing said after a new patient starts gets in", () => {
    const r = read(visit("Dolo 650 TDS", "Next. Naam?", "Pet dard hai", "Pan 40 subah"), [start(["1|Dolo 650 TDS"], "Dolo"), start(["4|Pan 40 subah"], "Pan")], {
      lastLine: 1,
      complaints: [{ q: ["3|Pet dard hai"], t: "Stomach pain", absent: false, by: "patient" }],
    });
    expect(r.proposal.newPatientAt?.segmentId).toBe("s2");
    expect(r.proposal.medicines.map((m) => m.name)).toEqual(["Dolo"]);
    expect(r.proposal.complaints).toEqual([]);
  });
  test("a person called in after the return date is a new patient, even if the model missed it", () => {
    const at = (...texts: string[]) => read(visit(...texts), []).proposal.newPatientAt?.segmentId ?? null;
    expect(at("Dolo le lo", "Paanch din baad aana", "Aaiye, baithiye. Naam?", "Pet dard")).toBe("s3");
    expect(at("Aaiye, baithiye. Naam?", "Pet dard", "Pan 40 subah", "Paanch din baad aana")).toBeNull();
    expect(at("Bukhar hai", "Sister, next patient ko insulin laga do", "Dolo le lo", "Do din baad aana")).toBeNull();
  });
  test("the visit can't be cut before the doctor has decided anything", () => {
    const talk = visit("Chaar din se bukhar hai", "Do din se hai papa", "Dolo 650 TDS");
    const r = read(talk, [start(["3|Dolo 650 TDS"], "Dolo")], { lastLine: 2 }).proposal;
    expect(r.newPatientAt).toBeNull();
    expect(r.medicines).toHaveLength(1);
    const told = visit("Dolo 650 TDS, ek hafte baad aana", "Dolo din mein teen baar, khane ke baad");
    expect(read(told, [start(["1|Dolo 650 TDS"], "Dolo")], { lastLine: 1 }).proposal.newPatientAt).toBeNull();
  });
  test("a patient cannot make a finding or a diagnosis", () => {
    const r = read(visit("Mujhe dengue hai"), [], { diagnosis: [{ q: ["1|Mujhe dengue hai"], t: "Dengue", absent: false, by: "patient" }] });
    expect(r.proposal.diagnosis).toEqual([]);
    expect(r.proposal.history).toHaveLength(1);
  });
  test("an age must be the number that was said", () => {
    const age = (n: number, words: string) => read(visit(words), [], { patient: { q: [`1|${words}`], age: n } }).proposal.patient.ageYears;
    expect(age(4, "4 saal ka")).toBe(4);
    expect(age(8 / 12, "8 mahine ka")).toBeCloseTo(0.67);
    expect(age(40, "4 saal ka")).toBeNull();
  });
});

describe("how long, and when to come back", () => {
  const review = (text: string, q: string, meds: Med[] = []) => read(visit(text), meds, { review: { q: `1|${q}`, t: "1 month" } }).proposal.review?.quotes[0].quote ?? null;
  test("a medicine's length never becomes a return visit", () => {
    expect(review("Same medicines, Telma 80, one month", "one month")).toBeNull();
    expect(review("Losar 50 subah ek, ek mahina", "ek mahina", [start(["1|Losar 50 subah ek, ek mahina"], "Losar")])).toBeNull();
    expect(review("Losar 50 ek mahina. Phir report leke aana", "ek mahina", [start(["1|Losar 50 ek mahina"], "Losar")])).toBeNull();
  });
  test.each([
    ["Telma 80, HbA1c, ek mahine baad", "ek mahine baad"],
    ["See you in four weeks", "in four weeks"],
    ["R/w 5d", "R/w 5d"],
    ["एक हफ्ते बाद दिखाना", "एक हफ्ते बाद दिखाना"],
    ["மூணு நாள் கழிச்சு வாங்க", "மூணு நாள் கழிச்சு வாங்க"],
  ])("%s", (text, q) => expect(review(text, q)).toBe(q));
});

describe("a return visit the model left out", () => {
  const left = (...texts: string[]) => read(visit(...texts), []).proposal.review?.quotes[0].quote ?? null;
  test.each([
    ["CBC karke teen din mein aana", "CBC karke teen din mein aana"],
    ["Paani piyo. Report ke saath paanch din baad aaiye.", "Report ke saath paanch din baad aaiye."],
    ["तीन दिन में ठीक ना हो तो CBC कराके आइए।", "तीन दिन में ठीक ना हो तो CBC कराके आइए।"],
    ["Please come back and see me in four weeks.", "Please come back and see me in four weeks."],
    ["ரெண்டு வாரம் கழிச்சு வாங்க", "ரெண்டு வாரம் கழிச்சு வாங்க"],
  ])("%s", (text, want) => expect(left(text)).toBe(want));
  test.each(["Do hafte baad aana hai kya?", "Dolo teen din", "Kal meri beti aana chahti thi", "Do hafte mein Dubai ja raha hoon", "Khaansi do hafte se aa rahi hai"])("not from: %s", (text) => expect(left(text)).toBeNull());
  test("not from after the next patient starts", () => {
    expect(read(visit("Dolo le lo", "Next. Naam?", "Do din baad aana"), [start(["1|Dolo le lo"], "Dolo")], { lastLine: 1 }).proposal.review).toBeNull();
  });
});

test("one says there was a reaction, the other says no: never 'no allergy'", () => {
  const talk = visit("Kisi dawai se allergy?", "Unko sulfa se rash hua tha", "Nahi nahi, mujhe yaad nahi");
  const said = (q: string[]) => read(talk, [], { allergies: [{ q, t: "Medicine allergy", absent: true, by: "patient" }] }).proposal.allergies[0];
  expect(said(["1|Kisi dawai se allergy?", "2|Unko sulfa se rash hua tha", "3|Nahi nahi"])).toMatchObject({ present: true, about: "unclear", text: "Unko sulfa se rash hua tha" });
  expect(said(["1|Kisi dawai se allergy?", "3|Nahi nahi"])).toMatchObject({ present: false, about: "patient" });
});

describe("medicines the patient already takes", () => {
  const talk = visit("Glycomet GP1 aur Telma 40", "Sugar aur BP ki dawai waise hi chalu rakhiye");
  const both: Med[] = ["Glycomet GP1", "Telma"].map((name) => ({ ...start(["1|Glycomet GP1 aur Telma 40", "2|Sugar aur BP ki dawai waise hi chalu rakhiye"], name), act: "continue" as const }));
  const r = read(talk, both, {
    repeat: { q: "2|Sugar aur BP ki dawai waise hi chalu rakhiye" },
    history: [{ q: ["1|Glycomet GP1 aur Telma 40"], t: "On Glycomet GP1 and Telma 40", absent: false, by: "relative" }],
    advice: [{ q: ["2|Sugar aur BP ki dawai waise hi chalu rakhiye"], t: "Continue sugar and BP medicines" }],
  }).proposal;
  test("named ones continue, and the last prescription is left alone", () => {
    expect(r.medicines.map((m) => m.action)).toEqual(["continue", "continue"]);
    expect(r.repeatPrevious).toBeNull();
  });
  test("they are not written again as history or advice", () => {
    expect(r.history).toEqual([]);
    expect(r.advice).toEqual([]);
  });
  test("a stop line is not advice as well, but a warning about a medicine with no line is", () => {
    const p = read(visit("Brufen band karo", "Combiflam bhi mat lena"), [{ ...start(["1|Brufen band karo"], "Brufen"), act: "stop" }], {
      advice: [{ q: ["1|Brufen band karo"], t: "Stop Brufen" }, { q: ["2|Combiflam bhi mat lena"], t: "Do not take Combiflam" }],
    }).proposal;
    expect(p.advice.map((a) => a.text)).toEqual(["Do not take Combiflam"]);
  });
  test("real advice in the same breath stays", () => {
    const p = read(visit("Telma chalu rakho, namak kam karo"), [{ ...start(["1|Telma chalu rakho, namak kam karo"], "Telma"), act: "continue" }], { advice: [{ q: ["1|namak kam karo"], t: "Less salt" }] }).proposal;
    expect(p.advice.map((a) => a.text)).toEqual(["Less salt"]);
  });
  test("a group nobody named is the last prescription", () => {
    expect(read(visit("Same medicines, one month"), [], { repeat: { q: "1|Same medicines, one month" } }).proposal.repeatPrevious?.quotes[0].quote).toBe("Same medicines, one month");
  });
  test("a strip's strength may sit two lines below the name", () => {
    const strip = visit({ source: "photo", text: "Concor\nBisoprolol Tablets IP\n2.5 mg" });
    expect(read(strip, [{ ...start(["1|Concor"], "Concor", { strength: "2.5 mg" }), act: "taking" }]).proposal.medicines[0].strength).toBe("2.5 mg");
  });
});

describe("one order, one reading", () => {
  test.each([
    ["Telma 40 subah", { name: "Telma 40", timing: "subah" }, { name: "Telma", strength: "40", timing: "subah" }],
    ["Septran DS subah shaam", { name: "Septran", strength: "DS", timing: "subah shaam" }, { name: "Septran DS", strength: null }],
    ["Nucoril OD 5, thirty days", { name: "Nucoril", strength: "5", timing: "OD", duration: "thirty days" }, { name: "Nucoril OD", strength: "5", timing: null }],
    ["Telma 40 OD", { name: "Telma", strength: "40", timing: "OD" }, { name: "Telma", strength: "40", timing: "OD" }],
    ["Dolo six fifty", { name: "Dolo", strength: "six fifty" }, { name: "Dolo", strength: "six fifty" }],
    ["Pan roz ek raat ko", { name: "Pan", amount: "ek", timing: "roz raat ko" }, { timing: "roz ek raat ko", amount: "ek" }],
  ])("%s", (text, given, want) => {
    expect(read(visit(text), [start([`1|${text}`], given.name, given)]).proposal.medicines[0]).toMatchObject(want);
  });
  test("taking and continue become one line", () => {
    const r = read(visit("Telma 40 leta hoon", "Telma chalu rakho"), [
      { ...start(["1|Telma 40 leta hoon"], "Telma", { strength: "40" }), act: "taking", by: "patient" },
      { ...start(["1|Telma 40", "2|Telma chalu rakho"], "Telma", { strength: "40" }), act: "continue" },
    ]);
    expect(r.proposal.medicines.map((m) => m.action)).toEqual(["continue"]);
  });
  test("a slip while telling the patient doesn't replace the order", () => {
    const r = read(visit("Taxim O 200 BD x 7 days", "Taxim O subah dopahar raat, paanch din"), [
      start(["1|Taxim O 200 BD x 7 days", "2|Taxim O subah dopahar raat, paanch din"], "Taxim O", { timing: "subah dopahar raat", duration: "paanch din" }),
    ]).proposal;
    expect(r.medicines[0]).toMatchObject({ timing: "BD", duration: "7 days" });
    expect(r.toldPatient[0]).toMatchObject({ timing: "subah dopahar raat", duration: "paanch din" });
  });
  test("a correction does replace it", () => {
    const r = read(visit("Azithral 500 teen din", "nahi, paanch din"), [start(["1|Azithral 500 teen din", "2|paanch din"], "Azithral", { duration: "paanch din" })]).proposal;
    expect(r.medicines[0].duration).toBe("paanch din");
    expect(r.toldPatient).toEqual([]);
  });
  test("'then stop' is not a step", () => {
    const text = "Wysolone 10 do goli teen din, phir ek goli teen din, phir band";
    const r = read(visit(text), [start([`1|${text}`], "Wysolone", { amount: "do goli", steps: [{ q: "1|phir ek goli teen din", amount: "ek goli", duration: "teen din" }, { q: "1|phir band", duration: "band" }] })]);
    expect(r.proposal.medicines[0].steps).toHaveLength(1);
  });
});

test("silence asks no model and writes nothing", async () => {
  const r = await extract({ segments: visit("", "  \n "), patient: { ageYears: null, sex: null, weightKg: null }, previousMedicines: [] }, []);
  expect(r.proposal.medicines).toEqual([]);
  expect(r.answer).toBeNull();
});

test("a visit that is too long is refused before it costs anything", () => {
  const body = { visitId: "v", revision: 1, segments: visit("a".repeat(40_001)), patient: { ageYears: null, sex: null, weightKg: null }, previousMedicines: [] };
  expect(extractRequest.safeParse(body).error?.issues[0].message).toBe("too-long");
});

test("a photo is known by its bytes, not by its name", () => {
  expect(imageKind(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
  expect(imageKind(new TextEncoder().encode("<svg onload=alert(1)>"))).toBeNull();
});
