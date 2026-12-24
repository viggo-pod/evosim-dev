import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { mountGraph } from "./cytoscapeView.ts";

const nodes = [
  { id: "a", x: 10, y: 20 },
  { id: "b", x: 80, y: 40 },
];
const edges = [{ id: "e1", source: "a", target: "b" }];

describe("cytoscape view", () => {
  it("round-trips zoom and pan from a headless instance", () => {
    const view = mountGraph({
      nodes,
      edges,
      zoom: 1.25,
      pan: { x: 30, y: -12 },
      selectedId: null,
    });
    assert.equal(view.engine, "cytoscape");
    assert.equal(view.zoom, 1.25);
    assert.deepEqual(view.pan, { x: 30, y: -12 });
    assert.equal(view.selectedId, null);
  });

  it("round-trips the selected node id", () => {
    const view = mountGraph({
      nodes,
      edges,
      zoom: 1,
      pan: { x: 0, y: 0 },
      selectedId: "b",
    });
    assert.equal(view.selectedId, "b");
    assert.equal(view.engine, "cytoscape");
    assert.equal(view.zoom, 1);
    assert.deepEqual(view.pan, { x: 0, y: 0 });
  });

  it("selects nothing when the id is unknown", () => {
    const view = mountGraph({
      nodes,
      edges,
      zoom: 2,
      pan: { x: 4, y: 6 },
      selectedId: "missing",
    });
    assert.equal(view.selectedId, null);
    assert.equal(view.zoom, 2);
    assert.deepEqual(view.pan, { x: 4, y: 6 });
  });

  it("keeps zoom, pan, and the selected node across 1000 nodes", () => {
    const many = Array.from({ length: 1000 }, (_, index) => ({ id: `n${index}`, x: index, y: index % 40 }));
    const view = mountGraph({
      nodes: many,
      edges: [{ id: "e", source: "n0", target: "n1" }],
      zoom: 0.4,
      pan: { x: 12, y: 8 },
      selectedId: "n500",
    });
    assert.equal(view.engine, "cytoscape");
    assert.equal(view.zoom, 0.4);
    assert.deepEqual(view.pan, { x: 12, y: 8 });
    assert.equal(view.selectedId, "n500");
  });

  it("rejects an empty node list", () => {
    assert.throws(
      () =>
        mountGraph({
          nodes: [],
          edges: [],
          zoom: 1,
          pan: { x: 0, y: 0 },
          selectedId: "a",
        }),
      /节点列表不能为空/,
    );
  });
});
