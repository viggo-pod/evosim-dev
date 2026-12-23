import { useState } from "react";
import { GraphCanvas } from "@/components/evosim/canvas/GraphCanvas";
import { CommandPalette } from "@/components/evosim/chrome/CommandPalette";
import { Inspector } from "@/components/evosim/chrome/Inspector";
import { SideSearch } from "@/components/evosim/chrome/SideSearch";
import { Wave4Panel } from "@/components/evosim/chrome/Wave4Panel";
import { TopBar } from "@/components/evosim/chrome/TopBar";
import { useEvosim } from "@/lib/evosim/store";

export function Workbench() {
  const selectedId = useEvosim((state) => state.selectedId);
  const wave4Open = useEvosim((state) => state.wave4Open);
  const [closedFor, setClosedFor] = useState<string | null>(null);
  const open = Boolean(selectedId) && closedFor !== selectedId;

  return (
    <main className="flex h-dvh flex-col overflow-hidden bg-white text-fg">
      <TopBar />
      <div className="relative flex min-h-0 flex-1">
        <SideSearch />
        <GraphCanvas />
        <Inspector open={open} onClose={() => setClosedFor(selectedId)} />
        {wave4Open ? <Wave4Panel /> : null}
      </div>
      <CommandPalette />
    </main>
  );
}
