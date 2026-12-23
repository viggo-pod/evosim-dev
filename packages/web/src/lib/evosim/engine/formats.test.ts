import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { snapshotReceipts, type SnapNode } from "./formats.ts";

const AMP = String.fromCharCode(38);
const LT = String.fromCharCode(60);
const GT = String.fromCharCode(62);
const QUOT = String.fromCharCode(34);

function escaped(value: string): string {
  return value
    .replaceAll(AMP, `${AMP}amp;`)
    .replaceAll(LT, `${AMP}lt;`)
    .replaceAll(GT, `${AMP}gt;`)
    .replaceAll(QUOT, `${AMP}quot;`);
}

describe("snapshot receipts", () => {
  it("escapes titles and summaries in the html document", () => {
    const id = `a${QUOT}b`;
    const title = `A ${AMP} B ${LT}C${GT}`;
    const summary = `say ${QUOT}hi${QUOT} ${AMP} ${LT}ok${GT}`;
    const receipt = snapshotReceipts([{ id, title, summary }]);
    assert.match(receipt.html, /^<!DOCTYPE html>/);
    assert.match(receipt.html, /<html lang="zh-CN">/);
    assert.equal(receipt.html.includes(`<title>${escaped(title)}</title>`), true);
    assert.equal(receipt.html.includes(`data-id="${escaped(id)}"`), true);
    assert.equal(receipt.html.includes(`<h2>${escaped(title)}</h2>`), true);
    assert.equal(receipt.html.includes(`<p>${escaped(summary)}</p>`), true);
    assert.equal(receipt.html.includes(title), false);
    assert.equal(receipt.html.includes(summary), false);
    assert.equal(receipt.html.includes(id), false);
    assert.equal(receipt.outline, `- ${title}\n  ${summary}`);
    assert.deepEqual(receipt.pdf, { pages: 1, title });
  });

  it("sorts the outline and html by id and keeps the input unchanged", () => {
    const nodes: SnapNode[] = [
      { id: "c", title: "丙", summary: "三" },
      { id: "a", title: "甲", summary: "一" },
      { id: "b", title: "乙", summary: "二" },
    ];
    const before = nodes.map((node) => ({ ...node }));
    const receipt = snapshotReceipts(nodes);
    assert.deepEqual(nodes, before);
    assert.equal(receipt.outline, "- 甲\n  一\n- 乙\n  二\n- 丙\n  三");
    assert.ok(receipt.html.indexOf(`data-id="a"`) < receipt.html.indexOf(`data-id="b"`));
    assert.ok(receipt.html.indexOf(`data-id="b"`) < receipt.html.indexOf(`data-id="c"`));
    assert.equal(receipt.pdf.title, "甲");
    assert.equal(receipt.pdf.pages, 1);
    const again = snapshotReceipts([...nodes].reverse());
    assert.equal(again.html, receipt.html);
    assert.equal(again.outline, receipt.outline);
    assert.deepEqual(again.pdf, receipt.pdf);
    assert.equal(snapshotReceipts(nodes).html, receipt.html);
  });

  it("returns an empty-graph receipt titled 空图", () => {
    const receipt = snapshotReceipts([]);
    assert.equal(receipt.outline, "");
    assert.deepEqual(receipt.pdf, { pages: 1, title: "空图" });
    assert.equal(receipt.html.includes("<title>空图</title>"), true);
    assert.equal(receipt.html.includes("data-id"), false);
    assert.equal(receipt.html.includes("<article"), false);
    assert.equal(snapshotReceipts([]).html, receipt.html);
  });

  it("uses one page through 8 nodes and two pages at 9", () => {
    const eight = Array.from({ length: 8 }, (_, index) => ({
      id: `n${index}`,
      title: `t${index}`,
      summary: `s${index}`,
    }));
    const nine = [...eight, { id: "n8", title: "t8", summary: "s8" }];
    assert.equal(snapshotReceipts(eight).pdf.pages, 1);
    const receipt = snapshotReceipts(nine);
    assert.equal(receipt.pdf.pages, 2);
    assert.equal(receipt.pdf.title, "t0");
    assert.equal(receipt.outline.split("\n").filter((line) => line.startsWith("- ")).length, 9);
    assert.equal(receipt.html.match(/data-id="/g)?.length, 9);
  });
});
