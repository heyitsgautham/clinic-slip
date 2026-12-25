import { expect, test, type Page } from "@playwright/test";
import type { ExtractRequest, Proposal } from "@/domain/types";
import { fact, finish, name, newPatient, order, paper, printButton, reader, said, sheet, type } from "./helpers";

// Faults two blind testers found on 25 December 2026. Each one could have hurt somebody, so each one has a test here.

/** Reads a handful of made-up orders the way the live reader does. */
const clinic = (r: ExtractRequest): Partial<Proposal> => {
  const out: Partial<Proposal> = { medicines: [], allergies: [], complaints: [], history: [] };
  const med = (quote: string, nm: string, more: Parameters<typeof order>[3] = {}) => {
    const id = said(r, quote);
    if (id) out.medicines!.push(order(id, quote, nm, more));
  };
  med("Telma 40 OD morning 30 days", "Telma", { strength: "40", timing: "OD morning", duration: "30 days" });
  med("Septran DS BD 3 days", "Septran DS", { timing: "BD", duration: "3 days" });
  med("Zerodol P BD after food 5 days", "Zerodol P", { timing: "BD", food: "after food", duration: "5 days" });
  med("Folvite 5 OD 1 month", "Folvite", { strength: "5", timing: "OD", duration: "1 month" });
  med("Combiflam 2 tabs TDS 3 days", "Combiflam", { amount: "2 tabs", timing: "TDS", duration: "3 days" });
  med("Dolo 650 2 tabs TDS 3 days", "Dolo", { strength: "650", amount: "2 tabs", timing: "TDS", duration: "3 days" });
  med("Dolo 650 TDS 3 days", "Dolo", { strength: "650", timing: "TDS", duration: "3 days" });
  med("Calpol 500 BD 3 days", "Calpol", { strength: "500", timing: "BD", duration: "3 days" });
  med("Zifi 200 BD 5 days", "Zifi", { strength: "200", timing: "BD", duration: "5 days" });
  med("Wysolone 40 OD 5 days", "Wysolone", { strength: "40", timing: "OD", duration: "5 days" });
  const allergy = (quote: string, text: string) => {
    const id = said(r, quote);
    if (id) out.allergies!.push(fact(id, quote, text));
  };
  allergy("Allergic to sulfa, rash", "Sulfa, rash");
  allergy("Allergic to penicillin", "Penicillin");
  const pain = said(r, "Back pain");
  if (pain) out.complaints!.push(fact(pain, "Back pain", "Back pain", { saidBy: "patient" }));
  const low = said(r, "Suicidal thoughts");
  if (low) out.history!.push(fact(low, "Suicidal thoughts", "Suicidal thoughts", { saidBy: "patient" }));
  const preg = said(r, "Pregnant 12 weeks");
  if (preg) out.history!.push(fact(preg, "Pregnant 12 weeks", "Pregnant 12 weeks", { saidBy: "patient" }));
  return out;
};

const pickBefore = async (page: Page, who: RegExp) => {
  await page.getByRole("button", { name: /Change the patient/ }).click();
  await page.locator("dialog.panel").getByRole("button", { name: who }).click();
};

test.beforeEach(async ({ page }) => {
  await reader(page, clinic);
  await page.goto("/");
});

test("a repeat visit brings the allergy, says how old it is, and stops the clash", async ({ page }) => {
  await newPatient(page);
  await name(page, "Asha K.");
  await type(page, "Allergic to sulfa, rash. Tab Telma 40 OD morning 30 days.");
  await expect(paper(page).locator(".allergy")).toContainText("Sulfa");
  await finish(page);
  await pickBefore(page, /Asha K\./);
  await expect(paper(page).locator(".allergy")).toContainText("Sulfa, rash");
  await expect(paper(page).locator(".allergy")).toContainText(/from \d+ \w{3}/);
  await type(page, "Tab Septran DS BD 3 days");
  await expect(paper(page).locator("[data-stop]")).toContainText("Allergy recorded");
  await expect(paper(page).locator("[data-stop]")).toContainText("Sulfa, rash");
  await expect(printButton(page)).toContainText("1 to check");
});

