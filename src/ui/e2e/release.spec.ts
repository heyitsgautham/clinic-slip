import { expect, test, type Page } from "@playwright/test";
import type { ExtractRequest, Proposal } from "@/domain/types";
import { fact, finish, name, newPatient, order, paper, printButton, reader, said, sheet, type } from "./helpers";

// Faults a release tester found on 25 December 2026. The answers are recorded here, so nothing goes to a real reader.

const ORDERS: [quote: string, name: string, more: Parameters<typeof order>[3]][] = [
  ["Tab Telma 40 OD 30 days", "Telma", { strength: "40", timing: "OD", duration: "30 days" }],
  ["Tab Augmentin 625 1-0-1 5 days", "Augmentin", { strength: "625", timing: "1-0-1", duration: "5 days" }],
  ["Tab Bactrim DS BD 5 days", "Bactrim DS", { timing: "BD", duration: "5 days" }],
  ["Tab Dolo 650 TDS 3 days", "Dolo", { strength: "650", timing: "TDS", duration: "3 days" }],
  ["Tab Shelcal 500 OD 30 days", "Shelcal", { strength: "500", timing: "OD", duration: "30 days" }],
  ["Tab Pan 40 OD 5 days", "Pan", { strength: "40", timing: "OD", duration: "5 days" }],
  ["Already takes Telna 40 one in the morning", "Telna", { action: "taking", strength: "40", timing: "one in the morning" }],
];
const ALLERGIES = [
  ["Penicillin gives a rash", "Penicillin, rash"],
  ["Allergic to sulfa", "Sulfa"],
  ["Allergic to aspirin", "Aspirin"],
];

const clinic = (r: ExtractRequest): Partial<Proposal> => ({
  medicines: ORDERS.flatMap(([quote, nm, more]) => {
    const id = said(r, quote);
    return id ? [order(id, quote, nm, more)] : [];
  }),
  allergies: ALLERGIES.flatMap(([quote, text]) => {
    const id = said(r, quote);
    return id ? [fact(id, quote, text)] : [];
  }),
});

const question = (page: Page) => paper(page).getByRole("region", { name: "Seen before" });
const strip = (page: Page) => paper(page).locator(".patient");
const orders = (page: Page) => paper(page).locator("ol.orders");
const chips = (page: Page) => page.getByRole("navigation", { name: "Pages not finished" });

/** One whole visit, finished. */
async function visit(page: Page, words: string, medicine: RegExp) {
  await newPatient(page);
  await type(page, words);
  await expect(paper(page).getByText(medicine).first()).toBeVisible();
  await finish(page);
  await expect(orders(page).locator("li.med")).toHaveCount(0);
}

test.beforeEach(async ({ page }) => {
  await reader(page, clinic);
  await page.goto("/");
});

