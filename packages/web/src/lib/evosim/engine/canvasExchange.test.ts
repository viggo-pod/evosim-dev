import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { OntologyObject } from "../types.ts";
import { fromCanvas, stageExport, toCanvas } from "./canvasExchange.ts";

const MAX_BYTES = 32 * 1024 * 1024;

function makeObject(
  partial: Pick<OntologyObject, "objectId" | "title"> & Partial<OntologyObject>,
): OntologyObject {
  return {
    objectId: partial.objectId,
    objectType: partial.objectType ?? "Module",
    title: partial.title,
    properties: partial.properties ?? { status: "draft", summary: "" },
    relations: partial.relations ?? [],
    sources: partial.sources ?? [],
    governance: partial.governance ?? { schemaVersion: "5.0.0", status: "committed" },
    x: partial.x ?? 0,
    y: partial.y ?? 0,
  };
}

function frame(id: string, extra: Record<string, unknown> = {}) {
  return { id, x: 0, y: 0, width: 10, height: 10, ...extra };
}

describe("canvas exchange", () => {
  it("roundtrips object ids and extensions", () => {
    const extensions = { objectType: "Module", layoutState: { id: "free", zoom: 1 } };
    const objects = [
      makeObject({
        objectId: "pay",
        title: "支付",
        x: 12,
        y: 24,
        relations: [{ id: "rel-1", kind: "dependsOn", targetId: "settle", label: "依赖" }],
      }),
      makeObject({ objectId: "settle", title: "结算", x: 40, y: 8 }),
    ];
    const doc = toCanvas(objects, extensions);
    assert.equal(doc.extensions, extensions);
    assert.deepEqual(doc.nodes, [
      { id: "pay", type: "text", text: "支付", x: 12, y: 24, width: 180, height: 68 },
      { id: "settle", type: "text", text: "结算", x: 40, y: 8, width: 180, height: 68 },
    ]);
    assert.deepEqual(doc.edges, [{ id: "rel-1", fromNode: "pay", toNode: "settle", label: "依赖" }]);

    const imported = fromCanvas(JSON.parse(JSON.stringify(doc)));
    assert.equal(imported.ok, true);
    if (!imported.ok) return;
    assert.deepEqual(imported.ids, ["pay", "settle"]);
    assert.deepEqual(imported.extensions, extensions);
  });

  it("rejects duplicate node or edge ids", () => {
    const duplicateNode = fromCanvas({
      nodes: [frame("a", { type: "text", text: "A" }), frame("a", { type: "text", text: "B" })],
      edges: [],
    });
    assert.equal(duplicateNode.ok, false);
    if (duplicateNode.ok) return;
    assert.equal(duplicateNode.error, "重复 id");

    const duplicateEdge = fromCanvas({
      nodes: [frame("a", { type: "text", text: "A" }), frame("b", { type: "text", text: "B" })],
      edges: [
        { id: "e", fromNode: "a", toNode: "b" },
        { id: "e", fromNode: "b", toNode: "a" },
      ],
    });
    assert.equal(duplicateEdge.ok, false);
    if (duplicateEdge.ok) return;
    assert.equal(duplicateEdge.error, "重复 id");
  });

  it("rejects an edge whose endpoint is missing", () => {
    const result = fromCanvas({
      nodes: [frame("a", { type: "text", text: "A" })],
      edges: [{ id: "e", fromNode: "a", toNode: "missing" }],
    });
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.equal(result.error, "边端点不存在");
  });

  it("rejects a node listed in more than one group", () => {
    const conflict = fromCanvas({
      nodes: [
        frame("g1", { type: "group", children: ["n"] }),
        frame("g2", { type: "group", children: ["n", "m"] }),
        frame("n", { type: "text", text: "N" }),
        frame("m", { type: "text", text: "M" }),
      ],
      edges: [],
    });
    assert.equal(conflict.ok, false);
    if (conflict.ok) return;
    assert.equal(conflict.error, "分组归属冲突");

    const single = fromCanvas({
      nodes: [
        frame("g", { type: "group", children: ["n"] }),
        frame("n", { type: "text", text: "N" }),
      ],
    });
    assert.equal(single.ok, true);
  });

  it("rejects documents over 32 MiB and accepts the boundary", () => {
    const over = fromCanvas({ nodes: [], edges: [] }, MAX_BYTES + 1);
    assert.equal(over.ok, false);
    if (over.ok) return;
    assert.equal(over.error, "超过 32 MiB");

    const boundary = fromCanvas({ nodes: [] }, MAX_BYTES);
    assert.equal(boundary.ok, true);
    if (!boundary.ok) return;
    assert.deepEqual(boundary.extensions, {});
  });

  it("rejects a file node whose path is not assets/<name>", () => {
    for (const file of ["notes/a.png", "assets/nested/a.png", "assets/", "/assets/a.png", "assets\\a.png"]) {
      const result = fromCanvas({
        nodes: [frame("f", { type: "file", file })],
        edges: [],
      });
      assert.equal(result.ok, false, file);
      if (result.ok) return;
      assert.equal(result.error, "资源路径不合法");
    }
    const good = fromCanvas({
      nodes: [frame("f", { type: "file", file: "assets/a.png" })],
      edges: [],
    });
    assert.equal(good.ok, true);
  });

  it("rejects coordinates that are present but not safe integers", () => {
    const fractional = fromCanvas({
      nodes: [frame("n", { type: "text", text: "N", x: 1.5 })],
      edges: [],
    });
    assert.equal(fractional.ok, false);
    if (fractional.ok) return;
    assert.equal(fractional.error, "坐标不是安全整数");

    const unsafe = fromCanvas({
      nodes: [frame("n", { type: "text", text: "N", width: Number.MAX_SAFE_INTEGER + 2 })],
    });
    assert.equal(unsafe.ok, false);
    if (unsafe.ok) return;
    assert.equal(unsafe.error, "坐标不是安全整数");

    const missing = fromCanvas({
      nodes: [{ id: "n", type: "text", text: "N" }],
      edges: [],
    });
    assert.equal(missing.ok, true);
  });

  it("rolls an export back without keeping the final path", () => {
    const doc = toCanvas([makeObject({ objectId: "a", title: "甲" })]);
    const published = stageExport(doc);
    assert.deepEqual(published, { ok: true, path: "graph.canvas", staged: false });

    const rolled = stageExport(doc, { fail: true });
    assert.equal(rolled.ok, false);
    assert.equal(rolled.staged, false);
    if (rolled.ok) return;
    assert.equal(rolled.error, "导出已回滚");
    assert.equal("path" in rolled, false);
  });

  it("rejects a non-document", () => {
    const result = fromCanvas(null);
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.equal(result.error, "文档不合法");
  });
});
