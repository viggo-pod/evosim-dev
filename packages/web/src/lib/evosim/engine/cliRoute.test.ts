import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { recommend, runCli } from "./cliRoute.ts";

describe("wave 3 multi-CLI advisory routing", () => {
  it("recommends claude-code-cli for the code scene", () => {
    assert.deepEqual(recommend("code"), { cli: "claude-code-cli", tag: "code" });
  });

  it("keeps a non-empty user override even when it differs from the recommendation", () => {
    const advice = recommend("code");
    const run = runCli({ scene: "code", choice: "codex-cli", failures: 0 });
    assert.equal(run.ok, true);
    if (run.ok) {
      assert.equal(run.mode, "multi");
      assert.equal(run.cli, "codex-cli");
      assert.notEqual(run.cli, advice.cli);
      assert.equal(run.attempts, 0);
    }
  });

  it("stays multi after one failure", () => {
    assert.deepEqual(runCli({ scene: "review", failures: 1 }), {
      ok: true,
      mode: "multi",
      cli: "review-cli",
      attempts: 1,
    });
  });

  it("首次失败后允许两次重试，重试均失败后降级", () => {
    assert.equal(runCli({ scene: "code", failures: 2 }).mode, "multi");
    assert.deepEqual(runCli({ scene: "plan", choice: "other-cli", failures: 3 }), {
      ok: false,
      mode: "single",
      error: "已降级为单代理",
      attempts: 3,
    });
  });
});