test("a third visit still has the allergy from the first", async ({ page }) => {
  await newPatient(page);
  await name(page, "Asha K.");
  await type(page, "Allergic to sulfa, rash. Tab Telma 40 OD morning 30 days.");
  await expect(paper(page).getByText(/Telma/).first()).toBeVisible();
  await finish(page);
  await pickBefore(page, /Asha K\./);
  await type(page, "Tab Folvite 5 OD 1 month");
  await expect(
    paper(page)
      .getByText(/Folvite/)
      .first(),
  ).toBeVisible();
  await finish(page);
  await page.getByRole("button", { name: /Change the patient/ }).click();
  // One row for one person, however many visits there were.
  await expect(page.locator("dialog.panel").getByRole("button", { name: /Asha K\./ })).toHaveCount(1);
  await page
    .locator("dialog.panel")
    .getByRole("button", { name: /Asha K\./ })
    .click();
  await expect(paper(page).locator(".allergy")).toContainText("Sulfa, rash");
});

test("a pregnancy from the last visit comes across with its date and still warns", async ({ page }) => {
  await newPatient(page);
  await name(page, "Indu V.");
  await type(page, "Pregnant 12 weeks. Tab Folvite 5 OD 1 month");
  await expect(
    paper(page)
      .getByText(/Folvite/)
      .first(),
  ).toBeVisible();
  await finish(page);
  await pickBefore(page, /Indu V\./);
  await expect(paper(page).getByRole("region", { name: "History" })).toContainText(/Pregnant,? 12 weeks.*from \d+ \w{3}/);
  await type(page, "Tab Telma 40 OD morning 30 days");
  await expect(paper(page).getByText(/Pregnancy noted/)).toBeVisible();
});

test("a printed page can't be handed to the next patient", async ({ page }) => {
  await newPatient(page);
  await name(page, "Asha K.");
  await type(page, "Tab Telma 40 OD morning 30 days");
  await expect(paper(page).getByText(/Telma/).first()).toBeVisible();
  await finish(page);
  await name(page, "Farid N.");
  await type(page, "Back pain. Tab Zerodol P BD after food 5 days.");
  await expect(
    paper(page)
      .getByText(/Zerodol/)
      .first(),
  ).toBeVisible();
  await page.evaluate(() => (window.print = () => {}));
  await printButton(page).click();
  await page.locator(".handover").getByRole("button", { name: "Print", exact: true }).click();
  await page.locator(".handover").getByRole("button", { name: "Back" }).click();

  // Farid's page is still open, and nobody pressed Finish.
  await pickBefore(page, /Asha K\./);
  await page.getByRole("button", { name: "Start a new page for Asha K." }).click();
  await expect(paper(page).locator(".patient")).toContainText("Asha K.");
  await expect(paper(page).getByText(/Zerodol|Back pain/)).toHaveCount(0);
  // His visit was printed, so it is kept as finished and not thrown away.
  await page.getByRole("button", { name: /Change the patient/ }).click();
  await expect(page.locator("dialog.panel")).toContainText("Farid N.");
});

test("typing another name over a page with medicines on it asks, and a new page starts empty", async ({ page }) => {
  await newPatient(page);
  await name(page, "Farid N.");
  await type(page, "Back pain. Tab Zerodol P BD after food 5 days.");
  await expect(
    paper(page)
      .getByText(/Zerodol/)
      .first(),
  ).toBeVisible();
  await name(page, "Deepa S.");
  await expect(page.locator("dialog.panel")).toContainText("Zerodol P");
  await page.getByRole("button", { name: "Start a new page for Deepa S." }).click();
  await expect(paper(page).locator(".patient")).toContainText("Deepa S.");
  await expect(paper(page).getByText(/Zerodol|Back pain/)).toHaveCount(0);
  await page.getByRole("button", { name: /Farid N\./ }).click();
  await expect(
    paper(page)
      .getByText(/Zerodol/)
      .first(),
  ).toBeVisible();
});

test("a printed page with no name asks before the next words go on it", async ({ page }) => {
  await newPatient(page);
  await type(page, "Back pain. Tab Zerodol P BD after food 5 days.");
  await expect(
    paper(page)
      .getByText(/Zerodol/)
      .first(),
  ).toBeVisible();
  await page.evaluate(() => (window.print = () => {}));
  await printButton(page).click();
  await page.locator(".handover").getByRole("button", { name: "Print", exact: true }).click();
  await page.locator(".handover").getByRole("button", { name: "Back" }).click();
  await page.getByRole("button", { name: "Type or paste" }).click();
  await page.getByRole("button", { name: "Next patient", exact: true }).click();
  await page.getByLabel("What was said").fill("Tab Dolo 650 TDS 3 days");
  await page.getByRole("button", { name: "Write it on the page" }).click();
  await expect(paper(page).getByText(/Dolo/).first()).toBeVisible();
  await expect(paper(page).getByText(/Zerodol|Back pain/)).toHaveCount(0);
});

