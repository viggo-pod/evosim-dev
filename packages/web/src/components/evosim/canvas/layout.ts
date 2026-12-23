import {
  OBJECT_TYPES,
  type LayoutId,
  type ObjectType,
  type OntologyObject,
} from "@/lib/evosim/types";

export const VIEW_W = 980;
export const VIEW_H = 820;
export const VIEWBOX = "0 0 980 820";
export const NODE_W = 148;
export const NODE_H = 68;

const PAD = 24;

export type NodeBox = {
  x: number;
  y: number;
  w: number;
  h: number;
};

export type Guide =
  | { kind: "line"; x1: number; y1: number; x2: number; y2: number; dashed?: boolean }
  | { kind: "rect"; x: number; y: number; w: number; h: number }
  | { kind: "ellipse"; cx: number; cy: number; rx: number; ry: number }
  | { kind: "label"; x: number; y: number; text: string };

export type LayoutModel = {
  boxes: Map<string, NodeBox>;
  guides: Guide[];
};

const BAR_WIDTH: Record<OntologyObject["properties"]["status"], number> = {
  done: 520,
  in_progress: 320,
  draft: 176,
};

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function hashId(id: string) {
  let hash = 2166136261;
  for (let index = 0; index < id.length; index += 1) {
    hash ^= id.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function unit(hash: number, salt: number) {
  return (Math.imul(hash ^ salt, 2246822519) >>> 0) / 4294967295;
}

function placeCentered(
  ids: string[],
  y: number,
  boxes: Map<string, NodeBox>,
  w = NODE_W,
  h = NODE_H,
  gapX = 16,
  gapY = 14,
) {
  if (ids.length === 0) return y;
  const maxCols = Math.max(1, Math.floor((VIEW_W - PAD * 2 + gapX) / (w + gapX)));
  const cols = Math.min(maxCols, ids.length);
  const rowCount = Math.ceil(ids.length / cols);
  for (let row = 0; row < rowCount; row += 1) {
    const slice = ids.slice(row * cols, row * cols + cols);
    const total = slice.length * w + (slice.length - 1) * gapX;
    let x = (VIEW_W - total) / 2;
    const rowY = y + row * (h + gapY);
    for (const id of slice) {
      boxes.set(id, { x, y: rowY, w, h });
      x += w + gapX;
    }
  }
  return y + rowCount * h + Math.max(0, rowCount - 1) * gapY;
}

function stackColumn(ids: string[], x: number, boxes: Map<string, NodeBox>, gap = 12) {
  if (ids.length === 0) return;
  let usedGap = gap;
  let total = ids.length * NODE_H + (ids.length - 1) * usedGap;
  const avail = VIEW_H - PAD * 2;
  if (total > avail && ids.length > 1) {
    usedGap = Math.max(4, (avail - ids.length * NODE_H) / (ids.length - 1));
    total = ids.length * NODE_H + (ids.length - 1) * usedGap;
  }
  let y = Math.max(PAD, (VIEW_H - total) / 2);
  if (y + total > VIEW_H - PAD) y = Math.max(PAD, VIEW_H - PAD - total);
  for (const id of ids) {
    boxes.set(id, { x, y, w: NODE_W, h: NODE_H });
    y += NODE_H + usedGap;
  }
}

function placeOrbit(
  ids: string[],
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  boxes: Map<string, NodeBox>,
  w = NODE_W,
  h = NODE_H,
) {
  const count = ids.length;
  if (count === 0) return;
  ids.forEach((id, index) => {
    const angle = -Math.PI / 2 + (index * 2 * Math.PI) / count;
    const centerX = cx + Math.cos(angle) * rx;
    const centerY = cy + Math.sin(angle) * ry;
    boxes.set(id, {
      x: clamp(centerX - w / 2, PAD, VIEW_W - PAD - w),
      y: clamp(centerY - h / 2, PAD, VIEW_H - PAD - h),
      w,
      h,
    });
  });
}

function groupsByType(objects: OntologyObject[]) {
  return OBJECT_TYPES.map((type) => ({
    type,
    items: objects.filter((object) => object.objectType === type),
  })).filter((group) => group.items.length > 0);
}

function containsChildren(objects: OntologyObject[]) {
  const ids = new Set(objects.map((object) => object.objectId));
  const children = new Map<string, string[]>();
  const childSet = new Set<string>();
  for (const object of objects) {
    for (const relation of object.relations) {
      if (relation.kind !== "contains" || !ids.has(relation.targetId)) continue;
      const list = children.get(object.objectId) ?? [];
      if (!list.includes(relation.targetId)) list.push(relation.targetId);
      children.set(object.objectId, list);
      childSet.add(relation.targetId);
    }
  }
  return { children, childSet };
}

function freeLayout(objects: OntologyObject[]): LayoutModel {
  const boxes = new Map<string, NodeBox>();
  for (const object of objects) {
    boxes.set(object.objectId, { x: object.x, y: object.y, w: NODE_W, h: NODE_H });
  }
  return { boxes, guides: [] };
}

function hierarchyLayout(objects: OntologyObject[]): LayoutModel {
  const boxes = new Map<string, NodeBox>();
  const guides: Guide[] = [];
  const { children, childSet } = containsChildren(objects);
  const systems = objects
    .filter((object) => object.objectType === "System")
    .map((object) => object.objectId);
  const roots = systems.length
    ? systems
    : objects
        .filter((object) => children.has(object.objectId) && !childSet.has(object.objectId))
        .map((object) => object.objectId);
  const depth = new Map<string, number>();
  const queue = [...roots];
  for (const id of roots) depth.set(id, 0);
  const seen = new Set(roots);
  while (queue.length > 0) {
    const id = queue.shift() ?? "";
    const nextDepth = (depth.get(id) ?? 0) + 1;
    for (const child of children.get(id) ?? []) {
      if (seen.has(child)) continue;
      seen.add(child);
      depth.set(child, nextDepth);
      queue.push(child);
    }
  }
  const maxDepth = Math.max(-1, ...depth.values());
  const levels: string[][] = [];
  for (let level = 0; level <= maxDepth; level += 1) {
    levels.push(
      objects
        .filter((object) => depth.get(object.objectId) === level)
        .map((object) => object.objectId),
    );
  }
  const rest = objects
    .filter((object) => !depth.has(object.objectId))
    .map((object) => object.objectId);
  let y = 36;
  for (const level of levels) {
    y = placeCentered(level, y, boxes) + 48;
  }
  if (rest.length > 0) {
    const bandTop = Math.max(y + 28, 560);
    guides.push({
      kind: "line",
      x1: 48,
      y1: bandTop - 22,
      x2: VIEW_W - 48,
      y2: bandTop - 22,
      dashed: true,
    });
    guides.push({ kind: "label", x: 48, y: bandTop - 30, text: "未包含" });
    placeCentered(rest, bandTop, boxes);
  }
  return { boxes, guides };
}

function radialLayout(objects: OntologyObject[]): LayoutModel {
  const boxes = new Map<string, NodeBox>();
  const cx = VIEW_W / 2;
  const cy = VIEW_H / 2;
  const systems = objects.filter((object) => object.objectType === "System");
  const others = objects.filter((object) => object.objectType !== "System");
  const orbit = systems.length > 0 ? others : objects;
  if (systems.length === 1) {
    boxes.set(systems[0].objectId, {
      x: cx - NODE_W / 2,
      y: cy - NODE_H / 2,
      w: NODE_W,
      h: NODE_H,
    });
  } else if (systems.length > 1) {
    placeOrbit(
      systems.map((object) => object.objectId),
      cx,
      cy,
      78,
      78,
      boxes,
    );
  }
  const radius = 300;
  placeOrbit(
    orbit.map((object) => object.objectId),
    cx,
    cy,
    radius,
    radius,
    boxes,
  );
  const guides: Guide[] =
    orbit.length > 0 ? [{ kind: "ellipse", cx, cy, rx: radius, ry: radius }] : [];
  return { boxes, guides };
}

function mindmapLayout(objects: OntologyObject[]): LayoutModel {
  const boxes = new Map<string, NodeBox>();
  const systems = objects.filter((object) => object.objectType === "System");
  const systemIds = new Set(systems.map((object) => object.objectId));
  const { children } = containsChildren(objects);
  const childIds: string[] = [];
  const childSet = new Set<string>();
  for (const system of systems) {
    for (const child of children.get(system.objectId) ?? []) {
      if (childSet.has(child)) continue;
      childSet.add(child);
      childIds.push(child);
    }
  }
  const rest = objects
    .filter((object) => !systemIds.has(object.objectId) && !childSet.has(object.objectId))
    .map((object) => object.objectId);
  const columns = [systems.map((object) => object.objectId), childIds, rest].filter(
    (column) => column.length > 0,
  );
  const used = columns.length > 0 ? columns : [objects.map((object) => object.objectId)];
  const gapX = 72;
  const totalW = used.length * NODE_W + Math.max(0, used.length - 1) * gapX;
  let x = Math.max(PAD, (VIEW_W - totalW) / 2);
  for (const column of used) {
    stackColumn(column, x, boxes);
    x += NODE_W + gapX;
  }
  return { boxes, guides: [] };
}

function timelineLayout(objects: OntologyObject[]): LayoutModel {
  const boxes = new Map<string, NodeBox>();
  const order = new Map(OBJECT_TYPES.map((type, index) => [type, index]));
  const sorted = [...objects].sort((a, b) => {
    const delta = (order.get(a.objectType) ?? 0) - (order.get(b.objectType) ?? 0);
    if (delta !== 0) return delta;
    return objects.indexOf(a) - objects.indexOf(b);
  });
  const baseline = VIEW_H / 2;
  const aboveY = baseline - 86 - NODE_H;
  const belowY = baseline + 86;
  sorted.forEach((object, index) => {
    const above = index % 2 === 0;
    const slot = Math.floor(index / 2);
    const slotsOnSide = Math.ceil((sorted.length - (above ? 0 : 1)) / 2);
    const span = VIEW_W - PAD * 2 - NODE_W;
    const x =
      slotsOnSide <= 1 ? (VIEW_W - NODE_W) / 2 : PAD + (slot * span) / Math.max(1, slotsOnSide - 1);
    boxes.set(object.objectId, {
      x,
      y: above ? aboveY : belowY,
      w: NODE_W,
      h: NODE_H,
    });
  });
  return {
    boxes,
    guides: [
      { kind: "line", x1: 36, y1: baseline, x2: VIEW_W - 36, y2: baseline },
      { kind: "label", x: 36, y: baseline - 10, text: "类型顺序" },
    ],
  };
}

function fishboneLayout(objects: OntologyObject[]): LayoutModel {
  const boxes = new Map<string, NodeBox>();
  const guides: Guide[] = [];
  const spineY = VIEW_H / 2;
  guides.push({ kind: "line", x1: 36, y1: spineY, x2: VIEW_W - 36, y2: spineY });
  const head = objects.find((object) => object.objectType === "System") ?? objects[0];
  const bones = objects.filter((object) => object !== head);
  if (head) {
    boxes.set(head.objectId, {
      x: VIEW_W - PAD - NODE_W,
      y: spineY - NODE_H / 2,
      w: NODE_W,
      h: NODE_H,
    });
  }
  bones.forEach((object, index) => {
    const above = index % 2 === 0;
    const slot = Math.floor(index / 2);
    const slots = Math.ceil(bones.length / 2);
    const span = VIEW_W - PAD * 2 - NODE_W;
    const x = slots <= 1 ? PAD : PAD + (slot * span) / Math.max(1, slots - 1);
    const y = above ? 48 : VIEW_H - 48 - NODE_H;
    boxes.set(object.objectId, { x, y, w: NODE_W, h: NODE_H });
    guides.push({
      kind: "line",
      x1: x + NODE_W / 2,
      y1: above ? y + NODE_H : y,
      x2: x + NODE_W / 2 + (above ? 42 : -42),
      y2: spineY,
    });
  });
  return { boxes, guides };
}

function orgLayout(objects: OntologyObject[]): LayoutModel {
  const boxes = new Map<string, NodeBox>();
  const systems = objects
    .filter((object) => object.objectType === "System")
    .map((object) => object.objectId);
  const modules = objects
    .filter((object) => object.objectType === "Module")
    .map((object) => object.objectId);
  const rest = objects
    .filter((object) => object.objectType !== "System" && object.objectType !== "Module")
    .map((object) => object.objectId);
  if (systems.length > 0) placeCentered(systems, 40, boxes);
  if (modules.length > 0) placeCentered(modules, 292, boxes);
  if (rest.length > 0) placeCentered(rest, 520, boxes);
  return { boxes, guides: [] };
}

function forceLayout(objects: OntologyObject[]): LayoutModel {
  const boxes = new Map<string, NodeBox>();
  const points = objects.map((object, index) => {
    const hash = hashId(object.objectId);
    const angle = index * 2.399963229728653 + (unit(hash, 1) - 0.5) * 0.9;
    const radius = 140 + unit(hash, 2) * 190;
    return {
      id: object.objectId,
      x: VIEW_W / 2 + Math.cos(angle) * radius,
      y: VIEW_H / 2 + Math.sin(angle) * radius * 0.86,
    };
  });
  for (let step = 0; step < 48; step += 1) {
    for (let i = 0; i < points.length; i += 1) {
      for (let j = i + 1; j < points.length; j += 1) {
        const dx = points[j].x - points[i].x;
        const dy = points[j].y - points[i].y;
        const dist = Math.hypot(dx, dy) || 0.001;
        const minDist = 188;
        if (dist >= minDist) continue;
        const push = ((minDist - dist) / dist) * 0.45;
        points[i].x -= dx * push;
        points[i].y -= dy * push;
        points[j].x += dx * push;
        points[j].y += dy * push;
      }
    }
    for (const point of points) {
      point.x += (VIEW_W / 2 - point.x) * 0.02;
      point.y += (VIEW_H / 2 - point.y) * 0.02;
      point.x = clamp(point.x, PAD + NODE_W / 2, VIEW_W - PAD - NODE_W / 2);
      point.y = clamp(point.y, PAD + NODE_H / 2, VIEW_H - PAD - NODE_H / 2);
    }
  }
  for (const point of points) {
    boxes.set(point.id, {
      x: point.x - NODE_W / 2,
      y: point.y - NODE_H / 2,
      w: NODE_W,
      h: NODE_H,
    });
  }
  return { boxes, guides: [] };
}

function circularLayout(objects: OntologyObject[]): LayoutModel {
  const boxes = new Map<string, NodeBox>();
  const cx = VIEW_W / 2;
  const cy = VIEW_H / 2;
  const radius = objects.length > 8 ? 328 : 280;
  placeOrbit(
    objects.map((object) => object.objectId),
    cx,
    cy,
    radius,
    radius,
    boxes,
  );
  return {
    boxes,
    guides: objects.length > 0 ? [{ kind: "ellipse", cx, cy, rx: radius, ry: radius }] : [],
  };
}

function catalogLayout(objects: OntologyObject[]): LayoutModel {
  const boxes = new Map<string, NodeBox>();
  const guides: Guide[] = [];
  let y = 20;
  for (const group of groupsByType(objects)) {
    guides.push({ kind: "label", x: PAD, y: y + 12, text: group.type });
    y += 22;
    const bottom = placeLeft(
      group.items.map((object) => object.objectId),
      y,
      boxes,
    );
    guides.push({
      kind: "line",
      x1: PAD,
      y1: y - 6,
      x2: VIEW_W - PAD,
      y2: y - 6,
      dashed: true,
    });
    y = bottom + 16;
  }
  return { boxes, guides };
}

function placeLeft(ids: string[], y: number, boxes: Map<string, NodeBox>) {
  const gapX = 14;
  const gapY = 12;
  const maxCols = Math.max(1, Math.floor((VIEW_W - PAD * 2 + gapX) / (NODE_W + gapX)));
  const rowCount = Math.ceil(ids.length / maxCols);
  for (let row = 0; row < rowCount; row += 1) {
    const slice = ids.slice(row * maxCols, row * maxCols + maxCols);
    let x = PAD;
    const rowY = y + row * (NODE_H + gapY);
    for (const id of slice) {
      boxes.set(id, { x, y: rowY, w: NODE_W, h: NODE_H });
      x += NODE_W + gapX;
    }
  }
  return y + rowCount * NODE_H + Math.max(0, rowCount - 1) * gapY;
}

function columnFrames(types: readonly ObjectType[]) {
  const count = Math.max(1, types.length);
  const inner = VIEW_W - 16;
  const colW = inner / count;
  const nodeW = Math.min(NODE_W, Math.max(84, colW - 12));
  return types.map((type, index) => {
    const x = 8 + index * colW + (colW - nodeW) / 2;
    return { type, x, nodeW, colW, left: 8 + index * colW };
  });
}

function swimlaneLayout(objects: OntologyObject[]): LayoutModel {
  const boxes = new Map<string, NodeBox>();
  const guides: Guide[] = [];
  const groups = groupsByType(objects);
  const frames = columnFrames(groups.map((group) => group.type));
  const laneTop = 40;
  const laneH = VIEW_H - laneTop - 16;
  groups.forEach((group, index) => {
    const frame = frames[index];
    guides.push({
      kind: "rect",
      x: frame.left + 4,
      y: laneTop,
      w: frame.colW - 8,
      h: laneH,
    });
    guides.push({ kind: "label", x: frame.x, y: 24, text: group.type });
    const gap = 12;
    const stack = group.items.length * NODE_H + Math.max(0, group.items.length - 1) * gap;
    let y = laneTop + Math.max(16, (laneH - stack) / 2);
    for (const object of group.items) {
      boxes.set(object.objectId, { x: frame.x, y, w: frame.nodeW, h: NODE_H });
      y += NODE_H + gap;
    }
  });
  return { boxes, guides };
}

function sequenceLayout(objects: OntologyObject[]): LayoutModel {
  const boxes = new Map<string, NodeBox>();
  const guides: Guide[] = [];
  const groups = groupsByType(objects);
  const frames = columnFrames(groups.map((group) => group.type));
  const frameOf = new Map(frames.map((frame) => [frame.type, frame]));
  for (const frame of frames) {
    const cx = frame.x + frame.nodeW / 2;
    guides.push({ kind: "line", x1: cx, y1: 32, x2: cx, y2: VIEW_H - 20, dashed: true });
    guides.push({ kind: "label", x: frame.x, y: 18, text: frame.type });
  }
  const count = Math.max(1, objects.length);
  const top = 36;
  const pitch = count <= 1 ? 0 : (VIEW_H - top - 20 - NODE_H) / Math.max(1, count - 1);
  objects.forEach((object, index) => {
    const frame = frameOf.get(object.objectType);
    if (!frame) return;
    boxes.set(object.objectId, {
      x: frame.x,
      y: top + index * pitch,
      w: frame.nodeW,
      h: NODE_H,
    });
  });
  return { boxes, guides };
}

function ganttLayout(objects: OntologyObject[]): LayoutModel {
  const boxes = new Map<string, NodeBox>();
  const guides: Guide[] = [];
  const count = objects.length;
  if (count === 0) return { boxes, guides };
  const top = 28;
  const avail = VIEW_H - top * 2;
  const gap = count === 1 ? 0 : Math.min(16, Math.max(8, (avail - count * NODE_H) / (count - 1)));
  const block = count * NODE_H + (count - 1) * gap;
  const y0 = top + Math.max(0, (avail - block) / 2);
  guides.push({ kind: "line", x1: 196, y1: y0 - 10, x2: 196, y2: y0 + block + 10 });
  objects.forEach((object, index) => {
    const y = y0 + index * (NODE_H + gap);
    const w = BAR_WIDTH[object.properties.status] ?? 220;
    boxes.set(object.objectId, { x: 210, y, w, h: NODE_H });
    guides.push({
      kind: "line",
      x1: 210,
      y1: y + NODE_H / 2,
      x2: 900,
      y2: y + NODE_H / 2,
      dashed: true,
    });
  });
  return { boxes, guides };
}

function bipartiteLayout(objects: OntologyObject[]): LayoutModel {
  const boxes = new Map<string, NodeBox>();
  const left = objects
    .filter((object) => object.objectType === "Module")
    .map((object) => object.objectId);
  const right = objects
    .filter((object) => object.objectType === "Requirement" || object.objectType === "Document")
    .map((object) => object.objectId);
  const middle = objects
    .filter(
      (object) =>
        object.objectType !== "Module" &&
        object.objectType !== "Requirement" &&
        object.objectType !== "Document",
    )
    .map((object) => object.objectId);
  const columns = [
    { ids: left, x: PAD, label: "模块" },
    { ids: middle, x: (VIEW_W - NODE_W) / 2, label: "其余" },
    { ids: right, x: VIEW_W - PAD - NODE_W, label: "需求 / 文档" },
  ];
  for (const column of columns) stackColumn(column.ids, column.x, boxes);
  const guides: Guide[] = [
    { kind: "line", x1: 248, y1: 36, x2: 248, y2: VIEW_H - 36, dashed: true },
    { kind: "line", x1: 732, y1: 36, x2: 732, y2: VIEW_H - 36, dashed: true },
    { kind: "label", x: PAD, y: 22, text: "模块" },
    { kind: "label", x: (VIEW_W - NODE_W) / 2, y: 22, text: "其余" },
    { kind: "label", x: VIEW_W - PAD - NODE_W, y: 22, text: "需求 / 文档" },
  ];
  return { boxes, guides };
}

function concentricLayout(objects: OntologyObject[]): LayoutModel {
  const boxes = new Map<string, NodeBox>();
  const cx = VIEW_W / 2;
  const cy = VIEW_H / 2;
  const systems = objects.filter((object) => object.objectType === "System");
  const modules = objects.filter((object) => object.objectType === "Module");
  const rest = objects.filter(
    (object) => object.objectType !== "System" && object.objectType !== "Module",
  );
  const guides: Guide[] = [];
  const inner = systems.length <= 1 ? { rx: 56, ry: 64 } : { rx: 70, ry: 64 };
  const middle = { rx: 200, ry: 150 };
  const outer = { rx: 390, ry: 236 };
  if (systems.length > 0) {
    placeOrbit(
      systems.map((object) => object.objectId),
      cx,
      cy,
      inner.rx,
      inner.ry,
      boxes,
    );
    guides.push({ kind: "ellipse", cx, cy, rx: inner.rx, ry: inner.ry });
  }
  if (modules.length > 0) {
    placeOrbit(
      modules.map((object) => object.objectId),
      cx,
      cy,
      middle.rx,
      middle.ry,
      boxes,
    );
    guides.push({ kind: "ellipse", cx, cy, rx: middle.rx, ry: middle.ry });
  }
  if (rest.length > 0) {
    placeOrbit(
      rest.map((object) => object.objectId),
      cx,
      cy,
      outer.rx,
      outer.ry,
      boxes,
    );
    guides.push({ kind: "ellipse", cx, cy, rx: outer.rx, ry: outer.ry });
  }
  return { boxes, guides };
}

export function layoutGraph(layout: LayoutId, objects: OntologyObject[]): LayoutModel {
  switch (layout) {
    case "free":
      return freeLayout(objects);
    case "hierarchy":
      return hierarchyLayout(objects);
    case "radial":
      return radialLayout(objects);
    case "mindmap":
      return mindmapLayout(objects);
    case "timeline":
      return timelineLayout(objects);
    case "fishbone":
      return fishboneLayout(objects);
    case "org":
      return orgLayout(objects);
    case "force":
      return forceLayout(objects);
    case "circular":
      return circularLayout(objects);
    case "catalog":
      return catalogLayout(objects);
    case "swimlane":
      return swimlaneLayout(objects);
    case "sequence":
      return sequenceLayout(objects);
    case "gantt":
      return ganttLayout(objects);
    case "bipartite":
      return bipartiteLayout(objects);
    case "concentric":
      return concentricLayout(objects);
    default: {
      const exhaustive: never = layout;
      return exhaustive;
    }
  }
}

function round(value: number) {
  return Math.round(value * 10) / 10;
}

export function edgePath(source: NodeBox, target: NodeBox, slot = 0, slots = 1, dense = false) {
  const spread = (slot - (slots - 1) / 2) * (dense ? 18 : 24);
  const x1 = source.x + source.w / 2;
  const y1 = source.y + source.h / 2;
  const x2 = target.x + target.w / 2;
  const y2 = target.y + target.h / 2;
  if (dense) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const length = Math.hypot(dx, dy) || 1;
    const cx = (x1 + x2) / 2 + (-dy / length) * spread;
    const cy = (y1 + y2) / 2 + (dx / length) * spread;
    return `M ${round(x1)} ${round(y1)} Q ${round(cx)} ${round(cy)} ${round(x2)} ${round(y2)}`;
  }
  if (source === target || (Math.abs(x1 - x2) < 1 && Math.abs(y1 - y2) < 1)) {
    const x = source.x + source.w;
    const y = source.y + source.h / 2;
    return `M ${round(x)} ${round(y - 8)} C ${round(x + 40)} ${round(source.y - 28)}, ${round(x + 40)} ${round(source.y + source.h + 28)}, ${round(x)} ${round(y + 8)}`;
  }
  const dx = x2 - x1;
  const dy = y2 - y1;
  const sameBand = Math.abs(y1 - y2) < Math.max(source.h, target.h) * 0.85;
  if (sameBand && Math.abs(dx) > 8) {
    const forward = dx >= 0;
    const startX = forward ? source.x + source.w : source.x;
    const endX = forward ? target.x : target.x + target.w;
    const startY = clamp(y1 + spread * 0.25, source.y + 8, source.y + source.h - 8);
    const endY = clamp(y2 + spread * 0.25, target.y + 8, target.y + target.h - 8);
    const bow = 52 + Math.abs(spread);
    const roomAbove = Math.min(source.y, target.y);
    const ctrlY =
      roomAbove > bow + 8
        ? roomAbove - bow
        : Math.max(source.y + source.h, target.y + target.h) + bow;
    return `M ${round(startX)} ${round(startY)} Q ${round((startX + endX) / 2)} ${round(ctrlY)} ${round(endX)} ${round(endY)}`;
  }
  if (Math.abs(dy) >= Math.abs(dx)) {
    const down = dy >= 0;
    const startX = clamp(x1 + spread, source.x + 12, source.x + source.w - 12);
    const endX = clamp(x2 + spread, target.x + 12, target.x + target.w - 12);
    const startY = down ? source.y + source.h : source.y;
    const endY = down ? target.y : target.y + target.h;
    const midY = (startY + endY) / 2;
    return `M ${round(startX)} ${round(startY)} C ${round(startX)} ${round(midY)}, ${round(endX)} ${round(midY)}, ${round(endX)} ${round(endY)}`;
  }
  const forward = dx >= 0;
  const startX = forward ? source.x + source.w : source.x;
  const endX = forward ? target.x : target.x + target.w;
  const startY = clamp(y1 + spread, source.y + 8, source.y + source.h - 8);
  const endY = clamp(y2 + spread, target.y + 8, target.y + target.h - 8);
  const midX = (startX + endX) / 2;
  return `M ${round(startX)} ${round(startY)} C ${round(midX)} ${round(startY)}, ${round(midX)} ${round(endY)}, ${round(endX)} ${round(endY)}`;
}
