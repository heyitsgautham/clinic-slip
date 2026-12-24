import { expect, test, type Page, type Route } from "@playwright/test";
import type { ExtractRequest, ProposedMedicine, Proposal } from "@/domain/types";

const NOTHING: Proposal = {
  complaints: [],
  history: [],
  allergies: [],
  findings: [],
  diagnosis: [],
  medicines: [],
  tests: [],
  advice: [],
  review: null,
  repeatPrevious: null,
  toldPatient: [],
  patient: { ageYears: null, weightKg: null, pregnant: null, quotes: [] },
  newPatientAt: null,
};

const order = (segmentId: string, quote: string, name: string, more: Partial<ProposedMedicine> = {}): ProposedMedicine => ({
  quotes: [{ segmentId, quote }],
  action: "start",
  name,
  strength: null,
  form: null,
  amount: null,
  timing: null,
  food: null,
  duration: null,
  condition: null,
  route: null,
  side: null,
  previously: null,
  ...more,
});

/** Stands in for the reader, so these tests are about the page and cost nothing. */
async function reader(
  page: Page,
  answer: (request: ExtractRequest) => Partial<Proposal>,
  before?: (request: ExtractRequest, route: Route) => Promise<boolean | void>,
) {
  await page.route("**/api/extract", async (route) => {
    const request = route.request().postDataJSON() as ExtractRequest;
    if ((await before?.(request, route)) === true) return;
    await route.fulfill({
      json: { visitId: request.visitId, revision: request.revision, proposal: { ...NOTHING, ...answer(request) }, ms: 5 },
    });
  });
}

async function type(page: Page, text: string) {
  await page.getByRole("button", { name: "Type or paste" }).click();
  await page.getByLabel("What was said").fill(text);
  await page.getByRole("button", { name: "Write it on the page" }).click();
}

const paper = (page: Page) => page.getByRole("article", { name: "Prescription" });
const printButton = (page: Page) => page.locator(".way-print");
const dolo = (r: ExtractRequest) => ({
  medicines: r.segments
    .filter((s) => s.text.includes("Dolo 650"))
    .slice(0, 1)
    .map((s) => order(s.id, "Dolo 650", "Dolo", { strength: "650" })),
});

test("opens on a finished visit with no microphone, no login and no call to our server", async ({ page }) => {
  const calls: string[] = [];
  page.on("request", (r) => {
    const url = new URL(r.url());
    if (url.pathname.startsWith("/api/") || url.port !== new URL(test.info().project.use.baseURL!).port) calls.push(r.url());
  });
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () => {
      throw new Error("asked for the microphone");
    };
  });
  await page.goto("/", { waitUntil: "networkidle" });
  await expect(paper(page).getByText("Nitrofurantoin").first()).toBeVisible();
  await expect(paper(page).locator(".allergy-name")).toBeVisible();
  await expect(page.getByText("Invented patients only")).toBeVisible();
  expect(calls).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});

test("a line shows its own words and plays them", async ({ page }) => {
  await page.goto("/");
  await paper(page)
    .getByRole("button", { name: /Nitrofurantoin/ })
    .first()
    .click();
  const panel = page.locator("dialog.panel");
  await expect(panel.locator("mark").first()).toContainText("Nitrofurantoin 100");
  await panel.getByRole("button", { name: "Hear it" }).click();
  await expect(panel.getByRole("button", { name: "Stop" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  await expect(
    paper(page)
      .getByRole("button", { name: /Nitrofurantoin/ })
      .first(),
  ).toBeFocused();
});

test("one tap answers a question, and the page remembers who answered", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".open-asks").locator("visible=true")).toContainText("question");
  const name = paper(page).locator('[data-line*="omez"] .med-title');
  await expect(name.locator(".doubt")).toBeVisible();
  await paper(page).locator('[data-line*="omez"] .choice').filter({ hasText: "OMEPRAZOLE" }).click();
  await expect(name.locator(".doubt")).toHaveCount(0);
  await page.getByRole("button", { name: "Undo the last change" }).click();
  await expect(name.locator(".doubt")).toBeVisible();
});

