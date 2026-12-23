export const HEALTH = [
  "unsupported-claim",
  "contradicted-claim",
  "ungrounded-evidence",
  "answered-open-question",
  "stale-provenance",
] as const;

export type HealthKind = (typeof HEALTH)[number];

export type SuggestionNode = {
  id: string;
  title: string;
  score?: number;
};

export type SuggestionEdge = {
  from: string;
  to: string;
};

export type SuggestionGraph = {
  nodes: SuggestionNode[];
  edges: SuggestionEdge[];
};

export type SuggestionKind = "isolated" | "low-score";

export type Suggestion = {
  id: string;
  nodeId: string;
  kind: SuggestionKind;
  reason: string;
};

export type ActionName = "create-module" | "link-nodes";

export type Priority = "low" | "normal" | "high";

export type ActionStatus = "done" | "blocked";

export type ActionObject = {
  id: string;
  name: ActionName;
  status: ActionStatus;
  blockedReason: string | null;
  title?: string;
  assignedTo?: string;
  priority?: Priority;
  dueDate?: string;
  from?: string;
  to?: string;
  block?: boolean;
};

export type ActionRun = {
  id: string;
  name: ActionName;
};

export type ActionState = {
  actions: ActionObject[];
  runs: ActionRun[];
  nodes?: readonly unknown[];
};

export type InvokeResult =
  | { ok: true; action: ActionObject }
  | { ok: false; error: "参数不合法" };

const PRIORITIES = new Set<string>(["low", "normal", "high"]);
const BTW_PREFIX = "/btw ";
const BLOCKED_REASON = "已阻塞";

let actionSeq = 0;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function invalid(): InvokeResult {
  return { ok: false, error: "参数不合法" };
}

function isPriority(value: unknown): value is Priority {
  return typeof value === "string" && PRIORITIES.has(value);
}

function createModuleValid(params: Record<string, unknown>): boolean {
  return (
    typeof params.title === "string" &&
    typeof params.assignedTo === "string" &&
    isPriority(params.priority) &&
    typeof params.dueDate === "string"
  );
}

function linkNodesValid(params: Record<string, unknown>): boolean {
  return typeof params.from === "string" && typeof params.to === "string";
}

/**
 * Read-only gap suggestions from topology and historical scores.
 * Isolated nodes and scores below 40 are ranked; ignored ids are omitted.
 * `HEALTH` names the five structural checks this catalog is built around.
 */
export function suggest(graph: SuggestionGraph, ignored: readonly string[]): Suggestion[] {
  const skip = new Set(ignored);
  const linked = new Set<string>();
  for (const edge of graph.edges) {
    linked.add(edge.from);
    linked.add(edge.to);
  }

  const ranked: { suggestion: Suggestion; score: number }[] = [];
  for (const node of graph.nodes) {
    if (skip.has(node.id)) continue;
    const lowScore = typeof node.score === "number" && node.score < 40;
    if (lowScore) {
      const id = `low-score:${node.id}`;
      if (!skip.has(id)) {
        ranked.push({
          score: node.score as number,
          suggestion: {
            id,
            nodeId: node.id,
            kind: "low-score",
            reason: `${node.title}质量分 ${node.score} 低于 40`,
          },
        });
      }
    }
    if (!linked.has(node.id)) {
      const id = `isolated:${node.id}`;
      if (!skip.has(id)) {
        ranked.push({
          score: Number.POSITIVE_INFINITY,
          suggestion: {
            id,
            nodeId: node.id,
            kind: "isolated",
            reason: `${node.title}是孤立节点`,
          },
        });
      }
    }
  }

  ranked.sort(
    (left, right) =>
      left.score - right.score ||
      left.suggestion.nodeId.localeCompare(right.suggestion.nodeId) ||
      left.suggestion.kind.localeCompare(right.suggestion.kind),
  );
  return ranked.map((item) => item.suggestion);
}

/** Non-blocking `/btw` extraction. Never throws; empty or garbage yields no gaps. */
export function extractBtw(text: string): { gaps: string[] } {
  try {
    if (typeof text !== "string" || text.length === 0) return { gaps: [] };
    const gaps: string[] = [];
    for (const line of text.split(/\r\n|\n|\r/)) {
      const trimmed = line.trim();
      if (!trimmed.startsWith(BTW_PREFIX)) continue;
      const gap = trimmed.slice(BTW_PREFIX.length).trim();
      if (gap.length > 0) gaps.push(gap);
    }
    return { gaps };
  } catch {
    return { gaps: [] };
  }
}

/**
 * Typed action catalog. Validates parameters before any run is recorded.
 * Successful calls append one action and one run. `state.nodes` is never written.
 */
export function invoke(name: ActionName, params: unknown, state: ActionState): InvokeResult {
  if (!isRecord(params)) return invalid();
  if (name === "create-module") {
    if (!createModuleValid(params)) return invalid();
  } else if (name === "link-nodes") {
    if (!linkNodesValid(params)) return invalid();
  } else {
    return invalid();
  }

  const blocked = params.block === true;
  const id = `act-${++actionSeq}`;
  const action = {
    ...params,
    id,
    name,
    status: blocked ? "blocked" : "done",
    blockedReason: blocked ? BLOCKED_REASON : null,
  } as ActionObject;

  state.actions.push(action);
  state.runs.push({ id, name });
  return { ok: true, action };
}
