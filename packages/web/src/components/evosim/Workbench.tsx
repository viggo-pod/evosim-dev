import { GraphCanvas } from "@/components/evosim/canvas/GraphCanvas";
import { CommandPalette } from "@/components/evosim/chrome/CommandPalette";
import { GuardRail } from "@/components/evosim/chrome/GuardRail";
import { Inspector } from "@/components/evosim/chrome/Inspector";
import { SideSearch } from "@/components/evosim/chrome/SideSearch";
import { TopBar } from "@/components/evosim/chrome/TopBar";

export function Workbench() {
  return (
    <main className="flex h-dvh flex-col overflow-hidden bg-bg text-fg">
      <TopBar />
      <GuardRail />
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden lg:flex-row">
        <SideSearch />
        <section className="relative h-80 min-w-0 shrink-0 border-border lg:h-auto lg:min-h-0 lg:flex-1 lg:shrink lg:border-x">
          <GraphCanvas />
        </section>
        <Inspector />
      </div>
      <CommandPalette />
    </main>
  );
}
