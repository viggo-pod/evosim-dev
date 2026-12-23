import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { canonicalDelta, commitChanges } from "./commitPipeline.ts";

describe("wave 3 commit pipeline", () => {
  it("reordered keys and one real property change yield exactly one field", () => {
    const delta = canonicalDelta(
      { id: "node-a", props: { title: "旧", status: "draft", owner: "ada" } },
      { id: "node-a", props: { owner: "ada", title: "新", status: "draft" } },
    );
    assert.deepEqual(delta, [{ key: "title", from: "旧", to: "新" }]);
  });

  it("records provenance only for the changed node and copies actor and at", () => {
    const result = commitChanges({
      before: [
        { id: "n1", props: { title: "旧" } },
        { id: "n2", props: { z: "1", a: "keep" } },
      ],
      after: [
        { id: "n2", props: { a: "keep", z: "1" } },
        { id: "n1", props: { title: "新", extra: "x" } },
      ],
      actor: "ada",
      at: "2026-12-23T17:24:00Z",
    });
    assert.equal(result.provenance.length, 1);
    assert.equal(result.summary.changedNodes, 1);
    assert.equal(result.summary.changedFields, 2);
    assert.deepEqual(result.provenance[0], {
      at: "2026-12-23T17:24:00Z",
      node: "n1",
      delta: "extra:->x, title:旧->新",
      actor: "ada",
    });
  });

  it("identical props in different key order produce empty provenance", () => {
    const result = commitChanges({
      before: [{ id: "n1", props: { b: "2", a: "1" } }],
      after: [{ id: "n1", props: { a: "1", b: "2" } }],
      actor: "ada",
      at: "2026-12-23T17:24:00Z",
    });
    assert.deepEqual(result.provenance, []);
    assert.equal(result.summary.changedFields, 0);
    assert.equal(result.summary.changedNodes, 0);
  });

  it("always returns the five commit steps starting with 影响范围", () => {
    const result = commitChanges({
      before: [],
      after: [],
      actor: "ada",
      at: "2026-12-23T17:24:00Z",
    });
    assert.equal(result.steps.length, 5);
    assert.equal(result.steps[0], "影响范围");
    assert.deepEqual(result.steps, ["影响范围", "结构校验", "缺口", "变更摘要", "索引同步"]);
  });
});
