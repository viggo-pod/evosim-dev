import { Code2, X } from "lucide-react";
import { FaceIcon, GROUP_ICON } from "@/components/evosim/face";
import { groupLabel, nodeCopy, t } from "@/lib/evosim/i18n";
import { visibleObjects } from "@/lib/evosim/engine/wave3";
import { useEvosim } from "@/lib/evosim/store";
import type { NodeGroup } from "@/lib/evosim/types";

const GROUPS: NodeGroup[] = ["design", "code", "document"];

export function SideSearch() {
  const objects = useEvosim((state) => state.objects);
  const role = useEvosim((state) => state.role);
  const selectedId = useEvosim((state) => state.selectedId);
  const select = useEvosim((state) => state.select);
  const locale = useEvosim((state) => state.locale);
  const query = useEvosim((state) => state.query);
  const setQuery = useEvosim((state) => state.setQuery);
  const visible = visibleObjects(objects, role).filter((object) => object.face);
  const relations = visible.reduce((count, object) => count + object.relations.length, 0);

  return (
    <aside className="hidden h-full w-72 shrink-0 flex-col border-r border-border bg-surface xl:flex">
      <div className="flex items-center justify-between px-4 pt-4 pb-2">
        <h2 className="text-sm font-semibold text-fg">{t(locale, "catalog")}</h2>
      </div>
      <div className="px-4 pb-2">
        <div className="relative">
          <input
            type="text"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t(locale, "search")}
            aria-label={t(locale, "search")}
            className={`h-9 w-full rounded-lg border border-border bg-soft px-3 text-sm text-fg placeholder:text-muted ${query !== "" ? "pr-8" : ""}`}
          />
          {query !== "" ? (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label={t(locale, "closePanel")}
              className="absolute top-1/2 right-1.5 inline-flex size-6 -translate-y-1/2 items-center justify-center rounded-md text-muted hover:text-fg"
            >
              <X className="size-3.5" aria-hidden />
            </button>
          ) : null}
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
        {GROUPS.map((group) => {
          const items = visible.filter((object) => object.face?.group === group);
          const Icon = GROUP_ICON[group];
          return (
            <section key={group} className="mb-2">
              <div className="flex items-center gap-2 px-2 py-1.5 text-sm text-muted">
                <Icon className="size-4" aria-hidden />
                <span>{groupLabel(locale, group)}</span>
                <span className="ml-auto rounded-md bg-soft px-1.5 text-xs">{items.length}</span>
              </div>
              <ul>
                {items.map((object) => {
                  const selected = object.objectId === selectedId;
                  const copy = nodeCopy(locale, object.objectId, {
                    title: object.title,
                    summary: object.properties.summary,
                    group: object.face?.group,
                  });
                  return (
                    <li key={object.objectId}>
                      <button
                        type="button"
                        onClick={() => select(object.objectId)}
                        className={`flex h-9 w-full items-center gap-2 rounded-lg px-2 text-left text-sm ${
                          selected ? "bg-selected font-medium text-primary" : "text-fg hover:bg-soft"
                        }`}
                      >
                        {object.face ? (
                          <FaceIcon
                            icon={object.face.icon}
                            className={`size-4 ${selected ? "text-primary" : "text-muted"}`}
                          />
                        ) : null}
                        <span className="truncate">{copy.title}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>
      <footer className="border-t border-border px-4 py-3 text-xs text-muted">
        <div>
          {visible.length} {t(locale, "nodes")} · {relations} {t(locale, "rels")}
        </div>
        <a
          className="mt-2 inline-flex items-center gap-1 text-primary"
          href="https://github.com/viggo-pod/evosim-dev/tree/workbench-grok"
          target="_blank"
          rel="noreferrer"
        >
          <Code2 className="size-3.5" aria-hidden />
          {t(locale, "sourceLink")}
        </a>
      </footer>
    </aside>
  );
}
