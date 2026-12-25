import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS } from "@/client/visit/settings";
import { buildFor } from "@/client/visit/store";
import { blankPatient, newVisit, openAsks, openStops, visitMarks, keepMark, type Visit } from "@/client/visit/visit";
import type { Field, Mark, MedicineLine, Pad, PatientLang } from "@/domain/types";
import { patientLabels } from "@/domain/patient-text";
import { printedNote } from "./doubt";
import { PrintPages } from "./print/PrintPages";

const visitWith = (orders: string[], lang: PatientLang = "hi", more: Partial<Visit> = {}): Visit => ({
  ...newVisit({ id: "v", date: "2026-12-25", patient: { ...blankPatient("p", lang), ageYears: 45 } }),
  edits: orders.map((text, i) => ({ kind: "add-medicine" as const, id: `m${i}`, text })),
  ...more,
});
const padOf = (visit: Visit) => buildFor(visit, DEFAULT_SETTINGS);
const withLine = (pad: Pad, change: Partial<MedicineLine>): Pad => ({
  ...pad,
  medicines: pad.medicines.map((m, i) => (i ? m : { ...m, ...change })),
});
const words = (html: string) =>
  html
    .replace(/<style>.*?<\/style>/g, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, " ");

/** The two halves as they are laid out, before they are cut into sheets. */
function halves(visit: Visit, pad: Pad) {
  const html = renderToStaticMarkup(createElement(PrintPages, { visit, pad, settings: DEFAULT_SETTINGS }));
  const [chemist, patient] = html.split('data-half="patient"');
  return {
    chemist: words(chemist.split('data-half="chemist"')[1]),
    patient: words(patient.split("data-cut")[0]),
    top: words(chemist.split('data-half="chemist"')[0]),
  };
}

const amber = (code: Mark["code"], message: string, lineIds: string[] = []): Mark => ({
  code,
  level: "amber",
  message,
  lineIds,
  evidence: [],
});
const clean = () => {
  const visit = visitWith(["Zifi 200 BD after food 5 days"]);
  return { visit, pad: padOf(visit) };
};

