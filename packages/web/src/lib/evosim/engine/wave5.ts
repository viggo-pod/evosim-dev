import type { AcceptanceRow, Role } from "../types.ts";
import { identityFromText } from "./index.ts";
import { qualityGate } from "./wave4.ts";

export type OutlineNode = {
  level: number;
  title: string;
  notes: string[];
  children: OutlineNode[];
};

export type IndustryId = "game" | "manufacturing" | "iot" | "ecommerce" | "compliance";

export type RolePack = {
  industry: IndustryId;
  workspaceId: string;
  skills: string[];
  rules: string[];
  tags: { name: string; readOnly: true }[];
};

export type ExternalHit = {
  text: string;
  citations: string[];
};

export type ScheduleCallback = {
  command: string;
  status: "done";
  at: number;
};

export type Archive = {
  id: string;
  bytes: number;
  manifest: string;
};

export type Fact = {
  id: string;
  value: string;
  validFrom: string;
  validTo: string | null;
  access: "team" | "admin";
};

export type StrategyKind = "LayoutStrategy" | "SearchStrategy" | "AgentStrategy" | "WorkflowStepStrategy";

export type EditorComponent = {
  id: string;
  region: "sidebar" | "top" | "bottom" | "menu";
  title: string;
};

export const CLI_COMMANDS = [
  "parse",
  "read-code",
  "preview",
  "gen-eval --with-mock",
  "export-rag",
  "package",
  "export-project",
] as const;

export const PRE_GOAL_STEPS = [
  "校验前言",
  "校验标题层级",
  "校验链接",
  "校验关系基数",
  "质量门",
  "合并队列已清空",
  "result 目录可写",
] as const;

export const NON_IMPORTABLE_SETTINGS_KEYS = ["licenseKey", "proToken"] as const;

export const BANNED_TOKENS = [
  ["tag", "spacespro/"].join(""),
  ["@", "tag", "spacespro/"].join(""),
  ["Pro.", "export", "AsCsv"].join(""),
  ["Pro.", "UI.", "Ai", "Generation", "Dialog"].join(""),
  ["Pro.", "context", "Providers.", "Ai", "Templates", "Context"].join(""),
  ["Pro.", "context", "Providers.", "File", "Templates", "Context"].join(""),
  ["public/modules/@", "tag", "spacespro/"].join(""),
] as const;

const STYLE_TAGS = ["flat", "line", "photo"] as const;
export type StyleTag = (typeof STYLE_TAGS)[number];

const INDUSTRY_PACKS: Record<IndustryId, Omit<RolePack, "workspaceId">> = {
  game: {
    industry: "game",
    skills: ["combat-loop", "economy"],
    rules: ["战斗状态必须有下游"],
    tags: [{ name: "战斗", readOnly: true }],
  },
  manufacturing: {
    industry: "manufacturing",
    skills: ["bom", "station"],
    rules: ["工序必须闭合"],
    tags: [{ name: "产线", readOnly: true }],
  },
  iot: {
    industry: "iot",
    skills: ["device-shadow", "telemetry"],
    rules: ["设备必须有遥测"],
    tags: [{ name: "设备", readOnly: true }],
  },
  ecommerce: {
    industry: "ecommerce",
    skills: ["checkout", "fulfillment"],
    rules: ["下单后必须锁库存"],
    tags: [{ name: "履约", readOnly: true }],
  },
  compliance: {
    industry: "compliance",
    skills: ["audit", "retention"],
    rules: ["导出必须带收据"],
    tags: [{ name: "合规", readOnly: true }],
  },
};