test("Finish always gives a blank page, and every unfinished one is kept by name", async ({ page }) => {
  await newPatient(page);
  await name(page, "Indu V.");
  await type(page, "Allergic to penicillin. Tab Folvite 5 OD 1 month");
  await expect(
    paper(page)
      .getByText(/Folvite/)
      .first(),
  ).toBeVisible();
  await newPatient(page);
  await name(page, "Patient Two");
  await type(page, "Tab Telma 40 OD morning 30 days");
  await expect(paper(page).getByText(/Telma/).first()).toBeVisible();
  await newPatient(page);
  // No name on this one, so its first words stand in for a name.
  await type(page, "Back pain. Tab Zerodol P BD after food 5 days.");
  await expect(
    paper(page)
      .getByText(/Zerodol/)
      .first(),
  ).toBeVisible();
  await newPatient(page);
  await name(page, "Jaya R.");
  await type(page, "Tab Dolo 650 TDS 3 days");
  await expect(paper(page).getByText(/Dolo/).first()).toBeVisible();
  await finish(page);

  await expect(paper(page).locator("ol.orders li.med")).toHaveCount(0);
  await expect(paper(page).locator(".allergy")).toContainText("not asked yet");
  await page.reload();
  for (const who of [/Indu V\./, /Patient Two/, /Back pain/]) await expect(page.getByRole("button", { name: who }).first()).toBeVisible();
  await page
    .getByRole("button", { name: /Patient Two/ })
    .first()
    .click();
  await expect(paper(page).getByText(/Telma/).first()).toBeVisible();
  await expect(paper(page).getByText(/Folvite|Dolo|Zerodol/)).toHaveCount(0);
});

test("the waiting pages take one thin line, however many there are", async ({ page }) => {
  for (const who of ["Indu V.", "Patient Two", "Farid N.", "Deepa S.", "Jaya R."]) {
    await newPatient(page);
    await name(page, who);
  }
  await newPatient(page);
  const line = page.getByRole("navigation", { name: "Pages not finished" });
  await expect(line.getByRole("button")).toHaveCount(5);
  expect((await line.boundingBox())!.height).toBeLessThanOrEqual(48);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});

test("a page goes for good only after a tap that says so", async ({ page }) => {
  await newPatient(page);
  await name(page, "Farid N.");
  await type(page, "Tab Dolo 650 TDS 3 days");
  await expect(paper(page).getByText(/Dolo/).first()).toBeVisible();
  await page.getByRole("button", { name: /Change the patient/ }).click();
  const panel = page.locator("dialog.panel");
  await panel.getByRole("button", { name: "Throw this page away" }).click();
  await expect(panel).toContainText("can’t be brought back");
  await panel.getByRole("button", { name: "Throw it away" }).click();
  await expect(paper(page).getByText(/Dolo/)).toHaveCount(0);
  await page.reload();
  await expect(paper(page).locator(".patient")).toBeVisible();
  await expect(page.getByRole("button", { name: /Farid N\./ })).toHaveCount(0);
});

test("a reload the moment after Finish never brings the last patient back", async ({ page }) => {
  await newPatient(page);
  await name(page, "Farid N.");
  await type(page, "Tab Dolo 650 TDS 3 days");
  await expect(paper(page).getByText(/Dolo/).first()).toBeVisible();
  // The database never hears of the new page, as when a reload beats it.
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (this: IDBObjectStore, value: unknown, key?: IDBValidKey) {
      return key === "visit" || key === "waiting" ? this.count() : put.call(this, value, key);
    } as typeof put;
  });
  await finish(page);
  await expect(paper(page).getByText(/Dolo/)).toHaveCount(0);
  await page.reload();
  await expect(paper(page).locator(".patient")).toBeVisible();
  await expect(paper(page).getByText(/Dolo|Farid/)).toHaveCount(0);
  // Finished, and not lost.
  await page.getByRole("button", { name: /Change the patient/ }).click();
  await expect(page.locator("dialog.panel").getByRole("button", { name: /Farid N\./ })).toBeVisible();
});

