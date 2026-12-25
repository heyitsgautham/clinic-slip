import { describe, expect, it } from "vitest";
import { YES } from "@/domain/line";
import { buildPad } from "@/domain/pad";
import type { MedicineLine, Proposal, Segment } from "@/domain/types";
import {
  addEdit,
  applyReply,
  asksOf,
  blankPatient,
  changePatient,
  EMPTY_PROPOSAL,
  hearWords,
  isCurrentReply,
  isHold,
  newVisit,
  openAsks,
  placeOf,
  putSegment,
  saysItAll,
  secondPatientAt,
  splitVisit,
  whoseElse,
  wordsOf,
  type Visit,
} from "./visit";

const segment = (id: string, text: string, startMs = 0): Segment => ({
  id,
  source: "text",
  startMs,
  endMs: startMs,
  text,
  heard: [{ listener: "typed", text }],
});

const fresh = (id = "a"): Visit => newVisit({ id, date: "2026-12-24", patient: blankPatient("p", "hi") });

const saying = (text: string): Proposal => ({
  ...EMPTY_PROPOSAL,
  complaints: [{ quotes: [], text, present: true, about: "patient", saidBy: "patient" }],
});

describe("late replies", () => {
  it("never lets a reply for the last patient touch this one", () => {
    const next = putSegment(fresh("b"), segment("s1", "pet dard"));
    const late = { visitId: "a", revision: 1, proposal: saying("Fever") };
    expect(isCurrentReply(next, late)).toBe(false);
    expect(applyReply(next, late, 0)).toBe(next);
  });

  it("ignores an older reply that lands after a newer one", () => {
    let visit = putSegment(putSegment(fresh(), segment("s1", "fever")), segment("s2", "cough", 1));
    visit = applyReply(visit, { visitId: "a", revision: 2, proposal: saying("Fever, cough") }, 0);
    const after = applyReply(visit, { visitId: "a", revision: 1, proposal: saying("Fever") }, 0);
    expect(after.proposal.complaints[0].text).toBe("Fever, cough");
  });

  it("ignores the same reply twice, and one from the future", () => {
    let visit = putSegment(fresh(), segment("s1", "fever"));
    visit = applyReply(visit, { visitId: "a", revision: 1, proposal: saying("Fever") }, 0);
    expect(isCurrentReply(visit, { visitId: "a", revision: 1 })).toBe(false);
    expect(isCurrentReply(visit, { visitId: "a", revision: 9 })).toBe(false);
  });

  it("ignores a reply about words that were edited since", () => {
    let visit = putSegment(fresh(), segment("s1", "Dolo 650"));
    visit = putSegment(visit, segment("s1", "Dolo 500"));
    expect(isCurrentReply(visit, { visitId: "a", revision: 1 })).toBe(false);
    expect(isCurrentReply(visit, { visitId: "a", revision: 2 })).toBe(true);
  });

  it("ignores a reply once the visit is signed", () => {
    const visit = { ...putSegment(fresh(), segment("s1", "fever")), signedAt: "2026-12-24" };
    expect(isCurrentReply(visit, { visitId: "a", revision: 1 })).toBe(false);
  });

  it("still shows an answer while newer words are on their way", () => {
    const visit = putSegment(putSegment(fresh(), segment("s1", "fever")), segment("s2", "cough", 1));
    expect(isCurrentReply(visit, { visitId: "a", revision: 1 })).toBe(true);
  });
});

describe("a stretch that comes again", () => {
  it("takes the place of the shorter one, and so does its time", () => {
    const short = hearWords(fresh(), segment("s1", "Tablet Telma"), 1000, 1500);
    const whole = hearWords(short, segment("s1", "Tablet Telma 40, one in the morning"), 6000, 6400);
    expect(whole.segments.map((s) => s.text)).toEqual(["Tablet Telma 40, one in the morning"]);
    expect(whole.timings).toEqual([{ segmentId: "s1", endedAt: 6000, heardAt: 6400 }]);
    // An answer about the shorter one is about words that aren't there now.
    expect(isCurrentReply(whole, { visitId: "a", revision: short.revision })).toBe(false);
  });
  it("changes nothing when it says the same again", () => {
    const once = hearWords(fresh(), segment("s1", "Tablet Telma 40"), 1000, 1500);
    expect(hearWords(once, segment("s1", "Tablet Telma 40"), null, 9000)).toBe(once);
  });
});