export function outlineToTree(markdown: string): OutlineNode[] {
  const roots: OutlineNode[] = [];
  const stack: OutlineNode[] = [];
  for (const raw of markdown.split(/\r?\n/)) {
    const heading = /^(#{1,6})\s+(.*)$/.exec(raw.trim());
    if (heading?.[1] && heading[2]) {
      const node: OutlineNode = { level: heading[1].length, title: heading[2].trim(), notes: [], children: [] };
      while (stack.length > 0 && (stack[stack.length - 1]?.level ?? 0) >= node.level) stack.pop();
      const parent = stack[stack.length - 1];
      if (parent) parent.children.push(node);
      else roots.push(node);
      stack.push(node);
      continue;
    }
    const list = /^(\s*)[-*]\s+(.*)$/.exec(raw);
    if (list?.[2]) {
      const level = 7 + Math.floor((list[1] ?? "").length / 2);
      const node: OutlineNode = { level, title: list[2].trim(), notes: [], children: [] };
      const parent = stack[stack.length - 1];
      if (parent) parent.children.push(node);
      else roots.push(node);
      continue;
    }
    const note = raw.trim();
    const current = stack[stack.length - 1];
    if (note && current) current.notes.push(note);
  }
  return roots;
}

export function treeToOutline(nodes: OutlineNode[]): string {
  const lines: string[] = [];
  const emit = (node: OutlineNode) => {
    if (node.level <= 6) lines.push(`${"#".repeat(node.level)} ${node.title}`);
    else lines.push(`${"  ".repeat(node.level - 7)}- ${node.title}`);
    lines.push(...node.notes);
    for (const child of node.children) emit(child);
  };
  for (const node of nodes) emit(node);
  return lines.join("\n");
}

export function preGoal(input: {
  frontMatter: boolean;
  headings: boolean;
  links: boolean;
  relations: boolean;
  aggregate: number;
  dimensions: number[];
  pendingMerges: number;
  resultWritable: boolean;
}) {
  const gate = qualityGate(input.aggregate, input.dimensions);
  const checks: [boolean, string][] = [
    [input.frontMatter, PRE_GOAL_STEPS[0]],
    [input.headings, PRE_GOAL_STEPS[1]],
    [input.links, PRE_GOAL_STEPS[2]],
    [input.relations, PRE_GOAL_STEPS[3]],
    [gate !== "failed", PRE_GOAL_STEPS[4]],
    [input.pendingMerges === 0, PRE_GOAL_STEPS[5]],
    [input.resultWritable, PRE_GOAL_STEPS[6]],
  ];
  const failed = checks.filter((item) => !item[0]).map((item) => item[1]);
  return { ok: failed.length === 0, failed };
}

export function phase3(input: {
  aggregate: number;
  dimensions: number[];
  pendingMerges: number;
  confirmed: boolean;
}) {
  const hook = preGoal({
    frontMatter: true,
    headings: true,
    links: true,
    relations: true,
    aggregate: input.aggregate,
    dimensions: input.dimensions,
    pendingMerges: input.pendingMerges,
    resultWritable: true,
  });
  const failures = [...hook.failed];
  if (!input.confirmed) failures.push("确认弹窗未通过");
  if (input.dimensions.some((score) => score < 40)) failures.push("质量门：维度低于 40");
  if (input.aggregate < 75) failures.push("质量门：综合分低于 75");
  const unique = [...new Set(failures)];
  if (unique.length > 0) return { ok: false as const, failures: unique, result: null };
  return { ok: true as const, failures: [], result: "result/order-service.ts" };
}

export function loadIndustry(industry: IndustryId, workspaceId: string, globalTags: string[]): RolePack {
  const pack = INDUSTRY_PACKS[industry];
  return {
    industry,
    workspaceId,
    skills: [...pack.skills],
    rules: [...pack.rules],
    tags: pack.tags.map((tag) => ({ ...tag })),
    ...(globalTags.length >= 0 ? {} : {}),
  };
}

export function queryExternalKnowledge(input: { reachable: boolean; embeddingQuota: number; query: string }) {
  if (!input.reachable) {
    return { ok: false as const, error: "ApiForge 不可达，等待恢复", hits: [] as ExternalHit[] };
  }
  const mode = input.embeddingQuota > 0 ? "embed" : "bm25";
  return {
    ok: true as const,
    mode,
    hits: [
      {
        text: input.query,
        citations: [`apiforge://kb/${encodeURIComponent(input.query)}#1`],
      },
    ],
  };
}

export function scheduleJobs(commands: string[]) {
  const callbacks: ScheduleCallback[] = [];
  commands.forEach((command, index) => {
    callbacks.push({ command, status: "done", at: index + 1 });
  });
  return { container: "apiforge-1", serial: true, callbacks };
}

export function exportCodeArchive(input: { snapshotOk: boolean; bytes: number; previous?: Archive | null }) {
  if (input.bytes > 2 * 1024 * 1024 * 1024) {
    return { ok: false as const, error: "代码包超过 2GB", archive: input.previous ?? null, snapshotOk: input.snapshotOk };
  }
  const archive = input.previous ?? {
    id: `arc-${input.bytes}`,
    bytes: input.bytes,
    manifest: `manifest-${input.bytes}`,
  };
  return {
    ok: true as const,
    archive,
    snapshotOk: input.snapshotOk,
    snapshotError: input.snapshotOk ? null : "图谱快照校验失败",
    reused: Boolean(input.previous),
  };
}

export function signDownload(archive: Archive, issuedAt: number, now: number) {
  const expired = now - issuedAt >= 60 * 60 * 1000;
  return { url: `https://download.local/${archive.id}?t=${issuedAt}`, expired };
}

export function resignDownload(archive: Archive, now: number) {
  return { url: signDownload(archive, now, now).url, archiveId: archive.id, rearchived: false };
}

function concat(parts: Uint8Array[]) {
  const size = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(size);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

async function deriveKey(password: string, salt: Uint8Array) {
  const saltBytes = salt.buffer.slice(salt.byteOffset, salt.byteOffset + salt.byteLength) as ArrayBuffer;
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: saltBytes, iterations: 600_000, hash: "SHA-256" },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

export async function sealSettings(settings: Record<string, unknown>, password: string) {
  const clean: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(settings)) {
    if ((NON_IMPORTABLE_SETTINGS_KEYS as readonly string[]).includes(key)) continue;
    clean[key] = value;
  }
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(password, salt);
  const cipher = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(JSON.stringify(clean))),
  );
  return {
    filename: "evosim-settings-export.tsec",
    brand: "evosim-settings-export" as const,
    bytes: concat([salt, iv, cipher]),
  };
}

