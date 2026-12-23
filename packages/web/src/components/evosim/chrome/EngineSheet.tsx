import { useMemo, useState } from "react";
import { suggest } from "@/lib/evosim/engine/actions";
import { listPerspectives } from "@/lib/evosim/engine/assets";
import { passphraseOk } from "@/lib/evosim/engine/byok";
import { searchHybrid, type Doc } from "@/lib/evosim/engine/hybrid";
import { ShortcutStack } from "@/lib/evosim/engine/shortcuts";
import { viewTrace, type Turn } from "@/lib/evosim/engine/trace";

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
    </section>
  );
}
