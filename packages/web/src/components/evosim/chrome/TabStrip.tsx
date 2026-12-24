import { Pin, Plus, X } from "lucide-react";
import { useState } from "react";
import { AccessSheet } from "@/components/evosim/chrome/AccessSheet";
import { EngineSheet } from "@/components/evosim/chrome/EngineSheet";
import { t } from "@/lib/evosim/i18n";
import { useEvosim } from "@/lib/evosim/store";

export function TabStrip() {
  const tabs = useEvosim((state) => state.tabs);
  const activeTabId = useEvosim((state) => state.activeTabId);
  const locale = useEvosim((state) => state.locale);
  const openTab = useEvosim((state) => state.openTab);
  const closeTab = useEvosim((state) => state.closeTab);
  const pinTab = useEvosim((state) => state.pinTab);
  const detachWindow = useEvosim((state) => state.detachWindow);
  const activateTab = useEvosim((state) => state.activateTab);
  const reorder = useEvosim((state) => state.reorderTabs);
  const [dragId, setDragId] = useState<string | null>(null);
  const [panel, setPanel] = useState<"access" | "engine" | null>(null);

  return (
    <div className="relative">
    <div className="flex h-9 shrink-0 items-center gap-1 overflow-x-auto border-b border-border bg-surface px-2">
      {tabs.map((tab) => {
        const active = tab.id === activeTabId;
        const title = tab.id === "tab-order" ? t(locale, "project") : tab.title;
        return (
          <div
            key={tab.id}
            draggable
            onDragStart={() => setDragId(tab.id)}
            onDragOver={(event) => event.preventDefault()}
            onDrop={() => {
              if (dragId) reorder(dragId, tab.id);
              setDragId(null);
            }}
            className={`flex h-7 shrink-0 items-center rounded-lg pl-2 ${active ? "bg-selected text-primary" : "text-muted hover:bg-soft"}`}
          >
            <button
              type="button"
              onClick={() => activateTab(tab.id)}
              onAuxClick={(event) => {
                if (event.button !== 1) return;
                event.preventDefault();
                closeTab(tab.id);
              }}
              className="max-w-40 truncate pr-1 text-sm"
            >
              {title}
            </button>
            <button
              type="button"
              aria-label={t(locale, "pinTab")}
              aria-pressed={tab.pinned}
              onClick={() => pinTab(tab.id)}
              className={`inline-flex size-6 items-center justify-center rounded-md ${tab.pinned ? "text-primary" : "text-muted"}`}
            >
              <Pin className="size-3.5" />
            </button>
            <button
              type="button"
              aria-label={locale === "en" ? "Detach" : "拆出"}
              disabled={tab.pinned}
              onClick={() => detachWindow(tab.id)}
              className="inline-flex size-6 items-center justify-center rounded-md text-muted disabled:opacity-30"
            >
              ↗
            </button>
            <button
              type="button"
              aria-label={t(locale, "closeTab")}
              disabled={tab.pinned}
              onClick={() => closeTab(tab.id)}
              className="inline-flex size-6 items-center justify-center rounded-md text-muted disabled:opacity-30"
            >
              <X className="size-3.5" />
            </button>
          </div>
        );
      })}
      <button
        type="button"
        aria-label={t(locale, "newTab")}
        onClick={() => openTab()}
        className="inline-flex size-7 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-soft"
      >
        <Plus className="size-4" />
      </button>
      <button
        type="button"
        onClick={() => setPanel((value) => (value === "access" ? null : "access"))}
        className={`ml-auto h-7 shrink-0 rounded-lg px-2 text-sm ${panel === "access" ? "bg-selected text-primary" : "text-muted hover:bg-soft"}`}
      >
        {locale === "en" ? "Access" : "权限"}
      </button>
      <button
        type="button"
        onClick={() => setPanel((value) => (value === "engine" ? null : "engine"))}
        className={`h-7 shrink-0 rounded-lg px-2 text-sm ${panel === "engine" ? "bg-selected text-primary" : "text-muted hover:bg-soft"}`}
      >
        {locale === "en" ? "Engine" : "引擎"}
      </button>
    </div>
    {panel ? (
      <div className="absolute top-9 right-2 z-30 w-[22rem] max-w-[calc(100%-1rem)] shadow-lg">
        {panel === "access" ? <AccessSheet /> : <EngineSheet />}
      </div>
    ) : null}
    </div>
  );
}
