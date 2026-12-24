import cytoscape from "cytoscape";

export type CytoscapeNodeInput = {
  id: string;
  x: number;
  y: number;
  label?: string;
};

export type CytoscapeEdgeInput = {
  id: string;
  source: string;
  target: string;
};

export type MountGraphInput = {
  nodes: readonly CytoscapeNodeInput[];
  edges: readonly CytoscapeEdgeInput[];
  zoom: number;
  pan: { x: number; y: number };
  selectedId: string | null;
};

export type MountGraphResult = {
  zoom: number;
  pan: { x: number; y: number };
  selectedId: string | null;
  engine: "cytoscape";
};

export function toCytoscapeElements(
  nodes: readonly CytoscapeNodeInput[],
  edges: readonly CytoscapeEdgeInput[],
): cytoscape.ElementDefinition[] {
  const elements: cytoscape.ElementDefinition[] = [];
  for (const node of nodes) {
    elements.push({
      data: node.label === undefined ? { id: node.id } : { id: node.id, label: node.label },
      position: { x: node.x, y: node.y },
    });
  }
  for (const edge of edges) {
    elements.push({
      data: { id: edge.id, source: edge.source, target: edge.target },
    });
  }
  return elements;
}

function readSelectedId(cy: cytoscape.Core): string | null {
  const selected = cy.nodes(":selected");
  if (selected.length === 0) return null;
  return selected[0]?.id() ?? null;
}

/** 无头构图：写入缩放、平移与选中，再从实例读回并销毁。 */
export function mountGraph(input: MountGraphInput): MountGraphResult {
  if (input.nodes.length === 0) {
    throw new Error("节点列表不能为空");
  }

  const cy = cytoscape({
    headless: true,
    elements: toCytoscapeElements(input.nodes, input.edges),
    zoom: input.zoom,
    pan: { x: input.pan.x, y: input.pan.y },
  });

  try {
    if (input.selectedId != null) {
      const match = cy.getElementById(input.selectedId);
      if (match.nonempty() && match.isNode()) match.select();
    }
    const pan = cy.pan();
    return {
      zoom: cy.zoom(),
      pan: { x: pan.x, y: pan.y },
      selectedId: readSelectedId(cy),
      engine: "cytoscape",
    };
  } finally {
    cy.destroy();
  }
}