test.describe("someone who may have been here before", () => {
  test("holds the print, and shows what is known, until the doctor answers", async ({ page }) => {
    await visit(page, "Asha Bhonsale 47 F. Penicillin gives a rash. Tab Telma 40 OD 30 days.", /Telma/);
    await type(page, "Asha Bhonsale 47 F. Throat pain. Tab Augmentin 625 1-0-1 5 days.");
    await expect(
      orders(page)
        .getByText(/Augmentin/)
        .first(),
    ).toBeVisible();
    await expect(question(page)).toContainText("Is this the same person?");
    await expect(question(page)).toContainText("Penicillin, rash");
    await expect(question(page)).toContainText("Telma 40 mg");
    await expect(printButton(page)).toContainText("1 to check");
    await printButton(page).click();
    await expect(page.locator("dialog.handover")).toBeHidden();
    // The browser's own print command is held too.
    await page.emulateMedia({ media: "print" });
    await expect(page.getByText(/Nothing was printed/)).toBeVisible();
    await page.emulateMedia({ media: "screen" });

    await question(page)
      .getByRole("button", { name: /^Same person/ })
      .click();
    await expect(question(page)).toHaveCount(0);
    await expect(paper(page).locator("[data-stop]")).toContainText("Allergy recorded");
  });

  test("brings nothing across when it is someone else", async ({ page }) => {
    await visit(page, "Asha Bhonsale 47 F. Penicillin gives a rash. Tab Telma 40 OD 30 days.", /Telma/);
    await type(page, "Asha Bhonsale 47 F. Throat pain. Tab Augmentin 625 1-0-1 5 days.");
    await question(page).getByRole("button", { name: "Someone else" }).click();
    await expect(question(page)).toHaveCount(0);
    await expect(paper(page).getByText(/Penicillin|Telma/)).toHaveCount(0);
    await printButton(page).click();
    await expect(sheet(page).first()).toBeVisible();
    await expect(sheet(page).getByText(/Penicillin|Telma/)).toHaveCount(0);
  });

  test("lists every person with that name, not only the latest", async ({ page }) => {
    await visit(page, "Sunita Devi 45 F. Allergic to sulfa. Tab Telma 40 OD 30 days.", /Telma/);
    await type(page, "Sunita Devi 45 F. Allergic to aspirin. Tab Pan 40 OD 5 days.");
    await question(page).getByRole("button", { name: "Someone else" }).click();
    await finish(page);
    await type(page, "Sunita Devi 45 F. Tab Bactrim DS BD 5 days.");
    const people = question(page).getByRole("listitem");
    await expect(people).toHaveCount(2);
    await expect(people.filter({ hasText: "Sulfa" })).toContainText("Telma 40 mg");
    await expect(people.filter({ hasText: "Aspirin" })).toContainText("Pan 40 mg");
    for (const one of await people.all()) await expect(one).toContainText(/was here on \d+ \w{3}/);
    await expect(printButton(page)).toContainText("1 to check");
    await people
      .filter({ hasText: "Sulfa" })
      .getByRole("button", { name: /^Same person/ })
      .click();
    await expect(paper(page).locator(".allergy")).toContainText("Sulfa");
    await expect(paper(page).locator(".allergy")).not.toContainText("Aspirin");
    await expect(paper(page).locator("[data-stop]")).toContainText("Allergy recorded");
  });

  test("is offered when the name was heard a little differently, and never assumed", async ({ page }) => {
    await visit(page, "Asha Bhonsale 47 F. Penicillin gives a rash. Tab Telma 40 OD 30 days.", /Telma/);
    await type(page, "Asha Bhosle 47 F. Tab Augmentin 625 1-0-1 5 days.");
    await expect(question(page)).toContainText("Asha Bhonsale");
    await expect(question(page)).toContainText("Penicillin, rash");
    await expect(paper(page).locator(".allergy")).toContainText("not asked yet");
    // Another age is another person, when the name isn't the same either.
    await newPatient(page);
    await type(page, "Asha Bhosle 19 F. Tab Dolo 650 TDS 3 days.");
    await expect(orders(page).getByText(/Dolo/).first()).toBeVisible();
    await expect(question(page)).toHaveCount(0);
  });
});

