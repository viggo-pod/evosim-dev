import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { SEED_OBJECTS, SEED_TAGS } from "../seed.ts";
import {
  authorizeWrite,
  bindMcp,
  protectionReason,
  pushCheckpoint,
  QUIESCENT_BLOCKERS,
  rollbackPointer,
  runWave3Acceptance,
  searchScoped,
  takeSnapshot,
  tryWrite,
  visibleObjects,
} from "./wave3.ts";

describe("wave 3 guard", () => {
  it("不可见节点的关系不进入导出和推演", () => {
    const [source, target] = SEED_OBJECTS;
    const graph = [
      { ...source, governance: { ...source.governance, accessLevel: "public" as const },
        relations: [{ id: "edge", targetId: target.objectId, kind: "contains" as const }] },
      { ...target, governance: { ...target.governance, accessLevel: "internal" as const } },
    ];
    assert.deepEqual(visibleObjects(graph, "guest").map((node) => node.relations), [[]]);
    assert.equal(visibleObjects(graph, "developer")[0].relations.length, 1);
  });

  it("drops unauthorized objects before search", () => {
    assert.equal(searchScoped(SEED_OBJECTS, SEED_TAGS, "失步", "guest").length, 0);
    assert.equal(visibleObjects(SEED_OBJECTS, "guest").some((object) => object.objectId === "risk-desync"), false);
    assert.equal(visibleObjects(SEED_OBJECTS, "auditor").some((object) => object.objectId === "agent-arch"), false);
    assert.equal(
      visibleObjects(SEED_OBJECTS, "developer").some((object) => object.objectId === "agent-arch"),
      true,
    );
  });

  it("blocks protected path variants", () => {
    const blocked = [
      ".git/HEAD",
      "src/AGENTS.md",
      `notes/CLAUDE${String.fromCharCode(0x200b)}.md`,
      "skill.md",
      ".ENV",
      "app/.env.production",
      "AGENTS~1.MD",
      "repo/.github/workflows/ci.yml",
    ];
    for (const path of blocked) {
      assert.notEqual(protectionReason(path), null, path);
    }
    assert.equal(protectionReason("gdd/combat.md"), null);
  });

  it("fails closed and keeps the loser off the file", () => {
    assert.equal(
      authorizeWrite({ role: "admin", opAuth: "full_access", auditOk: false }).ok,
      false,
    );
    const file = { path: "notes/design.md", revision: 3, text: "当前" };
    const lost = tryWrite({
      file,
      path: file.path,
      baseRevision: 2,
      text: "旧代理",
      agentId: "agent-a",
      role: "developer",
      opAuth: "auto_accept_edit",
      auditOk: true,
    });
    assert.equal(lost.ok, false);
    if (!lost.ok) {
      assert.equal(lost.file.text, "当前");
      assert.equal(lost.conflictName, "notes/design.conflict-agent-a.md");
    }
  });

  it("blocks every quiescent snapshot and rejects rollback past the start", () => {
    for (const blocker of QUIESCENT_BLOCKERS) {
      assert.equal(takeSnapshot([blocker]).ok, false);
    }
    assert.equal(takeSnapshot([]).ok, true);
    assert.equal(QUIESCENT_BLOCKERS.length, 13);
    const moved = rollbackPointer(4, 3, 3);
    assert.equal(moved.ok && moved.pointer, 0);
    assert.equal(rollbackPointer(4, 3, 4).ok, false);
    const pushed = pushCheckpoint(
      [{ id: 1, label: "基线", text: "a", revision: 1 }],
      0,
      { text: "b", revision: 2 },
      "提交",
    );
    assert.equal(pushed.pointer, 1);
    assert.equal(pushed.history[1]?.text, "b");
  });

  it("rejects wildcard and cleartext public binds", () => {
    assert.equal(bindMcp("0.0.0.0", false).ok, false);
    assert.equal(bindMcp("0.0.0.0", true).ok, false);
    assert.equal(bindMcp("192.168.1.9", false).ok, false);
    assert.equal(bindMcp("192.168.1.9", true).ok, true);
    assert.equal(bindMcp("localhost", false).ok, true);
  });

  it("passes the wave 3 acceptance rows on the seed graph", () => {
    const rows = runWave3Acceptance(SEED_OBJECTS, SEED_TAGS);
    const failed = rows.filter((row) => !row.pass).map((row) => `${row.id}: ${row.detail}`);
    assert.deepEqual(failed, []);
  });
});
