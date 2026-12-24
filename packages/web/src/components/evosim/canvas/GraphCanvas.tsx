import cytoscape from "cytoscape";
import { Download, Lock, Minus, Plus, Scan, Waypoints } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { orderScene } from "@/components/evosim/canvas/orderLayout";
import { layoutGraph, VIEW_H, VIEW_W, type NodeBox } from "@/components/evosim/canvas/layout";
import { NodeGlyph } from "@/components/evosim/face";
import { toCytoscapeElements, type CytoscapeEdgeInput, type CytoscapeNodeInput } from "@/lib/evosim/engine/cytoscapeView";
import { pickEngine } from "@/lib/evosim/engine/graphEngine";
import { layoutLabel, nodeCopy, relLabel, t } from "@/lib/evosim/i18n";
import { visibleObjects } from "@/lib/evosim/engine/wave3";
import { layoutEditable, useEvosim } from "@/lib/evosim/store";
import { LAYOUTS } from "@/lib/evosim/types";
import type { LayoutId, OntologyObject } from "@/lib/evosim/types";

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function port(box: NodeBox, toward: NodeBox) {
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  const tx = toward.x + toward.w / 2;
  const ty = toward.y + toward.h / 2;
  const dx = tx - cx;
  const dy = ty - cy;
  if (Math.abs(dx) > Math.abs(dy)) {
    return { x: dx > 0 ? box.x + box.w : box.x, y: cy };
  }
  return { x: cx, y: dy > 0 ? box.y + box.h : box.y };
}