test.describe("two tabs", () => {
  const second = async (page: Page) => {
    const other = await page.context().newPage();
    await reader(other, clinic);
    await other.goto("/");
    await expect(paper(other)).toBeVisible();
    return other;
  };

  test("never overwrite each other's pages", async ({ page }) => {
    await newPatient(page);
    await type(page, "Asha Bhonsale 47 F. Tab Telma 40 OD 30 days.");
    await expect(orders(page).getByText(/Telma/).first()).toBeVisible();
    const other = await second(page);
    await newPatient(other);
    await type(other, "Ramu Naik 60 M. Tab Pan 40 OD 5 days.");
    await expect(orders(other).getByText(/Pan/).first()).toBeVisible();

    await type(page, "Tab Shelcal 500 OD 30 days.");
    await expect(
      orders(page)
        .getByText(/Shelcal/)
        .first(),
    ).toBeVisible();
    await other.reload();
    await expect(strip(other)).toContainText("Ramu Naik");
    await expect(orders(other).getByText(/Pan/).first()).toBeVisible();
    await expect(chips(other).getByRole("button", { name: /Asha Bhonsale/ })).toHaveCount(1);
    await page.reload();
    await expect(strip(page)).toContainText("Asha Bhonsale");
    await expect(chips(page).getByRole("button", { name: /Ramu Naik/ })).toHaveCount(1);

    // The copy the other tab opens has everything added since.
    await chips(other)
      .getByRole("button", { name: /Asha Bhonsale/ })
      .click();
    await expect(
      orders(other)
        .getByText(/Shelcal/)
        .first(),
    ).toBeVisible();
  });

  test("say so when both have the same page, and keep every line of both", async ({ page }) => {
    await newPatient(page);
    await type(page, "Asha Bhonsale 47 F. Tab Telma 40 OD 30 days.");
    await expect(orders(page).getByText(/Telma/).first()).toBeVisible();
    const other = await second(page);
    await chips(other)
      .getByRole("button", { name: /Asha Bhonsale/ })
      .click();
    for (const tab of [page, other]) await expect(tab.getByText("This page is open in another tab too.")).toBeVisible();

    await type(page, "Tab Shelcal 500 OD 30 days.");
    await type(other, "Tab Pan 40 OD 5 days.");
    for (const tab of [page, other]) {
      for (const medicine of [/Telma/, /Shelcal/, /Pan/]) await expect(orders(tab).getByText(medicine).first()).toBeVisible();
    }
    // The same value changed twice: the later one stands, in both.
    const strength = async (tab: Page, days: string) => {
      await orders(tab).getByRole("button", { name: /Telma/ }).first().click();
      const panel = tab.locator("dialog.panel");
      await panel.getByRole("button", { name: /How long/ }).click();
      await panel.getByRole("button", { name: days }).click();
      await panel.getByRole("button", { name: "Close" }).click();
    };
    await strength(page, "5 days");
    await expect(orders(other).locator("li.med", { hasText: "Telma" })).toContainText("5 days");
    await strength(other, "7 days");
    for (const tab of [page, other]) await expect(orders(tab).locator("li.med", { hasText: "Telma" })).toContainText("7 days");

    await newPatient(other);
    await expect(page.getByText("This page is open in another tab too.")).toHaveCount(0);
  });

  test("lose nothing when both save at the same moment", async ({ page }) => {
    await newPatient(page);
    await type(page, "Asha Bhonsale 47 F. Tab Telma 40 OD 30 days.");
    await expect(orders(page).getByText(/Telma/).first()).toBeVisible();
    const other = await second(page);
    await chips(other)
      .getByRole("button", { name: /Asha Bhonsale/ })
      .click();
    const add = async (tab: Page, medicines: string[]) => {
      for (const medicine of medicines) {
        await tab.getByRole("button", { name: "Add a medicine" }).click();
        await tab.getByLabel("Medicine line").fill(`${medicine} OD 5 days`);
        await tab.getByRole("button", { name: "Add", exact: true }).click();
      }
    };
    const [here, there] = [
      ["Shelcal 500", "Pan 40", "Dolo 650"],
      ["Azithral 500", "Cetzine 10", "Ecosprin 75"],
    ];
    await Promise.all([add(page, here), add(other, there)]);
    for (const tab of [page, other]) await expect(orders(tab).locator("li.med")).toHaveCount(7);
    await Promise.all([page.reload(), other.reload()]);
    for (const tab of [page, other]) await expect(orders(tab).locator("li.med")).toHaveCount(7);
  });

  test("know about a patient the other one finished", async ({ page }) => {
    const other = await second(page);
    await newPatient(other);
    await visit(page, "Asha Bhonsale 47 F. Penicillin gives a rash. Tab Telma 40 OD 30 days.", /Telma/);
    await type(other, "Asha Bhonsale 47 F. Tab Augmentin 625 1-0-1 5 days.");
    await expect(question(other)).toContainText("Penicillin, rash");
    await expect(printButton(other)).toContainText("1 to check");
  });

  test("let go of a page that was finished in the other one", async ({ page }) => {
    await newPatient(page);
    await type(page, "Asha Bhonsale 47 F. Tab Telma 40 OD 30 days.");
    await expect(orders(page).getByText(/Telma/).first()).toBeVisible();
    const other = await second(page);
    await chips(other)
      .getByRole("button", { name: /Asha Bhonsale/ })
      .click();
    await expect(orders(other).getByText(/Telma/).first()).toBeVisible();
    await finish(page);
    await expect(orders(other).locator("li.med")).toHaveCount(0);
    await expect(other.getByText("That page was finished in another tab.")).toBeVisible();
    await other.reload();
    await expect(orders(other).locator("li.med")).toHaveCount(0);
    await expect(chips(other)).toHaveCount(0);
  });
});

