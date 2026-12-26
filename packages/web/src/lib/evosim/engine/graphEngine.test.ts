import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ENGINE_THRESHOLD, highlightIds, layoutEditable, pickEngine } from "./graphEngine.ts";

describe("graph engine", () => {
  it("switches from ReactFlow to cytoscape at 1000 nodes", () => {
    assert.equal(ENGINE_THRESHOLD, 1000);
    assert.equal(pickEngine(999), "reactflow");
    assert.equal(pickEngine(1000), "cytoscape");
    assert.equal(pickEngine(1001), "cytoscape");
    assert.equal(pickEngine(-1), "reactflow");
    assert.equal(pickEngine(Number.NaN), "reactflow");
  });

  it("allows edits only on the free layout", () => {
    assert.equal(layoutEditable("free"), true);
    assert.equal(layoutEditable("hierarchy"), false);
    assert.equal(layoutEditable("unknown"), false);
    for (const id of [
      "mindmap",
      "radial",
      "timeline",
      "fishbone",
      "org",
      "force",
      "circular",
      "catalog",
      "swimlane",
      "sequence",
      "gantt",
      "bipartite",
      "concentric",
    ]) {
      assert.equal(layoutEditable(id), false);
    }
  });

  it("drops duplicate highlight ids and keeps the first order", () => {
    assert.deepEqual(highlightIds(["b", "a", "b", "c", "a"]), ["b", "a", "c"]);
    assert.deepEqual(highlightIds([]), []);
    assert.deepEqual(highlightIds(["pay"]), ["pay"]);
  });
});
