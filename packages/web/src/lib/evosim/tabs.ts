import { LAYOUTS, type LayoutId, type WorkspaceTab } from "./types.ts";

const LAYOUT_IDS = new Set(LAYOUTS.map((item) => item.id));

export function isWorkspaceTab(value: unknown): value is WorkspaceTab {
  if (!value || typeof value !== "object") return false;
  const tab = value as Partial<WorkspaceTab>;
  return (
    typeof tab.id === "string" &&
    typeof tab.title === "string" &&
    typeof tab.pinned === "boolean" &&
    typeof tab.query === "string" &&
    typeof tab.layout === "string" &&
    LAYOUT_IDS.has(tab.layout as LayoutId)
  );
}

export function readTabSession(raw: string | null): { tabs: WorkspaceTab[]; activeTabId: string } | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as { tabs?: unknown; activeTabId?: unknown };
    if (!Array.isArray(parsed.tabs)) return null;
    const tabs = parsed.tabs.filter(isWorkspaceTab);
    if (tabs.length === 0) return null;
    const active = tabs.find((tab) => tab.id === parsed.activeTabId) ?? tabs[0];
    if (!active) return null;
    return { tabs, activeTabId: active.id };
  } catch {
    return null;
  }
}

/** Body for POST /db/session. The server names the active id `activeTab`. */
export function sessionRequest(tabs: WorkspaceTab[], activeTabId: string) {
  return { sessionId: "main", tabs, activeTab: activeTabId };
}

/** Parse POST /db/session/load. Never throws. */
export function readServerSession(body: unknown): { tabs: WorkspaceTab[]; activeTabId: string } | null {
  if (!body || typeof body !== "object") return null;
  const root = body as { ok?: unknown; session?: unknown };
  if (root.ok !== true || !root.session || typeof root.session !== "object") return null;
  const session = root.session as { tabs?: unknown; activeTab?: unknown };
  if (!Array.isArray(session.tabs)) return null;
  const tabs = session.tabs.filter(isWorkspaceTab);
  if (tabs.length === 0) return null;
  const active = tabs.find((tab) => tab.id === session.activeTab) ?? tabs[0];
  if (!active) return null;
  return { tabs, activeTabId: active.id };
}

export function reorderTabs(tabs: WorkspaceTab[], fromId: string, toId: string) {
  const next = [...tabs];
  const from = next.findIndex((tab) => tab.id === fromId);
  const to = next.findIndex((tab) => tab.id === toId);
  if (from < 0 || to < 0 || from === to) return tabs;
  const [moved] = next.splice(from, 1);
  if (!moved) return tabs;
  next.splice(to, 0, moved);
  return next;
}

/** Middle-click (button 1) closes an unpinned tab. Any other button is a no-op. */
export function closeTabByButton(tabs: WorkspaceTab[], id: string, button: number): WorkspaceTab[] {
  if (button !== 1) return tabs;
  const tab = tabs.find((item) => item.id === id);
  if (!tab || tab.pinned) return tabs;
  return tabs.filter((item) => item.id !== id);
}

/** Pull an unpinned tab out of the strip. Pinned tabs stay put. */
export function detachTab(
  tabs: WorkspaceTab[],
  id: string,
): { remaining: WorkspaceTab[]; detached: WorkspaceTab | null } {
  const tab = tabs.find((item) => item.id === id);
  if (!tab || tab.pinned) return { remaining: tabs, detached: null };
  return { remaining: tabs.filter((item) => item.id !== id), detached: tab };
}

const WINDOW_KEY = "evosim-window:";

export function windowHandoffKey(id: string): string {
  return `${WINDOW_KEY}${id}`;
}

/** Same-origin popup path. Rejects an id that could change the path or query shape. */
export function windowSearch(id: string): string | null {
  if (!id.trim() || /[/?#\\]/.test(id)) return null;
  return `/?window=${encodeURIComponent(id)}`;
}

export function readWindowId(search: string): string | null {
  const id = new URLSearchParams(search).get("window");
  if (!id || !id.trim() || /[/?#\\]/.test(id)) return null;
  return id;
}
