import { useState } from "react";
import {
  findGaps,
  judgeT1,
  ORDER_WORKFLOW,
  propagate,
  resumeRun,
  runUntil,
  runWave4Acceptance,
  startRun,
  type WorkflowRun,
} from "@/lib/evosim/engine/wave4";
import { useEvosim } from "@/lib/evosim/store";
import type { AcceptanceRow } from "@/lib/evosim/types";

const VERDICT = {
  passed: "通过",
  passed_with_warnings: "带警告通过",
  failed: "未通过",
} as const;

export function Wave4Panel() {
  const objects = useEvosim((state) => state.objects);
  const selectedId = useEvosim((state) => state.selectedId);
  const setImpactIds = useEvosim((state) => state.setImpactIds);
  const tryAddRelation = useEvosim((state) => state.tryAddRelation);
  const toggleWave4 = useEvosim((state) => state.toggleWave4);
  const select = useEvosim((state) => state.select);
  const [note, setNote] = useState("选中节点后推演下游。规则层打分，不改因子。");
  const [run, setRun] = useState<WorkflowRun>(() => startRun(ORDER_WORKFLOW));
  const [rows, setRows] = useState<AcceptanceRow[]>([]);
  const origin = objects.find((object) => object.objectId === selectedId) ?? null;
  const report = origin ? propagate(objects, origin.objectId) : null;
  const gaps = findGaps(objects);
  const judge = origin ? judgeT1(origin, objects) : null;

  const titleOf = (id: string) => objects.find((object) => object.objectId === id)?.title ?? id;

  return (
    <section className="absolute inset-x-0 bottom-0 z-20 max-h-[46%] overflow-y-auto border-t border-border bg-white px-4 py-3 shadow-[0_-8px_24px_rgba(28,36,52,0.06)]">
      <div className="mb-2 flex items-center justify-between gap-3">
        <h2 className="text-sm font-semibold">推演</h2>
        <button type="button" onClick={() => toggleWave4(false)} className="text-sm text-muted">
          关闭
        </button>
      </div>
      <p className="text-sm text-muted">{note}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          className="h-9 rounded-lg bg-primary px-3 text-sm text-white"
          onClick={() => {
            if (!origin || !report) {
              setNote("先选一个节点。");
              return;
            }
            setImpactIds(report.impacts.map((hit) => hit.objectId));
            setNote(report.isolated ? `${origin.title}：无可传播影响路径` : report.note);
          }}
        >
          推演当前节点
        </button>
        <button type="button" className="h-9 rounded-lg border border-border px-3 text-sm" onClick={() => setImpactIds([])}>
          清除高亮
        </button>
      </div>
      {report && !report.isolated ? (
        <ul className="mt-2 flex flex-col gap-1 text-sm">
          {report.impacts.map((hit) => (
            <li key={hit.objectId}>
              <button type="button" className="text-left" onClick={() => select(hit.objectId)}>
                {titleOf(hit.objectId)} · 因子 {hit.factor} · {hit.hops} 跳
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      <h3 className="mt-4 text-xs font-medium text-muted">缺口</h3>
      {gaps.length === 0 ? <p className="text-sm text-muted">没有开放缺口。</p> : null}
      <ul className="mt-1 flex flex-col gap-2">
        {gaps.map((gap) => (
          <li key={gap.id} className="flex flex-wrap items-center gap-2 text-sm">
            <span>{gap.message}</span>
            {gap.suggestion ? (
              <button
                type="button"
                className="h-8 rounded-lg border border-border px-2"
                onClick={() => {
                  tryAddRelation(gap.suggestion!.from, "dependsOn", gap.suggestion!.to, gap.suggestion!.label);
                  setNote("已采纳建议。推演不会自动改图。");
                }}
              >
                采纳「{gap.suggestion.label}」
              </button>
            ) : null}
          </li>
        ))}
      </ul>

      <h3 className="mt-4 text-xs font-medium text-muted">履约工作流</h3>
      <ol className="mt-1 flex flex-wrap gap-2 text-sm">
        {run.steps.map((step) => (
          <li key={step.id} className={step.status === "done" ? "text-primary" : "text-muted"}>
            {step.title}
            {step.status === "done" ? " 完成" : " 待运行"}
          </li>
        ))}
      </ol>
      <div className="mt-2 flex flex-wrap gap-2">
        <button
          type="button"
          className="h-9 rounded-lg border border-border px-3 text-sm"
          onClick={() => {
            const next = runUntil(startRun(ORDER_WORKFLOW), ORDER_WORKFLOW, "s2");
            setRun(next);
            setNote("已跑到创建订单并中断，后面的步骤还没做。");
          }}
        >
          跑到创建订单
        </button>
        <button
          type="button"
          className="h-9 rounded-lg border border-border px-3 text-sm"
          onClick={() => {
            const next = resumeRun(run, ORDER_WORKFLOW);
            setRun(next);
            setNote("已从断点续跑，完成过的步骤不会重做。");
          }}
        >
          续跑
        </button>
      </div>

      {judge ? (
        <p className="mt-4 text-sm">
          {origin?.title} 裁判 {judge.aggregate} · {VERDICT[judge.verdict]}。{judge.note}
        </p>
      ) : null}
      <button
        type="button"
        className="mt-2 h-9 rounded-lg border border-border px-3 text-sm"
        onClick={() => {
          const next = runWave4Acceptance(objects);
          setRows(next);
          const passed = next.filter((row) => row.pass).length;
          setNote(`Wave 4 验收 ${passed}/${next.length}。`);
        }}
      >
        跑 Wave 4
      </button>
      {rows.length > 0 ? (
        <ul className="mt-2 flex flex-col gap-1 text-sm">
          {rows.map((row) => (
            <li key={row.id} className={row.pass ? "text-primary" : "text-danger"}>
              {row.id} {row.detail}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
