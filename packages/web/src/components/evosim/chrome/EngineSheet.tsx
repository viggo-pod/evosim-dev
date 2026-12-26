import { useMemo, useState } from "react";
import { suggest } from "@/lib/evosim/engine/actions";
import { listPerspectives } from "@/lib/evosim/engine/assets";
import { passphraseOk } from "@/lib/evosim/engine/byok";
import { recommend, runCli } from "@/lib/evosim/engine/cliRoute";
import { pickEngine } from "@/lib/evosim/engine/graphEngine";
import { createSession } from "@/lib/evosim/engine/locks";
import { commitChanges } from "@/lib/evosim/engine/commitPipeline";
import { createDraft } from "@/lib/evosim/engine/draft";
import { runReasoning } from "@/lib/evosim/engine/reasoning";
import { createRuns } from "@/lib/evosim/engine/workflowRun";
import { vacuumSnapshot } from "@/lib/evosim/engine/searchAlign";
import { preflightUndo } from "@/lib/evosim/engine/undoPreflight";
import { searchHybrid, type Doc } from "@/lib/evosim/engine/hybrid";
import { ShortcutStack } from "@/lib/evosim/engine/shortcuts";
import { viewTrace, type Turn } from "@/lib/evosim/engine/trace";
import { useEvosim, useVisibleObjects } from "@/lib/evosim/store";

const DOCS: Doc[] = [
  {
    id: "sys-battle",
    title: "战斗系统",
    text: "战斗",
    type: "System",
    tags: ["战斗"],
    status: "done",
    domain: "game",
    access: "internal",
    path: "gdd/battle.md",
    revision: 2,
  },
  {
    id: "pay",
    title: "结算规范",
    text: "结算",
    type: "Document",
    tags: ["结算"],
    status: "done",
    domain: "order",
    access: "internal",
    path: "gdd/pay.md",
    revision: 5,
  },
];

const TURNS: Turn[] = [
  { id: "t1", at: "10:00", thinking: "先读结算规范", tool: "read", nodeId: "pay", tokens: 12, latencyMs: 40 },
  { id: "t2", at: "10:01", thinking: "再打分", tool: "judge", nodeId: "pay", tokens: 8, latencyMs: 20 },
];

