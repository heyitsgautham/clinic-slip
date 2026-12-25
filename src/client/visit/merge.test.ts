import { describe, expect, it } from "vitest";
import type { Edit, Proposal, Segment } from "@/domain/types";
import { mergeVisit } from "./merge";
import { addEdit, applyReply, blankPatient, EMPTY_PROPOSAL, newVisit, putSegment, withoutEdit, type Visit } from "./visit";

const segment = (id: string, text: string, startMs = 0): Segment => ({ id, source: "text", startMs, endMs: startMs, text, heard: [] });
const said = (visit: Visit, id: string, text: string, at = 0) => putSegment(visit, segment(id, text, at));
const field = (lineId: string, text: string): Edit => ({ kind: "field", lineId, field: "duration", text });
const texts = (visit: Visit) => visit.segments.map((s) => s.text);
/** What the other tab gets: the same page, but never the same object. */
const copy = (visit: Visit): Visit => structuredClone(visit);

const shared = said(
  {
    ...newVisit({ id: "a", date: "2026-12-25", patient: { ...blankPatient("p", "hi"), name: "Asha" } }),
    offPaper: [{ id: "f1", text: "Fever" }],
  },
  "s1",
  "Telma 40",
);

describe("one page changed in two tabs", () => {
  it("keeps the words and the changes of both", () => {
    const mine = addEdit(said(shared, "s2", "Shelcal 500", 10), field("m1", "5 days"));
    const theirs = copy(addEdit(said(shared, "s3", "Pan 40", 20), field("m2", "7 days")));
    const merged = mergeVisit(shared, mine, theirs);
    expect(texts(merged)).toEqual(["Telma 40", "Shelcal 500", "Pan 40"]);
    expect(merged.edits).toEqual(expect.arrayContaining([field("m1", "5 days"), field("m2", "7 days")]));
    // Neither tab's answer covers all of these words, so they are read again.
    expect(merged.revision).toBeGreaterThan(Math.max(mine.revision, theirs.revision));
  });

  it("lets the later change win where both changed one thing", () => {
    const mine = { ...addEdit(shared, field("m1", "5 days")), patient: { ...shared.patient, ageYears: 47 } };
    const theirs = copy({ ...addEdit(shared, field("m1", "7 days")), patient: { ...shared.patient, ageYears: 74, weightKg: 60 } });
    const merged = mergeVisit(shared, mine, theirs);
    expect(merged.edits).toEqual([field("m1", "5 days")]);
    expect(merged.patient).toMatchObject({ name: "Asha", ageYears: 47, weightKg: 60 });
  });

  it("keeps a thing taken off in either tab off", () => {
    const base = addEdit(addEdit(shared, field("m1", "5 days")), { kind: "remove", lineId: "m9" });
    const undone = withoutEdit(base, base.edits[0]);
    const theirs = copy(said(base, "s2", "Pan 40", 10));
    expect(mergeVisit(base, undone, theirs).edits).toEqual([{ kind: "remove", lineId: "m9" }]);
    // And the other way round, where it was undone there and something else was added here.
    expect(mergeVisit(base, said(base, "s2", "Pan 40", 10), copy(undone)).edits).toEqual([{ kind: "remove", lineId: "m9" }]);
    expect(mergeVisit(shared, { ...shared, offPaper: [] }, copy(said(shared, "s2", "Pan 40"))).offPaper).toEqual([]);
  });

  it("keeps a change to something the other tab took off", () => {
    const base = addEdit(shared, field("m1", "5 days"));
    const theirs = copy(withoutEdit(base, base.edits[0]));
    expect(mergeVisit(base, addEdit(base, field("m1", "9 days")), theirs).edits).toEqual([field("m1", "9 days")]);
  });

  it("takes the other copy as it is when nothing changed here", () => {
    const theirs = copy(said(shared, "s2", "Pan 40", 10));
    expect(mergeVisit(shared, shared, theirs)).toBe(theirs);
    expect(mergeVisit(shared, copy(shared), theirs)).toBe(theirs);
  });

  it("shows the newest answer, and asks for no other when the words are the same", () => {
    const saying = (text: string): Proposal => ({ ...EMPTY_PROPOSAL, review: { quotes: [], text } });
    const theirs = copy(applyReply(shared, { visitId: "a", revision: shared.revision, proposal: saying("5 days") }, 9));
    const merged = mergeVisit(shared, addEdit(shared, field("m1", "5 days")), theirs);
    expect(merged.proposal.review?.text).toBe("5 days");
    expect(merged.applied).toBe(merged.revision);
    expect(merged.edits).toHaveLength(1);
  });

  it("ends the same whichever tab saves first", () => {
    const one = addEdit(said(shared, "s2", "Shelcal 500", 10), field("m1", "5 days"));
    const two = addEdit(said(shared, "s3", "Pan 40", 20), field("m2", "7 days"));
    const [x, y] = [mergeVisit(shared, one, copy(two)), mergeVisit(shared, two, copy(one))];
    expect(texts(x)).toEqual(texts(y));
    expect(x.edits).toHaveLength(y.edits.length);
    expect(x.revision).toBe(y.revision);
  });
});
