import type { AccessLevel, OntologyObject, TagLibrary } from "@/lib/evosim/types";

export const WORKSPACE_ID = "ws-evosim";

export const TAG_LIBRARY: TagLibrary = {
  workSpaceId: WORKSPACE_ID,
  groups: [
    {
      id: "pack-combat",
      name: "行业包 · 战斗",
      readOnly: true,
      tags: ["战斗", "命中", "同步"],
    },
    {
      id: "ws-main",
      name: "工作区",
      readOnly: false,
      tags: ["核心", "结算", "风险"],
    },
  ],
};

export const GDD_PATH = "gdd/combat.md";
export const GDD_TEXT = "# 战斗系统\n命中判定与延迟补偿。结算不在本文。\n";

export const SEED_TAGS: Record<string, string[]> = {
  "sys-combat": ["战斗", "核心"],
  "mod-pay": ["结算"],
  "mod-net": ["同步"],
  "risk-desync": ["风险"],
  "req-hit": ["命中"],
};

const base = (
  partial: Omit<OntologyObject, "governance" | "sources" | "x" | "y"> & {
    x: number;
    y: number;
    sources?: OntologyObject["sources"];
    accessLevel?: AccessLevel;
  },
): OntologyObject => {
  const { accessLevel, sources, ...rest } = partial;
  return {
    governance: {
      schemaVersion: "5.0.0",
      status: "committed",
      accessLevel: accessLevel ?? "public",
    },
    sources: sources ?? [],
    ...rest,
  };
};

export const SEED_OBJECTS: OntologyObject[] = [
  base({
    objectId: "sys-combat",
    objectType: "System",
    title: "战斗系统",
    properties: { status: "in_progress", summary: "实时对战的命中、同步与结算边界。" },
    relations: [
      { id: "r1", kind: "contains", targetId: "mod-input" },
      { id: "r2", kind: "contains", targetId: "mod-net" },
      { id: "r3", kind: "contains", targetId: "mod-pay" },
      { id: "r4", kind: "contains", targetId: "mod-ui" },
    ],
    x: 420,
    y: 70,
  }),
  base({
    objectId: "mod-input",
    objectType: "Module",
    title: "输入模块",
    properties: { status: "done", summary: "采集操作并送入命中判定。" },
    relations: [{ id: "r5", kind: "implements", targetId: "req-hit" }],
    x: 80,
    y: 280,
  }),
  base({
    objectId: "mod-net",
    objectType: "Module",
    title: "网络同步",
    properties: { status: "in_progress", summary: "锁步帧与延迟补偿。" },
    relations: [
      { id: "r6", kind: "implements", targetId: "req-lag" },
      { id: "r7", kind: "dependsOn", targetId: "mod-input" },
    ],
    x: 300,
    y: 300,
  }),
  base({
    objectId: "mod-pay",
    objectType: "Module",
    title: "结算模块",
    properties: { status: "draft", summary: "对局结束后的奖励结算。支付是同义词。" },
    relations: [],
    x: 540,
    y: 300,
  }),
  base({
    objectId: "mod-ui",
    objectType: "Module",
    title: "战斗 HUD",
    properties: { status: "done", summary: "血量、技能与结算提示。" },
    relations: [],
    x: 760,
    y: 280,
  }),
  base({
    objectId: "req-hit",
    objectType: "Requirement",
    title: "命中判定",
    properties: { status: "done", summary: "命中框与无敌帧。" },
    relations: [{ id: "r8", kind: "cites", targetId: "doc-gdd" }],
    x: 80,
    y: 500,
  }),
  base({
    objectId: "req-lag",
    objectType: "Requirement",
    title: "延迟补偿",
    properties: { status: "in_progress", summary: "高延迟下的回滚窗口。" },
    relations: [],
    x: 320,
    y: 510,
  }),
  base({
    objectId: "dec-lockstep",
    objectType: "Decision",
    title: "采用锁步",
    properties: { status: "done", summary: "确定性锁步，拒绝状态同步。" },
    relations: [{ id: "r9", kind: "tracesTo", targetId: "req-lag" }],
    x: 560,
    y: 500,
    accessLevel: "internal",
  }),
  base({
    objectId: "risk-desync",
    objectType: "Risk",
    title: "失步风险",
    properties: { status: "draft", summary: "浮点误差导致不同步。" },
    relations: [{ id: "r10", kind: "mitigates", targetId: "mod-net" }],
    x: 760,
    y: 490,
    accessLevel: "confidential",
  }),
  base({
    objectId: "doc-gdd",
    objectType: "Document",
    title: "战斗 GDD",
    properties: { status: "done", summary: "设计文档，绑定内容身份。" },
    relations: [],
    x: 200,
    y: 680,
  }),
  base({
    objectId: "agent-arch",
    objectType: "Agent",
    title: "架构 Agent",
    properties: { status: "in_progress", summary: "检查缺口并给出建议。" },
    relations: [],
    x: 480,
    y: 680,
    accessLevel: "restricted",
  }),
  base({
    objectId: "act-gap",
    objectType: "Action",
    title: "补齐结算引用",
    properties: { status: "draft", summary: "结算模块还没有引用文档。" },
    relations: [],
    x: 720,
    y: 670,
    accessLevel: "internal",
  }),
];