export function EngineSheet() {
  const [query, setQuery] = useState("支付");
  const [mode, setMode] = useState<"trajectory" | "causal">("trajectory");
  const [password, setPassword] = useState("");
  const [lockNote, setLockNote] = useState("未锁定");
  const [failures, setFailures] = useState(0);
  const objects = useVisibleObjects();
  const found = useMemo(() => searchHybrid(DOCS, query), [query]);
  const suggestions = useMemo(
    () =>
      suggest(
        {
          nodes: [
            { id: "lonely", title: "孤立节点" },
            { id: "weak", title: "低分节点", score: 10 },
          ],
          edges: [],
        },
        [],
      ),
    [],
  );
  const rows = viewTrace(TURNS, "trajectory").rows.length;
  const edges = viewTrace(TURNS, "causal").edges.length;
  const keys = new ShortcutStack().handle("Delete", false);
  const hit = found.hits[0];

  return (
    <section aria-label="引擎" className="rounded-xl border border-border bg-surface p-3 text-fg">
      <h2 className="text-sm font-semibold">引擎</h2>
      <p className="mt-2 text-sm text-muted">视图 {listPerspectives().join(" / ")}</p>
      <label className="mt-2 flex items-center gap-2 text-sm text-muted">
        检索
        <input
          value={query}
          aria-label="混合检索"
          onChange={(event) => setQuery(event.target.value)}
          className="h-9 min-w-0 flex-1 rounded-xl border border-border bg-surface px-2.5 text-sm text-fg"
        />
      </label>
      <p className="mt-1 text-sm text-muted">
        {found.status === "degraded" ? "语义已降级" : "混合检索"}
        {hit ? ` · ${hit.title} · ${hit.citation.locator}` : " · 没有命中"}
      </p>
      <p className="mt-2 text-sm text-muted">建议 {suggestions[0]?.reason ?? "无"}</p>
      <div className="mt-2 flex gap-2">
        <button
          type="button"
          onClick={() => setMode("trajectory")}
          className={`h-9 rounded-xl px-3 text-sm ${mode === "trajectory" ? "bg-selected text-primary" : "border border-border"}`}
        >
          轨迹 {mode === "trajectory" ? rows : ""}
        </button>
        <button
          type="button"
          onClick={() => setMode("causal")}
          className={`h-9 rounded-xl px-3 text-sm ${mode === "causal" ? "bg-selected text-primary" : "border border-border"}`}
        >
          因果 {mode === "causal" ? edges : ""}
        </button>
      </div>
      <p className="mt-2 text-sm text-muted">画布 Delete → {keys.command}</p>
      <label className="mt-2 flex items-center gap-2 text-sm text-muted">
        口令
        <input
          type="password"
          value={password}
          aria-label="口令"
          onChange={(event) => setPassword(event.target.value)}
          className="h-9 min-w-0 flex-1 rounded-xl border border-border bg-surface px-2.5 text-sm text-fg"
        />
        <span>{password.length === 0 ? "" : passphraseOk(password) ? "可用" : "太弱"}</span>
      </label>
      <p className="mt-2 text-sm text-muted">
        图引擎 {pickEngine(objects.length) === "reactflow" ? "ReactFlow" : "Cytoscape"} · 满 1000 节点切换
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        <button
          type="button"
          className="h-9 rounded-xl border border-border px-3 text-sm"
          onClick={() => {
            const session = createSession();
            session.lock("a", ["order-service"]);
            const second = session.lock("b", ["order-service"]);
            setLockNote(second.ok ? "锁定失败" : second.error);
          }}
        >
          抢锁
        </button>
        <button
          type="button"
          className="h-9 rounded-xl border border-border px-3 text-sm"
          onClick={() => setFailures((count) => count + 1)}
        >
          模拟 CLI 失败
        </button>
      </div>
      <p className="mt-1 text-sm text-muted">
        {lockNote} · 推荐 {recommend("code").cli} · 模拟失败 {failures} 次 · {runCli({ scene: "code", failures }).ok ? "多代理" : "已降级为单代理"}
      </p>
      <p className="mt-1 text-sm text-muted">
        {(() => {
          const result = runReasoning({
            question: "谁负责支付",
            domain: "order",
            sources: [
              { id: "pay", domain: "order", text: "支付网关", citation: "design/pay.md" },
              { id: "other", domain: "game", text: "战斗", citation: "gdd/battle.md" },
              { id: "bare", domain: "order", text: "猜测", citation: "" },
            ],
          });
          if (!result.ok) return result.error;
          return `${result.conclusions[0]?.citation ?? ""} · 扣配额`;
        })()}
      </p>
      <p className="mt-2 text-sm text-muted">
        {(() => {
          const session = createDraft({
            nodes: [{ id: "order-service", title: "订单服务", parentId: null, revision: 1 }],
            edges: [],
          });
          const conflict = session.commit({ "order-service": 0 });
          const committed = commitChanges({
            before: [{ id: "pay", props: { status: "待支付", owner: "订单" } }],
            after: [{ id: "pay", props: { owner: "订单", status: "已支付" } }],
            actor: "editor",
            at: "12:00",
          });
          const runs = createRuns();
          const steps = [
            { id: "read", needs: [] },
            { id: "judge", needs: ["read"] },
          ];
          runs.submit({ key: "pay", digest: "abc", steps });
          const again = runs.submit({ key: "pay", digest: "abc", steps });
          const draftText = conflict.ok ? "已提交" : conflict.error;
          const field = committed.provenance[0]?.delta ?? "无变更";
          const replay = again.ok && again.reused ? "重放同一运行" : "重放失败";
          return `${draftText} · ${field} · ${replay}`;
        })()}
      </p>
      <p className="mt-1 text-sm text-muted">
        {(() => {
          const blocked = vacuumSnapshot({
            blockers: [],
            docs: [{ id: "pay", title: "支付", body: "支付网关" }],
            integrityOk: true,
          });
          const drift = preflightUndo({ expectedHash: "abc", actualHash: "zzz", pathOccupied: false });
          const align = blocked.ok ? "索引已对齐" : blocked.error;
          const undo = drift.ok ? "可回退" : drift.flag;
          return `${align} · ${undo}`;
        })()}
      </p>
    </section>
  );
}
