import type { NodeBox } from "@/components/evosim/canvas/layout";

export const CARD_W = 188;
export const CARD_H = 76;

type Scene = {
  w: number;
  h: number;
  nodes: Record<string, [number, number]>;
};

const vertical: Scene = {
  w: 1040,
  h: 900,
  nodes: {
    "settle-spec": [400, 20],
    "settle-page": [70, 176],
    "order-api": [400, 176],
    "timeout-policy": [730, 176],
    "order-service": [400, 400],
    "order-state": [70, 620],
    "pay-gateway": [400, 620],
    "stock-hold": [730, 620],
    "ship-flow": [730, 770],
  },
};

const wide: Scene = {
  w: 1280,
  h: 700,
  nodes: {
    "settle-spec": [20, 56],
    "settle-page": [250, 56],
    "order-state": [760, 36],
    "order-api": [90, 260],
    "order-service": [500, 280],
    "pay-gateway": [900, 230],
    "timeout-policy": [20, 500],
    "stock-hold": [700, 480],
    "ship-flow": [1040, 500],
  },
};

function placeMindmap(): Scene {
  const w = 1100;
  const h = 760;
  const cx = w / 2;
  const cy = h / 2 + 10;
  const rx = 400;
  const ry = 280;
  const around: [string, number][] = [
    ["order-state", -90],
    ["pay-gateway", -40],
    ["stock-hold", 12],
    ["ship-flow", 58],
    ["timeout-policy", 100],
    ["order-api", 150],
    ["settle-page", 190],
    ["settle-spec", -145],
  ];
  const nodes: Record<string, [number, number]> = {
    "order-service": [cx - CARD_W / 2, cy - CARD_H / 2],
  };
  for (const [id, deg] of around) {
    const rad = (deg * Math.PI) / 180;
    nodes[id] = [cx + Math.cos(rad) * rx - CARD_W / 2, cy + Math.sin(rad) * ry - CARD_H / 2];
  }
  return { w, h, nodes };
}

export function orderScene(layout: "hierarchy" | "mindmap", wideCanvas: boolean): {
  w: number;
  h: number;
  boxes: Map<string, NodeBox>;
} {
  const scene = layout === "mindmap" ? placeMindmap() : wideCanvas ? wide : vertical;
  const boxes = new Map<string, NodeBox>();
  for (const [id, point] of Object.entries(scene.nodes)) {
    boxes.set(id, { x: point[0], y: point[1], w: CARD_W, h: CARD_H });
  }
  return { w: scene.w, h: scene.h, boxes };
}
