import type { NodeBox } from "@/components/evosim/canvas/layout";

export const CARD_W = 188;
export const CARD_H = 76;

type Scene = {
  w: number;
  h: number;
  nodes: Record<string, [number, number]>;
};

const vertical: Scene = {
  w: 900,
  h: 760,
  nodes: {
    "settle-spec": [356, 16],
    "settle-page": [24, 150],
    "order-api": [356, 150],
    "timeout-policy": [688, 150],
    "order-service": [356, 340],
    "order-state": [24, 530],
    "pay-gateway": [356, 530],
    "stock-hold": [688, 530],
    "ship-flow": [688, 668],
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
  const w = 920;
  const h = 660;
  const cx = w / 2;
  const cy = h / 2;
  const rx = 300;
  const ry = 210;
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
