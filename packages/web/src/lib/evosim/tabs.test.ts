import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { closeTabByButton, detachTab, readServerSession, readTabSession, readWindowId, reorderTabs, sessionRequest, windowSearch } from "./tabs.ts";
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

  it("middle-click closes an unpinned tab and ignores other buttons", () => {
    assert.deepEqual(
      closeTabByButton(tabs, "b", 1).map((tab) => tab.id),
      ["a", "c"],
    );
    assert.equal(closeTabByButton(tabs, "b", 0), tabs);
    assert.equal(closeTabByButton(tabs, "c", 2), tabs);
  });

  it("keeps a pinned tab on middle-click", () => {
    assert.equal(closeTabByButton(tabs, "a", 1), tabs);
  });

  it("detaches an unpinned tab and refuses a pinned one", () => {
    const moved = detachTab(tabs, "c");
    assert.equal(moved.detached?.id, "c");
    assert.equal(moved.detached?.pinned, false);
    assert.deepEqual(
      moved.remaining.map((tab) => tab.id),
      ["a", "b"],
    );
    const pinned = detachTab(tabs, "a");
    assert.equal(pinned.detached, null);
    assert.equal(pinned.remaining, tabs);
    assert.equal(windowSearch("c"), "/?window=c");
    assert.equal(windowSearch("a/b"), null);
    assert.equal(readWindowId("?window=c"), "c");
    assert.equal(readWindowId("?window=a%2Fb"), null);
  });

  it("round-trips a server session through activeTab", () => {
    const request = sessionRequest(tabs, "b");
    assert.deepEqual(request, { sessionId: "main", tabs, activeTab: "b" });
    assert.deepEqual(readServerSession({ ok: true, session: request }), {
      tabs,
      activeTabId: "b",
    });
  });

  it("returns null for a null session or a failed response", () => {
    assert.equal(readServerSession({ ok: true, session: null }), null);
    assert.equal(readServerSession({ ok: false, session: null }), null);
    assert.equal(
      readServerSession({ ok: false, session: { sessionId: "main", tabs, activeTab: "a" } }),
      null,
    );
    assert.equal(readServerSession(null), null);
    assert.equal(readServerSession({ ok: true }), null);
  });

  it("drops a tab that is not a workspace tab", () => {
    const restored = readServerSession({
      ok: true,
      session: {
        sessionId: "main",
        tabs: [tabs[0], { id: "bad" }, tabs[1]],
        activeTab: "b",
      },
    });
    assert.deepEqual(
      restored?.tabs.map((tab) => tab.id),
      ["a", "b"],
    );
    assert.equal(restored?.activeTabId, "b");
    assert.equal(
      readServerSession({
        ok: true,
        session: { sessionId: "main", tabs: [{ id: "bad" }], activeTab: "bad" },
      }),
      null,
    );
  });

  it("falls back to the first valid tab when activeTab is not in the list", () => {
    const restored = readServerSession({
      ok: true,
      session: {
        sessionId: "main",
        tabs: [{ id: "bad" }, tabs[2], tabs[0]],
        activeTab: "missing",
      },
    });
    assert.deepEqual(
      restored?.tabs.map((tab) => tab.id),
      ["c", "a"],
    );
    assert.equal(restored?.activeTabId, "c");
  });
});

it("本地与服务端恢复时过滤空标识和重复标签", () => {
  const items = [tabs[0], { ...tabs[1], id: " " }, tabs[0], tabs[2]];
  const expected = { tabs: [tabs[0], tabs[2]], activeTabId: "c" };
  assert.deepEqual(readTabSession(JSON.stringify({ tabs: items, activeTabId: "c" })), expected);
  assert.deepEqual(readServerSession({ ok: true, session: { tabs: items, activeTab: "c" } }), expected);
});