test("pages saved by the release before this one are all still there", async ({ page }) => {
  await newPatient(page);
  await type(page, "Asha Bhonsale 47 F. Tab Telma 40 OD 30 days.");
  await expect(orders(page).getByText(/Telma/).first()).toBeVisible();
  await newPatient(page);
  await type(page, "Ramu Naik 60 M. Tab Pan 40 OD 5 days.");
  await expect(orders(page).getByText(/Pan/).first()).toBeVisible();
  // Put them back the way the earlier release kept them: the open one in one record, the rest in another.
  await page.evaluate(async () => {
    const wait = <T>(r: IDBRequest<T>) => new Promise<T>((done) => (r.onsuccess = () => done(r.result)));
    const db = await wait(indexedDB.open("parcha-pad"));
    const kv = () => db.transaction("kv", "readwrite").objectStore("kv");
    const range = IDBKeyRange.bound("page:", "page:\uffff");
    const saved = (await wait(kv().getAll(range))) as { visit: { id: string; patient: { name: string }; segments: { text: string }[] } }[];
    const [open, waits] = ["Ramu", "Asha"].map((n) => saved.find((r) => r.visit.segments.some((x) => x.text.startsWith(n)))!.visit);
    await wait(kv().delete(range));
    await wait(kv().put({ shape: 1, visit: open }, "visit"));
    await wait(kv().put({ shape: 1, waiting: [waits] }, "waiting"));
    db.close();
    sessionStorage.clear();
    localStorage.removeItem("parcha-last");
  });
  await page.reload();
  await expect(strip(page)).toContainText("Ramu Naik");
  await expect(orders(page).getByText(/Pan/).first()).toBeVisible();
  await chips(page)
    .getByRole("button", { name: /Asha Bhonsale/ })
    .click();
  await expect(orders(page).getByText(/Telma/).first()).toBeVisible();
  await page.reload();
  await expect(strip(page)).toContainText("Asha Bhonsale");
  await expect(chips(page).getByRole("button", { name: /Ramu Naik/ })).toBeVisible();
});

test("a browser that can't talk between tabs still keeps, finishes and finds pages", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "locks", { value: undefined });
    Object.defineProperty(window, "BroadcastChannel", { value: undefined });
  });
  await page.reload();
  await visit(page, "Asha Bhonsale 47 F. Penicillin gives a rash. Tab Telma 40 OD 30 days.", /Telma/);
  await type(page, "Ramu Naik 60 M. Tab Pan 40 OD 5 days.");
  await expect(orders(page).getByText(/Pan/).first()).toBeVisible();
  await newPatient(page);
  await type(page, "Asha Bhonsale 47 F. Tab Augmentin 625 1-0-1 5 days.");
  await expect(question(page)).toContainText("Penicillin, rash");
  await page.reload();
  await expect(question(page)).toContainText("Penicillin, rash");
  await expect(chips(page).getByRole("button", { name: /Ramu Naik/ })).toBeVisible();
});

test("a double click on Write it on the page opens nothing underneath", async ({ page }) => {
  await newPatient(page);
  await page.getByRole("button", { name: "Type or paste" }).click();
  await page.getByLabel("What was said").fill("Asha Bhonsale 47 F. Tab Telma 40 OD 30 days.");
  await page.getByRole("button", { name: "Write it on the page" }).dblclick();
  await expect(orders(page).getByText(/Telma/).first()).toBeVisible();
  await expect(strip(page)).toContainText("Asha Bhonsale");
  await expect(page.locator("dialog.panel")).toBeHidden();
  await expect(page.locator(".rec-light")).toHaveCount(0);
});

