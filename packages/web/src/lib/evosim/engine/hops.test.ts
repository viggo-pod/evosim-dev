import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { highlightThrough, relationHops, type HopNode } from "./hops.ts";

const nodes: HopNode[] = [
  { objectId: "a", relations: [{ targetId: "b" }] },
  { objectId: "b", relations: [{ targetId: "c" }, { targetId: "a" }] },
  { objectId: "c", relations: [] },
];

describe("relation hops", () => {
  it("walks two hops and does not repeat a cycle", () => {
    assert.deepEqual(relationHops(nodes, ["a"]), [["a"], ["b"], ["c"]]);
  });

  it("drops an unknown seed", () => {
    assert.deepEqual(relationHops(nodes, ["missing", "c"]), [["c"]]);
  });

  it("keeps only the first hop at step 0 and nothing for a negative step", () => {
    const hops = relationHops(nodes, ["a"]);
    assert.deepEqual(highlightThrough(hops, 0), ["a"]);
    assert.deepEqual(highlightThrough(hops, -1), []);
    assert.deepEqual(highlightThrough(hops, 9), ["a", "b", "c"]);
  });
});
