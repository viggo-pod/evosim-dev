import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readTabSession, reorderTabs } from "./tabs.ts";
import type { WorkspaceTab } from "./types.ts";

const tabs: WorkspaceTab[] = [
  { id: "a", title: "A", pinned: true, layout: "hierarchy", query: "" },
  { id: "b", title: "B", pinned: false, layout: "mindmap", query: "支付" },
  { id: "c", title: "C", pinned: false, layout: "free", query: "" },
];

describe("workspace tabs", () => {
  it("reorders without dropping a tab", () => {
    assert.deepEqual(
      reorderTabs(tabs, "c", "a").map((tab) => tab.id),
      ["c", "a", "b"],
    );
    assert.equal(reorderTabs(tabs, "missing", "a"), tabs);
  });

  it("restores a saved session and ignores junk", () => {
    const saved = readTabSession(JSON.stringify({ tabs, activeTabId: "b" }));
    assert.equal(saved?.activeTabId, "b");
    assert.equal(saved?.tabs[1]?.layout, "mindmap");
    assert.equal(readTabSession("{"), null);
    assert.equal(readTabSession(JSON.stringify({ tabs: [{ id: "x" }], activeTabId: "x" })), null);
  });
});
