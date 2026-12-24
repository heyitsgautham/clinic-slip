import { expect, it } from "vitest";
import { splitReport, sums, verdictOf, type Result } from "./tested";

const result = (more: Partial<Result>): Result => ({ id: "x", problems: [], ms: 100, ...more });
const silent = result({ problems: [{ type: "wrong", silent: true, what: "Dolo 500, not 650" }], ms: 900 });
const seen = result({ problems: [{ type: "missed", silent: false, what: "food" }], ms: 300 });
const none = result({ problems: [{ type: "missed", silent: false, what: "no answer" }], ms: null, error: "timeout" });

it("never lets a failure pass for a success", () => {
  expect([silent, seen, none, result({})].map(verdictOf)).toEqual(["silent", "seen", "no-answer", "right"]);
  // An error with no problems listed is still not a pass.
  expect(verdictOf(result({ error: "crash" }))).toBe("no-answer");
});

it("counts every case once", () => {
  const s = sums([silent, seen, none, result({}), result({})]);
  expect(s.right + s.silent + s.seen + s.noAnswer).toBe(s.total);
  expect(s).toMatchObject({ total: 5, right: 2, typicalMs: 300, slowMs: 900 });
});

it("opens on the choice and the failures, and loses nothing", () => {
  const parts = ["Tested today.\n\n", "## The choice\nA\n\n", "## What it still gets wrong\nB\n\n", "## Tables\nC\n\n", "## Limits\nD\n"];
  const { first, rest } = splitReport(`# Title\n${parts.join("")}`);
  expect(first).toBe(parts.slice(0, 3).join(""));
  expect(first + rest).toBe(parts.join(""));
});