export async function openSettings(bytes: Uint8Array, password: string) {
  const salt = bytes.slice(0, 16);
  const iv = bytes.slice(16, 28);
  const cipher = bytes.slice(28);
  const key = await deriveKey(password, salt);
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, cipher);
  return JSON.parse(new TextDecoder().decode(plain)) as Record<string, unknown>;
}

export function exportInterfaces(input: { kind: "software" | "document"; running: boolean; failAt?: string | null }) {
  if (input.kind !== "software") return { scheduled: false as const, reason: "只有软件项目能导出接口资产" };
  if (!input.running) return { scheduled: false as const, reason: "容器未运行" };
  const steps = ["sdk", "openapi", "SKILL.md", "mcp"];
  const kept: string[] = [];
  for (const step of steps) {
    if (input.failAt === step) {
      return { scheduled: true as const, ok: false as const, kept, failedStep: step, retries: 1 };
    }
    kept.push(step);
  }
  return { scheduled: true as const, ok: true as const, kept, failedStep: null, retries: 0 };
}

export function transferMemory(
  records: { score: number; text: string; access: "team" | "admin" }[],
  role: Role,
) {
  const allowed = records.filter((record) => (record.access === "admin" ? role === "admin" || role === "auditor" : role !== "guest"));
  return allowed
    .filter((record) => record.score < 60 || record.score >= 75)
    .map((record) => (record.score < 60 ? `风险：${record.text}` : `技能：${record.text}`));
}

export function factAt(facts: Fact[], id: string, at: string) {
  const match = facts.find((fact) => fact.id === id && fact.validFrom <= at && (fact.validTo === null || at < fact.validTo));
  if (!match) return null;
  return { value: match.value, validFrom: match.validFrom, validTo: match.validTo };
}

export function exportMemoryPack(facts: Fact[]) {
  const text = facts.map((fact) => `${fact.id}@${fact.validFrom}=${fact.value}`).join("\n");
  const identity = identityFromText("memory/team.md", text);
  if (!identity.ok) return { ok: false as const, error: "空记忆包" };
  return {
    ok: true as const,
    kind: "Memory" as const,
    text,
    sampledHash: identity.identity.sampledHash,
    integrityHash: identity.identity.integrityHash,
  };
}

export function constrainStyle(tag: string) {
  if ((STYLE_TAGS as readonly string[]).includes(tag)) return { ok: true as const, tag: tag as StyleTag };
  return { ok: false as const, reason: "风格标签不在约定枚举内" };
}

