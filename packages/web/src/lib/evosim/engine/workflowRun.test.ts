import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createRuns, type Step } from "./workflowRun.ts";

describe("workflow run idempotency and resume", () => {
  it("reuses the run when the key and digest match", () => {
    const runs = createRuns();
    const steps: Step[] = [
      { id: "a", needs: [] },
      { id: "b", needs: ["a"] },
    ];
    const first = runs.submit({ key: "order", digest: "d1", steps });
    const second = runs.submit({ key: "order", digest: "d1", steps });
    assert.deepEqual(first, { ok: true, runId: "run:order", reused: false });
    assert.deepEqual(second, { ok: true, runId: "run:order", reused: true });
    assert.equal(runs.count("order"), 1);
  });

  it("rejects a different digest for the same key", () => {
    const runs = createRuns();
    const steps: Step[] = [{ id: "a", needs: [] }];
    assert.deepEqual(runs.submit({ key: "order", digest: "d1", steps }), {
      ok: true,
      runId: "run:order",
      reused: false,
    });
    assert.deepEqual(runs.submit({ key: "order", digest: "d2", steps }), {
      ok: false,
      error: "摘要不一致",
    });
    assert.equal(runs.count("order"), 1);
  });

  it("resumes only the steps after an interrupt", () => {
    const runs = createRuns();
    const steps: Step[] = [
      { id: "c", needs: ["a"] },
      { id: "a", needs: [] },
      { id: "b", needs: [] },
    ];
    const submitted = runs.submit({ key: "flow", digest: "d", steps });
    assert.deepEqual(submitted, { ok: true, runId: "run:flow", reused: false });
    if (!submitted.ok) return;
    runs.interrupt("run:missing", "a");
    runs.interrupt(submitted.runId, "a");
    assert.deepEqual(runs.resume(submitted.runId), { ok: true, ran: ["b", "c"] });
    assert.deepEqual(runs.resume(submitted.runId), { ok: true, ran: [] });
    assert.equal(runs.count("flow"), 1);
  });

  it("rejects a two-node cycle", () => {
    const runs = createRuns();
    assert.deepEqual(
      runs.submit({
        key: "loop",
        digest: "d",
        steps: [
          { id: "a", needs: ["b"] },
          { id: "b", needs: ["a"] },
        ],
      }),
      { ok: false, error: "工作流存在环" },
    );
    assert.equal(runs.count("loop"), 0);
    assert.deepEqual(runs.resume("run:loop"), { ok: false, error: "没有这个运行" });
  });
});

it("拒绝重复步骤、缺失依赖和不一致的重放，已完成步骤不回退", () => {
  const runs = createRuns();
  const submit = (steps: Step[]) => runs.submit({ key: "one", digest: "d", steps });
  const a = { id: "a", needs: [] };
  const b = { id: "b", needs: ["a"] };
  assert.equal(submit([a, a]).ok, false);
  assert.deepEqual(submit([b]), { ok: false, error: "缺少依赖" });
  assert.equal(submit([a, b]).ok, true);
  assert.equal(submit([a]).ok, false);
  runs.resume("run:one");
  runs.interrupt("run:one", "a");
  assert.deepEqual(runs.resume("run:one"), { ok: true, ran: [] });
});
