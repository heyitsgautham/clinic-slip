import { describe, expect, test } from "vitest";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { needsAsking, patientReview, patientText, PATIENT_MONTHS, PHRASES } from "./patient-text";
import type { Amount, Duration, Field, MedicineLine, Timing } from "./types";
import { ADVICE, AVOID, AVOID_ALL, DANGER, NAMED, NEXT_TIME, SIGNS, TEST_LATER } from "./patient-fact";
import { CHILD, LIMITS } from "./rule-tables";

const f = <T>(value: T | null, text = String(value ?? "")): Field<T> => ({ value, text, state: value === null ? "blank" : "ok", evidence: [] });
const line = (o: Partial<MedicineLine>): MedicineLine => ({ id: "m", status: "new", name: f("Dolo"), generic: "PARACETAMOL", strength: f("650 mg"), form: f("tablet"), amount: f<Amount>(null), timing: f<Timing>(null), food: f<"before" | "after" | "with" | "empty">(null), duration: f<Duration>(null), condition: f<string>(null), route: f<string>(null), side: f<"left" | "right" | "both">(null), marks: [], evidence: [], ...o });
const bd = { kind: "daily", morning: 1, noon: 0, evening: 0, night: 1 } as const;

describe("the patient's half", () => {
  test("a full line in three languages", () => {
    const l = line({ timing: f<Timing>(bd), amount: f<Amount>({ value: 1, unit: "tablet" }), food: f("after" as const), duration: f<Duration>({ days: 5 }) });
    expect(patientText(l, "en")).toBe("Morning 1 tablet, Night 1 tablet. After food. For 5 days.");
    expect(patientText(l, "hi")).toBe("सुबह 1 गोली, रात 1 गोली। खाने के बाद। 5 दिन तक।");
    expect(patientText(l, "ta")).toBe("காலை 1 மாத்திரை, இரவு 1 மாத்திரை. சாப்பிட்ட பிறகு. 5 நாட்கள்.");
  });
  test("half a tablet, weekly, and only for fever", () => {
    expect(patientText(line({ timing: f<Timing>({ kind: "daily", morning: 0.5, noon: 0, evening: 0, night: 0 }) }), "hi")).toBe("सुबह आधी (½) गोली।");
    expect(patientText(line({ timing: f<Timing>({ kind: "weekly", day: "Sunday" }) }), "hi")).toContain("रोज़ नहीं");
    expect(patientText(line({ timing: f<Timing>({ kind: "asNeeded", maxPerDay: 3 }), condition: f("bukhar ho to") }), "ta")).toBe("காய்ச்சல் இருந்தால். தேவைப்பட்டால் மட்டும். ஒரு நாளைக்கு அதிகபட்சம் 3 முறை.");
  });
  test("a cream is never told to be eaten, and insulin is in units", () => {
    const cream = patientText(line({ form: f("cream"), amount: f<Amount>({ value: 1, unit: "application" }), timing: f<Timing>({ kind: "daily", morning: 0, noon: 0, evening: 0, night: 1 }) }), "hi");
    expect(cream).toBe("रात। त्वचा पर लगाएं। खाएं नहीं।");
    const insulin = patientText(line({ form: f("injection"), amount: { value: null, text: "units", state: "ok", evidence: [] }, timing: f<Timing>({ kind: "daily", morning: 20, noon: 0, evening: 0, night: 10 }), food: f("before" as const) }), "hi");
    expect(insulin).toBe("सुबह 20 यूनिट, रात 10 यूनिट। खाने से पहले। इंजेक्शन से।");
  });
  test("two puffs in the morning and one at night stay two and one", () => {
    const puffs = (timing: Timing, amount: Amount | null) => patientText(line({ form: f("inhaler"), strength: f("200 mcg"), timing: f<Timing>(timing), amount: f<Amount>(amount) }), "en");
    const two = { value: 2, unit: "puff" } as const;
    expect(puffs({ kind: "daily", morning: 2, noon: 0, evening: 0, night: 1 }, two)).toContain("Morning 2 puffs, Night 1 puff");
    expect(puffs({ kind: "daily", morning: 2, noon: 0, evening: 0, night: 1 }, null)).toContain("Morning 2 puffs, Night 1 puff");
    // "1-0-1" only says when, so two puffs is each time.
    expect(puffs(bd, two)).toContain("Morning 2 puffs, Night 2 puffs");
    const syrup = patientText(line({ form: f("syrup"), timing: f<Timing>({ kind: "daily", morning: 2, noon: 0, evening: 0, night: 1 }) }), "en");
    expect(syrup).not.toMatch(/\d ml/);
    expect(syrup).toContain("Ask the doctor how much to take");
    // A count and an amount that disagree are never merged into a guess.
    expect(puffs({ kind: "daily", morning: 3, noon: 0, evening: 0, night: 1 }, two)).toContain("Ask the doctor how much to take");
  });
  test("a gap says to ask, and is never filled", () => {
    expect(patientText(line({}), "hi")).toBe("कब लेनी है, डॉक्टर से पूछें।");
    expect(patientText(line({ status: "stopped" }), "ta")).toBe("இந்த மருந்தை இனி எடுக்க வேண்டாம்.");
    expect(patientText(line({ status: "cancelled" }), "hi")).toBe("");
  });
  test("a line with an open question gives no dose and no time, in any language", () => {
    const full = { timing: f<Timing>({ ...bd, morning: 2, night: 2 }), amount: f<Amount>({ value: 2, unit: "tablet" }), food: f("after" as const), duration: f<Duration>({ days: 5 }) };
    const only = { en: "Check this medicine with the doctor before taking it.", hi: "यह दवा लेने से पहले डॉक्टर से पूछ लें।", ta: "இந்த மருந்தை எடுக்கும் முன் டாக்டரிடம் கேட்கவும்." };
    expect(needsAsking(line(full))).toBe(false);
    for (const field of ["name", "strength", "amount", "timing", "duration"] as const) {
      const base = line(full);
      const l = { ...base, [field]: { ...base[field], state: "check", question: "Right?" } } as MedicineLine;
      expect(needsAsking(l), field).toBe(true);
      for (const lang of ["en", "hi", "ta"] as const) expect(patientText(l, lang), `${field} ${lang}`).toBe(only[lang]);
    }
    // The doctor's answer brings the full line back, and a gap keeps its own words.
    const settled = line({ ...full, strength: { ...f("650 mg"), state: "doctor" } });
    expect([needsAsking(settled), patientText(settled, "en")]).toEqual([false, "Morning 2 tablets, Night 2 tablets. After food. For 5 days."]);
    expect(needsAsking(line({}))).toBe(false);
  });
  test("an eye drop names the eye", () => expect(patientText(line({ form: f("eye"), side: f("right" as const), amount: f<Amount>({ value: 1, unit: "drop" }), timing: f<Timing>({ kind: "times", perDay: 4 }) }), "hi")).toBe("दिन में 4 बार, 1 बूंद। दाईं आंख में।"));
  test("the review date", () => expect(patientReview("2026-05-07", "hi")).toBe("7 मई 2026 को दोबारा दिखाएं"));
  test("all three tables have the same phrases, with Latin digits only", () => {
    expect(Object.keys(PHRASES.hi)).toEqual(Object.keys(PHRASES.en));
    expect(Object.keys(PHRASES.ta)).toEqual(Object.keys(PHRASES.en));
    for (const s of [...Object.values(PHRASES.hi), ...Object.values(PHRASES.ta)]) expect(s).not.toMatch(/[०-९௦-௯]/);
  });
});