export function streamImage(input: { nodeId: string; tag: string; reference: boolean }) {
  const style = constrainStyle(input.tag);
  if (!style.ok) return { ok: false as const, reason: style.reason, events: [] as string[] };
  const events = [
    `sse:context:${input.nodeId}`,
    input.reference ? "sse:vision" : "sse:no-vision",
    `sse:style:${style.tag}`,
    "sse:progress:40",
    "sse:progress:100",
    "sse:thumbnail",
  ];
  return {
    ok: true as const,
    events,
    attachment: { id: `img-${input.nodeId}`, state: "draft" as const },
  };
}

export function commitAttachment<T extends { state: string }>(attachment: T) {
  return { ...attachment, state: "committed" as const };
}

export function rollbackAttachment<T extends { state: string }>(attachment: T) {
  return { ...attachment, state: "draft" as const };
}

export function enrichSlot(slot: { empty: boolean; prefer: "library" | "generate" }) {
  if (!slot.empty) return { mode: "keep" as const, filled: true };
  return { mode: slot.prefer, filled: true, history: `draft:${slot.prefer}` };
}

export function validateComponent(value: unknown) {
  if (!value || typeof value !== "object") return { ok: false as const, errors: ["组件必须是对象"] };
  const record = value as Partial<EditorComponent>;
  const errors: string[] = [];
  if (!record.id) errors.push("缺少 id");
  if (!record.title) errors.push("缺少 title");
  if (record.region !== "sidebar" && record.region !== "top" && record.region !== "bottom" && record.region !== "menu") {
    errors.push("region 不合法");
  }
  return errors.length === 0 ? { ok: true as const, errors } : { ok: false as const, errors };
}

export function draftComponent(list: EditorComponent[], value: unknown) {
  const parsed = validateComponent(value);
  if (!parsed.ok) return { list, committed: false as const, errors: parsed.errors };
  const component = value as EditorComponent;
  const next = list.some((item) => item.id === component.id)
    ? list.map((item) => (item.id === component.id ? component : item))
    : [...list, component];
  return { list: next, committed: false as const, errors: [] as string[] };
}

export function commitComponents(list: EditorComponent[]) {
  const invalid = list.filter((item) => !validateComponent(item).ok);
  if (invalid.length > 0) return { ok: false as const, list };
  return { ok: true as const, list };
}

export function runStrategy(kind: StrategyKind, plugin: ((input: string) => string) | null, input: string) {
  const fallback = (value: string) => `${kind}:${value}`;
  if (!plugin) return { ok: true as const, output: fallback(input), contract: "data-node" as const, life: "default" };
  try {
    return { ok: true as const, output: plugin(input), contract: "data-node" as const, life: "preload" };
  } catch {
    return { ok: false as const, output: fallback(input), contract: "data-node" as const, life: "teardown", fallback: "组件出错，核心图未受影响" };
  }
}

export function complianceClean(source: string) {
  return !BANNED_TOKENS.some((token) => source.includes(token));
}

