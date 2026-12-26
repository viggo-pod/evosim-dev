export const CONTENT_KINDS = [
  "Document",
  "Markdown",
  "Code",
  "Image",
  "Audio",
  "Video",
  "Archive",
  "Pdf",
  "Spreadsheet",
  "Presentation",
  "Font",
  "Model3d",
  "Database",
  "Config",
  "License",
  "Sidecar",
  "Canvas",
  "Schema",
  "Ontology",
  "Memory",
  "ModelEntry",
  "Log",
  "Binary",
  "Shortcut",
  "Email",
  "Contact",
  "Unknown",
] as const;

export type ContentKind = (typeof CONTENT_KINDS)[number];

export const OBJECT_TYPES = [
  "System",
  "Module",
  "Requirement",
  "Decision",
  "Risk",
  "Document",
  "Agent",
  "Action",
] as const;

export type ObjectType = (typeof OBJECT_TYPES)[number];

export const STATUSES = ["draft", "in_progress", "done"] as const;
export type ObjectStatus = (typeof STATUSES)[number];

export const STATUS_LABEL: Record<ObjectStatus, string> = {
  draft: "草稿",
  in_progress: "进行中",
  done: "完成",
};

export const RELATION_KINDS = [
  "contains",
  "implements",
  "dependsOn",
  "cites",
  "tracesTo",
  "mitigates",
] as const;

export type RelationKind = (typeof RELATION_KINDS)[number];

export type Cardinality = "1:1" | "1:N" | "0:N";

export const RELATION_RULES: {
  kind: RelationKind;
  from: ObjectType;
  to: ObjectType;
  cardinality: Cardinality;
}[] = [
  { kind: "contains", from: "System", to: "Module", cardinality: "1:N" },
  { kind: "implements", from: "Module", to: "Requirement", cardinality: "0:N" },
  { kind: "dependsOn", from: "Module", to: "Module", cardinality: "0:N" },
  { kind: "cites", from: "Requirement", to: "Document", cardinality: "0:N" },
  { kind: "tracesTo", from: "Decision", to: "Requirement", cardinality: "1:1" },
  { kind: "mitigates", from: "Risk", to: "Module", cardinality: "0:N" },
];

export const LAYOUTS = [
  { id: "hierarchy", label: "层级树", editable: false },
  { id: "mindmap", label: "思维导图", editable: false },
  { id: "free", label: "自由画布", editable: true },
  { id: "radial", label: "径向", editable: false },
  { id: "timeline", label: "时间轴", editable: false },
  { id: "fishbone", label: "鱼骨", editable: false },
  { id: "org", label: "组织", editable: false },
  { id: "force", label: "力导", editable: false },
  { id: "circular", label: "环形", editable: false },
  { id: "catalog", label: "目录", editable: false },
  { id: "swimlane", label: "泳道", editable: false },
  { id: "sequence", label: "时序", editable: false },
  { id: "gantt", label: "甘特", editable: false },
  { id: "bipartite", label: "二分", editable: false },
  { id: "concentric", label: "同心", editable: false },
] as const;

export type LayoutId = (typeof LAYOUTS)[number]["id"];

export const SYNONYMS: Record<string, string[]> = {
  支付: ["支付", "结算"],
  结算: ["结算", "支付"],
  战头: ["战头", "战斗"],
  战斗: ["战斗", "战头"],
};

export type Relation = {
  id: string;
  kind: RelationKind;
  targetId: string;
  label?: string;
};

export type NodeGroup = "design" | "code" | "document";
export type NodeIcon = "doc" | "cart" | "api" | "clock" | "hub" | "flow" | "pay" | "box" | "truck";

export type NodeFace = {
  group: NodeGroup;
  subtitle: string;
  slug: string;
  icon: NodeIcon;
  source: string;
};

export type SourceRef = {
  path: string;
  kind: ContentKind;
  sampledHash: string;
  integrityHash: string;
  sourceRevision: string;
  chunkAnchor?: string;
  stale?: boolean;
};

export type OntologyObject = {
  objectId: string;
  objectType: ObjectType;
  title: string;
  properties: {
    status: ObjectStatus;
    summary: string;
    completion?: number;
    assignedTo?: string;
    priority?: string;
    dueDate?: string;
  };
  relations: Relation[];
  sources: SourceRef[];
  governance: {
    schemaVersion: string;
    status: "draft" | "committed";
    accessLevel?: AccessLevel;
  };
  face?: NodeFace;
  canvasSize?: { width: number; height: number };
  x: number;
  y: number;
};

export type ContentIdentity = {
  path: string;
  kind: ContentKind;
  size: number;
  sampledHash: string;
  integrityHash: string;
};

export type IdentityResult =
  | { ok: true; identity: ContentIdentity }
  | { ok: false; error: "EmptyFile" };

export type Diagnostic = {
  objectId?: string;
  field: string;
  message: string;
};

export type SearchHit = {
  objectId: string;
  title: string;
  score: number;
  reason: string;
};

export type TagGroup = {
  id: string;
  name: string;
  readOnly: boolean;
  tags: string[];
};

export type TagLibrary = {
  workSpaceId: string;
  groups: TagGroup[];
};

export type WorkspaceTab = {
  id: string;
  title: string;
  pinned: boolean;
  layout: LayoutId;
  query: string;
};

export type AcceptanceRow = {
  id: string;
  pass: boolean;
  detail: string;
};

export type OwlImport =
  | { ok: true; ids: string[] }
  | { ok: false; error: string; cycle?: string[] };

export const COMMANDS = [
  { id: "layout-free", label: "布局：Free Workflow Canvas", group: "layout" },
  { id: "layout-hierarchy", label: "布局：Hierarchy", group: "layout" },
  { id: "layout-mindmap", label: "布局：Mind Map", group: "layout" },
  { id: "layout-fishbone", label: "布局：Fishbone", group: "layout" },
  { id: "layout-timeline", label: "布局：Timeline", group: "layout" },
  { id: "search-focus", label: "检索：聚焦搜索框", group: "search" },
  { id: "goto-order", label: "转到：订单服务", group: "goto" },
  { id: "goto-pay", label: "转到：支付网关", group: "goto" },
  { id: "export-owl", label: "导出：校验 OWL 往返", group: "export" },
  { id: "help", label: "帮助：只读布局与验收", group: "help" },
] as const;

export type CommandId = (typeof COMMANDS)[number]["id"];

export const ROLES = ["guest", "member", "auditor", "designer", "developer", "admin"] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABEL: Record<Role, string> = {
  guest: "访客",
  member: "成员",
  auditor: "审计员",
  designer: "设计师",
  developer: "开发者",
  admin: "管理员",
};

export const ACCESS_LEVELS = ["public", "internal", "confidential", "restricted"] as const;
export type AccessLevel = (typeof ACCESS_LEVELS)[number];

export const ACCESS_LABEL: Record<AccessLevel, string> = {
  public: "公开",
  internal: "内部",
  confidential: "机密",
  restricted: "受限",
};

export const OP_AUTHS = [
  "confirm_each",
  "plan_only",
  "auto_accept_edit",
  "smart_approve",
  "full_access",
] as const;
export type OpAuth = (typeof OP_AUTHS)[number];

export const OP_AUTH_LABEL: Record<OpAuth, string> = {
  confirm_each: "逐次确认",
  plan_only: "仅规划",
  auto_accept_edit: "自动接受编辑",
  smart_approve: "智能批准",
  full_access: "完全访问",
};