describe("the paper", () => {
  it("prints a settled line plainly on both halves", () => {
    const { visit, pad } = clean();
    const { chemist, patient } = halves(visit, pad);
    expect(chemist).not.toContain("to confirm");
    expect(patient).not.toContain(patientLabels("hi").checkFirst);
    expect(patient).toContain("5 दिन तक");
  });

  it("marks a doubt about the line as a whole, and gives the patient no dose to follow", () => {
    const { visit, pad } = clean();
    const doubt = withLine(pad, { marks: [amber("allergy", "Penicillin allergy recorded. This is a cephalosporin.", ["m0"])] });
    const { chemist, patient } = halves(visit, doubt);
    expect(chemist).toContain("Penicillin allergy recorded. This is a cephalosporin. to confirm");
    expect(patient).toContain(patientLabels("hi").checkFirst);
    expect(patient).not.toContain("5 दिन तक");
  });

  it("marks doubt about food on the patient's half too", () => {
    const { visit, pad } = clean();
    const [m] = pad.medicines;
    const { chemist, patient } = halves(visit, withLine(pad, { food: { ...m.food, state: "check" } }));
    expect(chemist).toContain("after food to confirm");
    expect(patient).toContain(patientLabels("hi").checkFirst);
    expect(patient).not.toContain(patientLabels("hi").after);
  });

  it("says whose a medicine may be, and gives nobody a dose of it", () => {
    const { visit, pad } = clean();
    const name = { ...pad.medicines[0].name, state: "check" as const, question: "Said for Prabhu. Is this for Hema?" };
    const { chemist, patient } = halves(visit, withLine(pad, { name }));
    expect(chemist).toContain("Said for Prabhu to confirm");
    expect(patient).toContain(patientLabels("hi").checkFirst);
  });

  it("prints a stop as a stop, however the medicine was taken before", () => {
    const { visit, pad } = clean();
    const { patient } = halves(
      visit,
      withLine(pad, { status: "stopped", duration: { ...pad.medicines[0].duration, text: "", value: null } }),
    );
    expect(patient).toContain(`Zifi 200 mg ${patientLabels("hi").stopped}`);
    expect(patient).not.toContain("“");
  });

  it("never prints the app talking to itself", () => {
    const { visit, pad } = clean();
    const doubt = withLine(pad, { marks: [amber("unclear", 'Heard "no" or "leave it" here. Is this an order?', ["m0"])] });
    const asked: Pad = { ...doubt, complaints: [{ id: "c", text: "Fever", state: "check", note: "Is this a yes or a no?", evidence: [] }] };
    const { chemist } = halves(visit, asked);
    expect(chemist).not.toMatch(/Heard|yes or a no/);
    expect(chemist).toContain("Fever to confirm");
    expect(chemist.match(/to confirm/g)).toHaveLength(2);
    expect(printedNote({ id: "c", text: "Fever", state: "ok", note: "said by a relative. Is this a yes or a no?", evidence: [] })).toBe(
      "said by a relative",
    );
  });

  it("prints the strength that was heard, in doubt, and never a blank in its place", () => {
    const visit = visitWith([]);
    const pad = padOf(visitWith(["Wysolone 40 OD 5 days"]));
    const heard: Field<string> = { value: null, text: "40", state: "check", evidence: [], question: 'Heard "40". Which strength?' };
    const { chemist } = halves(visit, withLine(pad, { strength: heard }));
    expect(chemist).toContain("40 to confirm");
  });

  it("prints the doctor's own words exactly, on both halves", () => {
    const { visit, pad } = clean();
    const own: Field<string> = { value: null, text: "in a glass of water", state: "ok", evidence: [] };
    const settled = halves(visit, withLine(pad, { asSaid: own }));
    expect(settled.chemist).toContain("“in a glass of water”");
    expect(settled.patient).toContain("in a glass of water");
    expect(settled.patient).toContain("5 दिन तक");
    const open = halves(visit, withLine(pad, { asSaid: { ...own, text: "increase to 14 units after 1 week", state: "check" } }));
    expect(open.chemist).toContain("“increase to 14 units after 1 week” to confirm");
    // The words may change the timing, so no pattern stands as settled beside them.
    expect(open.chemist).toMatch(new RegExp(`${pad.medicines[0].timing.text} to confirm`));
    expect(open.patient).toContain("“increase to 14 units after 1 week”");
    expect(open.patient).toContain(patientLabels("hi").checkFirst);
    expect(open.patient).not.toContain("5 दिन तक");
  });

  it("never turns a condition it can't translate into a plain dose", () => {
    const { visit, pad } = clean();
    const [m] = pad.medicines;
    const only = { ...m.condition, text: "if fever not settling in 48 hours", state: "ok" as const };
    const { chemist, patient } = halves(visit, withLine(pad, { condition: only }));
    expect(chemist).toContain("if fever not settling in 48 hours");
    expect(chemist).not.toContain("If there is fever");
    expect(patient).toContain("if fever not settling in 48 hours");
    expect(patient).not.toContain(patientLabels("hi").fever);
  });

  it("never prints a plain stop for one that depends on something", () => {
    const { visit, pad } = clean();
    const [m] = pad.medicines;
    const stop = withLine(pad, { status: "stopped", condition: { ...m.condition, text: "if BP below 100", state: "ok" } });
    const { chemist, patient } = halves(visit, stop);
    expect(chemist).toMatch(/Stop Zifi.*if BP below 100/);
    expect(patient).toContain("Stop “if BP below 100”");
    expect(patient).not.toContain(patientLabels("hi").stopped);
  });

  it("gives the reason for coming back on both halves, and no date the doctor hasn't settled", () => {
    const { visit, pad } = clean();
    const review: Pad["review"] = {
      value: { days: 3, date: "2026-12-28", reason: "stays:fever" },
      text: "28 December 2026",
      state: "ok",
      evidence: [],
    };
    const settled = halves(visit, { ...pad, review });
    expect(settled.chemist).toMatch(/In 3 days, Mon 28 Dec, if the fever continues/);
    expect(settled.patient).toContain("बुखार");
    const own = halves(visit, { ...pad, review: { ...review, value: { ...review.value!, reason: "words:if the report is bad" } } });
    expect(own.patient).toContain("“if the report is bad”");
    const open = halves(visit, { ...pad, review: { ...review, state: "check" } });
    expect(open.chemist).toMatch(/Mon 28 Dec.*to confirm/);
    expect(open.patient).not.toContain("2026");
  });

  it("leaves off what the doctor keeps off, and dates what is old", () => {
    const { visit, pad } = clean();
    const full: Pad = {
      ...pad,
      history: [
        { id: "h1", text: "Suicidal thoughts", state: "ok", evidence: [] },
        { id: "h2", text: "Pregnant", state: "ok", since: "2026-11-02", evidence: [] },
      ],
    };
    // Reading the words again can hand the line a new id. It still stays off.
    const { chemist } = halves({ ...visit, offPaper: [{ id: "older-id", text: "suicidal thoughts" }] }, full);
    expect(chemist).not.toContain("Suicidal");
    expect(chemist).toContain("Pregnant from 2 Nov");
  });

  it("gives common advice in the patient's own language, and leaves the rest as it was said", () => {
    const { visit, pad } = clean();
    const advice = (text: string) => ({ id: text, text, state: "ok" as const, evidence: [] });
    const { patient, chemist } = halves(visit, { ...pad, advice: [advice("Drink plenty of water"), advice("Bring the old X-ray")] });
    expect(chemist).toContain("Drink plenty of water. Bring the old X-ray");
    expect(patient).not.toContain("Drink plenty of water");
    expect(patient).toContain("पानी");
    expect(patient).toContain("Bring the old X-ray");
  });

  it("says who still has something to confirm on both halves, in the patient's language too", () => {
    const { visit, pad } = clean();
    const look = { id: "t", text: "Amlodipine 5", reason: "Left out", important: true, evidence: [] };
    const missed = halves(visit, { ...pad, tray: [look] });
    expect(missed.chemist).toContain("The doctor has something to confirm.");
    expect(missed.patient).toContain("डॉक्टर को एक बात पक्की करनी है।");
    const visitWide = halves(visit, { ...pad, marks: [amber("unclear", "Age heard as 47, recorded as 60.")] });
    expect(visitWide.chemist).toContain("The doctor has something to confirm.");
    expect(visitWide.patient).toContain("डॉक्टर को एक बात पक्की करनी है।");
    const small = halves(visit, { ...pad, tray: [{ ...look, important: false }] });
    expect(small.chemist + small.patient).not.toMatch(/something to confirm|पक्की करनी/);
    const tamil = visitWith(["Zifi 200 BD after food 5 days"], "ta");
    expect(halves(tamil, { ...padOf(tamil), tray: [look] }).patient).toContain("டாக்டர் ஒரு விஷயத்தை உறுதி செய்ய வேண்டும்.");
  });

  it("tells the patient to check a doubtful medicine they already take, and says nothing about a settled one", () => {
    const { visit, pad } = clean();
    const [m] = pad.medicines;
    const sure = halves(visit, withLine(pad, { status: "taking" }));
    expect(sure.chemist).toMatch(
      /Already taking, not ordered today Zifi 200 mg twice a day|Already taking, not ordered today Zifi 200 mg Twice a day/,
    );
    expect(sure.chemist).toContain("5 days");
    expect(sure.patient).not.toContain("Zifi");
    const doubt = halves(visit, withLine(pad, { status: "taking", name: { ...m.name, state: "check" } }));
    expect(doubt.chemist).toContain("Zifi to confirm 200 mg");
    expect(doubt.chemist).toMatch(/Twice a day/i);
    expect(doubt.patient).toContain(`Zifi 200 mg ${patientLabels("hi").checkFirst}`);
  });

  it("tells not asked from none, and leaves a line for a sex nobody gave", () => {
    const { visit, pad } = clean();
    expect(halves(visit, pad).chemist).toContain("Allergy not asked");
    const none: Pad = { ...pad, allergies: [{ id: "a", text: "No known drug allergy", state: "ok", evidence: [] }] };
    expect(halves(visit, none).chemist).toContain("Allergy No known drug allergy");
    expect(halves(visit, none).chemist).not.toContain("not asked");
    expect(halves(visit, pad).top).toContain("45 y / Sex ____");
    const nobody = { ...visit, patient: blankPatient("p", "hi") };
    expect(halves(nobody, pad).top).toContain("Age ____ / Sex ____");
  });

  it("says a weight is old, and marks a name that was in doubt", () => {
    const { visit, pad } = clean();
    const who = { name: { value: "Ramesh", text: "Ramesh", state: "check" as const, evidence: [] } };
    const { top } = halves({ ...visit, weightFrom: { kg: 12, since: "2026-06-01" } }, { ...pad, who });
    expect(top).toContain("Ramesh to confirm");
    expect(top).toContain("12 kg, from 1 Jun");
  });
});

