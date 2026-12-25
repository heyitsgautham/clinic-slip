import { expect, it } from "vitest";
import { buildFor } from "@/client/visit/store";
import { DEFAULT_SETTINGS } from "@/client/visit/settings";
import { SAMPLES } from "@/samples/visits";
import type { MedicineLine } from "@/domain/types";
import { ageText, conditionInEnglish, dayDate, howMuch, isDenied, needsStrength, parseAge, parseWeight } from "./format";

const lines = (id: string) => buildFor(SAMPLES.find((s) => s.id === id)!.visit, DEFAULT_SETTINGS).medicines;
const named = (id: string, name: string) => lines(id).find((m) => m.name.text.startsWith(name))!;

it("gives the chemist English, and leaves words it doesn't know as they were said", () => {
  const dolo = named("first", "Dolo");
  expect(conditionInEnglish(dolo).text).toBe("If there is pain");
  const odd: MedicineLine = { ...dolo, condition: { ...dolo.condition, text: "Sankranti ke baad" } };
  expect(conditionInEnglish(odd).text).toBe("Sankranti ke baad");
});

it("never shows the doctor the line meant for the patient when something else is in doubt", () => {
  const dolo = named("first", "Dolo");
  const doubt: MedicineLine = { ...dolo, strength: { ...dolo.strength, state: "check" }, timing: { ...dolo.timing, state: "check" } };
  expect(conditionInEnglish(doubt).text).toBe("If there is pain");
});

it("never sets a tablet count beside a pattern that already counts them", () => {
  const atorva = named("repeat", "Atorva");
  expect([atorva.timing.text, atorva.amount.text]).toEqual(["0-0-1", "1 tablet"]);
  expect(howMuch(atorva)).toMatchObject({ timing: { text: "0-0-1" }, amount: null });
  // Two at night is not what 0-0-1 says, so it must still be shown.
  expect(howMuch({ ...atorva, amount: { ...atorva.amount, value: { value: 2, unit: "tablet" } } }).amount).not.toBeNull();
});

it("says an insulin dose once, with its unit", () => {
  const atorva = named("repeat", "Atorva");
  const lantus: MedicineLine = {
    ...atorva,
    timing: { ...atorva.timing, text: "0-0-14", value: { kind: "daily", morning: 0, noon: 0, evening: 0, night: 14 } },
    amount: { ...atorva.amount, text: "14 units", value: { value: 14, unit: "unit" } },
  };
  expect(howMuch(lantus)).toMatchObject({ timing: { text: "0-0-14 units" }, amount: null });
});

it("never shows a pattern as settled beside words nobody could place", () => {
  const atorva = named("repeat", "Atorva");
  const words = { value: null, text: "increase to 14 units after 1 week", state: "check" as const, evidence: [] };
  expect(howMuch({ ...atorva, asSaid: words }).timing.state).toBe("check");
  expect(howMuch({ ...atorva, asSaid: { ...words, state: "ok" } }).timing.state).toBe("ok");
});

it("translates a condition only when nothing said is lost", () => {
  const dolo = named("first", "Dolo");
  const inEnglish = (said: string, line = dolo) => conditionInEnglish({ ...line, condition: { ...line.condition, text: said } }).text;
  for (const said of ["fever above 101", "if fever not settling", "agar bukhar na utre", "for knee pain", "during periods"]) {
    expect(inEnglish(said)).toBe(said);
  }
  expect(inEnglish("bukhar hone par")).toBe("If there is fever");
  // A reason beside a fixed course is not an "if". Reading it as one once turned three times a day into "only if needed".
  const fixed: MedicineLine = { ...dolo, timing: { ...dolo.timing, text: "3 times a day", value: { kind: "times", perDay: 3 } } };
  expect(inEnglish("for fever", fixed)).toBe("for fever");
});

it("gives a baby's age in months or days, and reads it back", () => {
  expect([0.58, 8 / 12, 10 / 365.25, 1.5, 45].map(ageText)).toEqual(["7 months", "8 months", "10 days", "1 y 6 months", "45 y"]);
  expect(parseAge("8 months")).toBeCloseTo(8 / 12);
  expect(parseAge("10 days")).toBeCloseTo(10 / 365.25);
  expect(parseAge("1 y 6 months")).toBe(1.5);
  expect([parseAge("45"), parseAge("0.5"), parseAge("")]).toEqual([45, 0.5, null]);
  expect([parseAge("abc"), parseAge("130"), parseAge("0"), parseAge("4 5")]).toEqual([undefined, undefined, undefined, undefined]);
});

it("takes a weight only in kg", () => {
  expect([parseWeight("14"), parseWeight("14,5 kg"), parseWeight("")]).toEqual([14, 14.5, null]);
  expect([parseWeight("abc"), parseWeight("22 lbs"), parseWeight("0"), parseWeight("900")]).toEqual(Array(4).fill(undefined));
});

it("asks for a strength only when there is one to choose", () => {
  const atorva = named("repeat", "Atorva");
  const blank = { value: null, text: "", state: "blank" as const, evidence: [] };
  expect(needsStrength({ ...atorva, strength: blank })).toBe(false);
  expect(needsStrength({ ...atorva, strength: { ...blank, question: "Which strength?" } })).toBe(true);
});

it("tells a denied allergy from a real one", () => {
  expect(isDenied("No penicillin allergy")).toBe(true);
  expect(isDenied("Nitrofurantoin")).toBe(false);
  expect(isDenied("Sulfa, rash")).toBe(false);
});

it("names the right weekday", () => {
  expect(dayDate("2026-12-29")).toBe("Tue 29 Dec");
});
