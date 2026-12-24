import type { AcceptanceRow, OntologyObject } from "../types.ts";

const EDGE_WEIGHT: Record<string, number> = {
  规范: 0.4,
  提交: 0.5,
  查询: 0.3,
  创建: 0.8,
  约束: 0.6,
  更新: 0.7,
  调用: 0.75,
  锁定: 0.85,
  扣减: 0.9,
  触发: 0.55,
  通知: 0.5,
};

export type ImpactHit = {
  objectId: string;
  factor: number;
  hops: number;
};

export type ImpactBeat = { objectId: string; hop: number };

export type ImpactReport = {
  originId: string;
  impacts: ImpactHit[];
  beats: ImpactBeat[];
  isolated: boolean;
  note: string;
};

export type GapSuggestion = {
  from: string;
  to: string;
  label: string;
};

export type Gap = {
  id: string;
  objectId: string;
  message: string;
  suggestion: GapSuggestion | null;
};

export type WorkflowStep = {
  id: string;
  title: string;
  needs: string[];
};

export type StepStatus = "pending" | "done";

export type WorkflowRun = {
  steps: { id: string; title: string; status: StepStatus }[];
  interrupted: boolean;
};

export type JudgeDimension = {
  id: string;
  score: number;
  reason: string;
  evidence_refs: string[];
};

export type JudgeVerdict = "passed" | "passed_with_warnings" | "failed";

export type JudgeResult = {
  kind: "T1" | "T3";
  aggregate: number;
  verdict: JudgeVerdict;
  dimensions: JudgeDimension[];
  evidence_refs: string[];
  note: string;
};

export const ORDER_WORKFLOW: WorkflowStep[] = [
  { id: "s1", title: "校验结算", needs: [] },
  { id: "s2", title: "创建订单", needs: ["s1"] },
  { id: "s3", title: "锁定库存", needs: ["s2"] },
  { id: "s4", title: "调用支付", needs: ["s2"] },
  { id: "s5", title: "扣减库存", needs: ["s3", "s4"] },
  { id: "s6", title: "触发发货", needs: ["s5"] },
];

const SINKS = new Set(["ship-flow"]);

function round3(value: number) {
  return Math.round(value * 1000) / 1000;
}

function weightOf(label: string | undefined) {
  if (!label) return 0.5;
  return EDGE_WEIGHT[label] ?? 0.5;
}

export function propagate(objects: OntologyObject[], originId: string): ImpactReport {
  const outgoing = new Map<string, { to: string; weight: number }[]>();
  for (const object of objects) {
    const edges = object.relations
      .map((relation) => ({ to: relation.targetId, weight: weightOf(relation.label) }))
      .sort((left, right) => left.to.localeCompare(right.to));
    outgoing.set(object.objectId, edges);
  }
  const start = outgoing.get(originId) ?? [];
  if (start.length === 0) {
    return {
      originId,
      impacts: [],
      beats: [],
      isolated: true,
      note: "无可传播影响路径",
    };
  }

  const impacts = new Map<string, ImpactHit>();
  const beats: ImpactBeat[] = [];
  const visited = new Set<string>([originId]);
  const queue: { id: string; factor: number; hops: number }[] = [{ id: originId, factor: 1, hops: 0 }];
  while (queue.length > 0) {
    const current = queue.shift();
    if (!current) break;
    for (const edge of outgoing.get(current.id) ?? []) {
      if (edge.to === originId || visited.has(edge.to)) continue;
      visited.add(edge.to);
      const hit = {
        objectId: edge.to,
        factor: round3(current.factor * edge.weight),
        hops: current.hops + 1,
      };
      impacts.set(edge.to, hit);
      beats.push({ objectId: edge.to, hop: hit.hops });
      queue.push({ id: edge.to, factor: hit.factor, hops: hit.hops });
    }
  }

  const list = [...impacts.values()].sort(
    (left, right) => right.factor - left.factor || left.objectId.localeCompare(right.objectId),
  );
  return {
    originId,
    impacts: list,
    beats,
    isolated: false,
    note: list.length === 0 ? "无可传播影响路径" : `下游 ${list.length} 个节点，因子已冻结`,
  };
}

