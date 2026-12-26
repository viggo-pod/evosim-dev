import { SOURCE_HREF } from "./SourceNotice";
import { Code2, X } from "lucide-react";
import { useState } from "react";
import { FaceIcon, GROUP_ICON } from "@/components/evosim/face";
import { groupLabel, nodeCopy, t, type Locale } from "@/lib/evosim/i18n";
import { visibleObjects } from "@/lib/evosim/engine/wave3";
import { useEvosim } from "@/lib/evosim/store";
import type { NodeGroup, OntologyObject } from "@/lib/evosim/types";

const GROUPS: NodeGroup[] = ["design", "code", "document"];

export function SideSearch() {
  const objects = useEvosim((state) => state.objects);
  const role = useEvosim((state) => state.role);
  const selectedId = useEvosim((state) => state.selectedId);
  const select = useEvosim((state) => state.select);
  const locale = useEvosim((state) => state.locale);
  const query = useEvosim((state) => state.query);
  const setQuery = useEvosim((state) => state.setQuery);
  const hits = useEvosim((state) => state.hits);
  const canAdvance = useEvosim(state => state.highlightStep + 1 < state.highlightHops.length);
  const advanceHighlight = useEvosim((state) => state.advanceHighlight);
  const ragStatus = useEvosim((state) => state.ragStatus);
  const [perspective, setPerspective] = useState<"list" | "grid">("list");
  const visible = visibleObjects(objects, role).filter((object) => object.face);
  const order = new Map(hits.map((hit, index) => [hit.objectId, index]));
  const cited = new Map(hits.map((hit) => [hit.objectId, hit.reason]));
  const listed = query.trim()
    ? visible
        .filter((object) => order.has(object.objectId))
        .sort((left, right) => (order.get(left.objectId) ?? 0) - (order.get(right.objectId) ?? 0))
    : visible;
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
      <div className="flex gap-1 px-4 pb-2">
        {(["list", "grid"] as const).map((item) => (
          <button
            key={item}
            type="button"
            onClick={() => setPerspective(item)}
            className={`h-7 rounded-lg px-2 text-xs ${perspective === item ? "bg-selected text-primary" : "text-muted hover:bg-soft"}`}
          >
            {t(locale, item)}
          </button>
        ))}
      </div>
      {query.trim() || ragStatus ? (
        <div className="flex items-center justify-between px-4 pb-2">
          <p className="text-xs text-muted">{ragStatus ?? t(locale, "lexical")}</p>
          <button type="button" disabled={!canAdvance} onClick={() => advanceHighlight()} className="h-7 rounded-lg px-2 text-xs text-muted hover:bg-soft">
            {locale === "en" ? "Next hop" : "下一跳"}
          </button>
        </div>
      ) : null}
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
        {query.trim() && listed.length === 0 ? (
          <p className="px-2 text-sm text-muted">{t(locale, "noHits")}</p>
        ) : null}
        {perspective === "grid" ? (
          <ul className="grid grid-cols-2 gap-2 px-1">
            {listed.map((object) => (
              <li key={object.objectId}>
                <NodeButton object={object} selected={object.objectId === selectedId} locale={locale} citation={cited.get(object.objectId)} onSelect={select} grid />
              </li>
            ))}
          </ul>
        ) : (
          GROUPS.map((group) => {
            const items = listed.filter((object) => object.face?.group === group);
            if (items.length === 0) return null;
            const Icon = GROUP_ICON[group];
            return (
              <section key={group} className="mb-2">
                <div className="flex items-center gap-2 px-2 py-1.5 text-sm text-muted">
                  <Icon className="size-4" aria-hidden />
                  <span>{groupLabel(locale, group)}</span>
                  <span className="ml-auto rounded-md bg-soft px-1.5 text-xs">{items.length}</span>
                </div>
                <ul>
                  {items.map((object) => (
                    <li key={object.objectId}>
                      <NodeButton
                        object={object}
                        selected={object.objectId === selectedId}
                        locale={locale}
                        citation={cited.get(object.objectId)}
                        onSelect={select}
                      />
                    </li>
                  ))}
                </ul>
              </section>
            );
          })
        )}
      </div>
      <footer className="border-t border-border px-4 py-3 text-xs text-muted">
        <div>
          {visible.length} {t(locale, "nodes")} · {relations} {t(locale, "rels")}
        </div>
        <a
          className="mt-2 inline-flex items-center gap-1 text-primary"
          href={SOURCE_HREF}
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

function NodeButton({
  object,
  selected,
  locale,
  citation,
  onSelect,
  grid = false,
}: {
  object: OntologyObject;
  selected: boolean;
  locale: Locale;
  citation?: string;
  onSelect: (id: string) => void;
  grid?: boolean;
}) {
  const copy = nodeCopy(locale, object.objectId, {
    title: object.title,
    summary: object.properties.summary,
    group: object.face?.group,
  });
  return (
    <button
      type="button"
      onClick={() => onSelect(object.objectId)}
      className={`flex w-full items-center gap-2 rounded-lg text-left text-sm ${
        grid ? "h-16 flex-col items-start justify-center border border-border px-2" : "min-h-9 px-2 py-1"
      } ${selected ? "bg-selected font-medium text-primary" : "text-fg hover:bg-soft"}`}
    >
      <span className="flex min-w-0 items-center gap-2">
        {object.face ? (
          <FaceIcon icon={object.face.icon} className={`size-4 ${selected ? "text-primary" : "text-muted"}`} />
        ) : null}
        <span className="truncate">{copy.title}</span>
      </span>
      {citation ? <span className="w-full truncate text-xs text-muted">{citation}</span> : null}
    </button>
  );
}
