// What the fourth blind tester found, replayed from the reader's own answers.

import { describe, expect, test } from "vitest";
import { toLines } from "@/server/extract/locate";
import { toProposal } from "@/server/extract/wire";
import raw from "./fixtures/blind4.json";
import { buildPad } from "./pad";
import type { MedicineLine, Pad, Segment } from "./types";

const saved = raw as unknown as Record<string, { words: string; reply: Parameters<typeof toProposal>[0] }>;
const show = (id: string): Pad => {
  const segments: Segment[] = [{ id: "s1", source: "text", startMs: 0, endMs: 0, text: saved[id].words, heard: [] }];
  const patient = { id: "p1", name: "", ageYears: null, sex: null, weightKg: null, vitals: {}, lang: "en" as const };
  return buildPad({ proposal: toProposal(saved[id].reply, toLines(segments)).proposal, segments, patient, previous: null, edits: [], habits: { medicines: [], corrections: {} }, today: "2026-12-25" });
};
const every = (id: string) => Object.keys(saved).filter((k) => k.split("-")[0] === id);
const two = (pad: Pad) => pad.marks.find((m) => m.message.startsWith("Two people were heard."));
const line = (pad: Pad, name: RegExp): MedicineLine => pad.medicines.find((m) => name.test(m.name.text))!;

describe("two people in one visit", () => {
  test.each(["A04", "A10", "A13", "A15"].flatMap(every))("%s asks whose the medicines are", (id) => {
    const pad = show(id);
    expect(two(pad)).toMatchObject({ level: "amber", lineIds: pad.medicines.map((m) => m.id) });
  });
  test("the second child's dose is asked about, and never dropped", () => {
    for (const id of every("A04")) expect(line(show(id), /Ascoril/).amount.question).toBe("5 ml or 2.5 ml?");
  });
  test("an order already said for somebody else is asked about once", () => expect(two(show("A01"))).toBeUndefined());
  test.each(["P08", "P13", "P24", "B01", "B02", "B03", "B10"].flatMap(every))("%s is one patient, and is not asked", (id) => expect(two(show(id))).toBeUndefined());
  test("the next patient's name never goes on this one's slip", () => {
    const reply = { ...saved.A16.reply, patient: { ...saved.A16.reply.patient!, q: ["2|Yes Geeta ji, what happened?"], name: "Geeta" } };
    const segments: Segment[] = [{ id: "s1", source: "text", startMs: 0, endMs: 0, text: saved.A16.words, heard: [] }];
    const patient = { id: "p1", name: "", ageYears: null, sex: null, weightKg: null, vitals: {}, lang: "en" as const };
    const pad = buildPad({ proposal: toProposal(reply, toLines(segments)).proposal, segments, patient, previous: null, edits: [], habits: { medicines: [], corrections: {} }, today: "2026-12-25" });
    expect(pad.who?.name?.text ?? "").not.toMatch(/Geeta/);
  });
});

describe("insulin keeps every dose", () => {
  test.each([
    [/B03/, /Huminsulin/, "22-0-10"],
    [/B02/, /Mixtard/, "24-0-14"],
    [/B01/, /Lantus/, "0-0-12"],
  ] as const)("%s", (ids, name, dose) => {
    for (const id of Object.keys(saved).filter((k) => ids.test(k))) {
      const { timing, asSaid } = line(show(id), name);
      expect(timing).toMatchObject({ text: dose, state: "check", question: `${dose} units?` });
      expect(asSaid?.text).toBeTruthy();
    }
  });
});

describe("words that changed place or fell off", () => {
  test("the day a stop counts from is on the line", () => {
    for (const id of every("B10")) expect(line(show(id), /Metformin/).asSaid?.text).toMatch(/^Angiography on Thursday\. Stop Metformin/);
  });
  test("a tablet to go on with is an order", () => {
    for (const id of every("P47")) expect(show(id).medicines.map((m) => m.status)).toEqual(["continue", "new"]);
  });
  test("the first dose has no condition, and the second one keeps it", () => {
    for (const id of every("P13")) {
      const { condition, asSaid } = line(show(id), /Ondansetron/);
      expect([condition.text, asSaid?.text]).toEqual(["", "repeat after 8 hours only if he vomits again"]);
    }
  });
  test("washing in the morning is no second application", () => {
    for (const id of every("A13")) expect(line(show(id), /Permethrin/).timing.text).toBe("0-0-1");
  });
  test("half an hour is no half tablet", () => expect(line(show("P08"), /Thyronorm/).timing.text).toBe("1-0-0"));
});