export function sameImpact(left: ImpactReport, right: ImpactReport) {
  return JSON.stringify(left) === JSON.stringify(right);
}

export function findGaps(objects: OntologyObject[]): Gap[] {
  const gaps: Gap[] = [];
  for (const object of objects) {
    const out = object.relations.length;
    const incoming = objects.reduce(
      (count, item) => count + item.relations.filter((relation) => relation.targetId === object.objectId).length,
      0,
    );
    if (out === 0 && incoming === 0) {
      gaps.push({
        id: `isolated-${object.objectId}`,
        objectId: object.objectId,
        message: `${object.title}是孤立节点，无可传播影响路径`,
        suggestion: null,
      });
      continue;
    }
    if (out === 0 && !SINKS.has(object.objectId) && object.face?.group !== "document") {
      const ship = objects.some((item) => item.objectId === "ship-flow");
      gaps.push({
        id: `open-${object.objectId}`,
        objectId: object.objectId,
        message: `${object.title}没有下游，履约闭环是断的`,
        suggestion: ship ? { from: object.objectId, to: "ship-flow", label: "通知" } : null,
      });
    }
  }
  gaps.sort((left, right) => left.id.localeCompare(right.id));
  return gaps;
}

function hasCycle(steps: WorkflowStep[]) {
  const byId = new Map(steps.map((step) => [step.id, step]));
  const state = new Map<string, "new" | "open" | "done">();
  const visit = (id: string): boolean => {
    const mark = state.get(id) ?? "new";
    if (mark === "open") return true;
    if (mark === "done") return false;
    state.set(id, "open");
    const step = byId.get(id);
    for (const need of step?.needs ?? []) {
      if (visit(need)) return true;
    }
    state.set(id, "done");
    return false;
  };
  return steps.some((step) => visit(step.id));
}

export function compileWorkflow(steps: WorkflowStep[]): { ok: true; order: string[] } | { ok: false; error: string } {
  const ids = new Set(steps.map((step) => step.id));
  for (const step of steps) {
    for (const need of step.needs) {
      if (!ids.has(need)) return { ok: false, error: `缺少依赖 ${need}` };
    }
  }
  if (hasCycle(steps)) return { ok: false, error: "工作流存在环" };
  const pending = [...steps].sort((left, right) => left.id.localeCompare(right.id));
  const order: string[] = [];
  const done = new Set<string>();
  while (pending.length > 0) {
    const index = pending.findIndex((step) => step.needs.every((need) => done.has(need)));
    if (index < 0) return { ok: false, error: "工作流存在环" };
    const [step] = pending.splice(index, 1);
    if (!step) break;
    done.add(step.id);
    order.push(step.id);
  }
  return { ok: true, order };
}

export function startRun(steps: WorkflowStep[]): WorkflowRun {
  return {
    steps: steps.map((step) => ({ id: step.id, title: step.title, status: "pending" })),
    interrupted: false,
  };
}

export function runUntil(run: WorkflowRun, steps: WorkflowStep[], stopAfterId: string | null): WorkflowRun {
  const compiled = compileWorkflow(steps);
  if (!compiled.ok) return run;
  const status = new Map(run.steps.map((step) => [step.id, step.status]));
  let interrupted = false;
  for (const id of compiled.order) {
    if (status.get(id) === "done") continue;
    const step = steps.find((item) => item.id === id);
    if (!step || !step.needs.every((need) => status.get(need) === "done")) break;
    status.set(id, "done");
    if (stopAfterId && id === stopAfterId) {
      interrupted = true;
      break;
    }
  }
  return {
    steps: run.steps.map((step) => ({ ...step, status: status.get(step.id) ?? "pending" })),
    interrupted,
  };
}

export function resumeRun(run: WorkflowRun, steps: WorkflowStep[]) {
  return runUntil(run, steps, null);
}

export function checkAnswers(
  answer: Record<string, number>,
  expectedKeys: readonly string[],
): { ok: true } | { ok: false; reason: string } {
  const keys = Object.keys(answer).sort();
  const wanted = [...expectedKeys].sort();
  if (keys.length !== wanted.length || keys.some((key, index) => key !== wanted[index])) {
    return { ok: false, reason: "选项键不匹配" };
  }
  for (const key of keys) {
    const value = answer[key];
    if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 1) {
      return { ok: false, reason: "概率必须是 0 到 1 的有限数" };
    }
  }
  return { ok: true };
}

