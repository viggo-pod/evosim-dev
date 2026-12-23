import { useState } from "react";
import { GraphCanvas } from "@/components/evosim/canvas/GraphCanvas";
import { Appearance } from "@/components/evosim/chrome/Appearance";
import { CommandPalette } from "@/components/evosim/chrome/CommandPalette";
import { Inspector } from "@/components/evosim/chrome/Inspector";
import { SideSearch } from "@/components/evosim/chrome/SideSearch";
import { Wave4Panel } from "@/components/evosim/chrome/Wave4Panel";
import { Wave5Panel } from "@/components/evosim/chrome/Wave5Panel";
import { TabStrip } from "@/components/evosim/chrome/TabStrip";
import { TopBar } from "@/components/evosim/chrome/TopBar";
import { useEvosim } from "@/lib/evosim/store";

export function Workbench() {
  const selectedId = useEvosim((state) => state.selectedId);
  const wave4Open = useEvosim((state) => state.wave4Open);
  const wave5Open = useEvosim((state) => state.wave5Open);
  const notice = useEvosim((state) => state.notice);
  const [closedFor, setClosedFor] = useState<string | null>(null);
  const open = Boolean(selectedId) && closedFor !== selectedId;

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