/** The review documents are written from the tables the app uses. UPDATE_DOCS=1 rewrites them. */
describe("review documents match the code", () => {
  const check = (path: string, start: string, end: string, body: string) => {
    const old = existsSync(path) ? readFileSync(path, "utf8") : `${start}\n${end}\n`;
    const next = `${old.slice(0, old.indexOf(start) + start.length)}\n${body}\n${old.slice(old.indexOf(end))}`;
    if (process.env.UPDATE_DOCS) writeFileSync(path, next);
    expect(readFileSync(path, "utf8")).toBe(next);
  };
  test("phrases", () => {
    const rows = Object.keys(PHRASES.en).map((k) => `| ${k} | ${PHRASES.en[k]} | ${PHRASES.hi[k]} | ${PHRASES.ta[k]} |  |`);
    const months = PATIENT_MONTHS.en.map((m, i) => `| month | ${m} | ${PATIENT_MONTHS.hi[i]} | ${PATIENT_MONTHS.ta[i]} |  |`);
    check("data/phrases-review.md", "<!-- phrases:start -->", "<!-- phrases:end -->", ["", "| Key | English | Hindi | Tamil | Checked by |", "|---|---|---|---|---|", ...rows, ...months, ""].join("\n"));
  });
  test("advice phrases", () => {
    const rows = ADVICE.map((a) => `| ${a.id} | ${a.en} | ${a.hi} | ${a.ta} |  |`);
    const later = Object.keys(TEST_LATER.hi).map((k) => `| later, ${k} | {a}, after {n} ${k}s | ${TEST_LATER.hi[k]} | ${TEST_LATER.ta[k]} |  |`);
    check("data/phrases-review.md", "<!-- advice:start -->", "<!-- advice:end -->", ["", "| Key | English | Hindi | Tamil | Checked by |", "|---|---|---|---|---|", ...rows, ...later, ""].join("\n"));
  });
  test("danger signs, things to avoid, and lines with a medicine's name", () => {
    const row = (kind: string) => (a: { id: string; en: string; hi: string; ta: string }) => `| ${kind}, ${a.id} | ${a.en} | ${a.hi} | ${a.ta} |  |`;
    const next = `| next time | {a} next visit | ${NEXT_TIME.hi} | ${NEXT_TIME.ta} |  |`;
    check("data/phrases-review.md", "<!-- danger:start -->", "<!-- danger:end -->", ["", "| Key | English | Hindi | Tamil | Checked by |", "|---|---|---|---|---|", ...DANGER.map(row("do")), ...SIGNS.map(row("sign")), row("avoid")({ id: "list", ...AVOID_ALL }), ...AVOID.map(row("avoid")), ...NAMED.map(row("name")), next, ""].join("\n"));
  });
  test("children", () => {
    const rows = CHILD.map((c) => `| ${c.ingredient} | ${c.dose ? `${c.dose} mg/kg a dose, ` : ""}${c.day} mg/kg a day | ${c.stopDose ? `${c.stopDose} mg/kg a dose, ` : ""}${c.stopDay} mg/kg a day | ${c.source.replace(/\|/g, "/").replace(/\s+/g, " ")} |  |`);
    check("data/clinical-review.md", "<!-- child:start -->", "<!-- child:end -->", ["", "| Ingredient | Amber above | Stop above | Source | OK? |", "|---|---|---|---|---|", ...rows, ""].join("\n"));
  });
  test("limits", () => {
    const show = (mg: number) => (mg < 1 ? `${mg * 1000} mcg` : `${mg} mg`);
    const rows = [...LIMITS.values()].map((l) => `| ${l.ingredient} | ${show(l.maxDay)} | ${show(l.stopDay)} | ${l.quote.replace(/\|/g, "/").replace(/\s+/g, " ").slice(-150)} | ${l.source.replace("DailyMed set id ", "")}${l.highest ? `. Highest published: ${show(l.highest.mg)}, ${l.highest.source}` : ""} |  |`);
    check("data/clinical-review.md", "<!-- limits:start -->", "<!-- limits:end -->", ["", "| Ingredient | Amber above, a day | Stop above, a day | Label words | Source and DailyMed set id | OK? |", "|---|---|---|---|---|---|", ...rows, ""].join("\n"));
  });
});