function clampScore(value: number) {
  return Math.max(0, Math.min(100, Math.round(value)));
}

export function qualityGate(aggregate: number, scores: number[]): JudgeVerdict {
  if (!(aggregate >= 75) || scores.some((score) => score < 40)) return "failed";
  if (scores.some((score) => score < 60)) return "passed_with_warnings";
  return "passed";
}

export function judgeT1(object: OntologyObject, objects: OntologyObject[]): JudgeResult {
  const incoming = objects.reduce(
    (count, item) => count + item.relations.filter((relation) => relation.targetId === object.objectId).length,
    0,
  );
  const links = object.relations.length + incoming;
  const summary = object.properties.summary.trim();
  const completeness = clampScore(summary.length >= 24 ? 88 : summary.length >= 12 ? 76 : summary.length >= 4 ? 52 : 20);
  const linkage = clampScore(links >= 3 ? 90 : links === 2 ? 70 : links === 1 ? 58 : 20);
  const trace = clampScore(object.face?.source ? 86 : 25);
  const dimensions: JudgeDimension[] = [
    {
      id: "completeness",
      score: completeness,
      reason: summary.length === 0 ? "没有摘要" : "摘要可核对",
      evidence_refs: [`object:${object.objectId}`, "field:summary"],
    },
    {
      id: "linkage",
      score: linkage,
      reason: links === 0 ? "没有关系" : `关联 ${links} 条`,
      evidence_refs: [`object:${object.objectId}`, "field:relations"],
    },
    {
      id: "trace",
      score: trace,
      reason: object.face?.source ? `来源 ${object.face.source}` : "没有来源文件",
      evidence_refs: [`object:${object.objectId}`, object.face?.source ? `file:${object.face.source}` : "field:source"],
    },
  ];
  const aggregate = round3(dimensions.reduce((sum, item) => sum + item.score, 0) / dimensions.length);
  const verdict = qualityGate(
    aggregate,
    dimensions.map((item) => item.score),
  );
  return {
    kind: "T1",
    aggregate,
    verdict,
    dimensions,
    evidence_refs: dimensions.flatMap((item) => item.evidence_refs),
    note: "规则层评分。解释只转述因子，不改分数。",
  };
}

export function judgeT3(left: OntologyObject, right: OntologyObject, objects: OntologyObject[]): JudgeResult & {
  winnerId: string;
} {
  const leftJudge = judgeT1(left, objects);
  const rightJudge = judgeT1(right, objects);
  const winnerId = rightJudge.aggregate > leftJudge.aggregate ? right.objectId : left.objectId;
  return {
    kind: "T3",
    aggregate: Math.max(leftJudge.aggregate, rightJudge.aggregate),
    verdict: leftJudge.verdict === "failed" && rightJudge.verdict === "failed" ? "failed" : "passed",
    dimensions: [],
    evidence_refs: [`object:${left.objectId}`, `object:${right.objectId}`],
    note: `${winnerId === left.objectId ? left.title : right.title} 更高，${leftJudge.aggregate} 对 ${rightJudge.aggregate}`,
    winnerId,
  };
}

