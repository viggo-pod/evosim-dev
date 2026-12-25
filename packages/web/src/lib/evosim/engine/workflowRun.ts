export type Step = { id: string; needs: string[] };

export type SubmitResult =
  | { ok: true; runId: string; reused: boolean }
  | { ok: false; error: "摘要不一致" | "工作流存在环" | "缺少依赖" | "工作流步骤标识为空或重复" };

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
      const ids = new Set(input.steps.map(step => step.id));
      if (!ids.size || ids.size !== input.steps.length || input.steps.some(step => !step.id.trim())) {
        return { ok: false, error: "工作流步骤标识为空或重复" };
      }
      if (input.steps.some(step => step.needs.some(id => !ids.has(id)))) {
        return { ok: false, error: "缺少依赖" };
      }
      const order = topoOrder(input.steps);
      if (!order) return { ok: false, error: "工作流存在环" };
      const existing = byKey.get(input.key);
      if (existing) {
        if (existing.digest === input.digest && existing.order.length === order.length &&
            order.every((id, index) => existing.order[index] === id)) {
          return { ok: true, runId: existing.runId, reused: true };
        }
        return { ok: false, error: "摘要不一致" };
      }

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
      if (next !== undefined && run.status.get(next) !== "success") run.status.set(next, "failed");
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
