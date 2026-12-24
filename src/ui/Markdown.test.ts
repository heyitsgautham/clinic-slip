import { expect, it } from "vitest";
import { blocksOf } from "./Markdown";

it("keeps every kind of block, in order, and loses no line", () => {
  const source = "# Results\n\nTwo lines\nof text.\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n- one\n- two\n  more\n\n```\n# not a heading\n```";
  const blocks = blocksOf(source);
  expect(blocks.map((b) => b.kind)).toEqual(["heading", "text", "table", "list", "code"]);
  expect(blocks[1].lines).toEqual(["Two lines", "of text."]);
  expect(blocks[3].lines).toEqual(["- one", "- two more"]);
  expect(blocks[4].lines).toEqual(["# not a heading"]);
});
