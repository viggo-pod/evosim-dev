import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ORDER_OBJECTS } from "../order.ts";
import {
  checkAnswers,
  compileWorkflow,
  findGaps,
  judgeT1,
  judgeT3,
  ORDER_WORKFLOW,
  propagate,
  qualityGate,
  resumeRun,
  runUntil,
  runWave4Acceptance,
  sameImpact,
  startRun,
  applyCloseGap,
} from "./wave4.ts";

describe("wave 4", () => {
  it("writes a close-gap assignment onto the object and refuses a blank assignee", () => {
    const object = ORDER_OBJECTS[0];
    if (!object) throw new Error("missing object");
    const written = applyCloseGap(object, "ada", "high", "2026-12-31");
    assert.equal(written?.properties.assignedTo, "ada");
    assert.equal(written?.properties.priority, "high");
    assert.equal(written?.properties.dueDate, "2026-12-31");
    assert.equal(written?.properties.status, object.properties.status);
    assert.equal(applyCloseGap(object, "  ", "high", "today"), null);
    assert.equal(object.properties.assignedTo, undefined);
  });

  it("repeats the same downstream factors", () => {
    const first = propagate(ORDER_OBJECTS, "order-service");
    for (let index = 0; index < 100; index += 1) {
      assert.equal(sameImpact(first, propagate(ORDER_OBJECTS, "order-service")), true);
    }
    assert.equal(first.isolated, false);
    assert.ok(first.impacts.some((hit) => hit.objectId === "ship-flow"));
  });

  it("stops on an isolated node and a cycle", () => {
    const alone = { ...ORDER_OBJECTS[0], relations: [] };
    assert.equal(propagate([alone], alone.objectId).note, "无可传播影响路径");
    const loop = propagate(
      [
        { ...ORDER_OBJECTS[0], objectId: "a", relations: [{ id: "1", kind: "dependsOn", targetId: "b", label: "调用" }] },
        { ...ORDER_OBJECTS[1], objectId: "b", relations: [{ id: "2", kind: "dependsOn", targetId: "a", label: "更新" }] },
      ],
      "a",
    );
    assert.deepEqual(
      loop.impacts.map((hit) => hit.objectId),
      ["b"],
    );
  });

  it("resumes a workflow without redoing finished steps", () => {
    assert.equal(compileWorkflow(ORDER_WORKFLOW).ok, true);
    assert.equal(compileWorkflow([ORDER_WORKFLOW[0], ORDER_WORKFLOW[0]]).ok, false);
    assert.equal(
      compileWorkflow([
        { id: "a", title: "A", needs: ["b"] },
        { id: "b", title: "B", needs: ["a"] },
      ]).ok,
      false,
    );
    const paused = runUntil(startRun(ORDER_WORKFLOW), ORDER_WORKFLOW, "s2");
    assert.deepEqual(
      paused.steps.map((step) => step.status),
      ["done", "done", "pending", "pending", "pending", "pending"],
    );
    const done = resumeRun(paused, ORDER_WORKFLOW);
    assert.equal(
      done.steps.every((step) => step.status === "done"),
      true,
    );
  });

  it("keeps gap suggestions from mutating the graph", () => {
    const snapshot = JSON.stringify(ORDER_OBJECTS);
    const gaps = findGaps(ORDER_OBJECTS);
    assert.equal(JSON.stringify(ORDER_OBJECTS), snapshot);
    assert.equal(
      gaps.some((gap) => gap.objectId === "order-state" && gap.suggestion?.label === "通知"),
      true,
    );
  });

  it("rejects illegal probabilities and empty evidence", () => {
    assert.equal(qualityGate(75, [40, 40, 90]), "passed_with_warnings");
    assert.equal(qualityGate(90, [80, 80, 80]), "passed");
    assert.equal(qualityGate(90, []), "failed");
    assert.equal(qualityGate(90, [Number.NaN]), "failed");
    assert.equal(qualityGate(101, [80]), "failed");
    assert.equal(qualityGate(75, [39, 90]), "failed");
    assert.equal(checkAnswers({ yes: Number.NaN, no: 0.2 }, ["yes", "no"]).ok, false);
    assert.equal(checkAnswers({ yes: 1.1, no: 0 }, ["no", "yes"]).ok, false);
    const scored = judgeT1(
      ORDER_OBJECTS.find((object) => object.objectId === "order-service")!,
      ORDER_OBJECTS,
    );
    assert.equal(scored.verdict === "failed", false);
    assert.ok(scored.evidence_refs.length > 0);
    const weak = judgeT1(
      {
        ...ORDER_OBJECTS[0],
        properties: { status: "draft", summary: "" },
        relations: [],
        face: undefined,
      },
      ORDER_OBJECTS,
    );
    assert.equal(weak.verdict, "failed");
    const compared = judgeT3(
      ORDER_OBJECTS.find((object) => object.objectId === "order-service")!,
      ORDER_OBJECTS.find((object) => object.objectId === "order-state")!,
      ORDER_OBJECTS,
    );
    assert.equal(compared.evidence_refs.length >= 2, true);
  });

  it("passes the wave 4 acceptance rows", () => {
    const failed = runWave4Acceptance(ORDER_OBJECTS)
      .filter((row) => !row.pass)
      .map((row) => row.id);
    assert.deepEqual(failed, []);
  });
});
