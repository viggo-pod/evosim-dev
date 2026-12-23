export type Step = { id: string; needs: string[] };

export type SubmitResult =
  | { ok: true; runId: string; reused: boolean }
  | { ok: false; error: "摘要不一致" | "工作流存在环" };

export type ResumeResult =
  | { ok: true; ran: string[] }
  | { ok: false; error: "没有这个运行" };

export type Runs = {
  submit(input: { key: string; digest: string; steps: Step[] }): SubmitResult;
  interrupt(runId: string, afterId: string): void;
  resume(runId: string): ResumeResult;
  count(key: string): number;
};

type Status = "pending" | "success" | "failed";

type RunRecord = {
  runId: string;
  key: string;
  digest: string;
  order: string[];
  status: Map<string, Status>;
};

function hasCycle(steps: readonly Step[]): boolean {
  const needsOf = new Map<string, readonly string[]>();
  for (const step of steps) needsOf.set(step.id, step.needs);
  const color = new Map<string, 0 | 1 | 2>();
  for (const id of needsOf.keys()) color.set(id, 0);

  const visit = (id: string): boolean => {
    const mark = color.get(id);
    if (mark === undefined) return false;
    if (mark === 1) return true;
    if (mark === 2) return false;
    color.set(id, 1);
    for (const need of needsOf.get(id) ?? []) {
      if (visit(need)) return true;
    }
    color.set(id, 2);
    return false;
  };

  for (const id of needsOf.keys()) {
    if (visit(id)) return true;
  }
  return false;
}

function topoOrder(steps: readonly Step[]): string[] | null {
  const pending = steps.map((step) => ({ id: step.id, needs: step.needs }));
  const done = new Set<string>();
  const order: string[] = [];
  while (pending.length > 0) {
    let pick = -1;
    for (let index = 0; index < pending.length; index += 1) {
      const step = pending[index];
      if (!step) continue;
      if (!step.needs.every((need) => done.has(need))) continue;
      const chosen = pending[pick];
      if (pick < 0 || (chosen !== undefined && step.id < chosen.id)) pick = index;
    }
    if (pick < 0) return null;
    const step = pending.splice(pick, 1)[0];
    if (!step) return null;
    done.add(step.id);
    order.push(step.id);
  }
  return order;
}

export function createRuns(): Runs {
  const byKey = new Map<string, RunRecord>();
  const byId = new Map<string, RunRecord>();

  return {
    submit(input): SubmitResult {
      const existing = byKey.get(input.key);
      if (existing) {
        if (existing.digest === input.digest) {
          return { ok: true, runId: existing.runId, reused: true };
        }
        return { ok: false, error: "摘要不一致" };
      }

      const steps = input.steps.map((step) => ({ id: step.id, needs: [...step.needs] }));
      if (hasCycle(steps)) return { ok: false, error: "工作流存在环" };
      const order = topoOrder(steps);
      if (!order) return { ok: false, error: "工作流存在环" };

      const status = new Map<string, Status>();
      for (const id of order) status.set(id, "pending");
      const record: RunRecord = {
        runId: `run:${input.key}`,
        key: input.key,
        digest: input.digest,
        order,
        status,
      };
      byKey.set(input.key, record);
      byId.set(record.runId, record);
      return { ok: true, runId: record.runId, reused: false };
    },

    interrupt(runId, afterId): void {
      const run = byId.get(runId);
      if (!run) return;
      const index = run.order.indexOf(afterId);
      if (index < 0) return;
      for (let cursor = 0; cursor <= index; cursor += 1) {
        const id = run.order[cursor];
        if (id !== undefined) run.status.set(id, "success");
      }
      const next = run.order[index + 1];
      if (next !== undefined) run.status.set(next, "failed");
    },

    resume(runId): ResumeResult {
      const run = byId.get(runId);
      if (!run) return { ok: false, error: "没有这个运行" };
      const ran: string[] = [];
      for (const id of run.order) {
        if (run.status.get(id) === "success") continue;
        run.status.set(id, "success");
        ran.push(id);
      }
      return { ok: true, ran };
    },

    count(key): number {
      return byKey.has(key) ? 1 : 0;
    },
  };
}
