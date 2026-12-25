import type { LayoutId, NodeGroup } from "@/lib/evosim/types";

export type ThemeMode = "system" | "light" | "dark";
export type Locale = "zh" | "en";

const copy = {
  zh: {
    catalog: "节点目录",
    details: "节点详情",
    close: "关闭详情",
    source: "来源文件",
    related: "关联节点",
    search: "搜索节点或命令",
    about: "关于",
    aboutBody: "订单履约画布。层级树和思维导图只读，节点按设计、代码、文档分组。",
    export: "导出",
    readonly: "只读",
    editable: "可编辑",
    layout: "布局",
    simulate: "推演",
    evolve: "演化",
    theme: "主题",
    themeSystem: "跟随系统",
    themeLight: "浅色",
    themeDark: "深色",
    language: "语言",
    design: "设计",
    code: "代码",
    document: "文档",
    designNode: "设计节点",
    codeNode: "代码节点",
    documentNode: "文档节点",
    space: "星港零售",
    project: "订单履约",
    sourceLink: "获取源码",
    zoomOut: "缩小",
    zoomIn: "放大",
    fit: "适配",
    minimap: "缩略图",
    nodes: "个节点",
    rels: "条关系",
    closePanel: "关闭",
    clearMarks: "清除高亮",
    propagate: "推演当前节点",
    gaps: "缺口",
    workflow: "履约工作流",
    runPartial: "跑到创建订单",
    resume: "续跑",
    runWave4: "跑 Wave 4",
    runWave5: "跑 Wave 5",
    weakGen: "试一次低质量生成",
    genResult: "生成 result",
    external: "外部检索",
    queue: "提交任务",
    memory: "迁入记忆",
    image: "流式出图",
    noNode: "先选一个节点。",
    noPath: "无可传播影响路径",
    adopt: "采纳",
    pending: "待运行",
    done: "完成",
    noGaps: "没有开放缺口。",
    newTab: "新建标签",
    pinTab: "固定标签",
    closeTab: "关闭标签",
    grid: "网格",
    list: "列表",
    noHits: "没有命中",
    lexical: "语义未接通，按字面检索",
    suggestions: "只读建议",
    ignore: "忽略",
    handle: "处理",
    importCanvas: "导入 Canvas",
  },
  en: {
    catalog: "Catalog",
    details: "Details",
    close: "Close details",
    source: "Source file",
    related: "Related",
    search: "Search nodes or commands",
    about: "About",
    aboutBody: "Order fulfillment canvas. Tree and mind map are read-only. Nodes are grouped as design, code, and document.",
    export: "Export",
    readonly: "Read-only",
    editable: "Editable",
    layout: "Layout",
    simulate: "Simulate",
    evolve: "Evolve",
    theme: "Theme",
    themeSystem: "System",
    themeLight: "Light",
    themeDark: "Dark",
    language: "Language",
    design: "Design",
    code: "Code",
    document: "Document",
    designNode: "Design node",
    codeNode: "Code node",
    documentNode: "Document node",
    space: "Starport Retail",
    project: "Order fulfillment",
    sourceLink: "Source",
    zoomOut: "Zoom out",
    zoomIn: "Zoom in",
    fit: "Fit",
    minimap: "Minimap",
    nodes: "nodes",
    rels: "relations",
    closePanel: "Close",
    clearMarks: "Clear highlight",
    propagate: "Simulate selection",
    gaps: "Gaps",
    workflow: "Fulfillment workflow",
    runPartial: "Run until order created",
    resume: "Resume",
    runWave4: "Run Wave 4",
    runWave5: "Run Wave 5",
    weakGen: "Try a weak generation",
    genResult: "Generate result",
    external: "External search",
    queue: "Submit task",
    memory: "Import memory",
    image: "Stream image",
    noNode: "Select a node first.",
    noPath: "No propagation path",
    adopt: "Adopt",
    pending: "Pending",
    done: "Done",
    noGaps: "No open gaps.",
    newTab: "New tab",
    pinTab: "Pin tab",
    closeTab: "Close tab",
    grid: "Grid",
    list: "List",
    noHits: "No matches",
    lexical: "Semantic index is off. Using text match.",
    suggestions: "Read-only suggestions",
    ignore: "Ignore",
    handle: "Handle",
    importCanvas: "Import Canvas",
  },
} as const;

export type CopyKey = keyof typeof copy.zh;

