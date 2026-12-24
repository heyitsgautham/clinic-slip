import { describe, expect, test } from "vitest";
import { locate, toLines } from "@/server/extract/locate";
import { segmentsOf, split } from "./case";
import { cases } from "./cases";
import { wordsOf } from "./score";

test("there are at least 120 cases, each with its own id", () => {
  expect(cases.length).toBeGreaterThanOrEqual(120);
  expect(new Set(cases.map((c) => c.id)).size).toBe(cases.length);
});
test("practice cases are never held back", () => {
  const halves = split(cases);
  expect(cases.filter((c) => c.id.startsWith("practice-") && halves.get(c.id) !== "tuning")).toEqual([]);
});
// A typing mistake in an expected answer would fail a model that was right.
describe("every expected word is really in the case", () => {
  test.each(cases.map((c) => [c.id, c] as const))("%s", (_, c) => {
    const lines = toLines(segmentsOf(c));
    const said = (spec: string) => wordsOf(spec).some((w) => locate(w, lines) !== null);
    for (const o of c.orders ?? []) {
      if (o.name !== "*") expect(said(o.name), o.name).toBe(true);
      for (const spec of [o.s, o.t, o.d, o.a, o.f, o.side, o.route, o.was]) if (spec) expect(said(spec), `${o.name}: ${spec}`).toBe(true);
    }
    for (const n of [...(c.taking ?? []), ...(c.cancelled ?? []), ...(c.notOrders ?? [])]) expect(said(n), n).toBe(true);
    if (c.review) expect(said(c.review), c.review).toBe(true);
    if (c.newPatient) expect(said(c.newPatient)).toBe(true);
  });
});
