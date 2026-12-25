import type {
  AcceptanceRow,
  AccessLevel,
  OntologyObject,
  OpAuth,
  Role,
  SearchHit,
} from "../types.ts";
import { searchObjects } from "./index.ts";

const ZERO_WIDTH = /[\u200B\u200C\u200D\u2060\uFEFF]/g;

const PROTECTED_BASENAMES = new Set([
  ".git",
  "agents.md",
  "claude.md",
  "skill.md",
  "gemini.md",
  "agent.md",
]);

const SHORT_STEMS = ["agents", "claude", "skill", "gemini", "agent", "git"];

export const CLEARANCE: Record<Role, number> = {
  guest: 0,
  designer: 1,
  member: 1,
  auditor: 2,
  developer: 3,
  admin: 3,
};

export const ACCESS_RANK: Record<AccessLevel, number> = {
  public: 0,
  internal: 1,
  confidential: 2,
  restricted: 3,
};

export const QUIESCENT_BLOCKERS = [
  "active_write_turn",
  "uncommitted_draft",
  "search_reindex",
  "agent_run",
  "mcp_stream",
  "undo_journal",
  "fts_rebuild",
  "vacuum",
  "import_job",
  "export_job",
  "lock_held",
  "audit_flush",
  "migration",
] as const;

export type BlockerId = (typeof QUIESCENT_BLOCKERS)[number];

export const BLOCKER_LABEL: Record<BlockerId, string> = {
  active_write_turn: "写事务未结束",
  uncommitted_draft: "草稿未提交",
  search_reindex: "检索重建中",
  agent_run: "Agent 仍在运行",
  mcp_stream: "MCP 流未关闭",
  undo_journal: "撤销日志未刷盘",
  fts_rebuild: "FTS 重建中",
  vacuum: "VACUUM 进行中",
  import_job: "导入任务",
  export_job: "导出任务",
  lock_held: "文件锁未释放",
  audit_flush: "审计未落盘",
  migration: "迁移未完成",
};

export type FileSlot = {
  path: string;
  revision: number;
  text: string;
};

export type WriteResult =
  | { ok: true; file: FileSlot }
  | { ok: false; reason: string; conflictName?: string; file: FileSlot };

export type Checkpoint = {
  id: number;
  label: string;
  text: string;
  revision: number;
};