test.describe("the paper", () => {
  const chemist = (page: Page) => sheet(page).locator(".half-chemist");
  const patient = (page: Page) => sheet(page).locator(".half-patient");
  const doubt = "The doctor has something to confirm.";

  test("lists a medicine in doubt under Already taking on both halves, with its dose for the chemist", async ({ page }) => {
    await newPatient(page);
    await type(page, "Asha Bhonsale 47 F. Already takes Telna 40 one in the morning. Tab Dolo 650 TDS 3 days.");
    await expect(paper(page).getByRole("region", { name: "Already taking" })).toBeVisible();
    await printButton(page).click();
    await expect(chemist(page)).toContainText(/Already taking.*Telna to confirm 40.*1-0-0/);
    await expect(patient(page)).toContainText(/Telna.*डॉक्टर से पूछ लें/);
  });

  test("carries a doubt about the whole visit on both halves", async ({ page }) => {
    await newPatient(page);
    await type(page, "Asha Bhonsale 47 F. Tab Dolo 650 TDS 3 days.");
    await expect(orders(page).getByText(/Dolo/).first()).toBeVisible();
    // The age typed and the age heard disagree, which is a question about the visit and not about one line.
    await page.getByRole("button", { name: /Change the patient/ }).click();
    await page.locator("dialog.panel").getByLabel("Age", { exact: true }).fill("60");
    await page.locator("dialog.panel").getByRole("button", { name: "Save" }).click();
    await expect(paper(page).getByText(/Age heard as 47/)).toBeVisible();
    await printButton(page).click();
    await expect(chemist(page)).toContainText(doubt);
    await expect(patient(page)).toContainText("डॉक्टर को एक बात पक्की करनी है।");
  });

  test("says when something marked Look at this is still open, and never holds the print for it", async ({ page }) => {
    await newPatient(page);
    // The reader left this order out, so the rules list it as something to look at.
    await type(page, "Asha Bhonsale 47 F. Tab Dolo 650 TDS 3 days. Tab Amlodipine 5 at night.");
    await expect(page.locator(".tray-important")).toBeVisible();
    await expect(printButton(page)).toHaveText("Print");
    await printButton(page).click();
    await expect(page.locator(".hand-foot")).toContainText("“Heard, not used”");
    await expect(chemist(page)).toContainText(doubt);
    await expect(patient(page)).toContainText("डॉक्टर को एक बात पक्की करनी है।");
    // Once the doctor has looked, neither half says it.
    await page.locator(".handover").getByRole("button", { name: "Back" }).click();
    await page.locator(".tray-tab").click();
    while (await page.locator(".tray-look").count())
      await page.locator(".tray-look").first().getByRole("button", { name: "Leave it out" }).click();
    await page.locator("dialog.panel").getByRole("button", { name: "Close" }).click();
    await printButton(page).click();
    await expect(chemist(page)).toContainText("Dolo");
    await expect(chemist(page)).not.toContainText(doubt);
  });

  test("says when nobody asked about allergies, and shows a blank for a sex nobody said", async ({ page }) => {
    await newPatient(page);
    await name(page, "Asha B.");
    await type(page, "Tab Dolo 650 TDS 3 days.");
    await expect(orders(page).getByText(/Dolo/).first()).toBeVisible();
    await page.getByRole("button", { name: /Change the patient/ }).click();
    await page.locator("dialog.panel").getByLabel("Age", { exact: true }).fill("47");
    await page.locator("dialog.panel").getByRole("button", { name: "Save" }).click();
    await expect(strip(page)).toContainText(/47 y \/ .*sex/);
    await expect(printButton(page)).toHaveText("Print");
    await printButton(page).click();
    await expect(chemist(page)).toContainText("Allergy: not asked");
    await expect(sheet(page).first().locator(".sheet-patient")).toContainText("47 y / Sex ____");
  });
});
