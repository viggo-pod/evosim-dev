import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import {
  BANNED_TOKENS,
  complianceClean,
  draftComponent,
  exportCodeArchive,
  factAt,
  loadIndustry,
  openSettings,
  outlineToTree,
  phase3,
  queryExternalKnowledge,
  resignDownload,
  runStrategy,
  runWave5Acceptance,
  scheduleJobs,
  sealSettings,
  streamImage,
  treeToOutline,
  CLI_COMMANDS,
} from "./wave5.ts";

describe("wave 5", () => {
  it("keeps a skipped heading outline coherent", () => {
    const tree = outlineToTree("# 订单\n先锁库存\n### 支付\n- 成功\n  - 发货");
    assert.equal(tree[0]?.title, "订单");
    assert.equal(tree[0]?.notes[0], "先锁库存");
    assert.equal(tree[0]?.children[0]?.level, 3);
    assert.equal(tree[0]?.children[0]?.children[0]?.title, "成功");
    const back = treeToOutline(tree);
    assert.match(back, /^# 订单/);
    assert.match(back, /### 支付/);
    assert.match(back, /^- 成功/m);
  });

  it("blocks weak generation and loads a read-only industry pack", () => {
    const blocked = phase3({ aggregate: 70, dimensions: [39, 90], pendingMerges: 2, confirmed: false });
    assert.equal(blocked.ok, false);
    assert.equal(phase3({ aggregate: 90, dimensions: [80, 80, 80], pendingMerges: 0, confirmed: true }).ok, true);
    const globalTags = ["用户标签"];
    const pack = loadIndustry("iot", "ws-1", globalTags);
    assert.equal(pack.tags[0]?.readOnly, true);
    assert.deepEqual(globalTags, ["用户标签"]);
  });

  it("falls back to citations or an outage, and queues one container", () => {
    const rag = queryExternalKnowledge({ reachable: true, embeddingQuota: 0, query: "结算" });
    const down = queryExternalKnowledge({ reachable: false, embeddingQuota: 9, query: "结算" });
    assert.equal(rag.ok && rag.mode === "bm25" && rag.hits[0]?.citations.length === 1, true);
    assert.equal(down.ok, false);
    assert.equal(down.hits.length, 0);
    const jobs = scheduleJobs([...CLI_COMMANDS]);
    assert.deepEqual(
      jobs.callbacks.map((item) => item.at),
      CLI_COMMANDS.map((_, index) => index + 1),
    );
  });

  it("keeps the code archive when the snapshot fails", () => {
    const archive = exportCodeArchive({ snapshotOk: false, bytes: 40, previous: null });
    assert.equal(archive.ok, true);
    if (!archive.ok) return;
    const again = resignDownload(archive.archive, 10_000);
    assert.equal(again.archiveId, archive.archive.id);
    assert.equal(again.rearchived, false);
  });

  it("seals settings with AES-GCM and strips non-importable keys", async () => {
    const sealed = await sealSettings({ theme: "light", licenseKey: "secret", proToken: "x" }, "evosim");
    assert.equal(sealed.filename, "evosim-settings-export.tsec");
    const opened = await openSettings(sealed.bytes, "evosim");
    assert.equal(opened.theme, "light");
    assert.equal("licenseKey" in opened, false);
    assert.equal("proToken" in opened, false);
    await assert.rejects(() => openSettings(sealed.bytes, "wrong"));
  });

  it("isolates a crashing plugin and rejects a bad component", () => {
    const crashed = runStrategy("SearchStrategy", () => {
      throw new Error("boom");
    }, "支付");
    assert.equal(crashed.output, "SearchStrategy:支付");
    assert.equal(crashed.contract, "data-node");
    const draft = draftComponent([], { id: "a", region: "sidebar", title: "目录" });
    const rejected = draftComponent(draft.list, { region: "sidebar" });
    assert.equal(rejected.list.length, 1);
    const image = streamImage({ nodeId: "order-service", tag: "line", reference: false });
    assert.equal(image.ok && image.attachment.state === "draft", true);
  });

  it("returns the historical fact window", () => {
    const fact = factAt(
      [
        { id: "pay", value: "同步扣款", validFrom: "2024-01-01", validTo: "2024-06-01", access: "team" },
        { id: "pay", value: "预占后扣款", validFrom: "2024-06-01", validTo: null, access: "team" },
      ],
      "pay",
      "2024-03-01",
    );
    assert.equal(fact?.value, "同步扣款");
    assert.equal(fact?.validTo, "2024-06-01");
  });

  it("passes the wave 5 acceptance rows and stays clear of TagSpaces Pro", () => {
    const failed = runWave5Acceptance()
      .filter((row) => !row.pass)
      .map((row) => row.id);
    assert.deepEqual(failed, []);
    const source = readFileSync(new URL("./wave5.ts", import.meta.url), "utf8");
    assert.equal(complianceClean(source), true);
    assert.equal(
      BANNED_TOKENS.some((token) => source.includes(token)),
      false,
    );
  });
});
