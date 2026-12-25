import { expect, it } from "vitest";
import type { Pad } from "@/domain/types";
import { DEFAULT_SETTINGS, hintsFor, learn, toFront, type Settings } from "./settings";
import { blankPatient, newVisit, type Visit } from "./visit";

const visit = (more: Partial<Visit> = {}): Visit => ({
  ...newVisit({ id: "a", date: "2026-12-24", patient: blankPatient("p", "hi") }),
  ...more,
});
const field = (text: string, state = "ok", evidence: unknown[] = []) => ({ value: text, text, state, evidence });
const pad = (medicines: object[]) => ({ medicines }) as unknown as Pad;
const usual = (medicines: string[]): Settings => ({ ...DEFAULT_SETTINGS, habits: { medicines, corrections: {} } });

it("never tells a listener which strength to expect", () => {
  const hints = hintsFor(visit(), usual(["Telma 40", "Glycomet GP1", "Dolo 650 mg", "Calpol", "Augmentin 625 Duo", "12"]));
  expect(hints).toEqual(["Telma", "Glycomet GP1", "Dolo", "Calpol", "Augmentin"]);
});

it("puts the last prescription's names first and stops at fifty", () => {
  const previous = { date: "2026-11-24", patientId: "p", pad: pad([{ name: field("Atorva") }]) };
  const hints = hintsFor(
    visit({ previous }),
    usual(Array.from({ length: 60 }, (_, i) => `Name${String.fromCharCode(97 + (i % 26))}${i > 25 ? "x" : ""}${i > 51 ? "y" : ""}`)),
  );
  expect(hints[0]).toBe("Atorva");
  expect(hints).toHaveLength(50);
});

it("learns a corrected name, and only from the doctor", () => {
  const text = "Omes 20 subah";
  const corrected = visit({
    segments: [{ id: "s", source: "mic", startMs: 0, endMs: 1, text, heard: [] }],
    edits: [{ kind: "field", lineId: "m", field: "name", text: "Omez" }],
  });
  const lines = [{ id: "m", status: "new", name: field("Omez", "doctor", [{ segmentId: "s", start: 0, end: 4 }]), evidence: [] }];
  const after = learn(DEFAULT_SETTINGS, corrected, pad(lines));
  expect(after.habits.corrections).toEqual({ omes: "Omez" });
  expect(after.habits.medicines).toEqual(["Omez"]);
  expect(learn(DEFAULT_SETTINGS, visit(), pad([{ id: "m", status: "taking", name: field("Glycomet") }])).habits.medicines).toEqual([]);
  expect(learn(DEFAULT_SETTINGS, visit(), pad([{ id: "m", status: "new", name: field("Zorvexin", "check") }])).habits.medicines).toEqual(
    [],
  );
});

it("never learns a yes as a medicine", () => {
  const agreed = visit({
    segments: [{ id: "s", source: "mic", startMs: 0, endMs: 1, text: "Telma 80", heard: [] }],
    edits: [{ kind: "field", lineId: "m", field: "name", text: "yes: that is right" }],
  });
  const lines = [{ id: "m", status: "changed", name: field("Telma", "doctor", [{ segmentId: "s", start: 0, end: 5 }]), evidence: [] }];
  const { corrections, medicines } = learn(DEFAULT_SETTINGS, agreed, pad(lines)).habits;
  expect(corrections).toEqual({});
  expect(medicines).toEqual(["Telma"]);
});

it("never learns a medicine the doctor swapped on purpose", () => {
  const swapped = (heard: string, meant: string) => {
    const changed = visit({
      segments: [{ id: "s", source: "mic", startMs: 0, endMs: 1, text: `${heard} 500 BD`, heard: [] }],
      edits: [{ kind: "field", lineId: "m", field: "name", text: meant }],
    });
    const lines = [
      { id: "m", status: "new", name: field(meant, "doctor", [{ segmentId: "s", start: 0, end: heard.length }]), evidence: [] },
    ];
    return learn(DEFAULT_SETTINGS, changed, pad(lines)).habits.corrections;
  };
  expect(swapped("Mox", "Azithral")).toEqual({});
  expect(swapped("Crocin", "Calpol")).toEqual({});
  expect(swapped("zerodal", "Zerodol")).toEqual({ zerodal: "Zerodol" });
  expect(swapped("ओमेज", "Omez")).toEqual({ ओमेज: "Omez" });
});

it("keeps one copy of a word, newest first", () => {
  expect(toFront(["Dolo", "Omez"], "omez")).toEqual(["omez", "Dolo"]);
  expect(toFront(["Dolo"], "  ")).toEqual(["Dolo"]);
});
