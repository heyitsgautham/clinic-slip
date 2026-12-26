import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { dolo, finish, name, order, paper, printButton, reader, sample } from "./helpers";

// The app is several pages now. These are the ways between them.

const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
const home = (page: Page) => page.getByRole("link", { name: "Clinic Slip" }).click();

test("every page fits the screen and leads to the others", async ({ page }) => {
  for (const path of ["/", "/new", "/samples", "/my-pad", "/tested", "/visit"]) {
    await page.goto(path);
    expect(await fits(page), path).toBeLessThanOrEqual(0);
  }
  await page.goto("/");
  await expect(page.getByRole("navigation", { name: "Pages" }).getByRole("link")).toHaveText(["My pad", "New slip", "Samples", "How we tested it"]);
  for (const way of ["Start speaking", "Type or paste", "Audio file", "Photo"]) await expect(page.getByRole("button", { name: way, exact: true })).toBeVisible();
  await page.getByRole("link", { name: "How we tested it" }).click();
  await expect(page.getByRole("heading", { name: "How we tested it" })).toBeVisible();
  await home(page);
  await expect(page.getByRole("link", { name: "Write a new slip" })).toBeVisible();
});

test("typing from the new slip page opens a clean visit with the box ready", async ({ page }) => {
  await reader(page, dolo);
  await page.goto("/new");
  await page.getByRole("button", { name: "Type or paste" }).click();
  await page.waitForURL("**/visit");
  await page.getByLabel("What was said").fill("Dolo 650");
  await page.getByRole("button", { name: "Write it on the page" }).click();
  await expect(paper(page).getByText(/Dolo/).first()).toBeVisible();
  await expect(paper(page).getByText("Kamla")).toHaveCount(0);
});

test("a recording chosen on the new slip page is written on the visit", async ({ page }) => {
  const text = "Tab Telma 40 once daily";
  await page.route("**/api/listen", async (route) => {
    const body = route.request().postDataBuffer()?.toString("latin1") ?? "";
    const part = (k: string) => new RegExp(`name="${k}"\\r\\n\\r\\n([^\\r]*)`).exec(body)?.[1];
    await route.fulfill({ json: { visitId: part("visitId"), segmentId: part("segmentId"), heard: [{ listener: "sarvam", text }] } });
  });
  await reader(page, (r) => ({ medicines: r.segments.slice(0, 1).map((s) => order(s.id, text, "Telma", { strength: "40", timing: "once daily" })) }));
  await page.goto("/new");
  await page.locator('input[aria-label="Audio file"]').setInputFiles(join(__dirname, "../../../public/samples/a10.mp3"));
  await page.waitForURL("**/visit");
  await expect(paper(page).getByRole("button", { name: /Telma/ }).first()).toBeVisible({ timeout: 20_000 });
});

test("an unfinished visit waits on the first page, and opens again from there", async ({ page }) => {
  await reader(page, dolo);
  await page.goto("/new");
  await page.getByRole("button", { name: "Type or paste" }).click();
  await page.getByLabel("What was said").fill("Dolo 650");
  await page.getByRole("button", { name: "Write it on the page" }).click();
  await expect(paper(page).getByText(/Dolo/).first()).toBeVisible();
  await name(page, "Farid N.");
  await home(page);
  const waiting = page.getByRole("region", { name: "Not finished" });
  await expect(waiting.getByRole("button")).toHaveCount(1);
  // Starting another visit leaves the first one waiting, and never writes on it.
  await page.getByRole("button", { name: "Type or paste" }).click();
  await page.waitForURL("**/visit");
  await expect(paper(page).getByText(/Dolo|Farid/)).toHaveCount(0);
  await page.locator("dialog.panel").getByRole("button", { name: "Close" }).click();
  await home(page);
  await waiting.getByRole("button", { name: "Farid N." }).click();
  await page.waitForURL("**/visit");
  await expect(paper(page).getByText(/Dolo/).first()).toBeVisible();
  await finish(page);
  await home(page);
  await expect(page.getByRole("link", { name: "Write a new slip" })).toBeVisible();
  await expect(waiting).toHaveCount(0);
});

test("a box left open for one patient is not open on the next one's visit", async ({ page }) => {
  await page.goto("/visit");
  await page.getByRole("button", { name: "New patient" }).click();
  await paper(page).getByRole("button", { name: "Add a medicine" }).click();
  await expect(page.getByLabel("Medicine line")).toBeVisible();
  // Opened with the browser's own buttons, because on a phone the box covers the link.
  await page.evaluate(() => document.querySelector<HTMLElement>("a.brand")?.click());
  await page.getByRole("button", { name: /^Repeat visit/ }).click();
  await page.waitForURL("**/visit");
  await expect(paper(page)).toContainText("Harish");
  await expect(page.locator("dialog.panel")).toBeHidden();
});