describe("a second patient", () => {
  const text = "Paanch din baad aana. Aaiye, baithiye. Naam? Pet dard hai.";
  const heard = (): Visit => ({
    ...putSegment(fresh(), segment("s1", text)),
    applied: 1,
    proposal: { ...EMPTY_PROPOSAL, newPatientAt: { segmentId: "s1", quote: "Aaiye, baithiye" } },
  });

  it("splits at the words, and leaves nothing of the second patient behind", () => {
    const visit = heard();
    const at = secondPatientAt(visit);
    expect(at).not.toBeNull();
    const halves = splitVisit(visit, at!, { id: "b", patient: blankPatient("q", "hi"), newSegmentId: "s2" });
    expect(halves!.first.segments.map((s) => s.text).join(" ")).toBe("Paanch din baad aana.");
    expect(halves!.second.segments.map((s) => s.text).join(" ")).toBe("Aaiye, baithiye. Naam? Pet dard hai.");
    expect(halves!.second.segments[0].id).not.toBe(halves!.first.segments[0].id);
    // An answer about the unsplit words must not land on either half.
    expect(isCurrentReply(halves!.first, { visitId: "a", revision: 1 })).toBe(false);
    expect(isCurrentReply(halves!.second, { visitId: "a", revision: 1 })).toBe(false);
  });

  describe("whose words are still on their way", () => {
    const text = "Dolo 650. Aaiye, baithiye. Naam?";
    const cut = { segmentId: "s1", start: text.indexOf("Aaiye"), end: text.length };
    const { first, second } = splitVisit(putSegment(fresh(), segment("s1", text, 1000)), cut, {
      id: "b",
      patient: blankPatient("q", "hi"),
      newSegmentId: "s2",
    })!;
    const pages = [second, first];
    const goes = (words: Segment) => {
      const place = placeOf(pages, "a", words);
      return place && [place.id, place.segment.id, place.segment.text];
    };

    it("puts only the new patient's part of a longer stretch on their page", () => {
      expect(goes(segment("s1", `${text} Sunita. Cetzine 10.`, 1000))).toEqual(["b", "s2", "Aaiye, baithiye. Naam? Sunita. Cetzine 10."]);
      // Heard again as a whole, the first patient's words can be spelled another way.
      expect(goes(segment("s1", "Dollar 650. Aaiye, baithiye. Naam? Sunita.", 1000))).toEqual([
        "b",
        "s2",
        "Aaiye, baithiye. Naam? Sunita.",
      ]);
    });
    it("puts nothing anywhere when the two can't be told apart", () => {
      expect(goes(segment("s1", "Dolo 650 come sit your name Sunita", 1000))).toBeNull();
    });
    it("sends earlier words to the first page and later ones to the second, even after a reload", () => {
      expect(goes(segment("s0", "Khansi hai", 200))).toEqual(["a", "s0", "Khansi hai"]);
      expect(goes(segment("s9", "Cetzine 10 HS", 5000))).toEqual(["b", "s9", "Cetzine 10 HS"]);
      expect(placeOf(JSON.parse(JSON.stringify(pages)), "a", segment("s9", "Cetzine", 5000))?.id).toBe("b");
    });
    it("leaves other visits alone", () => {
      expect(placeOf(pages, "z", segment("s1", text, 1000))).toEqual({ id: "z", segment: segment("s1", text, 1000) });
    });
  });

  it("stops asking once the doctor says it is the same patient", () => {
    expect(secondPatientAt({ ...heard(), samePatient: true })).toBeNull();
  });

  it("asks nothing when the quoted words were never said", () => {
    const visit = heard();
    visit.proposal = { ...visit.proposal, newPatientAt: { segmentId: "s1", quote: "Next patient" } };
    expect(secondPatientAt(visit)).toBeNull();
  });
});

