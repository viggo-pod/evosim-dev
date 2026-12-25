import { useMemo, useState } from "react";
import { invoke, suggest } from "@/lib/evosim/engine/actions";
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
import { useEvosim, useVisibleObjects } from "@/lib/evosim/store";
import { nodeCopy, relLabel, t } from "@/lib/evosim/i18n";
import type { AcceptanceRow } from "@/lib/evosim/types";

const VERDICT = {
  passed: "通过",
  passed_with_warnings: "带警告通过",
  failed: "未通过",
} as const;

export function Wave4Panel() {
  const objects = useVisibleObjects();
  const selectedId = useEvosim((state) => state.selectedId);
  const setImpactIds = useEvosim((state) => state.setImpactIds);
  const tryAddRelation = useEvosim((state) => state.tryAddRelation);
  const writeCloseGap = useEvosim((state) => state.writeCloseGap);
  const toggleWave4 = useEvosim((state) => state.toggleWave4);
  const select = useEvosim((state) => state.select);
  const locale = useEvosim((state) => state.locale);
  const [note, setNote] = useState("");
  const [run, setRun] = useState<WorkflowRun>(() => startRun(ORDER_WORKFLOW));
  const [rows, setRows] = useState<AcceptanceRow[]>([]);
  const [ignored, setIgnored] = useState<string[]>([]);
  const [handled, setHandled] = useState<string[]>([]);
  const [beat, setBeat] = useState(0);
  const origin = objects.find((object) => object.objectId === selectedId) ?? null;
  const report = origin ? propagate(objects, origin.objectId) : null;
  const gaps = findGaps(objects);
  const judge = origin ? judgeT1(origin, objects) : null;
  const suggestions = useMemo(
    () =>
      suggest(
        {
          nodes: objects.map((object) => ({
            id: object.objectId,
            title: object.title,
            score: object.properties.completion,
          })),
          edges: objects.flatMap((object) =>
            object.relations.map((relation) => ({ from: object.objectId, to: relation.targetId })),
          ),
        },
        ignored,
      ),
    [ignored, objects],
  );

  const titleOf = (id: string) => {
    const found = objects.find((object) => object.objectId === id);
    if (!found) return id;
    return nodeCopy(locale, id, { title: found.title, summary: found.properties.summary, group: found.face?.group }).title;
  };

  return (
    <section className="absolute inset-x-0 bottom-0 z-20 max-h-[46%] overflow-y-auto border-t border-border bg-surface px-4 py-3 shadow-[0_-8px_24px_rgba(28,36,52,0.06)]">
      <div className="mb-2 flex items-center justify-between gap-3">
        <h2 className="text-sm font-semibold">{t(locale, "simulate")}</h2>
        <button type="button" onClick={() => toggleWave4(false)} className="text-sm text-muted">
          {t(locale, "closePanel")}
        </button>
      </div>
      <p className="text-sm text-muted">{note}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          className="h-9 rounded-lg bg-primary px-3 text-sm text-white"
          onClick={() => {
            if (!origin || !report) {
              setNote(t(locale, "noNode"));
              return;
            }
            setImpactIds(report.impacts.map((hit) => hit.objectId));
            setBeat(0);
            setNote(report.isolated ? `${origin.title}：${t(locale, "noPath")}` : report.note);
          }}
        >
          {t(locale, "propagate")}
        </button>
        <button type="button" className="h-9 rounded-lg border border-border px-3 text-sm" onClick={() => setImpactIds([])}>
          {t(locale, "clearMarks")}
        </button>
        <button
          type="button"
          className="h-9 rounded-lg border border-border px-3 text-sm"
          onClick={() => {
            const beats = report?.beats ?? [];
            if (!report || report.isolated || beats.length === 0) {
              setNote(locale === "en" ? "No beat to play." : "没有可回放的节拍。");
              return;
            }
            const next = beat % beats.length;
            const item = beats[next];
            if (!item) return;
            setImpactIds([item.objectId]);
            select(item.objectId);
            setBeat(next + 1);
            setNote(locale === "en" ? `Beat ${item.hop}` : `第 ${item.hop} 拍`);
          }}
        >
          {locale === "en" ? "Next beat" : "下一拍"}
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

      <h3 className="mt-4 text-xs font-medium text-muted">{t(locale, "suggestions")}</h3>
      {suggestions.length === 0 ? <p className="text-sm text-muted">{t(locale, "noGaps")}</p> : null}
      <ul className="mt-1 flex flex-col gap-2">
        {suggestions.map((item) => (
          <li key={item.id} className="flex flex-wrap items-center gap-2 text-sm">
            <button type="button" className="text-left" onClick={() => select(item.nodeId)}>
              {item.reason}
            </button>
            <button
              type="button"
              className="h-8 rounded-lg border border-border px-2"
              onClick={() => {
                const result = invoke(
                  "create-module",
                  {
                    title: item.reason,
                    assignedTo: "workbench",
                    priority: "normal",
                    dueDate: "2026-12-31",
                  },
                  { actions: [], runs: [] },
                );
                if (!result.ok) {
                  setNote(result.error);
                  return;
                }
                const wrote = writeCloseGap(item.nodeId, "workbench", "normal", "2026-12-31");
                setHandled((current) => [...current, result.action.id]);
                setNote(
                  wrote
                    ? locale === "en"
                      ? "Wrote the assignment onto the object."
                      : "已把负责人写回本体。"
                    : locale === "en"
                      ? "Recorded an action. The object was not found."
                      : "已记成动作，没有找到本体对象。",
                );
              }}
            >
              {t(locale, "handle")}
            </button>
            <button
              type="button"
              className="h-8 rounded-lg border border-border px-2"
              onClick={() => setIgnored((current) => [...current, item.id])}
            >
              {t(locale, "ignore")}
            </button>
          </li>
        ))}
      </ul>
      {handled.length > 0 ? (
        <p className="mt-1 text-xs text-muted">
          {handled.length} {locale === "en" ? "actions" : "个动作"}
        </p>
      ) : null}

      <h3 className="mt-4 text-xs font-medium text-muted">{t(locale, "gaps")}</h3>
      {gaps.length === 0 ? <p className="text-sm text-muted">{t(locale, "noGaps")}</p> : null}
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
                {t(locale, "adopt")}「{relLabel(locale, gap.suggestion.label)}」
              </button>
            ) : null}
          </li>
        ))}
      </ul>

      <h3 className="mt-4 text-xs font-medium text-muted">{t(locale, "workflow")}</h3>
      <ol className="mt-1 flex flex-wrap gap-2 text-sm">
        {run.steps.map((step) => (
          <li key={step.id} className={step.status === "done" ? "text-primary" : "text-muted"}>
            {step.title}
            {step.status === "done" ? ` ${t(locale, "done")}` : ` ${t(locale, "pending")}`}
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
          {t(locale, "runPartial")}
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
          {t(locale, "resume")}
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
        {t(locale, "runWave4")}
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
