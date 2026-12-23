import { Command, Pin, Plus, X } from "lucide-react";
import { useEffect } from "react";
import { useEvosim } from "@/lib/evosim/store";
import { LAYOUTS } from "@/lib/evosim/types";

function isTypingTarget(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
}

export function TopBar() {
  const tabs = useEvosim((state) => state.tabs);
  const activeTabId = useEvosim((state) => state.activeTabId);
  const layout = useEvosim((state) => state.layout);
  const activateTab = useEvosim((state) => state.activateTab);
  const closeTab = useEvosim((state) => state.closeTab);
  const pinTab = useEvosim((state) => state.pinTab);
  const openTab = useEvosim((state) => state.openTab);
  const setLayout = useEvosim((state) => state.setLayout);
  const togglePalette = useEvosim((state) => state.togglePalette);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.repeat) return;
      const api = useEvosim.getState();
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        api.togglePalette();
        return;
      }
      if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey) return;
      if (isTypingTarget(event.target)) return;
      event.preventDefault();
      api.togglePalette();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <header className="w-full min-w-0 border-b border-border bg-surface font-sans">
      <div className="flex flex-wrap items-center gap-2 px-3 py-2">
        <div className="min-w-0 shrink-0">
          <div className="text-fg">EvoSim</div>
          <div className="text-muted">演化推演</div>
        </div>
        <div
          role="tablist"
          aria-label="工作区标签"
          className="flex min-w-0 basis-full gap-1 overflow-x-auto lg:basis-auto lg:flex-1"
        >
          {tabs.map((tab) => {
            const active = tab.id === activeTabId;
            return (
              <div
                key={tab.id}
                role="tab"
                aria-selected={active}
                tabIndex={0}
                onClick={() => activateTab(tab.id)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    activateTab(tab.id);
                  }
                }}
                onMouseDown={(event) => {
                  if (event.button === 1) event.preventDefault();
                }}
                onAuxClick={(event) => {
                  if (event.button === 1) {
                    event.preventDefault();
                    closeTab(tab.id);
                  }
                }}
                className={`flex h-11 shrink-0 items-center gap-1 rounded-lg border px-2 ${
                  active ? "border-primary text-fg" : "border-border text-muted"
                }`}
              >
                <span className="max-w-40 truncate">{tab.title}</span>
                <button
                  type="button"
                  aria-label={tab.pinned ? "取消固定" : "固定"}
                  aria-pressed={tab.pinned}
                  onClick={(event) => {
                    event.stopPropagation();
                    pinTab(tab.id);
                  }}
                  className="inline-flex h-11 w-11 items-center justify-center rounded-lg"
                >
                  <Pin className={tab.pinned ? "size-4 text-primary" : "size-4"} aria-hidden />
                </button>
                {tab.pinned ? null : (
                  <button
                    type="button"
                    aria-label="关闭"
                    onClick={(event) => {
                      event.stopPropagation();
                      closeTab(tab.id);
                    }}
                    className="inline-flex h-11 w-11 items-center justify-center rounded-lg"
                  >
                    <X className="size-4" aria-hidden />
                  </button>
                )}
              </div>
            );
          })}
        </div>
        <button
          type="button"
          onClick={openTab}
          className="inline-flex h-11 items-center gap-2 rounded-lg border border-border bg-bg px-3 text-fg"
        >
          <Plus className="size-4" aria-hidden />
          新标签
        </button>
        <label className="flex min-w-0 items-center gap-2 text-muted">
          <span className="shrink-0">布局</span>
          <select
            className="h-11 max-w-full rounded-lg border border-border bg-bg px-2 text-fg"
            value={layout}
            onChange={(event) => {
              const next = LAYOUTS.find((item) => item.id === event.target.value);
              if (next) setLayout(next.id);
            }}
          >
            {LAYOUTS.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </select>
        </label>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => togglePalette(true)}
            className="inline-flex h-11 items-center gap-2 rounded-lg bg-primary px-3 text-primary-fg"
          >
            <Command className="size-4" aria-hidden />
            命令
          </button>
          <kbd className="text-muted">⌘K</kbd>
        </div>
      </div>
    </header>
  );
}