export function GraphCanvas() {
  const role = useEvosim((state) => state.role);
  const allObjects = useEvosim((state) => state.objects);
  const objects = useMemo(() => visibleObjects(allObjects, role), [allObjects, role]);
  const selectedId = useEvosim((state) => state.selectedId);
  const layout = useEvosim((state) => state.layout);
  const highlightedIds = useEvosim((state) => state.highlightedIds);
  const impactIds = useEvosim((state) => state.impactIds);
  const toggleWave4 = useEvosim((state) => state.toggleWave4);
  const toggleWave5 = useEvosim((state) => state.toggleWave5);
  const locale = useEvosim((state) => state.locale);
  const select = useEvosim((state) => state.select);
  const setLayout = useEvosim((state) => state.setLayout);
  const frameRef = useRef<HTMLDivElement | null>(null);
  const [frame, setFrame] = useState({ w: 1100, h: 700 });
  const [zoom, setZoom] = useState(1);
  const [minimap, setMinimap] = useState(false);

  useEffect(() => {
    const node = frameRef.current;
    if (!node) return;
    const update = () => setFrame({ w: node.clientWidth, h: node.clientHeight });
    update();
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const scene = useMemo(() => {
    const faced = objects.length > 0 && objects.every((object) => object.face);
    if (faced && (layout === "hierarchy" || layout === "mindmap")) {
      return orderScene(layout, frame.w >= 980);
    }
    const model = layoutGraph(layout, objects);
    return { w: VIEW_W, h: VIEW_H, boxes: model.boxes };
  }, [frame.w, layout, objects]);

  const fit = useMemo(() => {
    const pad = 28;
    const availW = Math.max(frame.w - pad * 2, 200);
    const availH = Math.max(frame.h - pad * 2, 200);
    const scale = Math.min(availW / scene.w, availH / scene.h);
    return { width: scene.w * scale, height: scene.h * scale, scale };
  }, [frame.h, frame.w, scene.h, scene.w]);

  const edges = useMemo(() => {
    const raw: { id: string; label: string; sourceId: string; targetId: string }[] = [];
    for (const object of objects) {
      const source = scene.boxes.get(object.objectId);
      if (!source) continue;
      for (const relation of object.relations) {
        const target = scene.boxes.get(relation.targetId);
        if (!target) continue;
        raw.push({
          id: relation.id,
          label: relLabel(locale, relation.label ?? relation.kind),
          sourceId: object.objectId,
          targetId: relation.targetId,
        });
      }
    }
    return raw
      .map((edge) => {
        const source = scene.boxes.get(edge.sourceId);
        const target = scene.boxes.get(edge.targetId);
        if (!source || !target) return null;
        const from = port(source, target);
        const to = port(target, source);
        const dx = to.x - from.x;
        const dy = to.y - from.y;
        const c1x = from.x + dx * 0.45;
        const c1y = from.y;
        const c2x = to.x - dx * 0.45;
        const c2y = to.y;
        return {
          ...edge,
          d: `M ${from.x} ${from.y} C ${c1x} ${c1y}, ${c2x} ${c2y}, ${to.x} ${to.y}`,
          lx: (from.x + to.x) / 2,
          ly: (from.y + to.y) / 2,
        };
      })
      .filter((edge) => edge !== null);
  }, [locale, objects, scene.boxes]);

  const highlighted = useMemo(() => new Set(highlightedIds), [highlightedIds]);
  const impacted = useMemo(() => new Set(impactIds), [impactIds]);
  const readable = (fit.width / scene.w) * 188 >= 156;
  const editable = layoutEditable(layout);
  const engine = pickEngine(objects.length);
  const cyNodes = useMemo<CytoscapeNodeInput[]>(
    () =>
      objects.map((object) => {
        const box = scene.boxes.get(object.objectId);
        return {
          id: object.objectId,
          x: box ? box.x + box.w / 2 : object.x,
          y: box ? box.y + box.h / 2 : object.y,
          label: object.title,
        };
      }),
    [objects, scene.boxes],
  );
  const cyEdges = useMemo<CytoscapeEdgeInput[]>(
    () => edges.map((edge) => ({ id: edge.id, source: edge.sourceId, target: edge.targetId })),
    [edges],
  );

  function exportSvg() {
    const parts = edges.map(
      (edge) =>
        `<path d="${edge.d}" fill="none" stroke="#c5cad6" stroke-width="1.4"/><text x="${edge.lx}" y="${edge.ly}" text-anchor="middle" font-size="12" fill="#667085">${edge.label}</text>`,
    );
    const cards = objects
      .map((object) => {
        const box = scene.boxes.get(object.objectId);
        if (!box) return "";
        return `<rect x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" rx="16" fill="#fff" stroke="${object.objectId === selectedId ? "#2f6bff" : "#e6e9f2"}"/><text x="${box.x + 56}" y="${box.y + 32}" font-size="14" fill="#1c2434">${object.title}</text>`;
      })
      .join("");
    const svg = `<?xml version="1.0" encoding="UTF-8"?><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${scene.w} ${scene.h}">${parts.join("")}${cards}</svg>`;
    const blob = new Blob([svg], { type: "image/svg+xml" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "订单履约.svg";
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div ref={frameRef} className="canvas-dots relative min-h-0 min-w-0 flex-1 overflow-hidden">
      {engine === "cytoscape" ? (
        <CytoscapeCanvas nodes={cyNodes} edges={cyEdges} zoom={zoom} selectedId={selectedId} onSelect={select} />
      ) : (
      <div
        className="absolute top-1/2 left-1/2"
        style={{
          width: fit.width,
          height: fit.height,
          transform: `translate(-50%, -50%) scale(${zoom})`,
        }}
      >
        <svg viewBox={`0 0 ${scene.w} ${scene.h}`} className="absolute inset-0 h-full w-full">
          <defs>
            <marker id="arrow" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
              <path d="M 0 0 L 6 3 L 0 6" fill="none" stroke="#b7beca" strokeWidth="1.2" />
            </marker>
          </defs>
          {edges.map((edge) => (
            <g key={edge.id}>
              <path
                d={edge.d}
                data-edge-id={edge.id}
                fill="none"
                stroke="#c5cad6"
                strokeWidth={1.6}
                markerEnd="url(#arrow)"
              />
              {readable ? (
                <foreignObject x={edge.lx - 28} y={edge.ly - 12} width={56} height={24}>
                  <div className="flex h-6 items-center justify-center">
                    <span className="rounded-md bg-surface px-1.5 py-0.5 text-[11px] text-muted shadow-sm">
                      {edge.label}
                    </span>
                  </div>
                </foreignObject>
              ) : null}
            </g>
          ))}
        </svg>
        {objects.map((object) => {
          const box = scene.boxes.get(object.objectId);
          if (!box || !object.face) return null;
          const selected = object.objectId === selectedId;
          const marked = highlighted.has(object.objectId) || impacted.has(object.objectId);
          const dim = (highlighted.size > 0 || impacted.size > 0) && !selected && !marked;
          const copy = nodeCopy(locale, object.objectId, {
            title: object.title,
            summary: object.properties.summary,
            group: object.face.group,
          });
          return (
            <button
              key={object.objectId}
              type="button"
              data-node-id={object.objectId}
              onClick={() => select(object.objectId)}
              className={`absolute flex items-center gap-3 rounded-2xl border bg-surface px-3 text-left shadow-[0_8px_24px_rgba(28,36,52,0.06)] ${
                selected ? "border-primary ring-4 ring-primary/10" : "border-border"
              } ${dim ? "opacity-35" : ""}`}
              style={{
                left: (box.x / scene.w) * fit.width,
                top: (box.y / scene.h) * fit.height,
                width: (box.w / scene.w) * fit.width,
                height: (box.h / scene.h) * fit.height,
              }}
            >
              <NodeGlyph icon={object.face.icon} group={object.face.group} selected={selected} />
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold text-fg">{copy.title}</span>
                <span className="block truncate text-xs text-muted">{copy.subtitle}</span>
              </span>
            </button>
          );
        })}
      </div>
      )}

      <div className="absolute top-3 left-3 z-10 flex items-center gap-2">
        <label className="flex h-9 items-center gap-2 rounded-xl border border-border bg-surface px-2.5 text-sm shadow-sm">
          <Waypoints className="size-4 text-muted" aria-hidden />
          <select
            aria-label={t(locale, "layout")}
            value={layout}
            onChange={(event) => setLayout(event.target.value as LayoutId)}
            className="bg-transparent text-fg outline-none"
          >
            {LAYOUTS.map((item) => (
              <option key={item.id} value={item.id}>
                {layoutLabel(locale, item.id)}
              </option>
            ))}
          </select>
        </label>
        <span className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border bg-surface px-2.5 text-sm text-muted shadow-sm">
          <Lock className="size-3.5" aria-hidden />
          {editable ? t(locale, "editable") : t(locale, "readonly")}
          <span className="text-fg">{engine === "svg" ? "SVG" : "Cytoscape"}</span>
        </span>
      </div>

      <button
        type="button"
        onClick={exportSvg}
        className="absolute top-3 right-3 z-10 inline-flex h-9 items-center gap-1.5 rounded-xl border border-border bg-surface px-3 text-sm text-fg shadow-sm"
      >
        <Download className="size-4" aria-hidden />
        {t(locale, "export")}
      </button>

      {minimap ? <Minimap scene={scene} objects={objects} selectedId={selectedId} /> : null}

      <div className="absolute bottom-4 left-1/2 z-10 flex max-w-[calc(100%-1.5rem)] -translate-x-1/2 flex-nowrap items-center gap-1 rounded-2xl border border-border bg-surface px-1.5 py-1 shadow-sm">
        <button type="button" aria-label={t(locale, "zoomOut")} className="inline-flex size-8 items-center justify-center rounded-lg text-muted" onClick={() => setZoom((value) => clamp(Number((value - 0.08).toFixed(2)), 0.55, 1.6))}>
          <Minus className="size-4" />
        </button>
        <span className="w-12 text-center text-sm text-fg">{Math.round(zoom * 100)}%</span>
        <button type="button" aria-label={t(locale, "zoomIn")} className="inline-flex size-8 items-center justify-center rounded-lg text-muted" onClick={() => setZoom((value) => clamp(Number((value + 0.08).toFixed(2)), 0.55, 1.6))}>
          <Plus className="size-4" />
        </button>
        <button type="button" aria-label={t(locale, "fit")} className="inline-flex size-8 items-center justify-center rounded-lg text-muted" onClick={() => setZoom(1)}>
          <Scan className="size-4" />
        </button>
        <button
          type="button"
          aria-label={t(locale, "minimap")}
          aria-pressed={minimap}
          className={`inline-flex size-8 items-center justify-center rounded-lg ${minimap ? "bg-primary text-white" : "text-muted"}`}
          onClick={() => setMinimap((value) => !value)}
        >
          <MapIcon />
        </button>
        <span className="mx-1 hidden h-4 w-px bg-border sm:block" />
        <button type="button" onClick={() => toggleWave4()} className="hidden h-8 shrink-0 rounded-lg px-2 text-sm text-fg sm:inline-flex sm:items-center">
          {t(locale, "simulate")}
        </button>
        <button type="button" onClick={() => toggleWave5()} className="hidden h-8 shrink-0 rounded-lg px-2 text-sm text-fg sm:inline-flex sm:items-center">
          {t(locale, "evolve")}
        </button>
      </div>
    </div>
  );
}

const CY_STYLE: cytoscape.StylesheetJson = [
  {
    selector: "node",
    style: {
      label: "data(label)",
      "font-size": 11,
      color: "#1c2434",
      "text-valign": "center",
      "text-halign": "center",
      "background-color": "#2f6bff",
      width: 24,
      height: 24,
    },
  },
  {
    selector: "node:selected",
    style: {
      "background-color": "#1d4ed8",
      "border-width": 3,
      "border-color": "#93c5fd",
    },
  },
  {
    selector: "edge",
    style: {
      width: 1.4,
      "line-color": "#c5cad6",
      "target-arrow-color": "#c5cad6",
      "target-arrow-shape": "triangle",
      "curve-style": "bezier",
    },
  },
];

function CytoscapeCanvas({
  nodes,
  edges,
  zoom,
  selectedId,
  onSelect,
}: {
  nodes: readonly CytoscapeNodeInput[];
  edges: readonly CytoscapeEdgeInput[];
  zoom: number;
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const panRef = useRef({ x: 0, y: 0 });
  const cyRef = useRef<cytoscape.Core | null>(null);

  useEffect(() => {
    const container = hostRef.current;
    if (!container || nodes.length === 0) return;
    const cy = cytoscape({
      container,
      elements: toCytoscapeElements(nodes, edges),
      layout: { name: "preset", fit: false },
      zoom,
      pan: panRef.current,
      selectionType: "single",
      boxSelectionEnabled: false,
      style: CY_STYLE,
    });
    cyRef.current = cy;
    cy.on("pan", () => {
      const pan = cy.pan();
      panRef.current = { x: pan.x, y: pan.y };
    });
    cy.on("tap", "node", (event) => {
      onSelect(event.target.id());
    });
    return () => {
      const pan = cy.pan();
      panRef.current = { x: pan.x, y: pan.y };
      cy.destroy();
      cyRef.current = null;
    };
  }, [edges, nodes, onSelect, zoom]);

  useEffect(() => {
    const cy = cyRef.current;
    if (!cy) return;
    cy.nodes().unselect();
    if (selectedId == null) return;
    const match = cy.getElementById(selectedId);
    if (match.nonempty() && match.isNode()) match.select();
  }, [selectedId]);

  return <div ref={hostRef} className="absolute inset-0" data-graph-engine="cytoscape" />;
}

function MapIcon() {
  return (
    <svg viewBox="0 0 16 16" className="size-4" aria-hidden>
      <rect x="1" y="1" width="14" height="14" rx="2" fill="none" stroke="currentColor" />
      <rect x="3" y="8" width="4" height="2" fill="currentColor" />
      <rect x="8" y="4" width="4" height="2" fill="currentColor" />
    </svg>
  );
}

function Minimap({
  scene,
  objects,
  selectedId,
}: {
  scene: { w: number; h: number; boxes: Map<string, NodeBox> };
  objects: OntologyObject[];
  selectedId: string | null;
}) {
  return (
    <div className="absolute bottom-16 left-4 z-10 h-24 w-36 overflow-hidden rounded-xl border border-border bg-surface shadow-sm">
      <svg viewBox={`0 0 ${scene.w} ${scene.h}`} className="h-full w-full">
        <rect width={scene.w} height={scene.h} fill="var(--color-canvas)" />
        {objects.map((object) => {
          const box = scene.boxes.get(object.objectId);
          if (!box) return null;
          const tone = object.face?.group === "document" ? "#f5a524" : object.face?.group === "code" ? "#7c5cbf" : "#2f6bff";
          return (
            <rect
              key={object.objectId}
              x={box.x}
              y={box.y}
              width={box.w}
              height={box.h}
              rx={12}
              fill={object.objectId === selectedId ? tone : "#e7ebf3"}
            />
          );
        })}
      </svg>
    </div>
  );
}