test("watching a sample ends on the finished page", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /^Watch it/ }).click();
  await expect(page.locator(".caption")).toContainText("Aaiye");
  await expect(paper(page).getByText("Nitrofurantoin")).toHaveCount(0);
  await page.getByRole("button", { name: "Skip to the end" }).click();
  await expect(paper(page).getByText("Nitrofurantoin").first()).toBeVisible();
});

test("a typed order lands on the page and can be put right by hand", async ({ page }) => {
  await reader(page, dolo);
  await page.goto("/");
  await type(page, "Dolo 650");
  const line = paper(page).getByRole("button", { name: /Dolo/ });
  await expect(line).toBeVisible();
  await expect(line).toContainText("days");
  await line.click();
  const panel = page.locator("dialog.panel");
  await panel.getByRole("button", { name: /How long/ }).click();
  await panel.getByRole("button", { name: "5 days" }).click();
  await expect(line).toContainText("5 days");
});

test("a late answer for the last visit never reaches this one", async ({ page }) => {
  let release = () => {};
  const held = new Promise<void>((done) => (release = done));
  await reader(page, dolo, async (r) => {
    if (r.segments[0].text.includes("first")) await held;
  });
  await page.goto("/");
  await type(page, "first visit, Dolo 650");
  await page.getByRole("button", { name: "Blank page" }).click();
  await type(page, "second visit, nothing to give");
  release();
  await expect(page.getByText("A late answer for the last visit came in and was ignored.")).toBeVisible();
  await expect(paper(page).getByText("Dolo")).toHaveCount(0);
});

test("a failed reader keeps the words and lets the doctor place them", async ({ page }) => {
  await reader(page, dolo, async (_, route) => {
    await route.fulfill({ status: 502, json: { error: { code: "down", message: "The reader is not answering. Your words are saved." } } });
    return true;
  });
  await page.goto("/");
  await type(page, "Dolo 650 teen baar");
  await expect(page.getByText("The reader is not answering.")).toBeVisible({ timeout: 10_000 });
  await page.getByText("Place the words by hand").click();
  await page.locator(".unread").getByRole("button", { name: "Medicine" }).click();
  await expect(paper(page).getByText(/Dolo/).first()).toBeVisible();
});

test("a slow reader says so and stays usable", async ({ page }) => {
  await reader(page, dolo, async () => {
    await new Promise((r) => setTimeout(r, 6000));
  });
  await page.goto("/");
  await type(page, "Dolo 650");
  await expect(page.getByText(/^Slow just now/)).toBeVisible({ timeout: 8000 });
  await expect(paper(page).getByText(/Dolo/).first()).toBeVisible({ timeout: 8000 });
});

test("a second patient can be parted from the first", async ({ page }) => {
  await reader(page, (r) => {
    const hello = r.segments.find((s) => s.text.includes("Aaiye"));
    return {
      ...dolo(r),
      newPatientAt: hello && r.segments[0].text.includes("Dolo") ? { segmentId: hello.id, quote: "Aaiye, baithiye" } : null,
    };
  });
  await page.goto("/");
  await type(page, "Dolo 650. Aaiye, baithiye. Pet dard hai.");
  await expect(page.getByText("Is this a new patient?")).toBeVisible();
  await page.getByRole("button", { name: "Start their page here" }).click();
  await expect(page.getByText(/page is not finished/)).toBeVisible();
  await expect(paper(page).getByText(/Dolo/).first()).toBeVisible();
  await page.getByRole("button", { name: "Open it" }).click();
  await expect(paper(page).getByText(/Dolo/)).toHaveCount(0);
});

test("a refused microphone offers another way in", async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException("no", "NotAllowedError"));
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Speak", exact: true }).click();
  await expect(page.getByText("The microphone is off for this page.")).toBeVisible();
  await page.getByRole("button", { name: "Type instead" }).click();
  await expect(page.getByLabel("What was said")).toBeFocused();
});

