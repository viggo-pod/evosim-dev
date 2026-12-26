import type { OntologyObject } from "../types.ts";

/** JSON Canvas documents larger than this are rejected before validation. */
const MAX_CANVAS_BYTES = 32 * 1024 * 1024;

const ASSET_PATH = /^assets\/([^/\\]+)$/;

export type CanvasTextNode = {
  id: string;
  type: "text";
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
};

export type CanvasEdge = {
  id: string;
  fromNode: string;
  toNode: string;
  label?: string;
};

export type CanvasDocument = {
  nodes: CanvasTextNode[];
  edges: CanvasEdge[];
  extensions: Record<string, unknown>;
};

export type CanvasImportResult =
  | { ok: true; ids: string[]; extensions: Record<string, unknown> }
  | { ok: false; error: string };

export type StageExportResult =
  | { ok: true; path: "graph.canvas"; staged: false }
  | { ok: false; error: string; staged: false };

export function toCanvas(
  objects: readonly OntologyObject[],
  extensions?: Record<string, unknown>,
): CanvasDocument {
  const nodes: CanvasTextNode[] = [];
  const edges: CanvasEdge[] = [];
  for (const object of objects) {
    nodes.push({
      id: object.objectId,
      type: "text",
      text: object.title,
      x: Math.round(object.x ?? 0),
      y: Math.round(object.y ?? 0),
      width: object.canvasSize?.width ?? 180,
      height: object.canvasSize?.height ?? 68,
    });
    for (const relation of object.relations) {
      const edge: CanvasEdge = {
        id: relation.id,
        fromNode: object.objectId,
        toNode: relation.targetId,
      };
      if (relation.label !== undefined) edge.label = relation.label;
      edges.push(edge);
    }
  }
  return {
    nodes,
    edges,
    extensions: extensions ?? {},
  };
}

export function fromCanvas(input: unknown, byteLength?: number): CanvasImportResult {
  if (typeof byteLength === "number" && byteLength > MAX_CANVAS_BYTES) {
    return { ok: false, error: "超过 32 MiB" };
  }
  if (!isRecord(input) || !Array.isArray(input.nodes)) {
    return { ok: false, error: "文档不合法" };
  }
  const edgesRaw = input.edges === undefined ? [] : input.edges;
  if (!Array.isArray(edgesRaw)) {
    return { ok: false, error: "文档不合法" };
  }
  if (input.extensions !== undefined && !isRecord(input.extensions)) {
    return { ok: false, error: "文档不合法" };
  }

  const nodeIds = new Set<string>();
  const allIds = new Set<string>();
  const ids: string[] = [];
  const nodes: Record<string, unknown>[] = [];
  for (const node of input.nodes) {
    if (!isRecord(node) || typeof node.id !== "string" || node.id.length === 0) {
      return { ok: false, error: "文档不合法" };
    }
    if (allIds.has(node.id)) return { ok: false, error: "重复 id" };
    allIds.add(node.id);
    nodeIds.add(node.id);
    ids.push(node.id);
    nodes.push(node);
  }

  const edges: Record<string, unknown>[] = [];
  for (const edge of edgesRaw) {
    if (!isRecord(edge) || typeof edge.id !== "string" || edge.id.length === 0) {
      return { ok: false, error: "文档不合法" };
    }
    if (allIds.has(edge.id)) return { ok: false, error: "重复 id" };
    allIds.add(edge.id);
    edges.push(edge);
  }

  for (const edge of edges) {
    const fromNode = edge.fromNode;
    const toNode = edge.toNode;
    if (typeof fromNode !== "string" || typeof toNode !== "string" || !nodeIds.has(fromNode) || !nodeIds.has(toNode)) {
      return { ok: false, error: "边端点不存在" };
    }
  }

  const membership = new Map<string, string>();
  for (const node of nodes) {
    if (node.type !== "group" || node.children === undefined) continue;
    if (!Array.isArray(node.children)) return { ok: false, error: "文档不合法" };
    const groupId = node.id;
    if (typeof groupId !== "string") return { ok: false, error: "文档不合法" };
    for (const child of node.children) {
      if (typeof child !== "string") return { ok: false, error: "文档不合法" };
      const owner = membership.get(child);
      if (owner !== undefined && owner !== groupId) {
        return { ok: false, error: "分组归属冲突" };
      }
      membership.set(child, groupId);
    }
  }

  for (const node of nodes) {
    for (const field of ["x", "y", "width", "height"] as const) {
      if (!Object.prototype.hasOwnProperty.call(node, field)) continue;
      const value = node[field];
      if (value === undefined) continue;
      if (!Number.isSafeInteger(value)) {
        return { ok: false, error: "坐标不是安全整数" };
      }
    }
  }

  for (const node of nodes) {
    if (node.type !== "file") continue;
    if (!isManagedAssetPath(node.file)) {
      return { ok: false, error: "资源路径不合法" };
    }
  }

  const extensions = input.extensions === undefined ? {} : input.extensions;
  return { ok: true, ids, extensions };
}

/**
 * Simulates a temp-file write followed by an atomic rename.
 * Failure rolls the publication back and does not keep `graph.canvas`.
 */
export function stageExport(
  _doc: CanvasDocument,
  options?: { fail?: boolean },
): StageExportResult {
  if (options?.fail) {
    return { ok: false, error: "导出已回滚", staged: false };
  }
  return { ok: true, path: "graph.canvas", staged: false };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isManagedAssetPath(file: unknown): boolean {
  return typeof file === "string" && ASSET_PATH.test(file);
}

/** 将已通过结构校验的文本画布转换为可编辑对象，其他节点类型明确拒绝，避免静默丢失。 */
export function materializeCanvas(doc: CanvasDocument): OntologyObject[] | null {
  if (!doc.nodes.length || doc.nodes.length > 5000 || (doc.edges?.length ?? 0) > 20000) return null;
  const objects = new Map<string, OntologyObject>();
  for (const node of doc.nodes) {
    if (node.type !== "text" || typeof node.text !== "string" || !node.text.trim() ||
        !node.id.trim() || Object.hasOwn(Object.prototype, node.id) ||
        [node.x, node.y, node.width, node.height].some(v => !Number.isSafeInteger(v) || Math.abs(v) > 1000000) ||
        node.width < 0 || node.height < 0) return null;
    objects.set(node.id, {
      objectId: node.id, objectType: "Module", title: node.text, properties: { status: "draft", summary: "" },
      governance: { status: "draft", schemaVersion: "5.0.0", accessLevel: "internal" },
      sources: [], relations: [], x: node.x, y: node.y, canvasSize: { width: node.width, height: node.height },
      face: { group: "document", source: "graph.canvas", slug: node.id, icon: "doc", subtitle: "Canvas" },
    });
  }
  for (const edge of doc.edges ?? []) {
    if (edge.label !== undefined && typeof edge.label !== "string") return null;
    objects.get(edge.fromNode)?.relations.push({id: edge.id, targetId: edge.toNode, kind: "dependsOn", label: edge.label});
  }
  return [...objects.values()];
}
