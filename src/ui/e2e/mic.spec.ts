import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page, type Route } from "@playwright/test";
import { newPatient, order, paper, printButton, reader } from "./helpers";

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

const said = "Nitrofurantoin 100, subah shaam";
const part = (route: Route, name: string) =>
  new RegExp(`name="${name}"\\r\\n\\r\\n([^\\r]*)`).exec(route.request().postDataBuffer()?.toString("latin1") ?? "")?.[1];

/** Stands in for the listener and the reader. `before` can hold an answer back. */
async function clinic(page: Page, before: () => Promise<void> = async () => {}) {
  await page.route("**/api/listen", async (route) => {
    await before();
    await route.fulfill({
      json: { visitId: part(route, "visitId"), segmentId: part(route, "segmentId"), heard: [{ listener: "sarvam", text: said }] },
    });
  });
  await reader(page, (r) => ({
    medicines: r.segments.slice(0, 1).map((s) => order(s.id, said, "Nitrofurantoin", { strength: "100", timing: "subah shaam" })),
  }));
}

const line = (page: Page) => paper(page).getByRole("button", { name: /Nitrofurantoin/ });
const light = (page: Page) => page.locator(".rec-light");
const speak = (page: Page) => page.getByRole("button", { name: "Speak", exact: true }).click();