test.describe("inside a chat app", () => {
  test.use({
    userAgent:
      "Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 400.0.0",
  });
  test("says why there is no microphone and how to get one", async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(navigator, "mediaDevices", { value: undefined }));
    await page.goto("/");
    await page.getByRole("button", { name: "Speak", exact: true }).click();
    await expect(page.getByText("This app’s browser blocks the microphone.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Copy the link" })).toBeVisible();
  });
});

test("typing, changing and printing work with no connection after the first load", async ({ page, context }) => {
  await page.goto("/");
  // Ready once the worker has kept every page and taken over this one.
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller?.state), { timeout: 20_000 }).toBe("activated");
  await context.setOffline(true);
  await page.reload();
  await expect(paper(page)).toBeVisible();
  await page.getByRole("button", { name: "Blank page" }).click();
  await page.getByRole("button", { name: "Add a medicine" }).click();
  await page.getByLabel("Medicine line").fill("Dolo 650 TDS after food 3 days");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(paper(page).getByText(/Dolo/).first()).toBeVisible();
  await expect(page.getByText(/^Offline/)).toBeVisible();
  await printButton(page).click();
  await expect(page.locator(".handover .sheets > .sheet").first()).toBeVisible();
  await expect(page.locator(".handover .sheets > .sheet").getByText("SAMPLE ONLY. NOT FOR DISPENSING.").first()).toBeVisible();
  await page.goto("/my-pad");
  await expect(page.getByRole("heading", { name: "My pad" })).toBeVisible();
  // The fonts came from the device too, or Hindi would fall back to another face.
  expect(await page.evaluate(() => document.fonts.ready.then(() => [...document.fonts].filter((f) => f.status === "error").length))).toBe(
    0,
  );
});

test("finishing a visit clears the page, and the same patient can come back", async ({ page }) => {
  await reader(page, dolo);
  await page.goto("/");
  await type(page, "Dolo 650");
  await expect(paper(page).getByText(/Dolo/).first()).toBeVisible();
  await page.getByRole("button", { name: /Change the patient/ }).click();
  await page.getByLabel("Name, invented").fill("Asha K.");
  await page.getByRole("button", { name: "Save" }).click();
  await printButton(page).click();
  await page
    .locator(".handover")
    .getByRole("button", { name: /^Finish/ })
    .click();
  await expect(page.getByText(/sound and photos are deleted/)).toBeVisible();
  await expect(paper(page).getByText(/Dolo/)).toHaveCount(0);
  await page.reload();
  await page.getByRole("button", { name: /Change the patient/ }).click();
  await page.getByRole("button", { name: /Asha K\./ }).click();
  await expect(paper(page).getByText(/^Since/)).toBeVisible();
});

test("the browser's own print command prints the sheet and nothing else", async ({ page }) => {
  await page.goto("/", { waitUntil: "networkidle" });
  await page.emulateMedia({ media: "print" });
  await expect(page.locator(".screen")).toBeHidden();
  await expect(page.locator(".dock")).toBeHidden();
  await expect(page.locator(".print-only .sheets > .sheet").first()).toBeVisible();
});

