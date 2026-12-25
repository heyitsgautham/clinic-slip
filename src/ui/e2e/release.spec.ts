import { expect, test, type Page } from "@playwright/test";
import type { ExtractRequest, Proposal } from "@/domain/types";
import { fact, finish, moveHand, name, newPatient, order, paper, printButton, reader, said, sheet, type } from "./helpers";

// Faults a release tester found on 25 December 2026. The answers are recorded here, so nothing goes to a real reader.

const ORDERS: [quote: string, name: string, more: Parameters<typeof order>[3]][] = [
  ["Tab Telma 40 OD 30 days", "Telma", { strength: "40", timing: "OD", duration: "30 days" }],
  ["Tab Augmentin 625 1-0-1 5 days", "Augmentin", { strength: "625", timing: "1-0-1", duration: "5 days" }],
  ["Tab Bactrim DS BD 5 days", "Bactrim DS", { timing: "BD", duration: "5 days" }],
  ["Tab Dolo 650 TDS 3 days", "Dolo", { strength: "650", timing: "TDS", duration: "3 days" }],
  ["Tab Shelcal 500 OD 30 days", "Shelcal", { strength: "500", timing: "OD", duration: "30 days" }],
  ["Tab Pan 40 OD 5 days", "Pan", { strength: "40", timing: "OD", duration: "5 days" }],
  ["Tab Ecosprin 75 OD 30 days", "Ecosprin", { strength: "75", timing: "OD", duration: "30 days" }],
  [
    "Hold Glycomet 500 on the day of surgery only",
    "Glycomet",
    { action: "stop", strength: "500", instructions: ["on the day of surgery only"] },
  ],
  ["If giddy, stop Amlong 5", "Amlong", { action: "stop", strength: "5", condition: "If giddy" }],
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
  });

  test("is not asked about when neither the name nor the age is the same", async ({ page }) => {
    await visit(page, "Asha Bhonsale 47 F. Penicillin gives a rash. Tab Telma 40 OD 30 days.", /Telma/);
    await type(page, "Asha Bhosle 19 F. Tab Dolo 650 TDS 3 days.");
    await expect(orders(page).getByText(/Dolo/).first()).toBeVisible();
    await expect(question(page)).toHaveCount(0);
  });
});

