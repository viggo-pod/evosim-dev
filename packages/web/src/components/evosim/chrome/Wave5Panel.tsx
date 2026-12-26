import { useEffect, useRef, useState } from "react";
import {
  exportInterfaces,
  loadIndustry,
  phase3,
  queryExternalKnowledge,
  runWave5Acceptance,
  scheduleJob,
  streamImage,
  transferMemory,
  CLI_COMMANDS,
  type ExternalHit,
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
            setNote(ready.ok ? `质量门通过，预期输出 ${ready.result}（未写入）` : ready.failures.join("、"));
          }}
        >
          {t(locale, "genResult")}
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
            setNote(
              image.ok
                ? `${image.events.at(-1)}，仅生成脚本，未生成图片。`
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
            setNote(`Wave 5 本地检查 ${passed}/${next.length}。外部检索和任务调度需单独联调。`);
          }}
        >
          {t(locale, "runWave5")}
        </button>
      </div>
      <ExternalTools />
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

function ExternalTools() {
  const locale = useEvosim(state => state.locale);
  const associateExternal = useEvosim(state => state.associateExternal);
  const [query, setQuery] = useState("");
  const [command, setCommand] = useState<typeof CLI_COMMANDS[number]>("parse");
  const [hits, setHits] = useState<ExternalHit[]>([]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);

  async function submit(kind: "external" | "schedule" | "interfaces") {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setHits([]);
    setBusy(true);
    setMessage("正在等待 spec2agent…");
    try {
      if (kind === "external") {
        const result = await queryExternalKnowledge(query.trim(), controller.signal);
        setHits(result.hits);
        setMessage(`${result.mode.toUpperCase()} · ${result.hits.length} 条结果`);
      } else if (kind === "interfaces") {
        setMessage(await exportInterfaces(controller.signal));
      } else {
        await scheduleJob(command, controller.signal);
        setMessage(`${command} · 已完成`);
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        setMessage(error instanceof Error && error.message.startsWith("spec2agent")
          ? error.message : "spec2agent 连接失败，请检查本地服务");
      }
    } finally {
      active.current = null;
      setBusy(false);
    }
  }

  return (
    <section className="mt-3 border-t border-border pt-3 text-sm" aria-label="spec2agent">
      <div className="flex flex-wrap items-center gap-2">
        <strong>spec2agent</strong>
        <form className="flex gap-2" onSubmit={event => { event.preventDefault(); if (query.trim()) void submit("external"); }}>
          <input className="h-9 rounded-lg border border-border px-2" aria-label="spec2agent 查询"
            placeholder="输入知识库问题" value={query} disabled={busy} onChange={event => setQuery(event.target.value)} />
          <button className="rounded-lg bg-primary px-3 text-white disabled:opacity-50" disabled={busy || !query.trim()}>
            {t(locale, "external")}
          </button>
        </form>
        <select className="h-9 rounded-lg border border-border px-2" aria-label="spec2agent 任务" disabled={busy}
          value={command} onChange={event => setCommand(event.target.value as typeof command)}>
          {CLI_COMMANDS.map(task => <option key={task}>{task}</option>)}
        </select>
        <button type="button" className="h-9 rounded-lg border border-border px-3" disabled={busy}
          onClick={() => void submit("schedule")}>{t(locale, "queue")}</button>
        <button type="button" className="h-9 rounded-lg border border-border px-3" disabled={busy}
          onClick={() => void submit("interfaces")}>{locale === "zh" ? "导出接口资产" : "Export interfaces"}</button>
      </div>
      <p role="status" className="mt-2">{message}</p>
      {hits.map((hit, i) => (
        <article key={i} className="mt-2 break-words">
          <button type="button" className="rounded-lg border border-border px-2 py-1 text-primary"
            onClick={() => associateExternal(hit.text)}>
            {locale === "zh" ? "关联图谱" : "Link to graph"}
          </button>
          <p>{hit.text}</p>
          {hit.citations.map((source, j) => <p key={j} className="text-xs text-muted">{source}</p>)}
        </article>
      ))}
    </section>
  );
}
