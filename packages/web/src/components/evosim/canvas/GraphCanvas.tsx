import { useEffect, useMemo, useRef, useState } from "react";
import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from "react";
import { layoutEditable, useEvosim } from "@/lib/evosim/store";
import { visibleObjects } from "@/lib/evosim/engine/wave3";
import { LAYOUTS, STATUS_LABEL } from "@/lib/evosim/types";
import {
  VIEWBOX,
  VIEW_H,
  VIEW_W,
  edgePath,
  layoutGraph,
  type Guide,
  type NodeBox,
} from "@/components/evosim/canvas/layout";

function truncateTitle(title: string, max: number) {
  const chars = Array.from(title);
  if (chars.length <= max) return title;
  return `${chars.slice(0, max).join("")}…`;
}

function titleForWidth(title: string, width: number) {
  const fitted = Math.max(4, Math.floor((width - 22) / 12));
  return truncateTitle(title, Math.min(10, fitted));
}

function pointFromClient(svg: SVGSVGElement, clientX: number, clientY: number) {
  const point = svg.createSVGPoint();
  point.x = clientX;
  point.y = clientY;
  const matrix = svg.getScreenCTM();
  if (!matrix) return { x: clientX, y: clientY };
  const local = point.matrixTransform(matrix.inverse());
  return { x: local.x, y: local.y };
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

export function GraphCanvas() {
  const role = useEvosim((state) => state.role);
  const allObjects = useEvosim((state) => state.objects);
  const objects = useMemo(() => visibleObjects(allObjects, role), [allObjects, role]);
  const selectedId = useEvosim((state) => state.selectedId);
  const layout = useEvosim((state) => state.layout);
  const highlightedIds = useEvosim((state) => state.highlightedIds);
  const tags = useEvosim((state) => state.tags);
  const select = useEvosim((state) => state.select);
  const moveNode = useEvosim((state) => state.moveNode);
  const [dense, setDense] = useState(false);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragCleanup = useRef<(() => void) | null>(null);
  const model = useMemo(() => layoutGraph(layout, objects), [layout, objects]);
  const highlighted = useMemo(() => new Set(highlightedIds), [highlightedIds]);
  const editable = layoutEditable(layout);
  const layoutLabel = LAYOUTS.find((item) => item.id === layout)?.label ?? layout;

  useEffect(() => {
    return () => dragCleanup.current?.();
  }, []);

  const edges = useMemo(() => {
    const raw: { id: string; kind: string; sourceId: string; targetId: string }[] = [];
    for (const object of objects) {
      if (!model.boxes.has(object.objectId)) continue;
      for (const relation of object.relations) {
        if (!model.boxes.has(relation.targetId)) continue;
        raw.push({
          id: relation.id,
          kind: relation.kind,
          sourceId: object.objectId,
          targetId: relation.targetId,
        });
      }
    }
    const totals = new Map<string, number>();
    for (const edge of raw) {
      const key =
        edge.sourceId < edge.targetId
          ? `${edge.sourceId}|${edge.targetId}`
          : `${edge.targetId}|${edge.sourceId}`;
      totals.set(key, (totals.get(key) ?? 0) + 1);
    }
    const seen = new Map<string, number>();
    return raw
      .map((edge) => {
        const key =
          edge.sourceId < edge.targetId
            ? `${edge.sourceId}|${edge.targetId}`
            : `${edge.targetId}|${edge.sourceId}`;
        const slot = seen.get(key) ?? 0;
        seen.set(key, slot + 1);
        const source = model.boxes.get(edge.sourceId);
        const target = model.boxes.get(edge.targetId);
        if (!source || !target) return null;
        const hot = edge.sourceId === selectedId || edge.targetId === selectedId;
        const linked =
          highlighted.size === 0 || highlighted.has(edge.sourceId) || highlighted.has(edge.targetId);
        return {
          ...edge,
          hot,
          linked,
          d: edgePath(source, target, slot, totals.get(key) ?? 1, dense),
        };
      })
      .filter((edge): edge is NonNullable<typeof edge> => edge !== null)
      .sort((a, b) => Number(a.hot) - Number(b.hot));
  }, [dense, highlighted, model.boxes, objects, selectedId]);

  function onCanvasClick(event: ReactMouseEvent<SVGSVGElement>) {
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (target.closest("[data-node-id]")) return;
    select(null);
  }

  function onNodePointerDown(event: ReactPointerEvent<SVGGElement>, id: string, box: NodeBox) {
    event.stopPropagation();
    select(id);
    if (layout !== "free") return;
    const svg = svgRef.current;
    if (!svg) return;
    const origin = pointFromClient(svg, event.clientX, event.clientY);
    const offsetX = origin.x - box.x;
    const offsetY = origin.y - box.y;
    dragCleanup.current?.();
    let moved = false;
    const move = (ev: PointerEvent) => {
      if (useEvosim.getState().layout !== "free") return;
      const current = svgRef.current;
      if (!current) return;
      const point = pointFromClient(current, ev.clientX, ev.clientY);
      const x = clamp(Math.round(point.x - offsetX), 0, Math.max(0, VIEW_W - box.w));
      const y = clamp(Math.round(point.y - offsetY), 0, Math.max(0, VIEW_H - box.h));
      if (!moved && Math.hypot(x - box.x, y - box.y) < 3) return;
      moved = true;
      moveNode(id, x, y);
    };
    const end = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      dragCleanup.current = null;
    };
    dragCleanup.current = end;
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  }

  return (
    <div className="absolute inset-0 overflow-hidden">
      <svg
        ref={svgRef}
        data-layout={layout}
        viewBox={VIEWBOX}
        width="100%"
        height="100%"
        className="absolute inset-0 h-full w-full"
        onClick={onCanvasClick}
        role="group"
        aria-label="本体图"
      >
        <rect data-canvas-bg="" x={0} y={0} width={VIEW_W} height={VIEW_H} fill="var(--color-bg)" />
        {dense ? null : (
          <g pointerEvents="none">
            {model.guides.map((guide, index) => (
              <GuideShape key={`${guide.kind}-${index}`} guide={guide} />
            ))}
          </g>
        )}
        <g>
          {edges.map((edge) => (
            <path
              key={`${edge.sourceId}-${edge.id}-${edge.targetId}`}
              d={edge.d}
              data-edge-id={edge.id}
              data-edge-kind={edge.kind}
              fill="none"
              stroke={edge.hot ? "var(--color-primary)" : "var(--color-border)"}
              strokeWidth={edge.hot ? 2 : 1.25}
              strokeOpacity={dense ? 0.35 : edge.linked ? 1 : 0.15}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ))}
        </g>
        {objects.map((object) => {
          const box = model.boxes.get(object.objectId);
          if (!box) return null;
          const selected = object.objectId === selectedId;
          const marked = highlighted.has(object.objectId);
          const dim = highlighted.size > 0 && !selected && !marked;
          const objectTags = tags[object.objectId] ?? [];
          const tip =
            objectTags.length > 0 ? `${object.title} (${objectTags.join("、")})` : object.title;
          const cx = box.x + box.w / 2;
          const cy = box.y + box.h / 2;
          return (
            <g
              key={object.objectId}
              data-node-id={object.objectId}
              data-node-type={object.objectType}
              onPointerDown={(event) => onNodePointerDown(event, object.objectId, box)}
              onClick={(event) => {
                event.stopPropagation();
                select(object.objectId);
              }}
              style={{
                cursor: layout === "free" ? "grab" : "pointer",
                touchAction: layout === "free" ? "none" : "auto",
                opacity: dim ? 0.28 : 1,
              }}
            >
              <title>{tip}</title>
              {dense ? (
                <circle
                  cx={cx}
                  cy={cy}
                  r={3}
                  fill={selected || marked ? "var(--color-primary)" : "var(--color-muted)"}
                  stroke={selected || marked ? "var(--color-primary)" : "var(--color-border)"}
                  strokeWidth={selected || marked ? 2 : 1}
                />
              ) : (
                <>
                  {marked ? (
                    <rect
                      x={box.x - 4}
                      y={box.y - 4}
                      width={box.w + 8}
                      height={box.h + 8}
                      rx={14}
                      fill="none"
                      stroke="var(--color-primary)"
                      strokeWidth={1.5}
                    />
                  ) : null}
                  <rect
                    x={box.x}
                    y={box.y}
                    width={box.w}
                    height={box.h}
                    rx={12}
                    fill="var(--color-surface)"
                    stroke={selected ? "var(--color-primary)" : "var(--color-border)"}
                    strokeWidth={selected ? 2 : 1}
                  />
                  <clipPath id={`clip-${object.objectId}`}>
                    <rect x={box.x} y={box.y} width={box.w} height={box.h} rx={12} />
                  </clipPath>
                  <g clipPath={`url(#clip-${object.objectId})`} pointerEvents="none">
                    <text
                      x={box.x + 12}
                      y={box.y + 18}
                      fill="var(--color-muted)"
                      fontFamily="var(--font-sans)"
                      fontSize={11}
                    >
                      {object.objectType}
                    </text>
                    <text
                      x={box.x + 12}
                      y={box.y + 38}
                      fill="var(--color-fg)"
                      fontFamily="var(--font-sans)"
                      fontSize={14}
                    >
                      {titleForWidth(object.title, box.w)}
                    </text>
                    <text
                      x={box.x + 12}
                      y={box.y + 56}
                      fill="var(--color-muted)"
                      fontFamily="var(--font-mono)"
                      fontSize={11}
                    >
                      {STATUS_LABEL[object.properties.status]}
                    </text>
                  </g>
                </>
              )}
            </g>
          );
        })}
      </svg>
      <div
        className="pointer-events-auto absolute top-3 left-3 z-10 flex max-w-full flex-wrap items-center gap-2 rounded-lg border border-border bg-surface px-3 py-2 text-sm text-fg"
        onClick={(event) => event.stopPropagation()}
        onPointerDown={(event) => event.stopPropagation()}
      >
        <span>{layoutLabel}</span>
        <span className="text-muted">{editable ? "可拖动" : "只读布局"}</span>
        <span className="font-mono text-muted">节点 {objects.length}</span>
        <button
          type="button"
          aria-pressed={dense}
          className={`rounded-lg border px-3 py-2 text-sm ${dense ? "border-primary text-primary" : "border-border text-fg"}`}
          onClick={() => setDense((value) => !value)}
        >
          密集预览
        </button>
        {dense ? (
          <span className="min-w-0 text-muted">
            ≥1000 节点策略：简化点阵（未加载 Cytoscape.js）
          </span>
        ) : null}
      </div>
    </div>
  );
}

function GuideShape({ guide }: { guide: Guide }) {
  if (guide.kind === "line") {
    return (
      <line
        x1={guide.x1}
        y1={guide.y1}
        x2={guide.x2}
        y2={guide.y2}
        stroke="var(--color-border)"
        strokeWidth={1}
        strokeDasharray={guide.dashed ? "5 7" : undefined}
      />
    );
  }
  if (guide.kind === "rect") {
    return (
      <rect
        x={guide.x}
        y={guide.y}
        width={guide.w}
        height={guide.h}
        rx={12}
        fill="var(--color-surface)"
        stroke="var(--color-border)"
      />
    );
  }
  if (guide.kind === "ellipse") {
    return (
      <ellipse
        cx={guide.cx}
        cy={guide.cy}
        rx={guide.rx}
        ry={guide.ry}
        fill="none"
        stroke="var(--color-border)"
        strokeDasharray="4 8"
      />
    );
  }
  return (
    <text
      x={guide.x}
      y={guide.y}
      fill="var(--color-muted)"
      fontFamily="var(--font-sans)"
      fontSize={12}
    >
      {guide.text}
    </text>
  );
}
