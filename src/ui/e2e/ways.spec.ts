import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page, type Route } from "@playwright/test";
import { fact, finish, newPatient, order, paper, printButton, reader, said, sheet, type } from "./helpers";

// Speech, a sound file and a photo, each from the first tap to the paper, with recorded answers. Runs on a desk and on a phone.

const ROOT = join(__dirname, "../../..");
const DIR = join(ROOT, ".next/e2e-ways");
const VOICE = join(ROOT, "public/samples/a10.mp3");
const WAV = join(DIR, "voice.wav");
mkdirSync(DIR, { recursive: true });
execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", VOICE, "-af", "apad=pad_dur=20", "-ar", "48000", WAV]);

test.use({
  launchOptions: {
    args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", `--use-file-for-fake-audio-capture=${WAV}`],
  },
});

const ASHA = "Asha Bhonsale 47 F. Allergic to aspirin. Tab Telma 40 OD 30 days.";
const STRIP = "ECOSPRIN 75 Aspirin Gastro-resistant Tablets IP 75 mg";

const part = (route: Route, name: string) =>
  new RegExp(`name="${name}"\\r\\n\\r\\n([^\\r]*)`).exec(route.request().postDataBuffer()?.toString("latin1") ?? "")?.[1];

/** The first stretch of sound is Asha's order, and any after it are quiet. */
async function clinic(page: Page) {
  const first = { id: "" };
  await page.route("**/api/listen", async (route) => {
    const segmentId = part(route, "segmentId")!;
    first.id ||= segmentId;
    const text = segmentId === first.id ? ASHA : "";
    await route.fulfill({
      json: { visitId: part(route, "visitId"), segmentId, heard: ["gemini", "deepgram"].map((listener) => ({ listener, text })) },
    });
  });
  await page.route("**/api/photo", async (route) => {
    await route.fulfill({
      json: {
        visitId: part(route, "visitId"),
        segmentId: part(route, "segmentId"),
        text: STRIP,
        medicines: [{ text: "ECOSPRIN 75", readable: true }],
      },
    });
  });
  await reader(page, (r) => {
    const [telma, aspirin, strip] = [said(r, "Tab Telma 40 OD 30 days"), said(r, "Allergic to aspirin"), said(r, "ECOSPRIN 75")];
    return {
      medicines: [
        ...(telma ? [order(telma, "Tab Telma 40 OD 30 days", "Telma", { strength: "40", timing: "OD", duration: "30 days" })] : []),
        ...(strip ? [order(strip, "ECOSPRIN 75", "ECOSPRIN", { action: "taking", strength: "75" })] : []),
      ],
      allergies: aspirin ? [fact(aspirin, "Allergic to aspirin", "Aspirin")] : [],
    };
  });
}

const telma = (page: Page) => paper(page).getByRole("button", { name: /Telma/ }).first();
const status = (page: Page) => page.locator(".status-text");
const strip = (page: Page) => paper(page).locator(".patient");
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

test.beforeEach(async ({ page }) => {
  await clinic(page);
  await page.goto("/visit");
  await newPatient(page);
});

/** What every way in has to end with: the right person, the allergy, the order, a slip that says what it is, and nothing left behind. */
async function toThePaper(page: Page) {
  await expect(strip(page)).toContainText("Asha Bhonsale");
  await expect(strip(page)).toContainText("47 y / F");
  await expect(paper(page).locator(".allergy")).toContainText("Aspirin");
  await expect(page.getByText(/-\d+(\.\d+)? seconds/)).toHaveCount(0);
  expect(await fits(page)).toBeLessThanOrEqual(0);
  await printButton(page).click();
  await expect(sheet(page).first()).toContainText("ALLERGY: Aspirin");
  await expect(sheet(page).locator(".half-chemist").first()).toContainText("Telma 40 mg");
  await expect(sheet(page).first()).toContainText("SAMPLE ONLY. NOT FOR DISPENSING.");
  await page.locator(".handover").getByRole("button", { name: "Back" }).click();
  await page.waitForTimeout(600);
  await finish(page);
  await expect(paper(page).getByText(/Telma|Asha|Aspirin/)).toHaveCount(0);
}

