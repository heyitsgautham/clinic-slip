import { expect, it } from "vitest";
import { HARISH_BEFORE, SAMPLES } from "@/samples/visits";
import { changesSince } from "./changes";
import { DEFAULT_SETTINGS } from "./settings";
import { buildFor } from "./store";

it("says what changed since last time, in a few words", () => {
  const { visit } = SAMPLES.find((s) => s.id === "repeat")!;
  const pad = buildFor(visit, DEFAULT_SETTINGS);
  expect(changesSince(HARISH_BEFORE, pad, {})).toEqual(["BP 158/96 to 152/94", "Telma 40 mg to 80 mg"]);
  // A BP typed at the desk today beats the one that was heard.
  expect(changesSince(HARISH_BEFORE, pad, { bp: "138/84" })[0]).toBe("BP 158/96 to 138/84");
});
