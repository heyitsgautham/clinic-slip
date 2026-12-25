import { describe, expect, it } from "vitest";
import type { FactLine, Pad } from "@/domain/types";
import { joinPrevious } from "./carry";
import { DEFAULT_SETTINGS } from "./settings";
import { buildFor, peopleSeen } from "./store";
import { blankPatient, newVisit, type Visit } from "./visit";
import { agedBy, couldBe, hasContent, mayBe, mustAsk, pageName, sameName, someoneElseAt, whoIs } from "./who";

const visitOn = (date: string, more: Partial<Visit> = {}): Visit => ({
  ...newVisit({ id: `v-${date}`, date, patient: { ...blankPatient("p1", "hi"), name: "Asha K." } }),
  ...more,
});
const typed = (text: string, id = text): Visit["edits"][number] => ({ kind: "add-medicine", id, text });
const line = (text: string, more: Partial<FactLine> = {}): FactLine => ({ id: text, text, state: "ok", evidence: [], ...more });
const empty = buildFor(visitOn("2026-12-01"), DEFAULT_SETTINGS);
const before = (pad: Partial<Pad>, date = "2026-12-25") => ({ date, patientId: "p1", pad: { ...empty, ...pad } });
const padWith = (text: string) => buildFor(visitOn("2026-12-01", { edits: [typed(text)] }), DEFAULT_SETTINGS);
const after = (pad: Partial<Pad>, more: Partial<Visit> = {}, date?: string) =>
  buildFor(visitOn("2027-01-10", { previous: before(pad, date), ...more }), DEFAULT_SETTINGS);

describe("what a repeat visit brings", () => {
  it("stops a sulfa tablet for someone whose sulfa rash was written down last time", () => {
    const pad = after({ allergies: [line("Sulfa, rash")] }, { edits: [typed("Septran DS BD 3 days")] });
    expect(pad.allergies).toMatchObject([{ text: "Sulfa, rash", since: "2026-12-25", state: "ok" }]);
    expect(pad.medicines[0].marks.some((m) => m.code === "allergy" && m.level === "stop")).toBe(true);
    expect(pad.canPrint).toBe(false);
  });

  it("still stops it when the old line has a no in it", () => {
    const pad = after({ allergies: [line("Sulfa, rash, no swelling")] }, { edits: [typed("Septran DS BD 3 days")] });
    expect(pad.allergies[0].text).toBe("Sulfa, rash, no swelling");
    expect(pad.canPrint).toBe(false);
  });

  it("keeps the first date through every later visit", () => {
    const pad = after({ allergies: [line("Sulfa, rash", { since: "2026-03-02" })] });
    expect(pad.allergies[0].since).toBe("2026-03-02");
  });

  it("keeps an allergy that was in doubt in doubt, and brings no denied one", () => {
    const pad = after({ allergies: [line("Penicillin", { state: "check" }), line("No food allergy")] });
    expect(pad.allergies.map((a) => [a.text, a.state])).toEqual([["Penicillin", "check"]]);
  });

  it("lets the doctor take an old allergy off, or change it", () => {
    const { id } = after({ allergies: [line("Sulfa, rash")] }).allergies[0];
    expect(after({ allergies: [line("Sulfa, rash")] }, { edits: [{ kind: "remove", lineId: id }] }).allergies).toEqual([]);
    const changed = after(
      { allergies: [line("Sulfa, rash")] },
      { edits: [{ kind: "fact", section: "allergies", lineId: id, text: "Aspirin" }] },
    );
    expect(changed.allergies.map((a) => [a.text, a.since])).toEqual([["Aspirin", undefined]]);
  });

  it("warns about a pregnancy from the last visit, and lists none of it as heard today", () => {
    const pad = after({ history: [line("Pregnant, 12 weeks")] }, { edits: [typed("Telma 40 OD 30 days")] });
    expect(pad.history).toMatchObject([{ since: "2026-12-25" }]);
    expect(pad.medicines[0].marks.some((m) => m.message.startsWith("Pregnancy noted"))).toBe(true);
    expect(pad.tray).toEqual([]);
  });

  it("drops a pregnancy that must be over", () => {
    expect(after({ history: [line("Pregnant, 12 weeks")] }, {}, "2026-01-05").history).toEqual([]);
  });

  it("checks a child's dose with the last weight, until today's is known", () => {
    const child = { ...blankPatient("p1", "hi"), ageYears: 2 };
    const order = { patient: child, edits: [typed("Calpol 250 syrup 5 ml TDS 3 days")] };
    const noWeight = (v: Partial<Visit>) => after({}, v).marks.some((m) => m.message.includes("weight not recorded"));
    expect(noWeight(order)).toBe(true);
    expect(noWeight({ ...order, weightFrom: { kg: 12, since: "2026-12-25" } })).toBe(false);
  });
});

