import { expect, it } from "vitest";
import { proposal } from "./api";
import { EMPTY_PROPOSAL } from "./visit";

const medicine = {
  quotes: [{ segmentId: "s", quote: "Thyronorm 50", start: 4 }],
  action: "taking",
  name: "Thyronorm",
  strength: "50",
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

it("lets through whose medicine it is, or the daughter's tablet lands on the father's page", () => {
  const read = proposal.parse({ ...EMPTY_PROPOSAL, medicines: [{ ...medicine, about: "other" }] });
  expect(read.medicines[0].about).toBe("other");
  expect(read.medicines[0].quotes[0].start).toBe(4);
});

it("drops nothing it doesn't know, and refuses what it can't use", () => {
  const read = proposal.parse({ ...EMPTY_PROPOSAL, medicines: [{ ...medicine, addedLater: true }] });
  expect(read.medicines[0]).toHaveProperty("addedLater", true);
  expect(proposal.safeParse({ ...EMPTY_PROPOSAL, medicines: [{ ...medicine, name: 5 }] }).success).toBe(false);
  expect(proposal.safeParse({}).success).toBe(false);
});
