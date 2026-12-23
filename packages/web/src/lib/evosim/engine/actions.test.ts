import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { HEALTH, extractBtw, invoke, suggest, type ActionState, type SuggestionGraph } from "./actions.ts";

function frozenGraph(): SuggestionGraph {
  const graph: SuggestionGraph = {
    nodes: [
      { id: "iso", title: "孤立模块" },
      { id: "low", title: "低分模块", score: 12 },
      { id: "low2", title: "次低模块", score: 39 },
      { id: "ok", title: "健康模块", score: 80 },
      { id: "border", title: "边界模块", score: 40 },
      { id: "skip", title: "忽略模块" },
    ],
    edges: [
      { from: "low", to: "ok" },
      { from: "low2", to: "ok" },
      { from: "ok", to: "border" },
    ],
  };
  Object.freeze(graph.nodes);
  Object.freeze(graph.edges);
  for (const node of graph.nodes) Object.freeze(node);
  for (const edge of graph.edges) Object.freeze(edge);
  return Object.freeze(graph);
}

function freshState(nodes?: readonly unknown[]): ActionState {
  return { actions: [], runs: [], nodes };
}

describe("gap suggestions and action catalog", () => {
  it("lists an isolated node and a low-score node, hides ignored, and leaves the graph unchanged", () => {
    assert.deepEqual(HEALTH, [
      "unsupported-claim",
      "contradicted-claim",
      "ungrounded-evidence",
      "answered-open-question",
      "stale-provenance",
    ]);

    const graph = frozenGraph();
    const before = JSON.stringify(graph);
    const suggestions = suggest(graph, ["skip", "isolated:absent"]);
    assert.equal(JSON.stringify(graph), before);
    assert.deepEqual(
      suggestions.map((item) => ({ nodeId: item.nodeId, kind: item.kind })),
      [
        { nodeId: "low", kind: "low-score" },
        { nodeId: "low2", kind: "low-score" },
        { nodeId: "iso", kind: "isolated" },
      ],
    );
    assert.equal(
      suggestions.some((item) => item.nodeId === "skip" || item.id === "skip"),
      false,
    );
    assert.equal(
      suggestions.some((item) => item.nodeId === "ok" || item.nodeId === "border"),
      false,
    );
    assert.ok(suggestions.every((item) => item.reason.length > 0));

    const hidden = suggest(graph, ["low", "isolated:iso"]);
    assert.deepEqual(
      hidden.map((item) => item.nodeId),
      ["low2", "skip"],
    );
    assert.equal(JSON.stringify(graph), before);
  });

  it("finds two gaps and ignores other lines; garbage returns empty", () => {
    const text = ["/btwnot a gap", "see you", "/btw 缺失支付模块", "plain", "/btw 结算链路断开", "/btw   ", ""].join(
      "\n",
    );
    assert.deepEqual(extractBtw(text), { gaps: ["缺失支付模块", "结算链路断开"] });
    assert.deepEqual(extractBtw(""), { gaps: [] });
    assert.deepEqual(extractBtw("garbage"), { gaps: [] });
    assert.deepEqual(extractBtw(null as unknown as string), { gaps: [] });
    assert.deepEqual(extractBtw(undefined as unknown as string), { gaps: [] });
    const throwing = {
      toString() {
        throw new Error("pty down");
      },
    };
    assert.doesNotThrow(() => extractBtw(throwing as unknown as string));
    assert.deepEqual(extractBtw(throwing as unknown as string), { gaps: [] });
  });

  it("rejects create-module when priority is missing and does not append a run", () => {
    const nodes = Object.freeze([{ id: "n1", title: "模块" }]);
    const state = freshState(nodes);
    const missing = invoke(
      "create-module",
      { title: "支付", assignedTo: "ada", dueDate: "2026-12-31" },
      state,
    );
    assert.deepEqual(missing, { ok: false, error: "参数不合法" });
    assert.deepEqual(state.runs, []);
    assert.deepEqual(state.actions, []);

    const wrong = invoke(
      "create-module",
      { title: "支付", assignedTo: "ada", priority: "urgent", dueDate: "2026-12-31" },
      state,
    );
    assert.deepEqual(wrong, { ok: false, error: "参数不合法" });
    assert.deepEqual(state.runs, []);
    assert.deepEqual(state.actions, []);
    assert.equal(state.nodes, nodes);

    const link = invoke("link-nodes", { from: "a" }, state);
    assert.equal(link.ok, false);
    assert.deepEqual(state.runs, []);
  });

  it("writes an Action with assignedTo and status done", () => {
    const nodes = Object.freeze([{ id: "n1", title: "模块" }]);
    const snapshot = JSON.stringify(nodes);
    const state = freshState(nodes);
    const params = {
      title: "支付模块",
      assignedTo: "ada",
      priority: "high" as const,
      dueDate: "2026-12-31",
    };
    const result = invoke("create-module", params, state);
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.action.assignedTo, "ada");
    assert.equal(result.action.status, "done");
    assert.equal(result.action.blockedReason, null);
    assert.equal(result.action.name, "create-module");
    assert.equal(result.action.title, "支付模块");
    assert.equal(result.action.priority, "high");
    assert.equal(result.action.dueDate, "2026-12-31");
    assert.equal(state.actions.length, 1);
    assert.equal(state.actions[0], result.action);
    assert.deepEqual(state.runs, [{ id: result.action.id, name: "create-module" }]);
    assert.equal(state.nodes, nodes);
    assert.equal(JSON.stringify(nodes), snapshot);

    const linked = invoke("link-nodes", { from: "n1", to: "n2" }, state);
    assert.equal(linked.ok, true);
    if (!linked.ok) return;
    assert.equal(linked.action.status, "done");
    assert.equal(linked.action.from, "n1");
    assert.equal(linked.action.to, "n2");
    assert.equal(state.runs.length, 2);
    assert.equal(JSON.stringify(state.nodes), snapshot);
  });

  it("writes blockedReason when block is true", () => {
    const nodes = Object.freeze([{ id: "n1", title: "模块" }]);
    const state = freshState(nodes);
    const result = invoke(
      "create-module",
      {
        title: "通知模块",
        assignedTo: "bob",
        priority: "normal",
        dueDate: "2026-06-01",
        block: true,
      },
      state,
    );
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.action.status, "blocked");
    assert.equal(typeof result.action.blockedReason, "string");
    assert.ok(result.action.blockedReason);
    assert.equal(result.action.assignedTo, "bob");
    assert.equal(result.action.priority, "normal");
    assert.equal(state.actions[0]?.blockedReason, result.action.blockedReason);
    assert.equal(state.runs.length, 1);
    assert.equal(state.runs[0]?.name, "create-module");
    assert.equal(state.nodes, nodes);

    const stillInvalid = invoke(
      "create-module",
      { title: "通知模块", assignedTo: "bob", dueDate: "2026-06-01", block: true },
      state,
    );
    assert.deepEqual(stillInvalid, { ok: false, error: "参数不合法" });
    assert.equal(state.runs.length, 1);
  });
});
