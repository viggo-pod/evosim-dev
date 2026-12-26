import { exportGraph, type Format } from "@/lib/evosim/engine/download";
import { toCanvas } from "@/lib/evosim/engine/canvasExchange";
import { ReactFlow, MarkerType, type Node, type Edge, type ReactFlowInstance } from "@xyflow/react";
import "@xyflow/react/dist/style.css";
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

function escapeXml(text: string) {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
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
  const flow = useRef<ReactFlowInstance | null>(null);
  const move = useEvosim(state => state.moveNode);
  const [wide, setWide] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [exporting, setExporting] = useState(false);
  const [minimap, setMinimap] = useState(false);

  useEffect(() => {
    const node = frameRef.current;
    if (!node) return;
    const update = () => setWide(node.clientWidth >= 980);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const scene = useMemo(() => {
    const faced = objects.length > 0 && objects.every((object) => object.face && !object.canvasSize && !object.sources.length);
    if (faced && (layout === "hierarchy" || layout === "mindmap")) {
      return orderScene(layout, wide);
    }
    const model = layoutGraph(layout, objects);
    if (layout === "free") {
      for (const item of objects) {
        const box = model.boxes.get(item.objectId);
        if (box && item.canvasSize) {
          box.w = Math.max(100, item.canvasSize.width);
          box.h = Math.max(48, item.canvasSize.height);
        }
      }
    }
    return { w: VIEW_W, h: VIEW_H, boxes: model.boxes };
  }, [wide, layout, objects]);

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

  const flowNodes = useMemo<Node[]>(() => engine === "cytoscape" ? [] : objects.map((object) => {
    const id = object.objectId;
    const box = scene.boxes.get(id);
    const selected = selectedId === id;
    const marked = highlighted.has(id) || impacted.has(id);
    const face = object.face;
    const copy = nodeCopy(locale, id, { title: object.title, summary: object.properties.summary, group: face?.group });
    return {
      id, selected, position: { x: box?.x ?? object.x, y: box?.y ?? object.y },
      style: { width: box?.w ?? 180, height: box?.h ?? 68, padding: 0, border: 0, borderRadius: 14, background: "transparent",
        opacity: (highlighted.size || impacted.size) && !marked && !selected ? 0.38 : 1 },
      data: { label: <div data-node-id={id} className={`flex h-full items-center gap-2 rounded-2xl border bg-surface px-2 text-left shadow-sm ${selected || marked ? "border-primary ring-2 ring-primary/20" : "border-border"}`}>
        {face && <NodeGlyph icon={face.icon} group={face.group} selected={selected} />}
        <div className="min-w-0">
          <div className="truncate text-sm font-semibold text-fg">{copy.title}</div>
          <div className="truncate text-xs text-muted">{copy.subtitle}</div>
        </div>
      </div> },
    };
  }), [objects, engine, layout, scene, selectedId, highlighted, impacted, locale]);

  useEffect(() => {
    if (!selectedId || engine !== "reactflow") return;
    const node = flow.current?.getNode(selectedId);
    if (node) void flow.current?.setCenter(node.position.x + (node.measured?.width ?? 150)/2,
      node.position.y + (node.measured?.height ?? 68)/2, { zoom: Math.max(0.85, flow.current.getZoom()), duration: 200 });
  }, [selectedId, engine]);

  function save(format: Format) {
    setExporting(false);
    const parts = edges.map(
      (edge) =>
        `<path d="${edge.d}" fill="none" stroke="#c5cad6" stroke-width="1.4"/><text x="${edge.lx}" y="${edge.ly}" text-anchor="middle" font-size="12" fill="#667085">${escapeXml(edge.label)}</text>`,
    );
    const cards = objects
      .map((object) => {
        const box = scene.boxes.get(object.objectId);
        if (!box) return "";
        return `<rect x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" rx="16" fill="#fff" stroke="${object.objectId === selectedId ? "#2f6bff" : "#e6e9f2"}"/><text x="${box.x + 12}" y="${box.y + 32}" font-size="14" fill="#1c2434">${escapeXml(object.title)}</text>`;
      })
      .join("");
    const boxes = Array.from(scene.boxes.values());
    const left = Math.min(0, ...boxes.map(b => b.x - 12));
    const top = Math.min(0, ...boxes.map(b => b.y - 12));
    const w = Math.ceil(Math.max(1, ...boxes.map(b => b.x + b.w + 12)) - left);
    const h = Math.ceil(Math.max(1, ...boxes.map(b => b.y + b.h + 12)) - top);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${left} ${top} ${w} ${h}">${parts.join("")}${cards}</svg>`;
    const api = useEvosim.getState();
    const doc = toCanvas(objects, objects.length === api.objects.length ? api.canvasExtensions : {});
    void exportGraph(format, doc, svg).catch(() => useEvosim.setState({ notice: "导出失败，请检查画布大小。" }));
  }

  return (
    <div ref={frameRef} className="canvas-dots relative min-h-0 min-w-0 flex-1 overflow-hidden">
      {engine === "cytoscape" ? (
        <CytoscapeCanvas nodes={cyNodes} edges={cyEdges} editable={editable} zoom={zoom} selectedId={selectedId} onSelect={select} />
      ) : (
        <ReactFlow<Node, Edge> key={layout + objects.length} nodes={flowNodes}
          edges={edges.map(edge => ({ id: edge.id, source: edge.sourceId, target: edge.targetId,
            label: edge.label, markerEnd: { type: MarkerType.ArrowClosed }, domAttributes: { tabIndex: -1, "data-edge-id": edge.id } }))}
          fitView minZoom={0.03} maxZoom={3} nodesDraggable={editable} nodesConnectable={false}
          deleteKeyCode={null} onInit={api => { flow.current = api; }}
          onMoveEnd={(_, viewport) => setZoom(viewport.zoom)}
          onNodeClick={(_, node) => select(node.id)} onPaneClick={() => select(null)}
          onNodesChange={changes => {
            for (const change of changes) {
              if (editable && change.type === "position" && change.position) move(change.id, change.position.x, change.position.y);
            }
          }} />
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
          <span className="text-fg">{engine === "reactflow" ? "ReactFlow" : "Cytoscape"}</span>
        </span>
      </div>

      <button
        type="button"
        aria-expanded={exporting} onClick={() => setExporting(!exporting)}
        className="absolute top-3 right-3 z-10 inline-flex h-9 items-center gap-1.5 rounded-xl border border-border bg-surface px-3 text-sm text-fg shadow-sm"
      >
        <Download className="size-4" aria-hidden />
        {t(locale, "export")}
      </button>

      {exporting && <div role="menu" className="absolute top-14 right-3 z-20 grid grid-cols-2 gap-1 rounded-xl border border-border bg-surface p-2 shadow-lg">
        {(["svg","png","pdf","html","canvas","xmind"] as const).map(fmt =>
          <button type="button" key={fmt} role="menuitem" aria-label={fmt} onClick={() => save(fmt)}
            className="rounded-lg px-4 py-2 text-sm text-fg hover:bg-soft">{fmt.toUpperCase()}</button>)}
      </div>}
      {minimap ? <Minimap scene={scene} objects={objects} selectedId={selectedId} /> : null}

      <div className="absolute bottom-4 left-1/2 z-10 flex max-w-[calc(100%-1.5rem)] -translate-x-1/2 flex-nowrap items-center gap-1 rounded-2xl border border-border bg-surface px-1.5 py-1 shadow-sm">
        <button type="button" aria-label={t(locale, "zoomOut")} className="inline-flex size-8 items-center justify-center rounded-lg text-muted" onClick={() => engine === "reactflow" ? flow.current?.zoomOut() : setZoom((value) => clamp(Number((value - 0.08).toFixed(2)), 0.55, 1.6))}>
          <Minus className="size-4" />
        </button>
        <span className="w-12 text-center text-sm text-fg">{Math.round(zoom * 100)}%</span>
        <button type="button" aria-label={t(locale, "zoomIn")} className="inline-flex size-8 items-center justify-center rounded-lg text-muted" onClick={() => engine === "reactflow" ? flow.current?.zoomIn() : setZoom((value) => clamp(Number((value + 0.08).toFixed(2)), 0.55, 1.6))}>
          <Plus className="size-4" />
        </button>
        <button type="button" aria-label={t(locale, "fit")} className="inline-flex size-8 items-center justify-center rounded-lg text-muted" onClick={() => engine === "reactflow" ? flow.current?.fitView() : setZoom(1)}>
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
  editable,
  nodes,
  edges,
  zoom,
  selectedId,
  onSelect,
}: {
  editable: boolean;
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
      autoungrabify: !editable,
      selectionType: "single",
      boxSelectionEnabled: false,
      style: CY_STYLE,
    });
    cyRef.current = cy;
    if (editable) cy.on("dragfree", "node", event => {
      const { x, y } = event.target.position();
      useEvosim.getState().moveNode(event.target.id(), x - 74, y - 34);
    });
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
  }, [edges, nodes, onSelect, zoom, editable]);

  useEffect(() => {
    const cy = cyRef.current;
    if (!cy) return;
    cy.nodes().unselect();
    if (selectedId == null) return;
    const match = cy.getElementById(selectedId);
    if (match.nonempty() && match.isNode()) match.select();
  }, [selectedId, nodes, edges, zoom, editable]);

  return <div ref={hostRef} className="relative h-full w-full" data-graph-engine="cytoscape" />;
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
