import { expect, it } from "vitest";
import { layOut, paginate, type Sized } from "./paginate";

const block = (key: string, height: number, withNext = false): Sized => ({ key, height, withNext });

it("puts both halves on one sheet when they fit", () => {
  expect(layOut([block("a", 40)], [block("p", 40)], 100)).toEqual([{ chemist: ["a"], patient: ["p"] }]);
});

it("gives the patient's half its own sheet when they don't", () => {
  expect(layOut([block("a", 70)], [block("p", 40)], 100)).toEqual([
    { chemist: ["a"], patient: [] },
    { chemist: [], patient: ["p"] },
  ]);
});

it("never drops, repeats or splits a medicine", () => {
  const many = Array.from({ length: 23 }, (_, i) => block(`m${i}`, 17));
  const sheets = paginate(many, 100);
  expect(sheets.flat()).toEqual(many.map((b) => b.key));
  for (const sheet of sheets) expect(sheet.length * 17).toBeLessThanOrEqual(100);
});

it("keeps a heading with the line after it", () => {
  expect(paginate([block("a", 60), block("h", 20, true), block("m", 30)], 100)).toEqual([["a"], ["h", "m"]]);
});

it("still prints a block taller than the sheet", () => {
  expect(paginate([block("a", 10), block("huge", 500), block("b", 10)], 100)).toEqual([["a"], ["huge"], ["b"]]);
});