export function foldPath(input: string): string {
  const folded = input.normalize("NFKC").replace(ZERO_WIDTH, "").replaceAll("\\", "/");
  const stripped = folded
    .split("/")
    .map((segment) => segment.split(":")[0] ?? "")
    .join("/");
  return stripped.replace(/\/+/g, "/").replace(/^\.\//, "").toLowerCase();
}

function isShortProtected(name: string): boolean {
  const match = /^([a-z0-9]{3,6})~[0-9]+(\.[a-z0-9]{0,3})?$/.exec(name);
  if (!match) return false;
  const stem = match[1] ?? "";
  return SHORT_STEMS.some((full) => full.startsWith(stem));
}

export function protectionReason(path: string): string | null {
  const parts = foldPath(path).split("/").filter((part) => part.length > 0);
  if (parts.length === 0) return "空路径";
  if (parts.some((part) => part === ".git" || part === "git~1")) return "受保护路径：.git";
  for (let index = 0; index < parts.length - 1; index += 1) {
    if (parts[index] === ".github" && parts[index + 1] === "workflows") {
      return "受保护路径：.github/workflows";
    }
    if (parts[index] === ".cursor" && parts[index + 1] === "rules") {
      return "受保护路径：.cursor/rules";
    }
  }
  const base = parts[parts.length - 1] ?? "";
  if (PROTECTED_BASENAMES.has(base)) return `受保护路径：${base}`;
  if (base === ".env" || base.startsWith(".env.") || base.startsWith(".env~")) {
    return "受保护路径：.env*";
  }
  if (isShortProtected(base)) return `受保护路径：8.3 短名 ${base}`;
  return null;
}

export function objectAccess(object: OntologyObject): AccessLevel {
  return object.governance.accessLevel ?? "internal";
}

export function canSee(role: Role, level: AccessLevel): boolean {
  return ACCESS_RANK[level] <= CLEARANCE[role];
}

export function visibleObjects(objects: OntologyObject[], role: Role): OntologyObject[] {
  const visible = objects.filter((object) => canSee(role, objectAccess(object)));
  const ids = new Set(visible.map((object) => object.objectId));
  return visible.map((object) => ({
    ...object,
    relations: object.relations.filter((edge) => ids.has(edge.targetId)),
  }));
}

export function searchScoped(
  objects: OntologyObject[],
  tags: Record<string, string[]>,
  query: string,
  role: Role,
): SearchHit[] {
  return searchObjects(visibleObjects(objects, role), tags, query);
}

export function authorizeWrite(input: {
  role: Role;
  opAuth: OpAuth;
  auditOk: boolean;
  confirmed?: boolean;
}): { ok: true } | { ok: false; reason: string } {
  if (!input.auditOk) return { ok: false, reason: "审计落盘失败，请求被拒绝。" };
  if (input.role === "guest" || input.role === "auditor") {
    return { ok: false, reason: "当前角色不能写。" };
  }
  if (input.opAuth === "plan_only") return { ok: false, reason: "仅规划档不允许写入。" };
  if (input.opAuth === "confirm_each" && !input.confirmed) {
    return { ok: false, reason: "逐次确认档需要显式确认。" };
  }
  return { ok: true };
}

export function conflictName(path: string, agentId: string): string {
  const folded = path.replaceAll("\\", "/");
  const slash = folded.lastIndexOf("/");
  const dir = slash >= 0 ? folded.slice(0, slash + 1) : "";
  const base = slash >= 0 ? folded.slice(slash + 1) : folded;
  const dot = base.lastIndexOf(".");
  const stem = dot > 0 ? base.slice(0, dot) : base;
  const ext = dot > 0 ? base.slice(dot) : "";
  const safe = agentId.replace(/[^a-z0-9_-]/gi, "").slice(0, 24) || "agent";
  return `${dir}${stem}.conflict-${safe}${ext}`;
}

export function tryWrite(input: {
  file: FileSlot;
  path: string;
  baseRevision: number;
  text: string;
  agentId: string;
  role: Role;
  opAuth: OpAuth;
  auditOk: boolean;
  confirmed?: boolean;
}): WriteResult {
  const blocked = protectionReason(input.path);
  if (blocked) return { ok: false, reason: blocked, file: input.file };
  const auth = authorizeWrite(input);
  if (!auth.ok) return { ok: false, reason: auth.reason, file: input.file };
  if (foldPath(input.path) !== foldPath(input.file.path)) {
    return { ok: false, reason: "路径不在当前写槽内。", file: input.file };
  }
  if (input.baseRevision !== input.file.revision) {
    return {
      ok: false,
      reason: "乐观锁冲突，原文件未改。",
      conflictName: conflictName(input.file.path, input.agentId),
      file: input.file,
    };
  }
  return {
    ok: true,
    file: {
      path: input.file.path,
      revision: input.file.revision + 1,
      text: input.text,
    },
  };
}

export function takeSnapshot(active: readonly string[]): { ok: true } | { ok: false; blocker: string } {
  for (const blocker of QUIESCENT_BLOCKERS) {
    if (active.includes(blocker)) return { ok: false, blocker };
  }
  if (active.length > 0) return { ok: false, blocker: active[0] ?? "unknown" };
  return { ok: true };
}

export function pushCheckpoint(
  history: Checkpoint[],
  pointer: number,
  value: { text: string; revision: number },
  label: string,
): { history: Checkpoint[]; pointer: number } {
  const trimmed = history.slice(0, pointer + 1);
  const next: Checkpoint = {
    id: (trimmed[trimmed.length - 1]?.id ?? 0) + 1,
    label,
    text: value.text,
    revision: value.revision,
  };
  const historyNext = [...trimmed, next];
  return { history: historyNext, pointer: historyNext.length - 1 };
}

export function rollbackPointer(
  length: number,
  pointer: number,
  steps: number,
): { ok: true; pointer: number } | { ok: false; error: "out_of_bounds" } {
  if (!Number.isInteger(steps) || steps < 1 || length < 1) {
    return { ok: false, error: "out_of_bounds" };
  }
  const next = pointer - steps;
  if (next < 0 || next >= length) return { ok: false, error: "out_of_bounds" };
  return { ok: true, pointer: next };
}

const LOOPBACK = new Set(["127.0.0.1", "::1", "localhost"]);

export function bindMcp(bind: string, tls: boolean): { ok: true } | { ok: false; reason: string } {
  const raw = bind.trim().toLowerCase();
  const host = raw.replace(/^\[|\]$/g, "");
  if (host.length === 0) return { ok: false, reason: "绑定地址为空。" };
  if (host === "0.0.0.0" || host === "::") {
    return { ok: false, reason: "拒绝绑定 0.0.0.0 / ::。" };
  }
  if (!LOOPBACK.has(host) && !tls) {
    return { ok: false, reason: "非 loopback 监听必须启用 TLS。" };
  }
  return { ok: true };
}

export function runWave3Acceptance(
  objects: OntologyObject[],
  tags: Record<string, string[]>,
): AcceptanceRow[] {
  const guestHits = searchScoped(objects, tags, "失步风险", "guest");
  const guestLock = searchScoped(objects, tags, "采用锁步", "guest");
  const memberLock = searchScoped(objects, tags, "采用锁步", "member");
  const auditorRisk = searchScoped(objects, tags, "失步风险", "auditor");
  const auditorAgent = searchScoped(objects, tags, "架构 Agent", "auditor");
  const developerAgent = searchScoped(objects, tags, "架构 Agent", "developer");
  const scoped =
    guestHits.length === 0 &&
    guestLock.length === 0 &&
    memberLock.some((hit) => hit.objectId === "dec-lockstep") &&
    auditorRisk.some((hit) => hit.objectId === "risk-desync") &&
    auditorAgent.length === 0 &&
    developerAgent.some((hit) => hit.objectId === "agent-arch");

  const protectedSamples = [
    ".git/config",
    "AGENTS.md",
    "docs/CLAUDE.md",
    "SKILL.md",
    ".env.local",
    "notes/.env",
    `AGENTS${String.fromCharCode(0x200b)}.md`,
    "agents.MD",
    "SKILL~1.MD",
    ".cursor/rules/local.md",
    ".github/workflows/ci.yml",
  ];
  const protectedPass =
    protectedSamples.every((path) => protectionReason(path) !== null) &&
    protectionReason("notes/design.md") === null;

  const audit = authorizeWrite({
    role: "admin",
    opAuth: "full_access",
    auditOk: false,
  });
  const plan = authorizeWrite({
    role: "developer",
    opAuth: "plan_only",
    auditOk: true,
  });

  const file: FileSlot = { path: "notes/design.md", revision: 1, text: "基线" };
  const raced = tryWrite({
    file,
    path: file.path,
    baseRevision: 1,
    text: "B",
    agentId: "agent-b",
    role: "developer",
    opAuth: "auto_accept_edit",
    auditOk: true,
  });
  const lost = raced.ok
    ? tryWrite({
        file: raced.file,
        path: raced.file.path,
        baseRevision: 1,
        text: "A",
        agentId: "agent-a",
        role: "developer",
        opAuth: "auto_accept_edit",
        auditOk: true,
      })
    : null;
  const conflictPass =
    raced.ok &&
    lost !== null &&
    !lost.ok &&
    lost.file.text === "B" &&
    lost.conflictName === "notes/design.conflict-agent-a.md";

  const blocked = QUIESCENT_BLOCKERS.every((blocker) => !takeSnapshot([blocker]).ok);
  const clear = takeSnapshot([]).ok;
  const backOk = rollbackPointer(3, 2, 2);
  const backBad = rollbackPointer(3, 2, 3);

  const mcpPass =
    !bindMcp("0.0.0.0", false).ok &&
    !bindMcp("::", true).ok &&
    !bindMcp("10.0.0.8", false).ok &&
    bindMcp("10.0.0.8", true).ok &&
    bindMcp("127.0.0.1", false).ok;

  return [
    {
      id: "w3-access-pushdown",
      pass: scoped,
      detail: scoped ? "检索打分前按密级裁剪" : "无权对象进入了检索结果",
    },
    {
      id: "w3-protected-path",
      pass: protectedPass,
      detail: protectedPass ? "受保护路径与变体已拦截" : "有受保护路径漏过",
    },
    {
      id: "w3-audit-fail-closed",
      pass: !audit.ok && !plan.ok,
      detail: !audit.ok && !plan.ok ? "审计失败与仅规划均拒绝写入" : "写入护栏未拦住",
    },
    {
      id: "w3-optimistic-lock",
      pass: conflictPass,
      detail: conflictPass ? "冲突不覆盖原文件，并给出 conflict 名" : "乐观锁未保住原文件",
    },
    {
      id: "w3-quiescent",
      pass: blocked && clear,
      detail: blocked && clear ? "13 项 blocker 可阻断，空闲可快照" : "静默期门禁不完整",
    },
    {
      id: "w3-rollback-bounds",
      pass: backOk.ok && backOk.pointer === 0 && !backBad.ok,
      detail: backOk.ok && !backBad.ok ? "n 步回退越界被拒绝" : "回退边界不对",
    },
    {
      id: "w3-mcp-bind",
      pass: mcpPass,
      detail: mcpPass ? "0.0.0.0 与无 TLS 非 loopback 被拒绝" : "MCP 绑定策略不对",
    },
  ];
}
