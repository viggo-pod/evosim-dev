import { useEffect, useState } from "react";
import { GraphCanvas } from "@/components/evosim/canvas/GraphCanvas";
import { Appearance } from "@/components/evosim/chrome/Appearance";
import { CommandPalette } from "@/components/evosim/chrome/CommandPalette";
import { Inspector } from "@/components/evosim/chrome/Inspector";
import { SideSearch } from "@/components/evosim/chrome/SideSearch";
import { Wave4Panel } from "@/components/evosim/chrome/Wave4Panel";
import { Wave5Panel } from "@/components/evosim/chrome/Wave5Panel";
import { TabStrip } from "@/components/evosim/chrome/TabStrip";
import { TopBar } from "@/components/evosim/chrome/TopBar";
import { formatDeepLink, parseDeepLink } from "@/lib/evosim/engine/deeplink";
import { useEvosim } from "@/lib/evosim/store";
import { LAYOUTS, type LayoutId } from "@/lib/evosim/types";

export function Workbench() {
  const selectedId = useEvosim((state) => state.selectedId);
  const wave4Open = useEvosim((state) => state.wave4Open);
  const wave5Open = useEvosim((state) => state.wave5Open);
  const notice = useEvosim((state) => state.notice);
  const layout = useEvosim((state) => state.layout);
  const query = useEvosim((state) => state.query);
  const [closedFor, setClosedFor] = useState<string | null>(null);
  const open = Boolean(selectedId) && closedFor !== selectedId;

  useEffect(() => {
    const link = parseDeepLink(window.location.hash);
    const api = useEvosim.getState();
    if (link.layout && LAYOUTS.some((item) => item.id === link.layout)) {
      api.setLayout(link.layout as LayoutId);
    }
    if (link.node && api.objects.some((object) => object.objectId === link.node)) {
      api.select(link.node);
    }
    if (link.query) api.setQuery(link.query);
  }, []);

  useEffect(() => {
    const next = formatDeepLink({
      layout,
      node: selectedId ?? undefined,
      query: query || undefined,
    });
    const url = `${window.location.pathname}${window.location.search}${next}`;
    if (`${window.location.pathname}${window.location.search}${window.location.hash}` === url) return;
    window.history.replaceState(null, "", url);
  }, [layout, query, selectedId]);

  return (
    <main className="flex h-dvh flex-col overflow-hidden bg-bg text-fg">
      <Appearance />
      <TopBar />
      <TabStrip />
      {notice ? <p className="shrink-0 border-b border-border bg-surface px-4 py-1.5 text-xs text-muted">{notice}</p> : null}
      <div className="relative flex min-h-0 flex-1">
        <SideSearch />
        <GraphCanvas />
        <Inspector open={open} onClose={() => setClosedFor(selectedId)} />
        {wave4Open ? <Wave4Panel /> : null}
        {wave5Open ? <Wave5Panel /> : null}
      </div>
      <CommandPalette />
    </main>
  );
}