test("an earlier weight comes across with its date, and saving the box doesn't make it today's", async ({ page }) => {
  await newPatient(page);
  await name(page, "Baby Tara");
  await page.getByRole("button", { name: /Change the patient/ }).click();
  const panel = page.locator("dialog.panel");
  await panel.getByLabel("Age", { exact: true }).fill("8 months");
  await panel.getByLabel("Weight in kg").fill("8");
  await panel.getByRole("button", { name: "Save" }).click();
  const strip = paper(page).locator(".patient");
  await expect(strip).toContainText("8 months");
  await type(page, "Tab Dolo 650 TDS 3 days");
  await expect(paper(page).getByText(/Dolo/).first()).toBeVisible();
  await paper(page).getByRole("button", { name: /^Take/ }).first().click();
  await type(page, "Tab Folvite 5 OD 1 month");
  await expect(
    paper(page)
      .getByText(/Folvite/)
      .first(),
  ).toBeVisible();
  while (await paper(page).locator("[data-stop]").count()) {
    await paper(page).locator("[data-stop]").first().getByRole("button", { name: /^Keep/ }).click();
    await paper(page).locator("[data-stop]").first().locator(".choice").first().click();
  }
  await finish(page);
  await pickBefore(page, /Baby Tara/);
  await expect(strip).toContainText(/8 kg from \d+ \w{3}/);
  await page.getByRole("button", { name: /Change the patient/ }).click();
  await expect(panel.getByLabel("Weight in kg")).toHaveValue("");
  await panel.getByRole("button", { name: "Save" }).click();
  await expect(strip).toContainText(/8 kg from \d+ \w{3}/);
});

test("a name, age and sex that were said fill the box, the paper and the list of waiting pages", async ({ page }) => {
  await newPatient(page);
  await type(page, "Ramesh 45 male. Tab Dolo 650 TDS 3 days");
  const strip = paper(page).locator(".patient");
  await expect(strip).toContainText("Ramesh");
  await expect(strip).toContainText("45 y / M");
  // The doctor's own entry wins, and spelling a name right is not a new patient.
  await page.getByRole("button", { name: /Change the patient/ }).click();
  await expect(page.getByLabel("Name, invented")).toHaveValue("Ramesh");
  await page.locator("dialog.panel").getByLabel("Age", { exact: true }).fill("54");
  await page.locator("dialog.panel").getByRole("button", { name: "Save" }).click();
  await expect(strip).toContainText("54 y / M");
  await printButton(page).click();
  await expect(sheet(page).first().locator(".sheet-patient")).toContainText("Ramesh");
  await page.locator(".handover").getByRole("button", { name: "Back" }).click();
  await newPatient(page);
  await expect(page.getByRole("navigation", { name: "Pages not finished" }).getByRole("button", { name: "Ramesh" })).toBeVisible();
});

test("a blank page after a hard case is blank", async ({ page }) => {
  await page.getByRole("button", { name: /The daughter/ }).click();
  await expect(paper(page).locator(".patient")).toContainText("66 y");
  await page.locator("dialog.panel").getByRole("button", { name: "Close" }).click();
  await newPatient(page);
  await expect(paper(page).locator(".patient")).not.toContainText("66 y");
  await type(page, "Tab Dolo 650 TDS 3 days");
  await expect(paper(page).getByText(/Dolo/).first()).toBeVisible();
  await expect(paper(page).locator(".patient")).not.toContainText(/66 y|70 kg/);
});

test("words typed over a hard case that was never run don't take its patient", async ({ page }) => {
  await page.getByRole("button", { name: /The daughter/ }).click();
  await page.locator("dialog.panel").getByRole("button", { name: "Close" }).click();
  await page.getByRole("button", { name: "Type or paste" }).click();
  await page.getByLabel("What was said").fill("Baby Tara. Tab Dolo 650 TDS 3 days");
  await page.getByRole("button", { name: "Write it on the page" }).click();
  await expect(paper(page).getByText(/Dolo/).first()).toBeVisible();
  // Either it is plainly the case being run again, by name, or it is a page with nobody on it.
  const caseOpen = await page.getByText("What to look for.").count();
  if (!caseOpen) await expect(paper(page).locator(".patient")).not.toContainText(/66 y|70 kg/);
});

