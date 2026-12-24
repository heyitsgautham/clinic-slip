import { expect, it } from "vitest";
import { isInApp, micTrouble } from "./mic";

const CHROME = "Mozilla/5.0 (Linux; Android 15; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36";
const INSTAGRAM =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 400.0.0";
const refused = new DOMException("no", "NotAllowedError");

it("knows a chat app's browser from a real one", () => {
  expect(isInApp(CHROME)).toBe(false);
  expect(isInApp(INSTAGRAM)).toBe(true);
});

it("gives each failure its own way out", () => {
  expect(micTrouble(refused, INSTAGRAM, true)).toMatchObject({ copyLink: true });
  expect(micTrouble(new TypeError("undefined"), CHROME, false)).toMatchObject({ copyLink: true });
  expect(micTrouble(refused, CHROME, true).title).toContain("off for this page");
  expect(micTrouble(new DOMException("", "NotFoundError"), CHROME, true).title).toContain("No microphone");
});
