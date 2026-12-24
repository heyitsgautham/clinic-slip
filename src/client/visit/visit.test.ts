import { describe, expect, it } from "vitest";
import { buildPad } from "@/domain/pad";
import type { Proposal, Segment } from "@/domain/types";
import {
  addEdit,
  applyReply,
  asksOf,
  blankPatient,
  changePatient,
  EMPTY_PROPOSAL,
  isCurrentReply,
  newVisit,
  openAsks,
  putSegment,
  secondPatientAt,
  splitVisit,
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

  it("stops asking once the doctor says it is the same patient", () => {
    expect(secondPatientAt({ ...heard(), samePatient: true })).toBeNull();
  });

  it("asks nothing when the quoted words were never said", () => {
    const visit = heard();
    visit.proposal = { ...visit.proposal, newPatientAt: { segmentId: "s1", quote: "Next patient" } };
    expect(secondPatientAt(visit)).toBeNull();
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
