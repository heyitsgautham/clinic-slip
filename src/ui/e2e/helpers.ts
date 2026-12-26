import type { Page, Route } from "@playwright/test";
import type { ExtractRequest, ProposedFact, ProposedMedicine, Proposal } from "@/domain/types";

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

export const order = (segmentId: string, quote: string, name: string, more: Partial<ProposedMedicine> = {}): ProposedMedicine => ({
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
export async function reader(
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

export async function type(page: Page, text: string) {
  await page.getByRole("button", { name: "Type or paste" }).click();
  await page.getByLabel("What was said").fill(text);
  await page.getByRole("button", { name: "Write it on the page" }).click();
}

export const paper = (page: Page) => page.getByRole("article", { name: "Prescription" });
/**
 * On a phone, Print is where the panel's own button was. Two taps on one spot within half a second are a double tap,
 * and the page ignores the second one. A hand takes longer than that to choose another button.
 */
export const moveHand = (page: Page) => page.waitForTimeout(600);

export const printButton = (page: Page) => page.locator(".way-print");
export const dolo = (r: ExtractRequest) => ({
  medicines: r.segments
    .filter((s) => s.text.includes("Dolo 650"))
    .slice(0, 1)
    .map((s) => order(s.id, "Dolo 650", "Dolo", { strength: "650" })),
});

export const fact = (segmentId: string, quote: string, text: string, more: Partial<ProposedFact> = {}): ProposedFact => ({
  quotes: [{ segmentId, quote }],
  text,
  present: true,
  about: "patient",
  saidBy: "doctor",
  ...more,
});

/** Where some words were typed. Undefined when they weren't. */
export const said = (r: ExtractRequest, words: string) => r.segments.find((s) => s.text.includes(words))?.id;

/** From the visit to one of the other pages, the way a person goes: by the name at the top, then the link. */
export async function goByLink(page: Page, link: string) {
  await page.getByRole("link", { name: "Clinic Slip" }).click();
  await page.getByRole("link", { name: link, exact: true }).click();
}

/** Opens a sample or a hard case from the samples page. */
export async function sample(page: Page, title: string | RegExp) {
  await goByLink(page, "Samples");
  await page.waitForURL("**/samples");
  await page.getByRole("button", { name: title }).click();
  await page.waitForURL("**/visit");
}

export const newPatient = (page: Page) => page.getByRole("button", { name: "New patient" }).click();

export async function name(page: Page, patient: string) {
  await page.getByRole("button", { name: /Change the patient/ }).click();
  await page.getByLabel("Name, invented").fill(patient);
  await page.locator("dialog.panel").getByRole("button", { name: "Save" }).click();
}

export async function finish(page: Page) {
  await printButton(page).click();
  await page
    .locator(".handover")
    .getByRole("button", { name: /^Finish/ })
    .click();
}

export const sheet = (page: Page) => page.locator(".handover .sheets > .sheet");