describe("marks about several medicines", () => {
  const twice = visitWith(["Dolo 650 TDS 3 days", "Calpol 500 BD 3 days"]);
  it("are asked on the page, printed under each, and settled by one tap", () => {
    const pad = padOf(twice);
    const [mark] = visitMarks(pad);
    expect(mark).toMatchObject({ code: "same-ingredient", level: "amber" });
    expect(openAsks(pad)).toBe(1);
    expect(halves(twice, pad).chemist.match(/both contain paracetamol\. to confirm/g)).toHaveLength(2);
    const kept = {
      ...twice,
      edits: [...twice.edits, keepMark(mark, "Checked")],
    };
    expect(openAsks(padOf(kept))).toBe(0);
    expect(halves(kept, padOf(kept)).chemist).not.toContain("to confirm");
  });

  it("count one stop for each thing that is wrong, even on the same medicine", () => {
    const child = visitWith(["Calpol syrup 5 ml TDS 3 days"]);
    const pad = padOf({ ...child, patient: { ...child.patient, ageYears: 2 } });
    expect(openStops(pad).map((m) => m.message)).toEqual([
      expect.stringContaining("syrup strength"),
      expect.stringContaining("weight not recorded"),
    ]);
    // Keeping one is an answer to that one. It once closed both, and a syrup with no strength could print.
    const [strength, weight] = openStops(pad);
    const answered = padOf({
      ...child,
      patient: { ...child.patient, ageYears: 2 },
      edits: [...child.edits, keepMark(weight, "Weighed by hand")],
    });
    expect(openStops(answered).map((m) => m.message)).toEqual([strength.message]);
    expect(answered.canPrint).toBe(false);
  });

  it("stop the print when the total is too high, and can be reached", () => {
    const pad = padOf(visitWith(["Combiflam 2 tabs TDS 3 days", "Dolo 650 2 tabs TDS 3 days"]));
    expect(openStops(pad)).toHaveLength(1);
    expect(visitMarks(pad).filter((m) => m.level === "stop")).toHaveLength(1);
  });
});

