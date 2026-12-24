export interface LayoutStrategy {
  id(): string;
  layout(nodeCount: number): Array<[number, number]>;
}

export interface SearchStrategy {
  id(): string;
  rank(ids: readonly string[]): string[];
}

export interface AgentStrategy {
  id(): string;
  allow(role: string): boolean;
}

export interface WorkflowStepStrategy {
  id(): string;
  kind(): string;
}

export const freeLayout: LayoutStrategy = {
  id: () => "free",
  layout(nodeCount) {
    const count = Number.isFinite(nodeCount) ? Math.max(0, Math.trunc(nodeCount)) : 0;
    const positions: Array<[number, number]> = [];
    for (let index = 0; index < count; index += 1) {
      positions.push([index, 0]);
    }
    return positions;
  },
};

export const lexicalOrder: SearchStrategy = {
  id: () => "lexical",
  rank(ids) {
    return ids.slice().sort();
  },
};

export const confirmEach: AgentStrategy = {
  id: () => "confirm-each",
  allow(role) {
    return role !== "guest" && role !== "auditor";
  },
};

export const llmStep: WorkflowStepStrategy = {
  id: () => "llm",
  kind: () => "llm",
};