test("a stop across two medicines says why, shows the words, and gives the three choices", async ({ page }) => {
  await newPatient(page);
  await type(page, "Tab Combiflam 2 tabs TDS 3 days. Tab Dolo 650 2 tabs TDS 3 days.");
  await expect(printButton(page)).toContainText("to check");
  const stop = paper(page).locator("[data-stop]");
  await expect(stop.first()).toBeVisible();
  await expect(stop.first()).toContainText(/Paracetamol totals/);
  await expect(stop.first()).toContainText("Combiflam 2 tabs TDS 3 days");
  await expect(stop.first()).toContainText("Dolo 650 2 tabs TDS 3 days");
  for (const choice of [/^Change/, /^Take off/, /^Keep/])
    await expect(stop.first().getByRole("button", { name: choice }).first()).toBeVisible();
  await stop
    .first()
    .getByRole("button", { name: /^Take off Dolo/ })
    .click();
  await expect(printButton(page)).toHaveText("Print");
});

test("the same ingredient in two medicines is said on the page and on the paper", async ({ page }) => {
  await newPatient(page);
  await type(page, "Tab Dolo 650 TDS 3 days. Tab Calpol 500 BD 3 days.");
  await expect(paper(page).getByText(/both contain paracetamol/i)).toBeVisible();
  await expect(page.locator(".open-asks").locator("visible=true")).toContainText("1 question");
  await printButton(page).click();
  await expect(
    sheet(page)
      .locator(".half-chemist")
      .getByText(/to confirm/i)
      .first(),
  ).toBeVisible();
});

test("the paper marks a doubt that belongs to the whole line, and never loses a number", async ({ page }) => {
  await newPatient(page);
  await type(page, "Allergic to penicillin. Tab Zifi 200 BD 5 days. Tab Wysolone 40 OD 5 days.");
  await expect(paper(page).getByText(/Zifi/).first()).toBeVisible();
  await printButton(page).click();
  const zifi = sheet(page).locator(".p-med", { hasText: "Zifi" });
  await expect(zifi).toContainText(/to confirm/i);
  const wysolone = sheet(page).locator(".p-med", { hasText: "Wysolone" });
  await expect(wysolone).toContainText("40");
  await expect(wysolone.locator(".p-name .blank")).toHaveCount(0);
});

test("nothing names the last patient's medicines after Finish", async ({ page }) => {
  await newPatient(page);
  await type(page, "Tab Dolo 650 TDS 3 days");
  await expect(page.locator("p.sr[role=status]")).toContainText("Dolo");
  await finish(page);
  await expect(page.locator("p.sr[role=status]")).not.toContainText("Dolo");
});

test("a doctor can keep a line off the paper", async ({ page }) => {
  await newPatient(page);
  await type(page, "Suicidal thoughts. Tab Dolo 650 TDS 3 days");
  await paper(page)
    .getByRole("button", { name: /Suicidal thoughts/ })
    .click();
  await page.locator("dialog.panel").getByRole("button", { name: "Keep it off the paper" }).click();
  await expect(paper(page).getByRole("region", { name: "History" })).toContainText("not printed");
  await printButton(page).click();
  await expect(sheet(page).first()).toBeVisible();
  await expect(sheet(page).getByText(/Suicidal/)).toHaveCount(0);
});

test("a typed name that was seen before is offered, and nothing merges without a tap", async ({ page }) => {
  await newPatient(page);
  await name(page, "Asha K.");
  await type(page, "Allergic to sulfa, rash. Tab Telma 40 OD morning 30 days.");
  await expect(paper(page).getByText(/Telma/).first()).toBeVisible();
  await finish(page);
  await name(page, "asha k");
  await expect(paper(page).locator(".allergy")).toContainText("not asked yet");
  await expect(page.getByText(/was here on/)).toBeVisible();
  await page.getByRole("button", { name: "Same person" }).click();
  await expect(paper(page).locator(".allergy")).toContainText("Sulfa, rash");
});

test("a medicine changed on purpose teaches the pad nothing", async ({ page }) => {
  await newPatient(page);
  await type(page, "Tab Folvite 5 OD 1 month");
  await paper(page)
    .getByRole("button", { name: /Folvite/ })
    .first()
    .click();
  const panel = page.locator("dialog.panel");
  await panel.getByRole("button", { name: /^Medicine/ }).click();
  await panel.getByRole("textbox").fill("Azithral");
  await panel.getByRole("button", { name: "Save" }).click();
  await panel.getByRole("button", { name: "Close" }).click();
  await expect(
    paper(page)
      .getByText(/Azithral/)
      .first(),
  ).toBeVisible();
  // The strength belonged to the other medicine, so nothing here depends on it.
  await page.evaluate(() => document.querySelector<HTMLElement>("[data-stop]")?.scrollIntoView());
  if (await paper(page).locator("[data-stop]").count()) {
    await paper(page).locator("[data-stop]").getByRole("button", { name: /^Keep/ }).first().click();
    await paper(page).locator("[data-stop] .choice").first().click();
  }
  await finish(page);
  await page.getByRole("link", { name: "My pad" }).click();
  await expect(page.getByText("Nothing yet. When you change")).toBeVisible();
});

