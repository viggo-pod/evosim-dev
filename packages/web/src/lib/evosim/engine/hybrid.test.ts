import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { recallEmbedding, reindex, rememberEmbedding, searchHybrid, type Doc } from "./hybrid.ts";

function doc(partial: Pick<Doc, "id" | "title"> & Partial<Doc>): Doc {
  return {
    text: partial.title,
    type: "Module",
    tags: [],
    status: "done",
    domain: "order",
    access: "internal",
    path: `gdd/${partial.id}.md`,
    revision: 1,
    ...partial,
  };
}

const library: Doc[] = [
  doc({ id: "sys-battle", title: "战斗系统", type: "System", domain: "game", revision: 4 }),
  doc({ id: "pay", title: "结算规范", text: "结算规则", domain: "order", revision: 3 }),
  doc({
    id: "secret-battle",
    title: "战斗系统",
    type: "System",
    access: "secret",
    domain: "game",
    path: "secret/battle.md",
    revision: 9,
  }),
];

describe("hybrid search", () => {
  it("matches a one-character typo and keeps a citation", () => {
    const result = searchHybrid(library, "战头系统");
    assert.equal(result.hits[0]?.id, "sys-battle");
    assert.equal(result.hits.some((hit) => hit.id === "secret-battle"), false);
    const citation = result.hits[0]?.citation;
    assert.equal(citation?.nodeId, "sys-battle");
    assert.equal(citation?.chunkId, "sys-battle#0");
    assert.equal(citation?.locator, "gdd/sys-battle.md");
    assert.equal(citation?.sourceRevision, 4);
  });

  it("expands 支付 to 结算 and clusters by domain", () => {
    const result = searchHybrid(library, "支付");
    assert.equal(result.hits.some((hit) => hit.id === "pay"), true);
    assert.ok(result.clusters.order?.includes("pay"));
  });

  it("translates a dependency question and degrades without vectors", () => {
    const asked = searchHybrid(library, "哪些系统依赖战斗系统？");
    assert.equal(asked.translated, "rel:depends-on←(sys-battle)");
    assert.equal(asked.channel, "semantic");
    const degraded = searchHybrid(library, "战斗系统", { vector: false });
    assert.equal(degraded.status, "degraded");
    assert.equal(degraded.hits[0]?.id, "sys-battle");
  });

  it("paginates ties by id and repeats the same order", () => {
    const twins = [doc({ id: "m", title: "同名" }), doc({ id: "a", title: "同名" })];
    const first = searchHybrid(twins, "同名", { page: 1, pageSize: 1 });
    const second = searchHybrid(twins, "同名", { page: 1, pageSize: 1 });
    assert.deepEqual(first.hits.map((hit) => hit.id), ["a"]);
    assert.deepEqual(
      second.hits.map((hit) => hit.id),
      first.hits.map((hit) => hit.id),
    );
    assert.equal(searchHybrid(twins, "同名", { page: 2, pageSize: 1 }).hits[0]?.id, "m");
  });

  it("reindexes a document incrementally unless a full rebuild is requested", () => {
    assert.equal(reindex({ path: "gdd/pay.md" }).mode, "incremental");
    assert.equal(reindex({ path: "gdd/pay.md", full: true }).mode, "full");
  });

  it("expires cached embeddings after one hour", () => {
    rememberEmbedding("q", [1, 2], 0);
    assert.deepEqual(recallEmbedding("q", 10), [1, 2]);
    assert.equal(recallEmbedding("q", 60 * 60 * 1000), null);
  });
});

it("权限过滤先于自然语言解析与去重", () => {
  const hidden = doc({ id: "hidden-id", title: "保密系统", access: "secret" });
  const result = searchHybrid([hidden], "哪些系统依赖保密系统？");
  assert.equal(result.translated?.includes("hidden-id"), false);
  const allowed = doc({ id: hidden.id, title: "公共目录" });
  assert.equal(searchHybrid([hidden, allowed], "公共目录").hits[0]?.title, "公共目录");
});