describe("a medicine said for somebody else", () => {
  const text = "Hema, you take cetirizine 10 mg at night. Prabhu, you take amoxicillin 500 mg three times a day.";
  const visit = putSegment(fresh(), segment("s1", text));
  const at = (words: string) => ({ segmentId: "s1", start: text.indexOf(words), end: text.indexOf(words) + words.length });
  const blank = { value: null, text: "", state: "blank" as const, evidence: [] };
  const medicine = (more: Partial<MedicineLine>): MedicineLine => ({
    ...{ id: "m1", status: "new", generic: "", marks: [], evidence: [at("amoxicillin 500 mg three times a day")] },
    ...{
      strength: blank,
      form: blank,
      amount: blank,
      timing: blank,
      food: blank,
      duration: blank,
      condition: blank,
      route: blank,
      side: blank,
    },
    name: { value: "Amoxicillin", text: "Amoxicillin", state: "ok", evidence: [at("amoxicillin")] },
    ...more,
  });

  it("names them, and knows how to say it is this patient's", () => {
    const asked = (question: string, state: "check" | "doctor" = "check") =>
      medicine({ name: { value: "Amoxicillin", text: "Amoxicillin", state, evidence: [], question } });
    expect(whoseElse(asked("Said for Prabhu Rao. Is this for Hema?"))).toEqual({
      name: "Prabhu Rao",
      mine: { kind: "field", lineId: "m1", field: "name", text: YES },
    });
    expect(whoseElse(asked("Said for the husband. Is this for this patient?"))?.name).toBe("the husband");
    expect(whoseElse(asked("Said for Prabhu. Is this for Hema?", "doctor"))).toBeNull();
    expect(whoseElse(asked("Is this an order?"))).toBeNull();
  });

  it("takes only the words of that order with it", () => {
    expect(wordsOf(visit, medicine({}))?.text).toBe("amoxicillin 500 mg three times a day");
    const apart = medicine({ evidence: [at("Prabhu"), at("500 mg"), at("amoxicillin 500")] });
    expect(wordsOf(visit, apart)?.text).toBe("Prabhu, amoxicillin 500 mg");
    expect(wordsOf(visit, medicine({ evidence: [], name: { ...medicine({}).name, evidence: [] } }))).toBeNull();
  });

  it("is held only when the words say so, and has no dose to ask for", () => {
    const own = (words: string) => medicine({ status: "continue", asSaid: { value: words, text: words, state: "ok", evidence: [] } });
    for (const words of [
      "Hold Glycomet on the day of surgery",
      "stop Clopidogrel 5 days before the operation",
      "Ecosprin paanch din band rakho",
    ]) {
      expect([isHold(own(words)), saysItAll(own(words))], words).toEqual([true, true]);
      expect(isHold({ ...own(words), hold: true }), words).toBe(true);
    }
    for (const words of ["If giddy, stop Telma", "agar chakkar aaye to Amlong band kar dena"]) {
      expect([isHold(own(words)), saysItAll(own(words))], words).toEqual([false, true]);
      expect(isHold({ ...own(words), hold: true }), words).toBe(false);
    }
    expect([isHold(own("in a glass of water")), saysItAll(own("in a glass of water"))]).toEqual([false, false]);
    const dosed = { ...own("stop if giddy"), timing: { value: null, text: "1-0-0", state: "ok" as const, evidence: [] } };
    expect(saysItAll(dosed)).toBe(false);
  });
});

describe("the doctor's changes", () => {
  it("keeps only the latest change to one field", () => {
    let visit = addEdit(fresh(), { kind: "field", lineId: "m1", field: "strength", text: "40 mg" });
    visit = addEdit(visit, { kind: "field", lineId: "m1", field: "strength", text: "80 mg" });
    visit = addEdit(visit, { kind: "field", lineId: "m1", field: "timing", text: "1-0-0" });
    expect(visit.edits).toHaveLength(2);
    expect(visit.edits[0]).toMatchObject({ text: "80 mg" });
  });

  it("keeps separate added lines and separate removals", () => {
    let visit = addEdit(fresh(), { kind: "remove", lineId: "m1" });
    visit = addEdit(visit, { kind: "remove", lineId: "m2" });
    expect(visit.edits).toHaveLength(2);
  });

  it("reads again when the weight changes, but not for a name", () => {
    const visit = putSegment(fresh(), segment("s1", "Calpol 5 ml"));
    expect(changePatient(visit, { ...visit.patient, name: "Asha" }).revision).toBe(1);
    expect(changePatient(visit, { ...visit.patient, weightKg: 14 }).revision).toBe(2);
  });
});

describe("what the page asks", () => {
  const stopped = (source: Segment["source"]) => {
    const words = "Ecosprin band karna";
    const medicine: Proposal["medicines"][number] = {
      quotes: [{ segmentId: "s1", quote: words }],
      action: "stop",
      name: "Ecosprin",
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
    };
    const heard: Segment["heard"] = [
      { listener: "gemini", text: words },
      { listener: "deepgram", text: words },
    ];
    return buildPad({
      proposal: { ...EMPTY_PROPOSAL, medicines: [medicine] },
      segments: [{ ...segment("s1", words), source, heard }],
      patient: blankPatient("p", "hi"),
      previous: null,
      edits: [],
      habits: { medicines: [], corrections: {} },
      today: "2026-12-24",
    });
  };

  it("asks whether a medicine heard as stopped really stops", () => {
    const pad = stopped("mic");
    expect(asksOf(pad.medicines[0]).questions.map((q) => q.field.question)).toEqual(["Stop Ecosprin?"]);
    expect(openAsks(pad)).toBe(1);
  });

  it("asks nothing when the stop was typed", () => {
    expect(openAsks(stopped("text"))).toBe(0);
  });
});
