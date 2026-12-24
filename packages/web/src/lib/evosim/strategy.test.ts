import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { confirmEach, freeLayout, lexicalOrder, llmStep } from "./strategy.ts";

describe("2.x strategy defaults", () => {
  it("denies guest and keeps freeLayout on a deterministic row", () => {
    assert.equal(freeLayout.id(), "free");
    assert.equal(lexicalOrder.id(), "lexical");
    assert.equal(confirmEach.id(), "confirm-each");
    assert.equal(llmStep.id(), "llm");
    assert.equal(llmStep.kind(), "llm");

    assert.equal(confirmEach.allow("guest"), false);
    assert.equal(confirmEach.allow("auditor"), false);
    assert.equal(confirmEach.allow("member"), true);
    assert.equal(confirmEach.allow("designer"), true);
    assert.equal(confirmEach.allow("developer"), true);
    assert.equal(confirmEach.allow("admin"), true);

    const first = freeLayout.layout(4);
    const second = freeLayout.layout(4);
    assert.deepEqual(first, second);
    assert.deepEqual(first, [
      [0, 0],
      [1, 0],
      [2, 0],
      [3, 0],
    ]);
    assert.equal(
      first.every(([, y], index) => y === 0 && first[index]?.[0] === index),
      true,
    );

    const ids = ["c", "a", "b"];
    assert.deepEqual(lexicalOrder.rank(ids), ["a", "b", "c"]);
    assert.deepEqual(ids, ["c", "a", "b"]);
  });
});