describe("two visits that are one person's", () => {
  const from = (date: string, pad: Partial<Pad>) => before(pad, date);
  it("keep every allergy, each with its own date", () => {
    const joined = joinPrevious(
      from("2026-12-01", { allergies: [line("Penicillin, rash"), line("Sulfa", { since: "2025-03-02" })] }),
      from("2026-12-25", { allergies: [line("Aspirin"), line("penicillin, rash")] }),
    );
    expect(joined.pad.allergies.map((a) => [a.text, a.since])).toEqual([
      ["Aspirin", "2026-12-25"],
      ["penicillin, rash", "2026-12-25"],
      ["Sulfa", "2025-03-02"],
    ]);
  });
  it("keep a pregnancy only one of them knows", () => {
    const joined = joinPrevious(from("2026-12-01", { complaints: [line("Pregnant 12 weeks")] }), from("2026-12-25", {}));
    expect(joined.pad.history).toMatchObject([{ text: "Pregnant 12 weeks", since: "2026-12-01" }]);
  });
  it("mean the later one's medicines by the same medicines, unless it has none", () => {
    const [early, late] = [padWith("Pan 40 OD"), padWith("Telma 40 OD")];
    const names = (p: Pad) => p.medicines.map((m) => m.name.text);
    expect(names(joinPrevious(from("2026-12-01", early), from("2026-12-25", late)).pad)).toEqual(["Telma"]);
    expect(names(joinPrevious(from("2026-12-25", late), from("2026-12-01", early)).pad)).toEqual(["Telma"]);
    expect(names(joinPrevious(from("2026-12-01", early), from("2026-12-25", {})).pad)).toEqual(["Pan"]);
  });
});

describe("whose page it is", () => {
  const busy = visitOn("2026-12-25", { edits: [typed("Zerodol P BD")] });
  it("needs a word before a page with anything on it goes to somebody else", () => {
    expect(mustAsk(busy, "Farid N.", { name: "Asha K." })).toBe(true);
    expect(mustAsk(busy, "Farid N.", { name: "Asha K.", patientId: "p2" })).toBe(true);
    expect(mustAsk(busy, "", { name: "Asha K.", patientId: "p2" })).toBe(true);
  });
  it("lets a page be named, corrected in case, or picked for the same name without asking", () => {
    expect(mustAsk(busy, "", { name: "Farid N." })).toBe(false);
    expect(mustAsk(busy, "farid n", { name: "Farid N." })).toBe(false);
    expect(mustAsk(busy, "Asha K.", { name: "asha k", patientId: "p2" })).toBe(false);
    expect(mustAsk(visitOn("2026-12-25"), "", { name: "Asha K.", patientId: "p2" })).toBe(false);
  });
  it("asks even about a first name once the page was printed", () => {
    expect(mustAsk({ ...busy, printedAt: "2026-12-25T10:00:00Z" }, "", { name: "Asha K." })).toBe(true);
  });
  it("counts an earlier slip as something on the page, because its allergies are", () => {
    expect(hasContent(visitOn("2026-12-25", { previous: before({}) }))).toBe(true);
    expect(hasContent(visitOn("2026-12-25"))).toBe(false);
  });
});

it("fills the patient box from what was said, and the doctor's own entry wins", () => {
  const visit = { ...visitOn("2026-12-25"), patient: blankPatient("p1", "hi") };
  const said = <T>(value: T, text: string, state: "ok" | "check" = "ok") => ({ value, text, state, evidence: [] });
  const who = { name: said("Ramesh", "Ramesh"), ageYears: said(45, "45"), sex: said("M" as const, "M", "check"), weightKg: said(70, "70") };
  expect(whoIs(visit, { who })).toMatchObject({ name: "Ramesh", ageYears: 45, sex: "M", weightKg: 70, doubt: { sex: true, name: false } });
  const own = { ...visit, patient: { ...visit.patient, name: "Rakesh", ageYears: 54, sex: "M" as const } };
  expect(whoIs(own, { who })).toMatchObject({ name: "Rakesh", ageYears: 54, doubt: { sex: false } });
});

