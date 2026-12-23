import { useState } from "react";
import {
  exportInterfaces,
  loadIndustry,
  phase3,
  queryExternalKnowledge,
  runWave5Acceptance,
  scheduleJobs,
  streamImage,
  transferMemory,
  CLI_COMMANDS,
  type IndustryId,
} from "@/lib/evosim/engine/wave5";
import { useEvosim } from "@/lib/evosim/store";
import { t } from "@/lib/evosim/i18n";
import type { AcceptanceRow } from "@/lib/evosim/types";

const INDUSTRIES: { id: IndustryId; label: string }[] = [
  { id: "ecommerce", label: "电商" },
  { id: "manufacturing", label: "制造" },
  { id: "iot", label: "物联网" },
  { id: "game", label: "游戏" },
  { id: "compliance", label: "合规" },
];

export function Wave5Panel() {
  const toggleWave5 = useEvosim((state) => state.toggleWave5);
  const locale = useEvosim((state) => state.locale);
  const [note, setNote] = useState("选一个行业模板。质量门和 pre-goal 不通过时不会生成代码。");
  const [rows, setRows] = useState<AcceptanceRow[]>([]);

  return (
    <section className="absolute inset-x-0 bottom-0 z-20 max-h-[46%] overflow-y-auto border-t border-border bg-surface px-4 py-3 shadow-[0_-8px_24px_rgba(28,36,52,0.06)]">
      <div className="mb-2 flex items-center justify-between gap-3">
        <h2 className="text-sm font-semibold">{t(locale, "evolve")}</h2>
        <button type="button" onClick={() => toggleWave5(false)} className="text-sm text-muted">
          {t(locale, "closePanel")}
        </button>
      </div>
      <p className="text-sm text-muted">{note}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {INDUSTRIES.map((industry) => (
          <button
            key={industry.id}
            type="button"
            className="h-9 rounded-lg border border-border px-3 text-sm"
            onClick={() => {
              const pack = loadIndustry(industry.id, "ws-order", []);
              setNote(`${industry.label}：${pack.skills.join("、")}。标签 ${pack.tags.map((tag) => tag.name).join("、")} 只读。`);
            }}
          >
            {locale === "zh" ? industry.label : { ecommerce: "Commerce", manufacturing: "Manufacturing", iot: "IoT", game: "Game", compliance: "Compliance" }[industry.id]}
          </button>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          className="h-9 rounded-lg bg-primary px-3 text-sm text-white"
          onClick={() => {
            const weak = phase3({ aggregate: 60, dimensions: [30, 80], pendingMerges: 1, confirmed: false });
            setNote(weak.ok ? "不应生成" : `已拦住：${weak.failures.join("、")}`);
          }}
        >
          {t(locale, "weakGen")}
        </button>
        <button
          type="button"
          className="h-9 rounded-lg border border-border px-3 text-sm"
          onClick={() => {
            const ready = phase3({ aggregate: 88, dimensions: [80, 86, 90], pendingMerges: 0, confirmed: true });
            setNote(ready.ok ? `已生成 ${ready.result}` : ready.failures.join("、"));
          }}
        >
          {t(locale, "genResult")}
        </button>
        <button
          type="button"
          className="h-9 rounded-lg border border-border px-3 text-sm"
          onClick={() => {
            const rag = queryExternalKnowledge({ reachable: true, embeddingQuota: 0, query: "库存预占" });
            setNote(rag.ok ? `外部检索走 ${rag.mode}，引用 ${rag.hits[0]?.citations[0] ?? ""}` : rag.error);
          }}
        >
          {t(locale, "external")}
        </button>
        <button
          type="button"
          className="h-9 rounded-lg border border-border px-3 text-sm"
          onClick={() => {
            const jobs = scheduleJobs([...CLI_COMMANDS]);
            setNote(`队列 ${jobs.callbacks.length} 个任务，最后完成于 ${jobs.callbacks.at(-1)?.at ?? 0}`);
          }}
        >
          {t(locale, "queue")}
        </button>
        <button
          type="button"
          className="h-9 rounded-lg border border-border px-3 text-sm"
          onClick={() => {
            const suggestions = transferMemory(
              [
                { score: 42, text: "先扣款再锁库存", access: "team" },
                { score: 91, text: "支付成功后再发货", access: "team" },
              ],
              "developer",
            );
            setNote(suggestions.join("；"));
          }}
        >
          {t(locale, "memory")}
        </button>
        <button
          type="button"
          className="h-9 rounded-lg border border-border px-3 text-sm"
          onClick={() => {
            const image = streamImage({ nodeId: "order-service", tag: "flat", reference: true });
            const blocked = exportInterfaces({ kind: "document", running: false, failAt: null });
            setNote(
              image.ok
                ? `${image.events.at(-1)}，附件仍是草稿。${blocked.scheduled ? "" : blocked.reason}`
                : image.reason,
            );
          }}
        >
          {t(locale, "image")}
        </button>
        <button
          type="button"
          className="h-9 rounded-lg border border-border px-3 text-sm"
          onClick={() => {
            const next = runWave5Acceptance();
            setRows(next);
            const passed = next.filter((row) => row.pass).length;
            setNote(`Wave 5 验收 ${passed}/${next.length}。`);
          }}
        >
          {t(locale, "runWave5")}
        </button>
      </div>
      {rows.length > 0 ? (
        <ul className="mt-3 flex flex-col gap-1 text-sm">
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
