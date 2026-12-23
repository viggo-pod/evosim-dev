import { useState } from "react";
import { BLOCKER_LABEL, QUIESCENT_BLOCKERS } from "@/lib/evosim/engine/wave3";
import { useEvosim } from "@/lib/evosim/store";
import { OP_AUTH_LABEL, OP_AUTHS, ROLE_LABEL, ROLES } from "@/lib/evosim/types";
import type { OpAuth, Role } from "@/lib/evosim/types";

const fieldClass =
  "h-11 min-w-0 rounded-lg border border-border bg-bg px-2 text-fg";

const buttonClass =
  "h-11 rounded-lg border border-border bg-bg px-3 text-left text-fg";

const PROBES = [".git/config", "AGENTS.md", "SKILL~1.MD", ".env.local", "notes/design.md"];

export function GuardRail() {
  const role = useEvosim((state) => state.role);
  const opAuth = useEvosim((state) => state.opAuth);
  const auditOk = useEvosim((state) => state.auditOk);
  const confirmed = useEvosim((state) => state.confirmed);
  const guardPath = useEvosim((state) => state.guardPath);
  const guardText = useEvosim((state) => state.guardText);
  const guardRevision = useEvosim((state) => state.guardRevision);
  const draftText = useEvosim((state) => state.draftText);
  const draftDirty = useEvosim((state) => state.draftDirty);
  const agentBase = useEvosim((state) => state.agentBase);
  const checkpointPointer = useEvosim((state) => state.checkpointPointer);
  const checkpoints = useEvosim((state) => state.checkpoints);
  const blockers = useEvosim((state) => state.blockers);
  const conflictName = useEvosim((state) => state.conflictName);
  const wave3 = useEvosim((state) => state.wave3);
  const notice = useEvosim((state) => state.notice);
  const setRole = useEvosim((state) => state.setRole);
  const setOpAuth = useEvosim((state) => state.setOpAuth);
  const setAuditOk = useEvosim((state) => state.setAuditOk);
  const setConfirmed = useEvosim((state) => state.setConfirmed);
  const setDraftText = useEvosim((state) => state.setDraftText);
  const commitDraft = useEvosim((state) => state.commitDraft);
  const rememberAgentBase = useEvosim((state) => state.rememberAgentBase);
  const agentRace = useEvosim((state) => state.agentRace);
  const probePath = useEvosim((state) => state.probePath);
  const toggleBlocker = useEvosim((state) => state.toggleBlocker);
  const snapshot = useEvosim((state) => state.snapshot);
  const rollback = useEvosim((state) => state.rollback);
  const probeMcp = useEvosim((state) => state.probeMcp);
  const runWave3 = useEvosim((state) => state.runWave3);
  const [steps, setSteps] = useState(1);
  const [bind, setBind] = useState("0.0.0.0");
  const [tls, setTls] = useState(false);

  return (
    <section aria-label="Wave 3 护栏" className="shrink-0 border-b border-border bg-surface px-3 py-2 font-sans">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-fg">Wave 3</span>
        <label className="flex items-center gap-2 text-muted">
          角色
          <select
            aria-label="角色"
            value={role}
            onChange={(event) => {
              const next = event.target.value as Role;
              if (ROLES.includes(next)) setRole(next);
            }}
            className={fieldClass}
          >
            {ROLES.map((item) => (
              <option key={item} value={item}>
                {ROLE_LABEL[item]}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2 text-muted">
          授权
          <select
            aria-label="操作授权"
            value={opAuth}
            onChange={(event) => {
              const next = event.target.value as OpAuth;
              if (OP_AUTHS.includes(next)) setOpAuth(next);
            }}
            className={fieldClass}
          >
            {OP_AUTHS.map((item) => (
              <option key={item} value={item}>
                {OP_AUTH_LABEL[item]}
              </option>
            ))}
          </select>
        </label>
        <label className="flex h-11 items-center gap-2 text-muted">
          <input
            type="checkbox"
            checked={auditOk}
            onChange={(event) => setAuditOk(event.target.checked)}
          />
          审计可落盘
        </label>
        <label className="flex h-11 items-center gap-2 text-muted">
          <input
            type="checkbox"
            checked={confirmed}
            onChange={(event) => setConfirmed(event.target.checked)}
          />
          已确认
        </label>
      </div>
      <details className="mt-2">
        <summary className="cursor-pointer text-muted">写入护栏、快照、MCP</summary>
        <div className="mt-2 flex max-h-64 flex-col gap-3 overflow-y-auto">
          <p className="font-mono text-muted">
            {guardPath} · 已落盘修订 {guardRevision}
            {draftDirty ? " · 草稿未提交" : ""}
            {` · A 持有修订 ${agentBase}`}
            {` · 快照 ${checkpointPointer + 1}/${checkpoints.length}`}
          </p>
          <textarea
            aria-label="草稿"
            value={draftText}
            onChange={(event) => setDraftText(event.target.value)}
            rows={3}
            className="w-full min-w-0 resize-y rounded-lg border border-border bg-bg px-3 py-2 font-mono text-fg"
          />
          <p className="text-muted">已落盘：{guardText}</p>
          {conflictName ? <p className="font-mono text-danger">冲突副本 {conflictName}</p> : null}
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={commitDraft} className={buttonClass}>
              提交草稿
            </button>
            <button type="button" onClick={rememberAgentBase} className={buttonClass}>
              A 记住修订
            </button>
            <button type="button" onClick={() => agentRace("b")} className={buttonClass}>
              B 抢先提交
            </button>
            <button type="button" onClick={() => agentRace("a")} className={buttonClass}>
              A 用旧修订回写
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {PROBES.map((path) => (
              <button key={path} type="button" onClick={() => probePath(path)} className={buttonClass}>
                探测 {path}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            {QUIESCENT_BLOCKERS.map((id) => (
              <label key={id} className="flex h-11 items-center gap-2 rounded-lg border border-border px-2 text-muted">
                <input
                  type="checkbox"
                  checked={blockers.includes(id)}
                  onChange={() => toggleBlocker(id)}
                />
                {BLOCKER_LABEL[id]}
              </label>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={snapshot} className={buttonClass}>
              尝试快照
            </button>
            <label className="flex items-center gap-2 text-muted">
              回退步数
              <input
                aria-label="回退步数"
                type="number"
                min={1}
                value={steps}
                onChange={(event) => setSteps(Number(event.target.value))}
                className={`${fieldClass} w-20`}
              />
            </label>
            <button type="button" onClick={() => rollback(steps)} className={buttonClass}>
              回退
            </button>
            <label className="flex items-center gap-2 text-muted">
              MCP
              <input
                aria-label="MCP 绑定"
                value={bind}
                onChange={(event) => setBind(event.target.value)}
                className={`${fieldClass} w-36`}
              />
            </label>
            <label className="flex h-11 items-center gap-2 text-muted">
              <input type="checkbox" checked={tls} onChange={(event) => setTls(event.target.checked)} />
              TLS
            </label>
            <button type="button" onClick={() => probeMcp(bind, tls)} className={buttonClass}>
              探测绑定
            </button>
            <button type="button" onClick={runWave3} className="h-11 rounded-lg bg-primary px-3 text-primary-fg">
              跑 Wave 3
            </button>
          </div>
          {notice ? <p className="text-fg">{notice}</p> : null}
          {wave3.length > 0 ? (
            <ul className="flex flex-col gap-1">
              {wave3.map((row) => (
                <li key={row.id} className={row.pass ? "text-primary" : "text-danger"}>
                  <span className="font-mono">{row.id}</span> {row.detail}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </details>
    </section>
  );
}