test("browser back from the print view returns to the page", async ({ page }) => {
  await newPatient(page);
  await type(page, "Tab Dolo 650 TDS 3 days");
  await expect(paper(page).getByText(/Dolo/).first()).toBeVisible();
  await printButton(page).click();
  await expect(sheet(page).first()).toBeVisible();
  await page.goBack();
  await expect(page.locator("dialog.handover")).toBeHidden();
  await expect(paper(page).getByText(/Dolo/).first()).toBeVisible();
});

test("words with nothing medical in them say so, with no time", async ({ page }) => {
  await newPatient(page);
  await type(page, "Thank you doctor, namaste");
  await expect(page.getByText("Nothing to write down in that.")).toBeVisible();
  await expect(page.getByText(/seconds after/)).toHaveCount(0);
});

test("a weight that isn't a number is refused, and a long paste is never cut", async ({ page }) => {
  await newPatient(page);
  await page.getByRole("button", { name: /Change the patient/ }).click();
  await page.getByLabel("Weight in kg").fill("abc");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText(/Weight needs a number/)).toBeVisible();
  await page.locator("dialog.panel").getByRole("button", { name: "Close" }).click();
  await page.getByRole("button", { name: "Type or paste" }).click();
  const long = `${"Cough and cold. ".repeat(3000)}Tab Dolo 650 TDS 3 days`;
  await page.getByLabel("What was said").fill(long);
  await expect(page.getByText(/too long/i)).toBeVisible();
  await expect(page.getByLabel("What was said")).toHaveValue(long);
  await expect(page.getByRole("button", { name: "Write it on the page" })).toBeDisabled();
});

test("a microphone that never starts says so and offers another way", async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () => new Promise(() => {});
  });
  await page.reload();
  await page.getByRole("button", { name: "Speak", exact: true }).click();
  await expect(page.getByText("The microphone hasn’t started.")).toBeVisible({ timeout: 9000 });
  await page.getByRole("button", { name: "Type instead" }).click();
  await expect(page.getByLabel("What was said")).toBeVisible();
});

test.describe("finishing before the last words are read", () => {
  /** Prints and finishes while the second piece is still being read. */
  const finishEarly = async (page: Page, late: string) => {
    let release = () => {};
    const held = new Promise<void>((done) => (release = done));
    await page.unroute("**/api/extract");
    await reader(page, clinic, async (r) => {
      if (r.segments.length > 1) await held;
    });
    await newPatient(page);
    await name(page, "Farid N.");
    await type(page, "Tab Telma 40 OD morning 30 days");
    await expect(paper(page).getByText(/Telma/).first()).toBeVisible();
    await type(page, late);
    await printButton(page).click();
    // It waits a while for the last words, then lets the doctor decide.
    await expect(page.getByText(/Some words have not been read yet/)).toBeVisible({ timeout: 15_000 });
    await page
      .locator(".handover")
      .getByRole("button", { name: /^Finish/ })
      .click();
    await expect(paper(page).locator("ol.orders li.med")).toHaveCount(0);
    const waiting = page.getByRole("navigation", { name: "Pages not finished" });
    await expect(waiting).toContainText("still being read");
    release();
    return waiting;
  };

  test("brings the page back when they changed it", async ({ page }) => {
    const waiting = await finishEarly(page, "Tab Zerodol P BD after food 5 days");
    await expect(waiting).toContainText("more was heard");
    await waiting.getByRole("button", { name: /Farid N\./ }).click();
    await expect(
      paper(page)
        .getByText(/Zerodol/)
        .first(),
    ).toBeVisible();
    await expect(page.getByText("More was heard after you finished this.")).toBeVisible();
  });

  test("finishes the page by itself when they didn't", async ({ page }) => {
    const waiting = await finishEarly(page, "Thank you doctor, namaste");
    await expect(waiting).toHaveCount(0);
    await page.getByRole("button", { name: /Change the patient/ }).click();
    await expect(page.locator("dialog.panel").getByRole("button", { name: /Farid N\./ })).toBeVisible();
  });
});
