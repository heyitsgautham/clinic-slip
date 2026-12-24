import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";

// A real recording through a pretend microphone: 2 seconds of a sample voice, then quiet.
const DIR = join(__dirname, "../../../.next/e2e-sound");
const WAV = join(DIR, "voice.wav");
mkdirSync(DIR, { recursive: true });
execFileSync("ffmpeg", [
  "-y",
  "-loglevel",
  "error",
  "-i",
  join(__dirname, "../../../public/samples/a10.mp3"),
  "-af",
  "apad=pad_dur=20",
  "-ar",
  "48000",
  WAV,
]);

test.use({
  launchOptions: {
    args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", `--use-file-for-fake-audio-capture=${WAV}`],
  },
});

test("speaking shows the light, writes the line, and signing off deletes the sound", async ({ page }) => {
  const said = "Nitrofurantoin 100, subah shaam";
  await page.route("**/api/listen", async (route) => {
    const body = route.request().postDataBuffer()?.toString("latin1") ?? "";
    const part = (name: string) => new RegExp(`name="${name}"\\r\\n\\r\\n([^\\r]*)`).exec(body)?.[1];
    await route.fulfill({ json: { visitId: part("visitId"), segmentId: part("segmentId"), heard: [{ listener: "sarvam", text: said }] } });
  });
  await page.route("**/api/extract", async (route) => {
    const r = route.request().postDataJSON();
    const order = {
      quotes: [{ segmentId: r.segments[0].id, quote: said }],
      action: "start",
      name: "Nitrofurantoin",
      strength: "100",
      form: null,
      amount: null,
      timing: "subah shaam",
      food: null,
      duration: null,
      condition: null,
      route: null,
      side: null,
      previously: null,
    };
    const proposal = {
      complaints: [],
      history: [],
      allergies: [],
      findings: [],
      diagnosis: [],
      medicines: [order],
      tests: [],
      advice: [],
      review: null,
      repeatPrevious: null,
      toldPatient: [],
      patient: { ageYears: null, weightKg: null, pregnant: null, quotes: [] },
      newPatientAt: null,
    };
    await route.fulfill({ json: { visitId: r.visitId, revision: r.revision, proposal, ms: 5 } });
  });
  const clips = () =>
    page.evaluate(
      () =>
        new Promise<number>((resolve) => {
          const open = indexedDB.open("parcha-sound");
          open.onsuccess = () => {
            const all = open.result.transaction("clips").objectStore("clips").count();
            all.onsuccess = () => resolve(all.result);
          };
        }),
    );

  await page.goto("/");
  await expect(page.getByText("May I record this to write your prescription?")).toHaveCount(0);
  await page.getByRole("button", { name: "Blank page" }).click();
  await expect(page.getByText("May I record this to write your prescription?")).toBeVisible();
  await page.getByRole("button", { name: "Speak", exact: true }).click();
  await expect(page.locator(".rec-light")).toBeVisible();
  await expect(page.getByText("Recording", { exact: true })).toBeVisible();
  // Leaving would hide the light while the microphone is on.
  await expect(page.getByRole("link", { name: "My pad" })).toHaveCount(0);
  const line = page.getByRole("article").getByRole("button", { name: /Nitrofurantoin/ });
  await expect(line).toBeVisible({ timeout: 20_000 });
  await page.getByRole("button", { name: "Finish", exact: true }).click();
  await expect(page.locator(".rec-light")).toHaveCount(0);
  await expect(page.getByText(/seconds after the last word/)).toBeVisible();

  await line.click();
  await page.getByRole("button", { name: "Hear it" }).click();
  await expect(page.locator("dialog.panel").getByRole("button", { name: "Stop" })).toBeVisible();
  await page.locator("dialog.panel").getByRole("button", { name: "Close" }).click();

  expect(await clips()).toBeGreaterThan(0);
  await page.locator(".way-print").click();
  await page
    .locator(".handover")
    .getByRole("button", { name: /^Finish/ })
    .click();
  await expect(page.getByText(/sound and photos are deleted/)).toBeVisible();
  await expect.poll(clips).toBe(0);
});