test.describe("someone whose page was never finished", () => {
  const aspirin = "Tenzin Lama 40 M. Allergic to aspirin. Tab Telma 40 OD 30 days.";
  const again = "Tenzin Lama 40 M. Tab Ecosprin 75 OD 30 days.";
  const same = (page: Page, known: string | RegExp) =>
    question(page)
      .getByRole("listitem")
      .filter({ hasText: known })
      .getByRole("button", { name: /^Same person/ })
      .click();
  const start = async (page: Page, words: string, medicine: RegExp) => {
    await newPatient(page);
    await type(page, words);
    await expect(orders(page).getByText(medicine).first()).toBeVisible();
  };

  test("is asked about too, with the allergy on that page", async ({ page }) => {
    await start(page, aspirin, /Telma/);
    await start(page, again, /Ecosprin/);
    await expect(question(page)).toContainText("Aspirin");
    await expect(question(page)).toContainText("Telma 40 mg");
    await expect(question(page)).toContainText("has a page that isn’t finished");
    await expect(printButton(page)).toContainText("1 to check");
    await same(page, "Aspirin");
    await expect(question(page)).toHaveCount(0);
    await expect(paper(page).locator(".allergy")).toContainText("Aspirin");
    await expect(paper(page).locator("[data-stop]")).toContainText("Allergy recorded");
    // The other page keeps its own orders, and none of them came here.
    await expect(orders(page).locator("li.med")).toHaveCount(1);
    await expect(chips(page).getByRole("button", { name: /Tenzin Lama/ })).toBeVisible();
  });

  test("brings nothing when it is someone else, and isn't asked about from the other side either", async ({ page }) => {
    await start(page, aspirin, /Telma/);
    await start(page, again, /Ecosprin/);
    await question(page).getByRole("button", { name: "Someone else" }).click();
    await expect(paper(page).locator(".allergy")).toContainText("not asked yet");
    await expect(printButton(page)).toHaveText("Print");
    await chips(page)
      .getByRole("button", { name: /Tenzin Lama/ })
      .click();
    await expect(orders(page).getByText(/Telma/).first()).toBeVisible();
    await expect(question(page)).toHaveCount(0);
  });

  test("keeps every allergy when both an earlier visit and an unfinished page are theirs", async ({ page }) => {
    await visit(page, "Tenzin Lama 40 M. Penicillin gives a rash. Tab Pan 40 OD 5 days.", /Pan/);
    await start(page, aspirin, /Telma/);
    await start(page, again, /Ecosprin/);
    await expect(question(page).getByRole("listitem")).toHaveCount(2);
    await same(page, "Penicillin, rash");
    // The unfinished page may still be theirs, so it is asked about until it has an answer.
    await expect(question(page).getByRole("listitem")).toHaveCount(1);
    await expect(printButton(page)).toContainText("to check");
    await same(page, "Aspirin");
    await expect(question(page)).toHaveCount(0);
    for (const known of ["Penicillin, rash", "Aspirin"]) await expect(paper(page).locator(".allergy")).toContainText(known);
    await expect(paper(page).locator("[data-stop]")).toContainText("Allergy recorded");
  });

  test("passes on an allergy that is heard there only later", async ({ page }) => {
    let release = () => {};
    const held = new Promise<void>((done) => (release = done));
    await page.unroute("**/api/extract");
    await reader(page, clinic, async (r) => {
      if (r.segments.length > 1) await held;
    });
    await start(page, "Tenzin Lama 40 M. Tab Telma 40 OD 30 days.", /Telma/);
    await type(page, "Allergic to aspirin.");
    await start(page, again, /Ecosprin/);
    await expect(question(page)).toContainText("still being read");
    await same(page, "Telma");
    await expect(paper(page).locator("[data-stop]")).toHaveCount(0);
    release();
    await expect(paper(page).locator(".allergy")).toContainText("Aspirin");
    await expect(paper(page).locator("[data-stop]")).toContainText("Allergy recorded");
  });

  test("gets back what was learned on the later page", async ({ page }) => {
    await start(page, aspirin, /Telma/);
    await start(page, "Tenzin Lama 40 M. Allergic to sulfa. Tab Pan 40 OD 5 days.", /Pan/);
    await same(page, "Aspirin");
    await finish(page);
    await chips(page)
      .getByRole("button", { name: /Tenzin Lama/ })
      .click();
    await expect(question(page)).toContainText("Sulfa");
    await same(page, "Sulfa");
    await expect(question(page)).toHaveCount(0);
    for (const known of ["Aspirin", "Sulfa"]) await expect(paper(page).locator(".allergy")).toContainText(known);
  });
});

