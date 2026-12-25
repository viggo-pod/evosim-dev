import { FileText, X } from "lucide-react";
import { FaceIcon, NodeGlyph } from "@/components/evosim/face";
import { groupLabel, nodeCopy, relLabel, t } from "@/lib/evosim/i18n";
import { canSee, objectAccess } from "@/lib/evosim/engine/wave3";
import { useEvosim, useVisibleObjects } from "@/lib/evosim/store";

export function Inspector({ open, onClose }: { open: boolean; onClose: () => void }) {
  const objects = useVisibleObjects();
  const selectedId = useEvosim((state) => state.selectedId);
  const role = useEvosim((state) => state.role);
  const select = useEvosim((state) => state.select);
  const locale = useEvosim((state) => state.locale);
  const raw = objects.find((item) => item.objectId === selectedId) ?? null;
  const object = raw && canSee(role, objectAccess(raw)) ? raw : null;
  if (!open || !object?.face) return null;

  const related = objects.flatMap((item) => {
    const outgoing = item.objectId === object.objectId ? item.relations : [];
    const incoming =
      item.objectId === object.objectId
        ? []
        : item.relations.filter((relation) => relation.targetId === object.objectId);
    return [
      ...outgoing.map((relation) => ({
        key: relation.id,
        otherId: relation.targetId,
        label: relLabel(locale, relation.label ?? relation.kind),
      })),
      ...incoming.map((relation) => ({
        key: `${relation.id}-in`,
        otherId: item.objectId,
        label: relLabel(locale, relation.label ?? relation.kind),
      })),
    ];
  });

  const copy = nodeCopy(locale, object.objectId, {
    title: object.title,
    summary: object.properties.summary,
    group: object.face.group,
  });

  return (
    <aside className="hidden h-full w-80 shrink-0 flex-col border-l border-border bg-surface xl:flex">
      <div className="flex items-center justify-between px-4 py-3">
        <h2 className="text-sm font-semibold">{t(locale, "details")}</h2>
        <button type="button" aria-label={t(locale, "close")} onClick={onClose} className="inline-flex size-8 items-center justify-center rounded-lg text-muted">
          <X className="size-4" />
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-6">
        <div className="flex items-start gap-3">
          <span className="scale-110">
            <NodeGlyph icon={object.face.icon} group={object.face.group} selected={object.face.group === "design"} />
          </span>
          <div>
            <div className="text-base font-semibold">{copy.title}</div>
            <div className="text-xs text-muted">
              {groupLabel(locale, object.face.group)} · {object.face.slug}
            </div>
          </div>
        </div>
        <p className="mt-4 text-sm leading-6 text-fg">{copy.summary}</p>
        <h3 className="mt-5 text-xs font-medium text-muted">{t(locale, "source")}</h3>
        <div className="mt-2 flex items-center gap-2 rounded-xl bg-soft px-3 py-2 text-sm text-fg">
          <FileText className="size-4 text-muted" aria-hidden />
          <span className="truncate font-mono text-xs">{object.face.source}</span>
        </div>
        <div className="mt-5 flex items-center justify-between text-xs text-muted">
          <span>{t(locale, "related")}</span>
          <span className="rounded-md bg-soft px-1.5">{related.length}</span>
        </div>
        <ul className="mt-2 flex flex-col">
          {related.map((item) => {
            const other = objects.find((node) => node.objectId === item.otherId);
            if (!other?.face) return null;
            return (
              <li key={item.key}>
                <button
                  type="button"
                  onClick={() => select(other.objectId)}
                  className="flex h-10 w-full items-center gap-2 text-left text-sm"
                >
                  <FaceIcon icon={other.face.icon} className="size-4 text-muted" />
                  <span className="min-w-0 flex-1 truncate">
                    {nodeCopy(locale, other.objectId, { title: other.title, summary: other.properties.summary, group: other.face.group }).title}
                  </span>
                  <span className="text-xs text-muted">{item.label}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </aside>
  );
}
