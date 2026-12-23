import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { assertSearchAligned, reindexSearch, vacuumSnapshot } from "./searchAlign.ts";

const docs = [
  { id: "pay", title: "支付", body: "支付网关" },
  { id: "order", title: "订单", body: "订单服务" },
];

describe("search alignment", () => {
  it("rebuilds both tables with the same rowid order", () => {
    const index = reindexSearch(docs);
    assert.deepEqual(
      index.unicode61.map((row) => [row.rowid, row.id]),
      [
        [1, "order"],
        [2, "pay"],
      ],
    );
    assert.deepEqual(index.trigram, index.unicode61);
    assert.deepEqual(assertSearchAligned(index, true), { ok: true });
  });

  it("fails when a rowid no longer matches", () => {
    const index = reindexSearch(docs);
    index.trigram[0] = { ...index.trigram[0]!, rowid: 9 };
    const result = assertSearchAligned(index, true);
    assert.equal(result.ok, false);
    if (!result.ok) assert.equal(result.error, "索引错位");
  });

  it("does not produce a snapshot while a blocker is active", () => {
    const result = vacuumSnapshot({ blockers: ["agent_run"], docs, integrityOk: true });
    assert.deepEqual(result, { ok: false, error: "未静默", blocker: "agent_run" });
  });

  it("fails the snapshot when integrity check fails", () => {
    const result = vacuumSnapshot({ blockers: [], docs, integrityOk: false });
    assert.deepEqual(result, { ok: false, error: "完整性失败" });
  });
});
