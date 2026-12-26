import { useEffect, useState } from "react";
import { useEvosim, useVisibleObjects } from "@/lib/evosim/store";
import { t } from "@/lib/evosim/i18n";
import { toCanvas } from "@/lib/evosim/engine/canvasExchange";
import { snapshotReceipts } from "@/lib/evosim/engine/formats";
import { COMMANDS } from "@/lib/evosim/types";

const GROUPS = [
  { id: "layout", label: "布局" },
  { id: "search", label: "检索" },
  { id: "goto", label: "转到" },
  { id: "export", label: "导出" },
  { id: "help", label: "帮助" },
] as const;

function PalettePanel() {
  const togglePalette = useEvosim((state) => state.togglePalette);
  const runCommand = useEvosim((state) => state.runCommand);
  const objects = useVisibleObjects();
  const select = useEvosim((state) => state.select);
  const toggleWave4 = useEvosim((state) => state.toggleWave4);
  const toggleWave5 = useEvosim((state) => state.toggleWave5);
  const locale = useEvosim((state) => state.locale);
  const importCanvas = useEvosim((state) => state.importCanvas);
  const [filter, setFilter] = useState("");

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      useEvosim.getState().togglePalette(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const needle = filter.trim().toLowerCase();
  const matched = COMMANDS.filter((command) => command.label.toLowerCase().includes(needle));
  const nodes = objects.filter((object) => needle.length > 0 && object.title.toLowerCase().includes(needle));

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-bg/80 p-4 font-sans"
      onMouseDown={() => togglePalette(false)}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="command-palette-title"
        onMouseDown={(event) => event.stopPropagation()}
        className="mt-16 flex max-h-full w-full min-w-0 max-w-lg flex-col gap-3 rounded-lg border border-border bg-surface p-3"
      >
        <h2 id="command-palette-title" className="text-sm font-semibold text-fg">
          {t(locale, "search")}
        </h2>
        <input
          autoFocus
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
          placeholder="搜索节点或命令"
          aria-label="筛选命令"
          className="h-11 w-full min-w-0 rounded-lg border border-border bg-bg px-3 text-fg placeholder:text-muted"
        />
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="h-9 flex-1 rounded-lg border border-border text-sm"
            onClick={() => {
              toggleWave4(true);
              togglePalette(false);
            }}
          >
            {t(locale, "simulate")}
          </button>
          <button
            type="button"
            className="h-9 flex-1 rounded-lg border border-border text-sm"
            onClick={() => {
              toggleWave5(true);
              togglePalette(false);
            }}
          >
            {t(locale, "evolve")}
          </button>
          <button
            type="button"
            className="h-9 flex-1 rounded-lg border border-border text-sm"
            onClick={() => {
              const state = useEvosim.getState();
              const doc = toCanvas(objects, objects.length === state.objects.length ? state.canvasExtensions : {});
              const blob = new Blob([JSON.stringify(doc, null, 2)], { type: "application/json" });
              const url = URL.createObjectURL(blob);
              const link = document.createElement("a");
              link.href = url;
              link.download = "evosim.canvas";
              link.click();
              URL.revokeObjectURL(url);
              togglePalette(false);
            }}
          >
            Canvas
          </button>
          <label className="flex h-9 flex-1 cursor-pointer items-center justify-center rounded-lg border border-border text-sm">
            {t(locale, "importCanvas")}
            <input
              type="file"
              accept=".canvas,application/json"
              className="sr-only"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (!file) return;
                if (file.size > 32 * 1024 * 1024) {
                  useEvosim.setState({notice:"超过 32 MiB", paletteOpen:false});
                  return;
                }
                void file.text().then((text) => {
                  importCanvas(text);
                  togglePalette(false);
                });
              }}
            />
          </label>
          <button
            type="button"
            className="h-9 flex-1 rounded-lg border border-border text-sm"
            onClick={() => {
              const receipt = snapshotReceipts(
                objects.map((object) => ({
                  id: object.objectId,
                  title: object.title,
                  summary: object.properties.summary,
                })),
              );
              const blob = new Blob([receipt.html], { type: "text/html" });
              const url = URL.createObjectURL(blob);
              const link = document.createElement("a");
              link.href = url;
              link.download = "evosim.html";
              link.click();
              URL.revokeObjectURL(url);
              togglePalette(false);
            }}
          >
            HTML
          </button>
        </div>
        <div className="flex min-h-0 flex-col gap-3 overflow-y-auto">
          {nodes.length > 0 ? (
            <section className="flex flex-col gap-1">
              <h3 className="text-muted">节点</h3>
              <ul className="flex flex-col gap-1">
                {nodes.map((object) => (
                  <li key={object.objectId}>
                    <button
                      type="button"
                      onClick={() => {
                        select(object.objectId);
                        togglePalette(false);
                      }}
                      className="min-h-11 w-full rounded-lg border border-border bg-bg px-3 text-left text-fg"
                    >
                      {object.title}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {matched.length === 0 && nodes.length === 0 ? <p className="text-muted">没有命中</p> : null}
          {GROUPS.map((group) => {
            const commands = matched.filter((command) => command.group === group.id);
            if (commands.length === 0) return null;
            return (
              <section key={group.id} className="flex flex-col gap-1">
                <h3 className="text-muted">
                  {locale === "zh" ? group.label : { layout: "Layout", search: "Search", goto: "Go to", export: "Export", help: "Help" }[group.id]}
                </h3>
                <ul className="flex flex-col gap-1">
                  {commands.map((command) => (
                    <li key={command.id}>
                      <button
                        type="button"
                        onClick={() => runCommand(command.id)}
                        className="min-h-11 w-full whitespace-normal rounded-lg border border-border bg-bg px-3 text-left text-fg"
                      >
                        {command.label}
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function CommandPalette() {
  const paletteOpen = useEvosim((state) => state.paletteOpen);
  if (!paletteOpen) return null;
  return <PalettePanel />;
}
