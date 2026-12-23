import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  causalChain,
  checkProbability,
  judgePair,
  loadDecisions,
  trajectory,
  viewTrace,
  type Turn,
} from "./trace.ts";

const turns: Turn[] = [
  {
    id: "t1",
    at: "2026-04-01T00:00:00.000Z",
    thinking: "read the ontology node before judging",
    tool: "read",
    nodeId: "node-root",
    tokens: 18,
    latencyMs: 42,
  },
  {
    id: "t2",
    at: "2026-04-01T00:00:01.000Z",
    thinking: "score the pair against the evidence",
    tool: "judge",
    nodeId: "node-claim",
    tokens: 64,
    latencyMs: 120,
  },
];

describe("trace dual view and decision schema", () => {
  it("keeps thinking and timestamps, and emits PRECEDENT_FOR plus CAUSED", () => {
    const rows = trajectory(turns);
    assert.deepEqual(
      rows.map((row) => row.thinking),
      [turns[0]?.thinking, turns[1]?.thinking],
    );
    assert.deepEqual(
      rows.map((row) => row.at),
      ["2026-04-01T00:00:00.000Z", "2026-04-01T00:00:01.000Z"],
    );
    assert.deepEqual(rows, turns);
    assert.notEqual(rows[0], turns[0]);

    const edges = causalChain(turns);
    assert.deepEqual(
      edges.filter((edge) => edge.type === "PRECEDENT_FOR"),
      [{ type: "PRECEDENT_FOR", from: "t1", to: "t2", nodeId: "node-claim" }],
    );
    assert.deepEqual(
      edges.filter((edge) => edge.type === "CAUSED"),
      [{ type: "CAUSED", from: "t1", to: "node-root", nodeId: "node-root" }],
    );
    assert.deepEqual(
      edges.filter((edge) => edge.type === "INFLUENCED"),
      [{ type: "INFLUENCED", from: "t2", to: "node-claim", nodeId: "node-claim" }],
    );
  });

  it("switches viewTrace payload key with the mode", () => {
    const asTrajectory = viewTrace(turns, "trajectory");
    const asCausal = viewTrace(turns, "causal");
    assert.equal(asTrajectory.mode, "trajectory");
    assert.equal("rows" in asTrajectory, true);
    assert.equal("edges" in asTrajectory, false);
    assert.equal(asTrajectory.rows[0]?.at, turns[0]?.at);
    assert.equal(asCausal.mode, "causal");
    assert.equal("edges" in asCausal, true);
    assert.equal("rows" in asCausal, false);
    assert.equal(
      asCausal.edges.some((edge) => edge.type === "CAUSED"),
      true,
    );
  });

  it("loads the valid schema and warns on one corrupt file without throwing", () => {
    const result = loadDecisions([
      { name: "ok.json", json: JSON.stringify({ id: "pair", primitive: "Choice", extra: true }) },
      { name: "bad.json", json: "{not-json" },
    ]);
    assert.deepEqual(result.loaded, [{ id: "pair", primitive: "Choice" }]);
    assert.equal(result.warnings.length, 1);
    assert.match(result.warnings[0] ?? "", /bad\.json/);

    const shaped = loadDecisions([
      { name: "shape.json", json: JSON.stringify({ id: 1, primitive: "Choice" }) },
      { name: "score.json", json: JSON.stringify({ id: "s", primitive: "Score" }) },
      { name: "noul.json", json: JSON.stringify({ id: "n", primitive: "Noul" }) },
    ]);
    assert.deepEqual(shaped.loaded, [
      { id: "s", primitive: "Score" },
      { id: "n", primitive: "Noul" },
    ]);
    assert.equal(shaped.warnings.length, 1);
    assert.match(shaped.warnings[0] ?? "", /shape\.json/);
  });

  it("rejects illegal probability and empty evidence, and passes 0.8 with evidence", () => {
    assert.deepEqual(checkProbability([1.2]), { ok: false, error: "概率不合法" });
    assert.deepEqual(checkProbability([Number.NaN, 0.2]), { ok: false, error: "概率不合法" });
    assert.deepEqual(checkProbability([0, 1, 0.4]), { ok: true });

    assert.deepEqual(judgePair({ left: "a", right: "b", probability: 1.2, evidence: ["cite"] }), {
      ok: false,
      error: "概率不合法",
    });
    assert.deepEqual(judgePair({ left: "a", right: "b", probability: 0.8, evidence: [] }), {
      ok: false,
      error: "缺少证据",
    });
    assert.deepEqual(
      judgePair({ left: "left", right: "right", probability: 0.8, evidence: ["cite"] }),
      {
        ok: true,
        verdict: "passed",
        left: "left",
        right: "right",
        probability: 0.8,
        evidence: ["cite"],
      },
    );
    const warned = judgePair({ left: "a", right: "b", probability: 0.4, evidence: ["e"] });
    const failed = judgePair({ left: "a", right: "b", probability: 0.39, evidence: ["e"] });
    assert.equal(warned.ok && warned.verdict, "passed_with_warnings");
    assert.equal(failed.ok && failed.verdict, "failed");
  });
});
