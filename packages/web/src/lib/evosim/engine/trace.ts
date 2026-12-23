export type Turn = {
  id: string;
  at: string;
  thinking: string;
  tool: string;
  nodeId: string;
  tokens: number;
  latencyMs: number;
};

export type CausalEdgeType = "PRECEDENT_FOR" | "CAUSED" | "INFLUENCED";

export type CausalEdge = {
  type: CausalEdgeType;
  from: string;
  to: string;
  nodeId: string;
};

export type TraceMode = "trajectory" | "causal";

export type TrajectoryView = {
  mode: "trajectory";
  rows: Turn[];
};

export type CausalView = {
  mode: "causal";
  edges: CausalEdge[];
};

export type TraceView = TrajectoryView | CausalView;

export type DecisionPrimitive = "Choice" | "Score" | "Noul";

export type Schema = {
  id: string;
  primitive: DecisionPrimitive;
};

export type DecisionFile = {
  name: string;
  json: string;
};

export type LoadDecisionsResult = {
  loaded: Schema[];
  warnings: string[];
};

export type ProbabilityResult = { ok: true } | { ok: false; error: "概率不合法" };

export type JudgeVerdict = "passed" | "passed_with_warnings" | "failed";

export type JudgePairInput = {
  left: string;
  right: string;
  probability: number;
  evidence: string[];
};

export type JudgePairResult =
  | {
      ok: true;
      verdict: JudgeVerdict;
      left: string;
      right: string;
      probability: number;
      evidence: string[];
    }
  | { ok: false; error: "缺少证据" | "概率不合法" };

export function trajectory(turns: readonly Turn[]): Turn[] {
  return turns.map((turn) => ({
    id: turn.id,
    at: turn.at,
    thinking: turn.thinking,
    tool: turn.tool,
    nodeId: turn.nodeId,
    tokens: turn.tokens,
    latencyMs: turn.latencyMs,
  }));
}

export function causalChain(turns: readonly Turn[]): CausalEdge[] {
  const edges: CausalEdge[] = [];
  for (let index = 1; index < turns.length; index += 1) {
    const prev = turns[index - 1];
    const next = turns[index];
    if (prev === undefined || next === undefined) continue;
    edges.push({
      type: "PRECEDENT_FOR",
      from: prev.id,
      to: next.id,
      nodeId: next.nodeId,
    });
  }
  for (const turn of turns) {
    if (turn.tool === "read") {
      edges.push({ type: "CAUSED", from: turn.id, to: turn.nodeId, nodeId: turn.nodeId });
    } else if (turn.tool === "judge") {
      edges.push({ type: "INFLUENCED", from: turn.id, to: turn.nodeId, nodeId: turn.nodeId });
    }
  }
  return edges;
}

export function viewTrace(turns: readonly Turn[], mode: "trajectory"): TrajectoryView;
export function viewTrace(turns: readonly Turn[], mode: "causal"): CausalView;
export function viewTrace(turns: readonly Turn[], mode: TraceMode): TraceView {
  if (mode === "trajectory") return { mode, rows: trajectory(turns) };
  return { mode, edges: causalChain(turns) };
}

function isDecisionPrimitive(value: unknown): value is DecisionPrimitive {
  return value === "Choice" || value === "Score" || value === "Noul";
}

function readSchema(value: unknown): Schema | null {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as { id?: unknown; primitive?: unknown };
  if (typeof record.id !== "string" || !isDecisionPrimitive(record.primitive)) return null;
  return { id: record.id, primitive: record.primitive };
}

export function loadDecisions(files: readonly DecisionFile[]): LoadDecisionsResult {
  const loaded: Schema[] = [];
  const warnings: string[] = [];
  for (const file of files) {
    const name = typeof file?.name === "string" ? file.name : "(unknown)";
    try {
      if (typeof file?.json !== "string") throw new Error("not json text");
      const schema = readSchema(JSON.parse(file.json) as unknown);
      if (!schema) {
        warnings.push(`skipped ${name}: invalid decision schema`);
        continue;
      }
      loaded.push(schema);
    } catch {
      warnings.push(`skipped ${name}: invalid decision schema`);
    }
  }
  return { loaded, warnings };
}

export function checkProbability(values: readonly number[]): ProbabilityResult {
  for (const value of values) {
    if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 1) {
      return { ok: false, error: "概率不合法" };
    }
  }
  return { ok: true };
}

export function judgePair(input: JudgePairInput): JudgePairResult {
  if (!Array.isArray(input.evidence) || input.evidence.length === 0) {
    return { ok: false, error: "缺少证据" };
  }
  const probability = checkProbability([input.probability]);
  if (!probability.ok) return probability;
  const verdict: JudgeVerdict =
    input.probability >= 0.75
      ? "passed"
      : input.probability >= 0.4
        ? "passed_with_warnings"
        : "failed";
  return {
    ok: true,
    verdict,
    left: input.left,
    right: input.right,
    probability: input.probability,
    evidence: input.evidence,
  };
}