const layouts: Record<LayoutId, { zh: string; en: string }> = {
  hierarchy: { zh: "层级树", en: "Tree" },
  mindmap: { zh: "思维导图", en: "Mind map" },
  free: { zh: "自由画布", en: "Free canvas" },
  radial: { zh: "径向", en: "Radial" },
  timeline: { zh: "时间轴", en: "Timeline" },
  fishbone: { zh: "鱼骨", en: "Fishbone" },
  org: { zh: "组织", en: "Org" },
  force: { zh: "力导", en: "Force" },
  circular: { zh: "环形", en: "Circular" },
  catalog: { zh: "目录", en: "Catalog" },
  swimlane: { zh: "泳道", en: "Swimlane" },
  sequence: { zh: "时序", en: "Sequence" },
  gantt: { zh: "甘特", en: "Gantt" },
  bipartite: { zh: "二分", en: "Bipartite" },
  concentric: { zh: "同心", en: "Concentric" },
};

const nodes: Record<string, { title: string; summary: string }> = {
  "settle-spec": {
    title: "Settlement spec",
    summary: "Fields the checkout page must collect: amount, discount, and invoice.",
  },
  "settle-page": {
    title: "Checkout page",
    summary: "The screen where a shopper confirms items, address, and payment method.",
  },
  "order-api": {
    title: "Create-order API",
    summary: "Accepts checkout submission, creates the order, and returns an order id.",
  },
  "timeout-policy": {
    title: "Timeout policy",
    summary: "Unpaid orders release held stock and close after the timeout.",
  },
  "order-service": {
    title: "Order service",
    summary: "Owns order creation, payment, and fulfillment. Holds stock on create and updates state after payment.",
  },
  "order-state": {
    title: "Order state machine",
    summary: "Transitions among unpaid, paid, fulfilling, and closed.",
  },
  "pay-gateway": {
    title: "Payment gateway",
    summary: "Charges the shopper and writes the payment result back.",
  },
  "stock-hold": {
    title: "Inventory hold",
    summary: "Reserves sellable stock on create and decrements it after payment.",
  },
  "ship-flow": {
    title: "Shipment flow",
    summary: "Creates a shipment and hands it to the warehouse after stock is decremented.",
  },
};

const relations: Record<string, string> = {
  规范: "spec",
  提交: "submit",
  查询: "query",
  创建: "create",
  约束: "constrain",
  更新: "update",
  调用: "call",
  锁定: "hold",
  扣减: "decrement",
  触发: "trigger",
  通知: "notify",
};

export function t(locale: Locale, key: CopyKey) {
  return copy[locale][key];
}

export function layoutLabel(locale: Locale, id: LayoutId) {
  return layouts[id][locale];
}

export function groupLabel(locale: Locale, group: NodeGroup) {
  if (group === "design") return t(locale, "design");
  if (group === "code") return t(locale, "code");
  return t(locale, "document");
}

export function nodeCopy(
  locale: Locale,
  objectId: string,
  fallback: { title: string; summary: string; group?: NodeGroup },
) {
  if (locale === "zh") {
    return {
      title: fallback.title,
      summary: fallback.summary,
      subtitle: fallback.group ? groupNode(locale, fallback.group) : "",
    };
  }
  const translated = nodes[objectId];
  return {
    title: translated?.title ?? fallback.title,
    summary: translated?.summary ?? fallback.summary,
    subtitle: fallback.group ? groupNode(locale, fallback.group) : "",
  };
}

function groupNode(locale: Locale, group: NodeGroup) {
  if (group === "design") return t(locale, "designNode");
  if (group === "code") return t(locale, "codeNode");
  return t(locale, "documentNode");
}

export function relLabel(locale: Locale, label: string) {
  if (locale === "zh") return label;
  return relations[label] ?? label;
}

export function readTheme(): ThemeMode {
  if (typeof localStorage === "undefined") return "system";
  const value = localStorage.getItem("evosim.theme");
  if (value === "light" || value === "dark" || value === "system") return value;
  return "system";
}

export function readLocale(): Locale {
  if (typeof localStorage === "undefined") return "zh";
  return localStorage.getItem("evosim.locale") === "en" ? "en" : "zh";
}

export function resolveDark(mode: ThemeMode, systemDark: boolean) {
  if (mode === "dark") return true;
  if (mode === "light") return false;
  return systemDark;
}
