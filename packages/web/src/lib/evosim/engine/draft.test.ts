import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createDraft, type DraftGraph } from "./draft.ts";

describe("client draft graph", () => {
  it("addNode and reparent leave committed state unchanged and do not start AI", () => {
    const source: DraftGraph = {
      nodes: [{ id: "a", title: "根", parentId: null, revision: 4 }],
      edges: [],
    };
    const session = createDraft(source);
    const committed = session.committed();

    assert.deepEqual(session.addNode({ id: "b", title: "子", parentId: "a", revision: 1 }), {
      ok: true,
    });
    assert.deepEqual(session.reparent("b", null), { ok: true });
    assert.deepEqual(session.addNode({ id: "b", title: "重复", parentId: null, revision: 2 }), {
      ok: false,
      error: "节点已存在",
    });
    assert.deepEqual(session.reparent("missing", "a"), { ok: false, error: "没有这个节点" });

    source.nodes[0] = { id: "a", title: "被改", parentId: "z", revision: 99 };
    source.nodes.push({ id: "extra", title: "外来", parentId: null, revision: 1 });
    const leaked = session.committed();
    leaked.nodes[0]!.title = "泄漏";
    leaked.edges.push({ from: "a", to: "b" });

    assert.deepEqual(session.committed(), committed);
    assert.equal(session.aiSteps, 0);
    assert.deepEqual(
      session.draft().nodes.map((node) => [node.id, node.parentId]),
      [
        ["a", null],
        ["b", null],
      ],
    );
  });

  it("paste keeps edges between pasted nodes and skips an existing id", () => {
    const session = createDraft({
      nodes: [
        { id: "a", title: "A", parentId: null, revision: 3 },
        { id: "b", title: "B", parentId: "a", revision: 3 },
      ],
      edges: [{ from: "a", to: "b" }],
    });
    const committed = session.committed();
    const edge = { from: "c", to: "d" };
    session.paste({
      nodes: [
        { id: "b", title: "替换", parentId: null, revision: 99 },
        { id: "c", title: "C", parentId: "b", revision: 1 },
        { id: "d", title: "D", parentId: "c", revision: 1 },
        { id: "c", title: "C2", parentId: null, revision: 8 },
      ],
      edges: [edge, { from: "b", to: "c" }, { from: "a", to: "b" }, { from: "c", to: "missing" }],
    });
    edge.from = "mutated";

    const draft = session.draft();
    assert.deepEqual(
      draft.nodes.map((node) => [node.id, node.title, node.revision]),
      [
        ["a", "A", 3],
        ["b", "B", 3],
        ["c", "C", 1],
        ["d", "D", 1],
      ],
    );
    assert.deepEqual(draft.edges, [
      { from: "a", to: "b" },
      { from: "c", to: "d" },
      { from: "b", to: "c" },
    ]);
    assert.equal(draft.nodes.filter((node) => node.id === "b").length, 1);
    assert.deepEqual(session.committed(), committed);
    assert.equal(session.aiSteps, 0);
  });

  it("rejects a stale base with a revision diff and does not start AI", () => {
    const session = createDraft({
      nodes: [
        { id: "a", title: "A", parentId: null, revision: 2 },
        { id: "b", title: "B", parentId: "a", revision: 5 },
      ],
      edges: [{ from: "a", to: "b" }],
    });
    const committed = session.committed();
    const draft = session.draft();
    assert.deepEqual(session.addNode({ id: "c", title: "C", parentId: "b", revision: 1 }), {
      ok: true,
    });

    assert.deepEqual(session.commit({ a: 2, b: 4, c: 0 }), {
      ok: false,
      error: "修订冲突",
      diff: [{ id: "b", base: 4, current: 5 }],
    });
    assert.equal(session.aiSteps, 0);
    assert.deepEqual(session.committed(), committed);
    assert.deepEqual(session.draft().nodes[0], draft.nodes[0]);
    assert.equal(session.draft().nodes.length, 3);
  });

  it("marks a matching commit as submitted without replacing the committed snapshot", () => {
    const session = createDraft({
      nodes: [
        { id: "a", title: "A", parentId: null, revision: 2 },
        { id: "b", title: "B", parentId: "a", revision: 5 },
      ],
      edges: [{ from: "a", to: "b" }],
    });
    const committed = session.committed();
    assert.deepEqual(session.reparent("b", null), { ok: true });
    const draft = session.draft();

    assert.deepEqual(session.commit({ a: 2, b: 5 }), { ok: true });
    assert.equal(session.aiSteps, 1);
    assert.deepEqual(session.committed(), committed);
    assert.deepEqual(session.draft(), draft);

    assert.deepEqual(session.commit({ a: 1, b: 5 }), {
      ok: false,
      error: "修订冲突",
      diff: [{ id: "a", base: 1, current: 2 }],
    });
    assert.equal(session.aiSteps, 1);
    assert.deepEqual(session.committed(), committed);
  });

  it("undoes one edit back to the middle state and rejects a depth past history", () => {
    const session = createDraft({
      nodes: [{ id: "a", title: "根", parentId: null, revision: 1 }],
      edges: [],
    });
    assert.deepEqual(session.addNode({ id: "b", title: "子", parentId: "a", revision: 1 }), {
      ok: true,
    });
    const middle = session.draft();
    assert.deepEqual(session.reparent("b", null), { ok: true });
    const latest = session.draft();

    assert.deepEqual(session.undo(9), { ok: false, error: "超出步数", max: 2 });
    assert.deepEqual(session.undo(0), { ok: false, error: "超出步数", max: 2 });
    assert.deepEqual(session.undo(1.5), { ok: false, error: "超出步数", max: 2 });
    assert.deepEqual(session.draft(), latest);
    assert.equal(session.aiSteps, 0);

    assert.deepEqual(session.undo(1), {
      ok: true,
      diffs: [{ id: "b", field: "parentId", from: "null", to: "a" }],
    });
    assert.deepEqual(session.draft(), middle);

    assert.deepEqual(session.undo(9), { ok: false, error: "超出步数", max: 1 });
    assert.deepEqual(session.draft(), middle);

    assert.deepEqual(session.undo(1), {
      ok: true,
      diffs: [{ id: "b", field: "exists", from: "true", to: "false" }],
    });
    assert.deepEqual(session.draft(), {
      nodes: [{ id: "a", title: "根", parentId: null, revision: 1 }],
      edges: [],
    });
    assert.deepEqual(session.undo(1), { ok: false, error: "超出步数", max: 0 });
  });
});
