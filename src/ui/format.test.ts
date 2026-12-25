import { expect, it } from "vitest";
import { buildFor } from "@/client/visit/store";
import { DEFAULT_SETTINGS } from "@/client/visit/settings";
import { SAMPLES } from "@/samples/visits";
import type { MedicineLine } from "@/domain/types";
import { conditionInEnglish, countedByTime, dayDate, isDenied } from "./format";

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
  expect(countedByTime(atorva)).toBe(true);
  // Two at night is not what 0-0-1 says, so it must still be shown.
  expect(countedByTime({ ...atorva, amount: { ...atorva.amount, value: { value: 2, unit: "tablet" } } })).toBe(false);
});

it("tells a denied allergy from a real one", () => {
  expect(isDenied("No penicillin allergy")).toBe(true);
  expect(isDenied("Nitrofurantoin")).toBe(false);
  expect(isDenied("Sulfa, rash")).toBe(false);
});

it("names the right weekday", () => {
  expect(dayDate("2026-12-29")).toBe("Tue 29 Dec");
});