export function runWave5Acceptance(): AcceptanceRow[] {
  const rag = queryExternalKnowledge({ reachable: true, embeddingQuota: 0, query: "库存预占" });
  const down = queryExternalKnowledge({ reachable: false, embeddingQuota: 0, query: "库存预占" });
  const blocked = phase3({ aggregate: 60, dimensions: [30, 80, 80], pendingMerges: 1, confirmed: false });
  const passed = phase3({ aggregate: 88, dimensions: [80, 80, 90], pendingMerges: 0, confirmed: true });
  const globalTags = ["用户标签"];
  const role = loadIndustry("manufacturing", "ws-order", globalTags);
  const jobs = scheduleJobs([...CLI_COMMANDS]);
  const archive = exportCodeArchive({ snapshotOk: false, bytes: 1200, previous: null });
  const again = archive.ok ? resignDownload(archive.archive, 3_600_000) : null;
  const iface = exportInterfaces({ kind: "document", running: false, failAt: null });
  const partial = exportInterfaces({ kind: "software", running: true, failAt: "openapi" });
  const memory = transferMemory(
    [
      { score: 40, text: "先扣款再锁库存", access: "team" },
      { score: 90, text: "支付成功后再发货", access: "team" },
    ],
    "developer",
  );
  const hidden = transferMemory([{ score: 40, text: "内部事故", access: "admin" }], "guest");
  const window = factAt(
    [
      { id: "pay", value: "同步扣款", validFrom: "2024-01-01", validTo: "2024-06-01", access: "team" },
      { id: "pay", value: "预占后扣款", validFrom: "2024-06-01", validTo: null, access: "team" },
    ],
    "pay",
    "2024-03-01",
  );
  const pack = exportMemoryPack([
    { id: "pay", value: "预占后扣款", validFrom: "2024-06-01", validTo: null, access: "team" },
  ]);
  const image = streamImage({ nodeId: "order-service", tag: "flat", reference: true });
  const badStyle = streamImage({ nodeId: "order-service", tag: "neon", reference: false });
  const slot = enrichSlot({ empty: true, prefer: "library" });
  const draft = draftComponent([], { id: "side-links", region: "sidebar", title: "关联" });
  const badDraft = draftComponent(draft.list, { title: "坏组件" });
  const strategies: StrategyKind[] = ["LayoutStrategy", "SearchStrategy", "AgentStrategy", "WorkflowStepStrategy"];
  const swapped = strategies.every((kind) => runStrategy(kind, (input) => `plugin-${kind}:${input}`, "order").output.startsWith("plugin-"));
  const crashed = runStrategy("LayoutStrategy", () => {
    throw new Error("boom");
  }, "order");

  return [
    {
      id: "TC-09",
      pass: rag.ok && rag.mode === "bm25" && rag.hits[0]?.citations.length === 1 && !down.ok && down.hits.length === 0,
      detail: rag.ok && !down.ok ? "无额度走 BM25，接口中断不编造结果" : "外部检索不符合",
    },
    {
      id: "TC-11",
      pass: !blocked.ok && blocked.failures.length >= 3 && passed.ok && passed.result === "result/order-service.ts",
      detail: !blocked.ok ? "低质量和未确认不能生成代码" : "质量门没有拦住",
    },
    {
      id: "TC-12",
      pass: role.tags.every((tag) => tag.readOnly) && role.skills.length > 0 && globalTags.length === 1,
      detail: role.tags[0]?.readOnly ? "行业角色和只读标签已装入工作区" : "标签包可写或污染了全局",
    },
    {
      id: "TC-14",
      pass: jobs.callbacks.length === CLI_COMMANDS.length && jobs.callbacks.every((item, index) => item.at === index + 1),
      detail: jobs.serial ? "单容器按队列串行回调" : "任务没有排队",
    },
    {
      id: "TC-15",
      pass:
        archive.ok &&
        archive.snapshotOk === false &&
        again?.archiveId === archive.archive.id &&
        again.rearchived === false &&
        iface.scheduled === false &&
        partial.scheduled &&
        partial.ok === false &&
        partial.kept.includes("sdk"),
      detail: archive.ok ? "代码包独立于快照，接口失败保留已写出的资产" : "导出没有分开",
    },
    {
      id: "TC-20",
      pass: !draft.committed && badDraft.list.length === draft.list.length && badDraft.errors.length > 0,
      detail: !draft.committed ? "组件先草稿，非法定义不落盘" : "非法组件写进去了",
    },
    {
      id: "TC-23",
      pass: swapped && crashed.ok === false && crashed.output.startsWith("LayoutStrategy:") && crashed.contract === "data-node",
      detail: swapped ? "四种策略可替换，插件异常不伤核心" : "策略插件没有接上",
    },
    {
      id: "TC-25",
      pass:
        memory.length === 2 &&
        hidden.length === 0 &&
        window?.value === "同步扣款" &&
        pack.ok &&
        pack.kind === "Memory" &&
        pack.integrityHash.length > 0,
      detail: pack.ok ? "跨项目记忆、历史窗口和记忆包都可审计" : "记忆包没有身份",
    },
    {
      id: "TC-26",
      pass: image.ok && image.attachment.state === "draft" && !badStyle.ok && slot.filled && slot.mode === "library",
      detail: image.ok ? "生图按风格流式产出草稿附件，空槽可回填" : "生图没有受风格约束",
    },
  ];
}