test("speaking shows the light, writes the line, and signing off deletes the sound", async ({ page }) => {
  await clinic(page);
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

  await page.goto("/visit");
  await expect(page.getByText("May I record this to write your prescription?")).toHaveCount(0);
  await page.getByRole("button", { name: "New patient" }).click();
  await expect(page.getByText("May I record this to write your prescription?")).toBeVisible();
  await page.getByRole("button", { name: "Speak", exact: true }).click();
  await expect(page.locator(".rec-light")).toBeVisible();
  await expect(page.getByText("Recording", { exact: true })).toBeVisible();
  // Leaving would hide the light while the microphone is on.
  await expect(page.getByRole("link", { name: "Clinic Slip" })).toHaveCount(0);
  await expect(line(page)).toBeVisible({ timeout: 20_000 });
  await page.getByRole("button", { name: "Finish", exact: true }).click();
  await expect(page.locator(".rec-light")).toHaveCount(0);
  await expect(page.getByText(/seconds after the last sound/)).toBeVisible();

  await line(page).click();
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

test("a page left while its sound is still on its way keeps every word", async ({ page }) => {
  let release = () => {};
  const held = new Promise<void>((done) => (release = done));
  await clinic(page, () => held);
  await page.goto("/visit");
  await newPatient(page);
  await speak(page);
  await expect(light(page)).toBeVisible();
  await page.waitForTimeout(3500);
  await page.getByRole("button", { name: "Finish", exact: true }).click();
  // The next patient sits down before the first answer is back.
  await newPatient(page);
  const waiting = page.getByRole("navigation", { name: "Pages not finished" });
  await expect(waiting).toContainText("still being read");
  await expect(line(page)).toHaveCount(0);
  release();
  await expect(waiting).not.toContainText("still being read", { timeout: 15_000 });
  await expect(line(page)).toHaveCount(0);
  await waiting.getByRole("button", { name: /Nitrofurantoin/ }).click();
  await expect(line(page)).toBeVisible();
});

test("a reload in the middle of a recording says so, and reads what was saved", async ({ page }) => {
  let release = () => {};
  let held = new Promise<void>((done) => (release = done));
  await clinic(page, () => held);
  await page.goto("/visit");
  await newPatient(page);
  await speak(page);
  await expect(light(page)).toBeVisible();
  await page.waitForTimeout(3500);
  await page.reload();
  const notice = page.locator(".notice");
  await expect(notice).toContainText(
    /Recording stopped\. (\d+ seconds? (was|were) saved and (is|are)|What you said was saved and is) being read\./,
  );
  await expect(light(page)).toHaveCount(0);
  release();
  await expect(line(page)).toBeVisible({ timeout: 15_000 });
  await expect(notice).toContainText("tap Speak to carry on");
  // Nobody timed those words, so no wait is shown for them.
  await expect(page.locator(".status-text")).not.toContainText("seconds");
  await notice.getByRole("button", { name: "OK" }).click();
  await expect(notice).toHaveCount(0);
  await page.reload();
  await expect(line(page)).toBeVisible();
  await expect(notice).toHaveCount(0);
  // Speaking again carries on, on the same page, and no delay is ever negative.
  held = Promise.resolve();
  await speak(page);
  await expect(light(page)).toBeVisible();
  await page.waitForTimeout(3500);
  await page.getByRole("button", { name: "Finish", exact: true }).click();
  await expect(page.locator(".status-text")).toContainText(/\d seconds after the last sound/, { timeout: 15_000 });
  await expect(page.getByText(/-\d/)).toHaveCount(0);
});

test("starting the microphone again puts the notice away", async ({ page }) => {
  await clinic(page);
  await page.goto("/visit");
  await newPatient(page);
  await speak(page);
  await expect(line(page)).toBeVisible({ timeout: 20_000 });
  await page.reload();
  await expect(page.getByText("Recording stopped.")).toBeVisible();
  await speak(page);
  await expect(light(page)).toBeVisible();
  await expect(page.getByText("Recording stopped.")).toHaveCount(0);
});

test("a waiting page gets its words after a reload, without being opened", async ({ page }) => {
  let release = () => {};
  const held = new Promise<void>((done) => (release = done));
  await clinic(page, () => held);
  await page.goto("/visit");
  await newPatient(page);
  await speak(page);
  await expect(light(page)).toBeVisible();
  await page.waitForTimeout(3500);
  // The next patient is called while the microphone is still on.
  await newPatient(page);
  await expect(light(page)).toHaveCount(0);
  const waiting = page.getByRole("navigation", { name: "Pages not finished" });
  await expect(waiting).toContainText("still being read");
  await page.reload();
  await expect(waiting).toContainText("still being read");
  await expect(line(page)).toHaveCount(0);
  release();
  await expect(waiting.getByRole("button", { name: /Nitrofurantoin/ })).toBeVisible({ timeout: 15_000 });
  await expect(waiting).not.toContainText("still being read", { timeout: 15_000 });
  await expect(line(page)).toHaveCount(0);
});

test("finishing in one tab waits for the words another tab is still recording", async ({ page }) => {
  await clinic(page);
  await page.goto("/visit");
  await newPatient(page);
  await page.getByRole("button", { name: "Add a medicine" }).click();
  await page.getByLabel("Medicine line").fill("Telma 40 OD 30 days");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  const telma = (tab: Page) => paper(tab).getByRole("button", { name: /Telma/ }).first();
  await expect(telma(page)).toBeVisible();
  await speak(page);
  await expect(light(page)).toBeVisible();

  const other = await page.context().newPage();
  await clinic(other);
  await other.goto("/visit");
  await other.getByRole("navigation", { name: "Pages not finished" }).getByRole("button").first().click();
  await expect(telma(other)).toBeVisible();
  await printButton(other).click();
  await expect(other.getByText(/Some words have not been read yet/)).toBeVisible();
  await other
    .locator(".handover")
    .getByRole("button", { name: /^Finish/ })
    .click();
  // The page is not signed under the tab that is recording, and its words still land.
  await expect(line(page)).toBeVisible({ timeout: 20_000 });
  await expect(telma(page)).toBeVisible();
});

test("the button on the new slip page starts the microphone on a clean visit", async ({ page }) => {
  await clinic(page);
  await page.goto("/new");
  await page.getByRole("button", { name: /Start speaking/ }).click();
  await page.waitForURL("**/visit");
  await expect(light(page)).toBeVisible();
  await expect(line(page)).toBeVisible({ timeout: 20_000 });
  await page.getByRole("button", { name: "Finish", exact: true }).click();
  await expect(light(page)).toHaveCount(0);
  // Coming back later must not start it again.
  await page.getByRole("link", { name: "Clinic Slip" }).click();
  await expect(page.getByRole("link", { name: "Write a new slip" })).toBeVisible();
  await page.goBack();
  await expect(line(page)).toBeVisible();
  await expect(light(page)).toHaveCount(0);
});