test("a long prescription breaks between medicines, and every sheet says it is a sample", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Tamil visit" }).click();
  const names = [
    "Dolo 650",
    "Omez 20",
    "Telma 40",
    "Atorva 10",
    "Glycomet 500",
    "Azithral 500",
    "Pan 40",
    "Calpol 500",
    "Ecosprin 75",
    "Shelcal 500",
    "Montair 10",
    "Allegra 120",
  ];
  for (const name of names) {
    await page.getByRole("button", { name: "Add a medicine" }).click();
    await page.getByLabel("Medicine line").fill(`${name} 1-0-0 after food 5 days`);
    await page.getByRole("button", { name: "Add", exact: true }).click();
  }
  await printButton(page).click();
  const sheets = page.locator(".handover .sheets > .sheet");
  await expect(sheets.first()).toBeVisible();
  await page.waitForTimeout(300);
  const count = await sheets.count();
  expect(count).toBeGreaterThan(2);
  for (let i = 0; i < count; i++) {
    const sheet = sheets.nth(i);
    await expect(sheet.getByText("SAMPLE ONLY. NOT FOR DISPENSING.")).toBeVisible();
    await expect(sheet.getByText("மாதிரி மட்டும்")).toBeVisible();
    // Nothing may run past the foot of the sheet, where it would be cut off in silence.
    expect(await sheet.locator(".sheet-body").evaluate((b) => b.scrollHeight - b.clientHeight)).toBeLessThanOrEqual(1);
  }
  const all = (await sheets.allInnerTexts()).join("\n");
  for (const name of names) expect(all.split(name.split(" ")[0]).length - 1, name).toBeGreaterThanOrEqual(2);
  const pdf = await page.pdf({ preferCSSPageSize: true });
  expect((pdf.toString("latin1").match(/\/Type\s*\/Page\b/g) ?? []).length).toBe(count);
});

test("a question nobody answered is marked on the paper", async ({ page }) => {
  await page.goto("/");
  await printButton(page).click();
  await expect(page.locator(".handover .sheets > .sheet").getByText("to confirm").first()).toBeVisible();
  await expect(page.getByText(/still open/)).toBeVisible();
});

test("someone who has used the pad opens on a page of their own, never the sample", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Blank page" }).click();
  await page.reload();
  await expect(paper(page)).toBeVisible();
  await expect(paper(page).getByText("Nitrofurantoin")).toHaveCount(0);
});

test("erasing leaves nothing behind", async ({ page }) => {
  await reader(page, dolo);
  await page.goto("/");
  await type(page, "Dolo 650");
  await expect(paper(page).getByText(/Dolo/).first()).toBeVisible();
  await page.getByRole("link", { name: "My pad" }).click();
  await page.getByLabel("Doctor", { exact: true }).fill("Dr. Invented Name");
  await page.getByRole("button", { name: "Erase everything" }).click();
  await page.getByRole("button", { name: "Yes, erase it all" }).click();
  await expect(page.getByText("Everything here has been erased.")).toBeVisible();
  await expect(page.getByLabel("Doctor", { exact: true })).toHaveValue("Dr. Nandita Sample");
  await page.goto("/");
  await expect(paper(page).getByText("Nitrofurantoin").first()).toBeVisible();
});

test("a photo of a strip only ever fills what is already taken", async ({ page }) => {
  await reader(page, (r) => {
    const photo = r.segments.find((s) => s.source === "photo");
    return { medicines: photo ? [order(photo.id, "TELMA 40", "TELMA", { action: "taking", strength: "40" })] : [] };
  });
  await page.route("**/api/photo", async (route) => {
    const body = route.request().postDataBuffer()?.toString("latin1") ?? "";
    const part = (name: string) => new RegExp(`name="${name}"\\r\\n\\r\\n([^\\r]*)`).exec(body)?.[1];
    await route.fulfill({
      json: {
        visitId: part("visitId"),
        segmentId: part("segmentId"),
        text: "TELMA 40 Telmisartan Tablets IP 40 mg",
        medicines: [{ text: "TELMA 40", readable: true }],
      },
    });
  });
  await page.goto("/");
  const png = await page.locator(".paper").screenshot();
  await page.locator('input[type="file"][accept="image/*"]').setInputFiles({ name: "strip.png", mimeType: "image/png", buffer: png });
  await expect(paper(page).getByRole("region", { name: "Already taking" })).toBeVisible();
  await expect(paper(page).locator("ol.orders").getByText(/telma/i)).toHaveCount(0);
  await paper(page).getByRole("button", { name: /telma/i }).first().click();
  await expect(page.getByAltText("The photo these words were read from")).toBeVisible();
});
