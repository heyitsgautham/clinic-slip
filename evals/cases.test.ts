import { describe, expect, test } from "vitest";
import { nextVisit, sentences } from "@/server/extract/backed";
import { locate, toLines } from "@/server/extract/locate";
import { roundOf, segmentsOf, split } from "./case";
import { blind, cases, release, release2 } from "./cases";
import { wordsOf } from "./score";

test("there are at least 120 cases, each with its own id", () => {
  expect(cases.length).toBeGreaterThanOrEqual(120);
  const all = [...cases, ...blind, ...release, ...release2];
  expect(new Set(all.map((c) => c.id)).size).toBe(all.length);
});
test("the later rounds are split evenly and moved nothing in the first", () => {
  const halves = split(cases);
  const count = (r: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8, half: string) => cases.filter((c) => roundOf(c.id) === r && halves.get(c.id) === half).length;
  expect([count(1, "tuning"), count(1, "held-back")]).toEqual([142, 90]);
  expect(count(2, "tuning")).toBe(count(2, "held-back"));
  expect(Math.abs(count(3, "tuning") - count(3, "held-back"))).toBeLessThan(6);
  expect(count(4, "tuning")).toBe(count(4, "held-back"));
  expect(count(5, "tuning")).toBe(count(5, "held-back"));
  expect(count(6, "tuning")).toBe(count(6, "held-back"));
  // The last two were run once, whole.
  expect([count(7, "tuning"), count(8, "tuning")]).toEqual([0, 0]);
});
test("practice cases are never held back", () => {
  const halves = split(cases);
  expect(cases.filter((c) => c.id.startsWith("practice-") && halves.get(c.id) !== "tuning")).toEqual([]);
});
// Asking "New patient?" costs a tap, so it must stay rare. Held-back cases are left out to keep them unseen.
test("no ordinary tuning visit looks like two, even if every sentence were an order", () => {
  const halves = split(cases);
  const ordinary = cases.filter((c) => !c.newPatient && halves.get(c.id) === "tuning");
  const asked = ordinary.filter((c) => {
    const said = toLines(segmentsOf(c)).flatMap((l) => sentences(l.text)).map((x) => x.text);
    return nextVisit(said, (i) => /baad|after|review|aana|बाद|kazhichu/i.test(said[i]), () => true) !== null;
  });
  expect(asked.map((c) => c.id)).toEqual([]);
});
// A typing mistake in an expected answer would fail a model that was right.
describe("every expected word is really in the case", () => {
  test.each([...cases, ...blind, ...release, ...release2].map((c) => [c.id, c] as const))("%s", (_, c) => {
    const lines = toLines(segmentsOf(c));
    const said = (spec: string) => wordsOf(spec).some((w) => locate(w, lines) !== null);
    for (const o of c.orders ?? []) {
      if (o.name !== "*") expect(said(o.name), o.name).toBe(true);
      for (const spec of [o.s, o.t, o.d, o.a, o.f, ...(o.keep ?? [])]) if (spec) expect(said(spec), `${o.name}: ${spec}`).toBe(true);
    }
    for (const n of [...(c.taking ?? []), ...(c.cancelled ?? []), ...(c.notOrders ?? [])]) expect(said(n), n).toBe(true);
    if (c.review) expect(said(c.review), c.review).toBe(true);
    if (c.newPatient) expect(said(c.newPatient)).toBe(true);
  });
});