export function runWave4Acceptance(objects: OntologyObject[]): AcceptanceRow[] {
  const origin = objects.find((object) => object.objectId === "order-service") ?? objects[0];
  const first = origin ? propagate(objects, origin.objectId) : null;
  let stable = Boolean(first);
  if (origin && first) {
    for (let index = 0; index < 100; index += 1) {
      if (!sameImpact(first, propagate(objects, origin.objectId))) {
        stable = false;
        break;
      }
    }
  }
  const isolated = objects[0] ? propagate([{ ...objects[0], relations: [] }], objects[0].objectId) : null;
  const cycled = propagate(
    [
      {
        objectId: "a",
        objectType: "Module",
        title: "A",
        properties: { status: "done", summary: "环路节点足够长的说明文字。" },
        relations: [{ id: "ab", kind: "dependsOn", targetId: "b", label: "调用" }],
        sources: [],
        governance: { schemaVersion: "5.0.0", status: "committed", accessLevel: "public" },
        x: 0,
        y: 0,
      },
      {
        objectId: "b",
        objectType: "Module",
        title: "B",
        properties: { status: "done", summary: "环路节点足够长的说明文字。" },
        relations: [{ id: "ba", kind: "dependsOn", targetId: "a", label: "更新" }],
        sources: [],
        governance: { schemaVersion: "5.0.0", status: "committed", accessLevel: "public" },
        x: 0,
        y: 0,
      },
    ],
    "a",
  );

  const compiled = compileWorkflow(ORDER_WORKFLOW);
  const bad = compileWorkflow([
    { id: "a", title: "A", needs: ["b"] },
    { id: "b", title: "B", needs: ["a"] },
  ]);
  const started = startRun(ORDER_WORKFLOW);
  const paused = runUntil(started, ORDER_WORKFLOW, "s2");
  const continued = resumeRun(paused, ORDER_WORKFLOW);
  const before = JSON.stringify(objects);
  const gaps = findGaps(objects);
  const readonly = JSON.stringify(objects) === before;

  const border = qualityGate(75, [40, 80, 90]);
  const gatePass = border === "passed" || border === "passed_with_warnings";
  const gateFail = qualityGate(75, [39, 90, 90]) === "failed" && qualityGate(74.9, [80, 80, 80]) === "failed";
  const nan = checkAnswers({ yes: Number.NaN, no: 0 }, ["yes", "no"]);
  const over = checkAnswers({ yes: 1.2, no: 0 }, ["yes", "no"]);
  const missing = checkAnswers({ yes: 0.4 }, ["yes", "no"]);
  const ok = checkAnswers({ yes: 0.4, no: 0.6 }, ["yes", "no"]);
  const judged = origin ? judgeT1(origin, objects) : null;
  const evidence =
    judged !== null &&
    judged.evidence_refs.length > 0 &&
    judged.dimensions.every((item) => item.evidence_refs.length > 0) &&
    judged.note.includes("不改分数");

  return [
    {
      id: "w4-impact-stable",
      pass: stable && Boolean(first && first.impacts.length > 0),
      detail: stable ? "同一变更重复传播结果一致" : "影响集不稳定",
    },
    {
      id: "w4-impact-isolated",
      pass: Boolean(isolated?.isolated && isolated.note === "无可传播影响路径"),
      detail: isolated?.isolated ? "孤立节点没有影响路径" : "孤立节点仍产出影响",
    },
    {
      id: "w4-impact-cycle",
      pass: cycled.impacts.length === 1 && cycled.impacts[0]?.objectId === "b",
      detail: cycled.impacts.length === 1 ? "环路只记一次下游" : "环路没有拦住",
    },
    {
      id: "w4-workflow",
      pass:
        compiled.ok &&
        !bad.ok &&
        paused.steps.filter((step) => step.status === "done").length === 2 &&
        continued.steps.every((step) => step.status === "done") &&
        paused.steps[0]?.status === "done",
      detail: compiled.ok && !bad.ok ? "依赖顺序、中断和续跑有效" : "工作流拓扑不对",
    },
    {
      id: "w4-gap-readonly",
      pass: readonly && gaps.some((gap) => gap.objectId === "order-state"),
      detail: readonly ? "缺口只建议，不改图" : "找缺口时改写了对象",
    },
    {
      id: "w4-judge-gate",
      pass: gatePass && gateFail && !nan.ok && !over.ok && !missing.ok && ok.ok,
      detail: gatePass && gateFail ? "质量门和概率校验生效" : "裁判门禁不对",
    },
    {
      id: "w4-evidence",
      pass: evidence,
      detail: evidence ? "评分附带证据，解释不改因子" : "证据引用为空",
    },
  ];
}

/** Writes a close-gap assignment onto one object. A blank assignee changes nothing. */
export function applyCloseGap(
  object: OntologyObject,
  assignedTo: string,
  priority: string,
  dueDate: string,
): OntologyObject | null {
  if (assignedTo.trim() === "") return null;
  return {
    ...object,
    properties: { ...object.properties, assignedTo, priority, dueDate },
  };
}