test.describe("one visit with two people in it", () => {
  const heard = (r: ExtractRequest, list: typeof ORDERS, who?: { quote: string; name: string }): Partial<Proposal> => {
    const id = who && said(r, who.quote);
    return {
      medicines: list.flatMap(([quote, nm, more]) => {
        const at = said(r, quote);
        return at ? [order(at, quote, nm, more)] : [];
      }),
      patient: {
        ...{ ageYears: null, weightKg: null, pregnant: null, sex: null },
        name: id ? who.name : null,
        quotes: id ? [{ segmentId: id, quote: who.quote }] : [],
      },
    };
  };
  const line = (page: Page, medicine: RegExp) => orders(page).locator("li.med", { hasText: medicine });
  const notice = (page: Page) => page.locator(".notice");
  const start = async (page: Page, words: string, answer: (r: ExtractRequest) => Partial<Proposal>) => {
    await page.unroute("**/api/extract");
    await reader(page, answer);
    await newPatient(page);
    await type(page, words);
  };

  // X14 of the second release test, where a husband's antibiotic printed on his wife's sheet.
  const couple = (page: Page) =>
    start(
      page,
      "Doctor: Who is unwell?\nWife: Both of us. I am Hema, 45, and my husband is Prabhu, 50.\n" +
        "Doctor: Hema, you take cetirizine 10 mg at night for 5 days. Prabhu, you take amoxicillin 500 mg three times a day for 5 days.",
      (r) =>
        heard(r, [
          ["cetirizine 10 mg at night for 5 days", "cetirizine", { strength: "10 mg", timing: "at night", duration: "5 days" }],
          [
            "amoxicillin 500 mg three times a day for 5 days",
            "amoxicillin",
            { strength: "500 mg", timing: "three times a day", duration: "5 days" },
          ],
        ]),
    );
  // X17, where a brother's medicine printed on his sister's sheet, with an order for her after it.
  const siblings = (page: Page) =>
    start(
      page,
      "Doctor: Vomiting stopped?\nMother: Yes for Tara. But now her brother Dev has it, he is 4.\n" +
        "Doctor: Give Dev ondansetron syrup 2 mg per 5 ml, 5 ml if vomiting. Give Tara zinc 20 mg once a day for 5 days.",
      (r) =>
        heard(
          r,
          [
            [
              "ondansetron syrup 2 mg per 5 ml, 5 ml if vomiting",
              "ondansetron",
              { strength: "2 mg per 5 ml", form: "syrup", amount: "5 ml", condition: "if vomiting" },
            ],
            ["zinc 20 mg once a day for 5 days", "zinc", { strength: "20 mg", timing: "once a day", duration: "5 days" }],
          ],
          { quote: "Yes for Tara", name: "Tara" },
        ),
    );

  test("holds his medicine off her page, says so, and gives each a page with one tap", async ({ page }) => {
    await couple(page);
    await expect(line(page, /cetirizine/i)).toBeVisible();
    await expect(line(page, /amoxicillin/i)).toHaveCount(0);
    await expect(notice(page)).toContainText("Is this a new patient?");
    await expect(notice(page)).toContainText("Hema’s page keeps what came before “Prabhu, you take amoxicillin");
    await printButton(page).click();
    await expect(sheet(page).getByText(/amoxicillin/i)).toHaveCount(0);
    await expect(sheet(page).locator(".half-chemist")).toContainText("The doctor has something to confirm.");
    await page.locator(".handover").getByRole("button", { name: "Back" }).click();
    await notice(page).getByRole("button", { name: "Start their page here" }).click();
    await expect(notice(page)).toHaveCount(0);
    await expect(orders(page).locator("li.med")).toHaveCount(1);
    await chips(page).getByRole("button").first().click();
    await expect(line(page, /amoxicillin/i)).toBeVisible();
    await expect(paper(page).getByText(/cetirizine|Hema/i)).toHaveCount(0);
    await expect(paper(page).locator(".allergy")).toContainText("not asked yet");
  });

  test("says whose a medicine is on its line and on the paper, when the orders are mixed", async ({ page }) => {
    await siblings(page);
    await expect(line(page, /ondansetron/i)).toContainText("Said for Dev. Whose is it?");
    await expect(line(page, /zinc/i)).not.toContainText("Whose is it?");
    await expect(notice(page)).toContainText("Is some of this for Dev?");
    await printButton(page).click();
    await expect(sheet(page).locator(".p-med", { hasText: /ondansetron/i })).toContainText(/Said for Dev.*to confirm/);
    await expect(sheet(page).locator(".half-patient")).toContainText(/Ondansetron.*डॉक्टर से पूछ लें/i);
  });

  test("moves only his medicine to his page", async ({ page }) => {
    await siblings(page);
    await notice(page).getByRole("button", { name: "Start Dev’s page with it" }).click();
    await expect(notice(page)).toHaveCount(0);
    await expect(orders(page).locator("li.med")).toHaveCount(1);
    await expect(line(page, /zinc/i)).toBeVisible();
    await expect(page.locator(".status-text")).toContainText("moved to Dev’s page");
    await page.reload();
    await chips(page).getByRole("button", { name: /Dev/ }).click();
    await expect(strip(page)).toContainText("Dev");
    await expect(orders(page).locator("li.med")).toHaveCount(1);
    await expect(line(page, /ondansetron/i)).toBeVisible();
    await expect(paper(page).getByText(/zinc|Tara/i)).toHaveCount(0);
  });

  test("keeps it all on one page when the doctor says so", async ({ page }) => {
    await siblings(page);
    await line(page, /ondansetron/i)
      .getByRole("button", { name: "It’s Tara’s" })
      .click();
    await expect(paper(page).getByText("Whose is it?")).toHaveCount(0);
    await expect(orders(page).locator("li.med")).toHaveCount(2);
    await expect(notice(page)).toHaveCount(0);
  });
});

test("the top line says that it can be wrong, in no more lines than before", async ({ page }) => {
  const top = page.locator(".top-note");
  await expect(top).toContainText("Demo. Invented patients only. It can be wrong without warning, so never use a slip from it.");
  await expect(top).toContainText("Sound, words and photos go to outside services to be read.");
  const lines = await top.evaluate((el) => Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight)));
  expect(lines).toBeLessThanOrEqual(3);
});

test("a medicine on hold says Hold, and asks for no dose", async ({ page }) => {
  await newPatient(page);
  await type(page, "Asha Bhonsale 47 F. Hold Glycomet 500 on the day of surgery only.");
  const line = orders(page).locator("li.med", { hasText: "Glycomet" });
  await expect(line.locator(".status")).toHaveText("Hold");
  await expect(line).toContainText("on the day of surgery only");
  await expect(line.locator(".gap")).toHaveCount(0);
  await expect(paper(page).locator(".counts")).toContainText("1 on hold");
  await printButton(page).click();
  const slip = sheet(page).locator(".p-med", { hasText: "Glycomet" });
  await expect(slip).toContainText("Hold");
  await expect(slip.locator(".blank")).toHaveCount(0);
});