describe("the dose under the sun and the moon", () => {
  const paper = (order: string, edits: { field: keyof MedicineLine; text: string }[] = [], lang: PatientLang = "en") => {
    const visit = visitWith([order], lang);
    visit.edits.push(...edits.map((e) => ({ kind: "field" as const, lineId: "m0", ...e })));
    return halves(visit, padOf(visit));
  };
  it.each(["en", "hi", "ta"] as const)("prints a decimal once, in %s", (lang) => {
    for (const ml of ["4.2", "3.2", "1.8", "2.5"]) {
      const { patient } = paper(`Calpol 120/5 syrup ${ml} ml morning and night 3 days`, [], lang);
      // The 5 ml of "120 mg/5 ml" is the strength.
      const doses = patient.replace(/\/5 ml/g, "").match(/[\d.½]+ ?ml/g)!.map((x) => x.replace(/ ?ml/, ""));
      expect(doses).toHaveLength(4);
      expect(new Set(doses)).toEqual(new Set([ml]));
    }
  });
  it.each([
    ["Lantus 12 units at night", "amount", "6 to 8 units", /12/],
    ["Telma 40 1-0-0 for 5 days", "amount", "a couple", /1 tablet/],
  ] as const)("%s, changed to %s %s, keeps no old number", (order, field, text, old) => {
    const { chemist, patient } = paper(order, [{ field, text }]);
    expect(chemist).toContain(text);
    expect(patient).toContain(text);
    expect(patient).not.toMatch(old);
  });
  it("an insulin's new time and dose replace the old ones", () => {
    const at = (order: string, text: string) => paper(order, [{ field: "timing", text }]);
    expect(at("Lantus 14 units at night", "18 at night").patient).toContain("Night 18 units");
    expect(at("Lantus 14 units at night", "in the morning").patient).toContain("Morning 14 units");
    const two = at("Mixtard 30/70 20-0-10", "18 morning, 8 night");
    expect(two.chemist).toContain("18-0-8");
    expect(two.patient).toContain("Morning 18 units, night 8 units");
    // Nobody can say how two old doses go into one new time.
    expect(at("Mixtard 30/70 20-0-10", "at night").patient).not.toMatch(/\b(?:1|10|20) units?/);
  });
  it("words that replace the schedule leave no count beside them", () => {
    const { patient } = paper("Telma 40 once daily, hold if SBP below 100");
    expect(patient).toContain("hold if SBP below 100");
    expect(patient).not.toMatch(/ [–✓1] /);
  });
  it("a cream has a tick and not a number", () => expect(paper("Candid cream 1-0-1 for 7 days").patient).toMatch(/✓/));
  it.each([
    ["Glycomet 500 1-0-1 for 5 days", "food", "skip if not eating"],
    ["Glycomet 500 1-0-1 for 5 days", "duration", "until the day before surgery"],
    ["Glycomet 500 1-0-1 for 5 days", "timing", "with the big meal of the day"],
  ] as const)("%s, with %s %s, says it on both halves", (order, field, text) => {
    const { chemist, patient } = paper(order, [{ field, text }]);
    expect(chemist).toContain(text);
    expect(patient).toContain(text);
  });
});

it("a warning kept for one medicine is open again when another joins it", () => {
  const visit = visitWith(["Calpol 250/5 syrup 3 ml BD 3 days"]);
  visit.patient.ageYears = 5;
  const stop = openStops(padOf(visit))[0];
  visit.edits.push(keepMark(stop, "Weighed at home"));
  expect(openStops(padOf(visit))).toHaveLength(0);
  visit.edits.push({ kind: "add-medicine", id: "m9", text: "Azithral 500 OD 3 days" });
  expect(openStops(padOf(visit))).toHaveLength(1);
});

it("an old weight is good for a grown patient, and for a child only for a month", () => {
  const stops = (ageYears: number, since: string) => {
    const visit = visitWith(["Calpol 250/5 syrup 5 ml TDS 3 days"], "en", { weightFrom: { kg: 14, since } });
    visit.patient.ageYears = ageYears;
    return openStops(padOf(visit)).map((m) => m.message);
  };
  expect(stops(5, "2026-12-10")).toEqual([]);
  expect(stops(5, "2025-06-03")).toEqual(["Child's weight not recorded. Dose can't be checked."]);
  expect(stops(40, "2025-06-03")).toEqual([]);
});
