import { useState } from "react";
import { useEvosim } from "@/lib/evosim/store";
import { OP_AUTH_LABEL, OP_AUTHS, ROLE_LABEL, ROLES } from "@/lib/evosim/types";
import type { OpAuth, Role } from "@/lib/evosim/types";

const fieldClass =
  "h-9 min-w-0 rounded-xl border border-border bg-surface px-2.5 text-sm text-fg";

const buttonClass =
  "h-9 rounded-xl border border-border bg-surface px-3 text-sm text-fg";

export function AccessSheet() {
  const role = useEvosim((state) => state.role);
  const setRole = useEvosim((state) => state.setRole);
  const opAuth = useEvosim((state) => state.opAuth);
  const setOpAuth = useEvosim((state) => state.setOpAuth);
  const auditOk = useEvosim((state) => state.auditOk);
  const setAuditOk = useEvosim((state) => state.setAuditOk);
  const notice = useEvosim((state) => state.notice);
  const wave3 = useEvosim((state) => state.wave3);
  const probePath = useEvosim((state) => state.probePath);
  const snapshot = useEvosim((state) => state.snapshot);
  const rollback = useEvosim((state) => state.rollback);
  const runWave3 = useEvosim((state) => state.runWave3);
  const [path, setPath] = useState("notes/design.md");

  return (
    <section aria-label="权限" className="rounded-xl border border-border bg-surface p-3 text-fg">
      <h2 className="text-sm font-semibold">权限</h2>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-2 text-sm text-muted">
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
        <label className="flex items-center gap-2 text-sm text-muted">
          操作授权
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
        <label className="flex h-9 items-center gap-2 text-sm text-muted">
          <input
            type="checkbox"
            checked={auditOk}
            onChange={(event) => setAuditOk(event.target.checked)}
          />
          审计可落盘
        </label>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <input
          aria-label="路径"
          value={path}
          onChange={(event) => setPath(event.target.value)}
          className={`${fieldClass} w-48`}
        />
        <button type="button" onClick={() => probePath(path)} className={buttonClass}>
          探测路径
        </button>
        <button type="button" onClick={() => snapshot()} className={buttonClass}>
          快照
        </button>
        <button type="button" onClick={() => rollback(1)} className={buttonClass}>
          回退一步
        </button>
        <button
          type="button"
          onClick={() => runWave3()}
          className="h-9 rounded-xl bg-primary px-3 text-sm text-primary-fg"
        >
          跑 Wave 3
        </button>
      </div>
      {notice ? <p className="mt-2 text-sm text-muted">{notice}</p> : null}
      {wave3.length > 0 ? (
        <ul className="mt-2 flex flex-col gap-1 text-sm">
          {wave3.map((row) => (
            <li key={row.id} className={row.pass ? "text-primary" : "text-danger"}>
              {row.id} {row.detail}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
