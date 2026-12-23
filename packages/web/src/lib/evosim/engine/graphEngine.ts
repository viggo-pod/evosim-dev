export const ENGINE_THRESHOLD = 1000;

export type GraphEngineId = "svg" | "cytoscape";

export function pickEngine(nodeCount: number): GraphEngineId {
  const count = nodeCount < 0 || Number.isNaN(nodeCount) ? 0 : nodeCount;
  return count < ENGINE_THRESHOLD ? "svg" : "cytoscape";
}

export function layoutEditable(layout: string): boolean {
  return layout === "free";
}