test("speech, from the first tap to the paper", async ({ page }) => {
  await page.getByRole("button", { name: "Speak", exact: true }).click();
  await expect(page.locator(".rec-light")).toBeVisible();
  // The dock is fixed to the screen, so words that run off it never show up as a page that scrolls sideways.
  await expect(status(page)).toContainText("Lines appear a moment after you pause.");
  const right = await status(page).evaluate((el) => el.getBoundingClientRect().right);
  expect(right).toBeLessThanOrEqual(page.viewportSize()!.width);
  await expect(telma(page)).toBeVisible({ timeout: 20_000 });
  await page.getByRole("button", { name: "Finish", exact: true }).click();
  await expect(page.locator(".rec-light")).toHaveCount(0);
  await expect(status(page)).toContainText("seconds after the last sound");
  await telma(page).click();
  const panel = page.locator("dialog.panel");
  await expect(panel.locator("mark").first()).toContainText("Telma 40");
  await expect(panel.getByRole("button", { name: "Hear it" })).toBeVisible();
  await panel.getByRole("button", { name: "Close" }).click();
  await page.waitForTimeout(600);
  await toThePaper(page);
});

test("a sound file, from the first tap to the paper", async ({ page }) => {
  await page.locator('input[type="file"][accept^="audio"]').setInputFiles(VOICE);
  await expect(telma(page)).toBeVisible({ timeout: 20_000 });
  await expect(status(page)).toContainText("seconds after you added it");
  await telma(page).click();
  await expect(page.locator("dialog.panel")).toContainText("From the audio file");
  await page.locator("dialog.panel").getByRole("button", { name: "Close" }).click();
  await page.waitForTimeout(600);
  await toThePaper(page);
});

test("a file that isn't sound says so, and the page still works", async ({ page }) => {
  await page
    .locator('input[type="file"][accept^="audio"]')
    .setInputFiles({ name: "note.mp3", mimeType: "audio/mpeg", buffer: Buffer.from("this is not sound") });
  await expect(page.locator(".notice")).toBeVisible({ timeout: 10_000 });
  await page.locator(".notice").getByRole("button", { name: "Type instead" }).click();
  await page.getByLabel("What was said").fill(ASHA);
  await page.getByRole("button", { name: "Write it on the page" }).click();
  await expect(telma(page)).toBeVisible();
});

test("a photo adds what is already taken, and never an order", async ({ page }) => {
  await type(page, ASHA);
  await expect(telma(page)).toBeVisible();
  const png = await page.locator(".paper").screenshot();
  await page.locator('input[type="file"][accept="image/*"]').setInputFiles({ name: "strip.png", mimeType: "image/png", buffer: png });
  const taking = paper(page).getByRole("region", { name: "Already taking" });
  await expect(taking).toContainText(/ecosprin/i);
  await expect(paper(page).locator("ol.orders")).not.toContainText(/ecosprin/i);
  await expect(status(page)).not.toContainText("seconds");
  await taking
    .getByRole("button", { name: /ecosprin/i })
    .first()
    .click();
  await expect(page.getByAltText("The photo these words were read from")).toBeVisible();
  await page.locator("dialog.panel").getByRole("button", { name: "Close" }).click();
  await page.waitForTimeout(600);
  await toThePaper(page);
});

test("a photo that can't be read says so, and leaves the page as it was", async ({ page }) => {
  await page.unroute("**/api/photo");
  await page.route("**/api/photo", (route) =>
    route.fulfill({ json: { visitId: part(route, "visitId"), segmentId: part(route, "segmentId"), text: " ", medicines: [] } }),
  );
  await type(page, ASHA);
  await expect(telma(page)).toBeVisible();
  const png = await page.locator(".paper").screenshot();
  await page.locator('input[type="file"][accept="image/*"]').setInputFiles({ name: "blur.png", mimeType: "image/png", buffer: png });
  await expect(page.locator(".notice")).toContainText("Nothing could be read in that photo.");
  await expect(paper(page).getByRole("region", { name: "Already taking" })).toHaveCount(0);
  await expect(telma(page)).toBeVisible();
});
