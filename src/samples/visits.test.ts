import { describe, expect, it } from "vitest";
import type { Pad } from "@/domain/types";
import { DEFAULT_SETTINGS } from "@/client/visit/settings";
import { buildFor } from "@/client/visit/store";
import { openAsks, openStops } from "@/client/visit/visit";
import { SAMPLES, sampleAfter } from "./visits";

const sample = (id: string) => SAMPLES.find((s) => s.id === id)!.visit;
const padOf = (id: string) => buildFor(sample(id), DEFAULT_SETTINGS);
const line = (pad: Pad, name: string) => pad.medicines.find((m) => m.name.text.startsWith(name))!;

it("shows only words that are really in the sample", () => {
  for (const { visit } of SAMPLES) {
    const quotes = [
      ...visit.proposal.medicines.flatMap((m) => [...m.quotes, ...(m.cancelledBy ? [m.cancelledBy] : [])]),
      ...(["complaints", "history", "allergies", "findings", "diagnosis", "tests", "advice"] as const).flatMap((k) =>
        visit.proposal[k].flatMap((f) => f.quotes),
      ),
      ...(visit.proposal.review?.quotes ?? []),
      ...(visit.proposal.repeatPrevious?.quotes ?? []),
      ...visit.proposal.toldPatient.flatMap((t) => t.quotes),
    ];
    for (const { segmentId, quote } of quotes) {
      expect(visit.segments.find((s) => s.id === segmentId)?.text.toLowerCase(), quote).toContain(quote.toLowerCase());
    }
  }
});

describe("the first sample", () => {
  it("asks one question, about the name heard two ways, and can be printed", () => {
    const pad = padOf("first");
    expect(openStops(pad)).toEqual([]);
    expect(pad.canPrint).toBe(true);
    expect(line(pad, "Omez").name.state).toBe("check");
    expect(line(pad, "Omez").name.choices?.map((c) => c.label)).toEqual([
      expect.stringContaining("Omez"),
      expect.stringContaining("Olmez"),
    ]);
    expect(openAsks(pad)).toBe(1);
  });

  it("keeps the cancelled medicine in view and the old ones apart from the new", () => {
    const status = Object.fromEntries(padOf("first").medicines.map((m) => [m.name.text.split(" ")[0], m.status]));
    expect(status).toEqual({
      Glycomet: "continue",
      Telma: "continue",
      Septran: "cancelled",
      Nitrofurantoin: "new",
      Dolo: "new",
      Omez: "new",
    });
  });

  it("keeps the husband's own tablet off her page, and says so", () => {
    const { tray, medicines } = padOf("first");
    expect(tray.map((t) => [t.text, t.reason])).toEqual([["Main khud Pan 40 leta hoon", "Someone else's medicine"]]);
    expect(medicines.some((m) => m.name.text.startsWith("Pan"))).toBe(false);
  });

  it("stops on the sulfa allergy at the moment it is ordered", () => {
    const atSeptran = sampleAfter(sample("first"), 9);
    expect(openStops(buildFor(atSeptran, DEFAULT_SETTINGS)).map((m) => m.code)).toEqual(["allergy"]);
  });
});

it("writes the whole repeat visit from one sentence and marks the one change", () => {
  const pad = padOf("repeat");
  // A spoken change of dose is confirmed once, because two listeners can agree on a wrong number.
  expect(openAsks(pad)).toBe(1);
  expect(line(pad, "Telma").name.question).toBe("Change Telma to 80 mg?");
  expect(pad.medicines.map((m) => [m.name.text, m.strength.text, m.status])).toEqual(
    expect.arrayContaining([
      ["Telma", "80 mg", "changed"],
      ["Glycomet", "500 mg", "continue"],
      ["Atorva", "10 mg", "continue"],
    ]),
  );
  expect(line(pad, "Telma").previously).toBe("40 mg");
  expect(line(pad, "Telma").timing.text).toBe("1-0-0");
});

it("reads the Tamil visit without a question", () => {
  const pad = padOf("tamil");
  expect(openAsks(pad)).toBe(0);
  expect(line(pad, "Dolo").food.value).toBe("after");
  expect(line(pad, "Cetirizine").timing.text).toBe("0-0-1");
});
