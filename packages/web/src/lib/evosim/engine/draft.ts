export type DraftNode = {
  id: string;
  title: string;
  parentId: string | null;
  revision: number;
};

export type DraftEdge = {
  from: string;
  to: string;
};

export type DraftGraph = {
  nodes: DraftNode[];
  edges: DraftEdge[];
};

export type DraftChange = {
  id: string;
  field: "title" | "parentId" | "exists";
  from: string;
  to: string;
};

export type RevisionConflict = {
  id: string;
  base: number;
  current: number;
};

export type AddNodeResult = { ok: true } | { ok: false; error: "节点已存在" };

export type ReparentResult = { ok: true } | { ok: false; error: "没有这个节点" };

export type CommitResult = { ok: true } | { ok: false; error: "修订冲突"; diff: RevisionConflict[] };

export type UndoResult = { ok: true; diffs: DraftChange[] } | { ok: false; error: "超出步数"; max: number };

export type DraftSession = {
  readonly aiSteps: number;
  committed(): DraftGraph;
  draft(): DraftGraph;
  addNode(node: DraftNode): AddNodeResult;
  paste(input: DraftGraph): void;
  reparent(id: string, parentId: string | null): ReparentResult;
  commit(bases: Record<string, number>): CommitResult;
  undo(steps: number): UndoResult;
};

function cloneNode(node: DraftNode): DraftNode {
  return {
    id: node.id,
    title: node.title,
    parentId: node.parentId,
    revision: node.revision,
  };
}

function cloneEdge(edge: DraftEdge): DraftEdge {
  return { from: edge.from, to: edge.to };
}

function cloneGraph(graph: DraftGraph): DraftGraph {
  return {
    nodes: graph.nodes.map(cloneNode),
    edges: graph.edges.map(cloneEdge),
  };
}

function parentText(parentId: string | null): string {
  return parentId === null ? "null" : parentId;
}

function edgeKey(edge: DraftEdge): string {
  return `${edge.from}\0${edge.to}`;
}

function nodeChanges(before: DraftNode[], after: DraftNode[]): DraftChange[] {
  const beforeById = new Map(before.map((node) => [node.id, node]));
  const afterById = new Map(after.map((node) => [node.id, node]));
  const ids = [...new Set([...beforeById.keys(), ...afterById.keys()])].sort();
  const diffs: DraftChange[] = [];
  for (const id of ids) {
    const fromNode = beforeById.get(id);
    const toNode = afterById.get(id);
    if (fromNode === undefined || toNode === undefined) {
      diffs.push({
        id,
        field: "exists",
        from: fromNode === undefined ? "false" : "true",
        to: toNode === undefined ? "false" : "true",
      });
      continue;
    }
    if (fromNode.title !== toNode.title) {
      diffs.push({ id, field: "title", from: fromNode.title, to: toNode.title });
    }
    if (fromNode.parentId !== toNode.parentId) {
      diffs.push({
        id,
        field: "parentId",
        from: parentText(fromNode.parentId),
        to: parentText(toNode.parentId),
      });
    }
  }
  return diffs;
}

export function createDraft(committed: DraftGraph): DraftSession {
  const committedSnapshot = cloneGraph(committed);
  const originalRevision = new Map(
    committedSnapshot.nodes.map((node) => [node.id, node.revision]),
  );
  let current = cloneGraph(committedSnapshot);
  const history: DraftGraph[] = [];
  let aiSteps = 0;

  function remember(): void {
    history.push(cloneGraph(current));
  }

  return {
    get aiSteps() {
      return aiSteps;
    },

    committed(): DraftGraph {
      return cloneGraph(committedSnapshot);
    },

    draft(): DraftGraph {
      return cloneGraph(current);
    },

    addNode(node: DraftNode): AddNodeResult {
      if (current.nodes.some((item) => item.id === node.id)) {
        return { ok: false, error: "节点已存在" };
      }
      remember();
      current.nodes.push(cloneNode(node));
      return { ok: true };
    },

    paste(input: DraftGraph): void {
      remember();
      const ids = new Set(current.nodes.map((node) => node.id));
      for (const node of input.nodes) {
        if (ids.has(node.id)) continue;
        ids.add(node.id);
        current.nodes.push(cloneNode(node));
      }
      const edges = new Set(current.edges.map(edgeKey));
      for (const edge of input.edges) {
        if (!ids.has(edge.from) || !ids.has(edge.to)) continue;
        const key = edgeKey(edge);
        if (edges.has(key)) continue;
        edges.add(key);
        current.edges.push(cloneEdge(edge));
      }
    },

    reparent(id: string, parentId: string | null): ReparentResult {
      const node = current.nodes.find((item) => item.id === id);
      if (node === undefined) return { ok: false, error: "没有这个节点" };
      remember();
      node.parentId = parentId;
      return { ok: true };
    },

    commit(bases: Record<string, number>): CommitResult {
      const diff: RevisionConflict[] = [];
      for (const node of current.nodes) {
        const revision = originalRevision.get(node.id);
        if (revision === undefined) continue;
        const base = bases[node.id];
        if (base !== revision) diff.push({ id: node.id, base, current: revision });
      }
      if (diff.length > 0) return { ok: false, error: "修订冲突", diff };
      aiSteps = 1;
      return { ok: true };
    },

    undo(steps: number): UndoResult {
      const max = history.length;
      if (!Number.isInteger(steps) || steps < 1 || steps > max) {
        return { ok: false, error: "超出步数", max };
      }
      const restored = history[history.length - steps];
      if (restored === undefined) return { ok: false, error: "超出步数", max };
      const diffs = nodeChanges(current.nodes, restored.nodes);
      current = cloneGraph(restored);
      history.splice(history.length - steps, steps);
      return { ok: true, diffs };
    },
  };
}
