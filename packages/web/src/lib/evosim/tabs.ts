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