it("shows an old weight only while there is none from today, with its date", () => {
  const visit = visitOn("2026-12-25", { weightFrom: { kg: 12, since: "2026-06-01" } });
  expect(whoIs(visit, {})).toMatchObject({ weightKg: 12, weightSince: "2026-06-01" });
  expect(whoIs({ ...visit, patient: { ...visit.patient, weightKg: 13 } }, {})).toMatchObject({ weightKg: 13, weightSince: undefined });
});

describe("somebody else sitting down", () => {
  const saying = (text: string, more: Partial<Visit> = {}): Visit => ({
    ...visitOn("2026-12-25"),
    segments: [{ id: "s", source: "text", startMs: 0, endMs: 0, text, heard: [{ listener: "typed", text }] }],
    ...more,
  });
  const at = (visit: Visit) => {
    const found = someoneElseAt(visit, buildFor(visit, DEFAULT_SETTINGS));
    return found && visit.segments[0].text.slice(found.start);
  };
  it("is noticed from a second name, age and sex, even when the reader missed it", () => {
    expect(at(saying("Ramesh 50 M cough 5 days.\n\nSunita 34 F UTI.", { patient: blankPatient("p", "hi") }))).toMatch(/^Sunita/);
  });
  it("is noticed when the name said isn't the name on the page", () => {
    expect(at(saying("Ramesh 50 M cough 5 days."))).toMatch(/^Ramesh/);
    expect(at(saying("Aasha 50 F cough 5 days."))).toBeNull();
    expect(at(saying("Ramesh 50 M cough 5 days.", { samePatient: true }))).toBeNull();
  });
});

it("matches names the way a desk does", () => {
  expect(sameName("Asha K.", "asha k")).toBe(true);
  expect([couldBe("Asha", "Asha K."), couldBe("Asha Kumari", "asha k")]).toEqual([true, true]);
  expect([couldBe("Asha R.", "Asha K."), couldBe("Usha K.", "Asha K."), couldBe("", "Asha")]).toEqual([false, false, false]);
});

it("asks about a name that only sounds alike when the age and sex agree", () => {
  const asha = { name: "Asha Bhonsale", ageYears: 47, sex: "F" as const };
  expect(mayBe({ ...asha, name: "Asha Bhosle" }, asha)).toBe(true);
  expect(mayBe({ ...asha, name: "Asha Bhosle", sex: null }, asha)).toBe(true);
  expect(mayBe({ ...asha, name: "Asha Bhosle", ageYears: 19 }, asha)).toBe(false);
  expect(mayBe({ ...asha, name: "Asha Bhosle", ageYears: null }, asha)).toBe(false);
  expect(mayBe({ ...asha, name: "Asha Bhosle", sex: "M" }, asha)).toBe(false);
  expect(mayBe({ ...asha, name: "Asha Rao" }, asha)).toBe(false);
  // The very same name is asked about whatever the age, because an age can be misheard too.
  expect(mayBe({ ...asha, ageYears: 19 }, asha)).toBe(true);
});

it("moves an age on to today", () => {
  expect(agedBy(0.5, "2026-06-25", "2026-12-25")).toBeCloseTo(1, 1);
  expect(agedBy(45, "2025-12-01", "2026-12-25")).toBe(46);
  expect(agedBy(null, "2025-12-01", "2026-12-25")).toBeNull();
});

it("calls a page by its name, or by its first words", () => {
  const segment = {
    id: "s",
    source: "text" as const,
    startMs: 0,
    endMs: 0,
    text: "Back pain. Tab Zerodol P BD after food 5 days.",
    heard: [],
  };
  const nobody = { ...visitOn("2026-12-25", { segments: [segment] }), patient: blankPatient("p", "hi") };
  expect(pageName(nobody)).toMatch(/^“Back pain\. Tab Zerodol/);
  expect(pageName({ ...nobody, heardName: "Ramesh" })).toBe("Ramesh");
  expect(pageName(visitOn("2026-12-25"))).toBe("Asha K.");
});

it("gives each person one row, the latest", () => {
  const done = (date: string, patientId: string) => {
    const visit = visitOn(date);
    return { visit: { ...visit, patient: { ...visit.patient, id: patientId } }, pad: empty, signedAt: date };
  };
  expect(peopleSeen([done("2026-12-25", "a"), done("2026-12-20", "b"), done("2026-12-01", "a")]).map((f) => f.signedAt)).toEqual([
    "2026-12-25",
    "2026-12-20",
  ]);
});