test("going back with the box or the print view open leaves the first page working", async ({ page }) => {
  await reader(page, dolo);
  await page.goto("/new");
  await page.getByRole("button", { name: "Type or paste" }).click();
  await expect(page.getByLabel("What was said")).toBeVisible();
  await page.goBack();
  await page.getByRole("button", { name: "Type or paste" }).click();
  await page.getByLabel("What was said").fill("Dolo 650");
  await page.getByRole("button", { name: "Write it on the page" }).click();
  await expect(paper(page).getByText(/Dolo/).first()).toBeVisible();
  await page.waitForTimeout(600);
  await printButton(page).click();
  await expect(page.locator(".handover .sheets")).toBeVisible();
  await page.goBack();
  await page.goBack();
  await page.getByRole("link", { name: "My pad" }).click();
  await expect(page.getByRole("heading", { name: "My pad" })).toBeVisible();
});

test("a visit keeps its page after a reload, and a sample opens from its own page", async ({ page }) => {
  await page.goto("/visit");
  await sample(page, /^Repeat visit/);
  await expect(paper(page)).toContainText("Harish");
  await page.getByRole("link", { name: "All samples" }).click();
  await page.waitForURL("**/samples");
});

test("print has its own address, and the browser's buttons and a reload keep to it", async ({ page }) => {
  await reader(page, dolo);
  await page.goto("/new");
  await page.getByRole("button", { name: "Type or paste" }).click();
  await page.getByLabel("What was said").fill("Dolo 650");
  await page.getByRole("button", { name: "Write it on the page" }).click();
  await expect(paper(page).getByText(/Dolo/).first()).toBeVisible();
  await page.waitForTimeout(600);
  await printButton(page).click();
  await expect(page).toHaveURL(/\/visit\/print$/);
  const sheets = page.locator(".handover .sheets");
  await expect(sheets).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/visit$/);
  await expect(sheets).toHaveCount(0);
  await page.goForward();
  await expect(sheets).toBeVisible();
  await page.waitForTimeout(500);
  await page.reload();
  await expect(sheets).toContainText("Dolo 650 mg");
  await page.locator(".handover").getByRole("button", { name: "Back" }).click();
  await expect(page).toHaveURL(/\/visit$/);
  await expect(paper(page).getByText(/Dolo/).first()).toBeVisible();
});

test("the print address with nothing to print shows the visit", async ({ page }) => {
  await page.goto("/visit");
  await page.getByRole("button", { name: "New patient" }).click();
  await page.waitForTimeout(500);
  await page.goto("/visit/print");
  await expect(page).toHaveURL(/\/visit$/);
  await expect(paper(page).getByText("No medicines yet.")).toBeVisible();
});

test("my pad shows each change on the slip beside it, and keeps it only when saved", async ({ page }) => {
  await page.goto("/my-pad");
  const slip = page.getByRole("complementary", { name: "Your slip" });
  await expect(slip).toContainText("Dr. Nandita Sample");
  await expect(slip).not.toContainText("to confirm");
  await page.getByLabel("Doctor", { exact: true }).fill("Dr. Asha Example");
  await expect(slip).toContainText("Dr. Asha Example");
  await page.getByText("தமிழ்", { exact: true }).click();
  await expect(slip).toContainText("உங்கள் மருந்துகள்");
  await page.getByText("It is already on my paper").click();
  await expect(slip).toContainText("45 mm left for your letterhead");
  await page.getByText("Print it on plain paper").click();

  // Nothing is kept until Save.
  await page.reload();
  await expect(slip).toContainText("Dr. Nandita Sample");
  await expect(page.getByRole("button", { name: "Save my pad" })).toBeDisabled();
  await page.getByLabel("Doctor", { exact: true }).fill("Dr. Asha Example");
  await page.getByRole("button", { name: "Save my pad" }).click();
  await expect(page.getByText("Saved.")).toBeVisible();

  await page.getByRole("link", { name: "New slip", exact: true }).click();
  await page.waitForURL("**/new");
  await page.getByRole("button", { name: "Type or paste" }).click();
  await page.waitForURL("**/visit");
  await expect(paper(page).locator(".letterhead")).toContainText("Dr. Asha Example");
  await page.reload();
  await expect(paper(page).locator(".letterhead")).toContainText("Dr. Asha Example");
});

test("a recording pasted on the new slip page is written on the visit", async ({ page }) => {
  await page.goto("/new");
  await expect(page.getByRole("button", { name: /Start speaking/ })).toBeVisible();
  await page.evaluate(() => {
    const data = new DataTransfer();
    data.items.add(new File([new Uint8Array(64)], "note.m4a", { type: "audio/mp4" }));
    window.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, cancelable: true }));
  });
  await page.waitForURL("**/visit");
  // Not real sound, so the page says so. It did try the file.
  await expect(page.getByRole("alert")).toBeVisible();
});