test("a stop that depends on something is neither Continue nor Hold", async ({ page }) => {
  await newPatient(page);
  await type(page, "Asha Bhonsale 47 F. If giddy, stop Amlong 5.");
  await expect(
    paper(page)
      .getByText(/If giddy/)
      .first(),
  ).toBeVisible();
  await expect(orders(page).locator(".status")).toHaveCount(0);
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
      await moveHand(tab);
      await panel.getByRole("button", { name: /How long/ }).click();
      await moveHand(tab);
      await panel.getByRole("button", { name: days }).click();
      await moveHand(tab);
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

test("a patient typed in at the instant of a reload is still there", async ({ page }) => {
  await newPatient(page);
  // A busy computer: the database never gets to finish a write before the page is gone.
  await page.evaluate(() => {
    const change = IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction = function (this: IDBDatabase, ...args: Parameters<typeof change>) {
      if (args[1] === "readwrite") return { objectStore: () => ({ get: () => ({}), put: () => ({}), delete: () => ({}) }) } as unknown as IDBTransaction;
      return change.apply(this, args);
    } as typeof change;
  });
  await type(page, "Asha Bhonsale 47 F. Tab Telma 40 OD 30 days.");
  await expect(orders(page).getByText(/Telma/).first()).toBeVisible();
  for (let i = 0; i < 2; i++) {
    await page.reload();
    await expect(strip(page)).toContainText("Asha Bhonsale");
    await expect(orders(page).locator("li.med")).toHaveCount(1);
  }
  expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("parcha-unsaved")))).toEqual([]);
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
    await expect(chemist(page)).toContainText("Allergy not asked");
    await expect(sheet(page).first().locator(".sheet-patient")).toContainText("47 y / Sex ____");
  });
});

test("print waits for one patient's words, and never opens another patient's paper", async ({ page }) => {
  await newPatient(page);
  await type(page, "Ramu Naik 60 M. Tab Pan 40 OD 5 days.");
  await expect(orders(page).getByText(/Pan/).first()).toBeVisible();
  await newPatient(page);
  await type(page, "Asha Bhonsale 47 F. Tab Telma 40 OD 30 days.");
  await expect(orders(page).getByText(/Telma/).first()).toBeVisible();
  let answer = () => {};
  const held = new Promise<void>((go) => (answer = go));
  await page.route("**/api/extract", async (route) => {
    await held;
    await route.fallback();
  });
  await type(page, "Tab Shelcal 500 OD 30 days.");
  await printButton(page).click();
  await chips(page)
    .getByRole("button", { name: /Ramu Naik/ })
    .click();
  await expect(strip(page)).toContainText("Ramu Naik");
  answer();
  await expect(chips(page).getByRole("button", { name: /Asha Bhonsale/ })).toBeVisible();
  await expect(page.locator("dialog.handover")).toBeHidden();
});

test("changing the patient keeps the words being typed for them", async ({ page }) => {
  await page
    .getByRole("button", { name: /Allergic to Dolo/ })
    .first()
    .click();
  await page.getByLabel("What was said").fill("Doctor: Dolo allergy. No Crocin.");
  await page.getByLabel("All of this is the doctor speaking").check();
  await page.getByRole("button", { name: "Change", exact: true }).click();
  await moveHand(page);
  await page.locator("dialog.panel").getByRole("button", { name: "Save" }).click();
  await moveHand(page);
  await page.getByRole("button", { name: "Type or paste" }).click();
  await expect(page.getByLabel("What was said")).toHaveValue("Doctor: Dolo allergy. No Crocin.");
  await expect(page.getByLabel("All of this is the doctor speaking")).toBeChecked();
});

test("a blank page left open overnight takes the new day's date", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-25T22:00:00+05:30") });
  await page.reload();
  await newPatient(page);
  await expect(strip(page)).toContainText("25 Dec 2026");
  await page.clock.setFixedTime(new Date("2026-12-26T09:00:00+05:30"));
  await page.getByRole("button", { name: "Add a medicine" }).click();
  await page.getByLabel("Medicine line").fill("Telma 40 OD 30 days");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(strip(page)).toContainText("26 Dec 2026");
});
