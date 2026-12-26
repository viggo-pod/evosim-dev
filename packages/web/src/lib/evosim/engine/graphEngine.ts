export const ENGINE_THRESHOLD = 1000;

export type GraphEngineId = "reactflow" | "cytoscape";

export function pickEngine(nodeCount: number): GraphEngineId {
  const count = nodeCount < 0 || Number.isNaN(nodeCount) ? 0 : nodeCount;
  return count < ENGINE_THRESHOLD ? "reactflow" : "cytoscape";
}

export function layoutEditable(layout: string): boolean {
  return layout === "free";
}

/** Stable copy: first occurrence wins, later duplicates are dropped. */
export function highlightIds(ids: readonly string[]): string[] {
  const seen = new Set<string>();
  const next: string[] = [];
  for (const id of ids) {
    if (seen.has(id)) continue;
    seen.add(id);
    next.push(id);
  }
  return next;
}
