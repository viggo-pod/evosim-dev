import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createSession } from "./locks.ts";

describe("subtree locks, worktrees, and merge queue", () => {
  it("two agents lock disjoint nodes, both ok", () => {
    const session = createSession();
    assert.deepEqual(session.lock("alpha", ["a", "a1"]), { ok: true });
    assert.deepEqual(session.lock("beta", ["b", "b1"]), { ok: true });
  });

  it("second agent cannot lock a node held by the first; first lock remains", () => {
    const session = createSession();
    assert.deepEqual(session.lock("alpha", ["held"]), { ok: true });
    assert.deepEqual(session.lock("beta", ["held", "free"]), { ok: false, error: "子树已锁定" });
    assert.deepEqual(session.lock("gamma", ["free"]), { ok: true });
    assert.deepEqual(session.lock("beta", ["held"]), { ok: false, error: "子树已锁定" });
    assert.deepEqual(session.lock("alpha", ["held", "more"]), { ok: true });
    assert.deepEqual(session.lock("beta", ["more"]), { ok: false, error: "子树已锁定" });
    session.release("alpha");
    assert.deepEqual(session.lock("beta", ["held", "more"]), { ok: true });
  });

  it("both touch shared.md; canGenerate fails until clear", () => {
    const session = createSession();
    session.touch("alpha", "alpha.md");
    session.touch("beta", "beta.md");
    session.touch("alpha", "zeta.md");
    session.touch("beta", "shared.md");
    session.touch("alpha", "shared.md");
    session.touch("beta", "zeta.md");
    assert.deepEqual(session.overlap(), ["shared.md", "zeta.md"]);
    assert.deepEqual(session.canGenerate(), {
      ok: false,
      error: "合并队列未清空",
      files: ["shared.md", "zeta.md"],
    });
    session.clear("zeta.md");
    assert.deepEqual(session.canGenerate(), {
      ok: false,
      error: "合并队列未清空",
      files: ["shared.md"],
    });
    session.clear("shared.md");
    assert.deepEqual(session.overlap(), []);
    assert.deepEqual(session.canGenerate(), { ok: true });
  });

  it("worktree paths differ and include the agent id", () => {
    const session = createSession();
    const alpha = session.worktree("alpha");
    const beta = session.worktree("beta");
    assert.equal(alpha, "worktree/alpha");
    assert.equal(beta, "worktree/beta");
    assert.notEqual(alpha, beta);
    assert.equal(alpha.includes("alpha"), true);
    assert.equal(beta.includes("beta"), true);
    assert.equal(session.worktree("alpha"), alpha);
  });
});
