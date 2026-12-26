import { useMemo } from "react";
import { create } from "zustand";
import {
  acceptTags,
  associateRag,
  exportOwl,
  identityFromText,
  importOwl,
  markStale,
  rebindPath,
  recompute,
  runAcceptance,
  validateObject,
} from "@/lib/evosim/engine";
import { fromCanvas, materializeCanvas, type CanvasDocument } from "@/lib/evosim/engine/canvasExchange";
import { searchHybrid, type Doc } from "@/lib/evosim/engine/hybrid";
import { highlightThrough, relationHops } from "@/lib/evosim/engine/hops";
import { applyCloseGap } from "@/lib/evosim/engine/wave4";
import { readLocale, readTheme, type Locale, type ThemeMode } from "@/lib/evosim/i18n";
import { detachTab, isWorkspaceTab, readServerSession, readTabSession, readWindowId, reorderTabs, sessionRequest, windowHandoffKey, windowSearch } from "@/lib/evosim/tabs";
import {
  bindMcp,
  pushCheckpoint,
  rollbackPointer,
  runWave3Acceptance,
  takeSnapshot,
  tryWrite,
  visibleObjects,
  type Checkpoint,
} from "@/lib/evosim/engine/wave3";
import { ORDER_OBJECTS, ORDER_TAGS } from "@/lib/evosim/order";
import { TAG_LIBRARY, WORKSPACE_ID } from "@/lib/evosim/seed";
import type {
  AcceptanceRow,
  CommandId,
  Diagnostic,
  LayoutId,
  OntologyObject,
  OpAuth,
  RelationKind,
  Role,
  SearchHit,
  WorkspaceTab,
} from "@/lib/evosim/types";
import { LAYOUTS, OP_AUTH_LABEL, ROLE_LABEL } from "@/lib/evosim/types";

function diagnose(objects: OntologyObject[]): Diagnostic[] {
  return objects.flatMap((object) => validateObject(object, objects));
}

const initialObjects = recompute(ORDER_OBJECTS).map((item, i) => ({ ...item, x: (i % 3) * 224, y: Math.floor(i / 3) * 110 }));

const windowId = typeof location === "undefined" ? null : readWindowId(location.search);
const storageKey = windowId ? `evosim.tabs.${windowId}` : "evosim.tabs";
const savedTabs = readTabSession(typeof sessionStorage === "undefined" ? null : sessionStorage.getItem(storageKey));

function detachedTab(): WorkspaceTab | null {
  if (typeof location === "undefined" || typeof localStorage === "undefined") return null;
  const id = readWindowId(location.search);
  if (!id) return null;
  const raw = localStorage.getItem(windowHandoffKey(id));
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    return isWorkspaceTab(parsed) && parsed.id === id ? parsed : null;
  } catch {
    return null;
  }
}

const popped = savedTabs ? null : detachedTab();
const initialTabs: WorkspaceTab[] = popped
  ? [popped]
  : (savedTabs?.tabs ?? [{ id: "tab-order", title: "订单履约", pinned: true, layout: "hierarchy", query: "" }]);
const initialActive = popped?.id ?? savedTabs?.activeTabId ?? initialTabs[0]?.id ?? "tab-order";
const initialTab = initialTabs.find((tab) => tab.id === initialActive) ?? initialTabs[0];

type State = {
  canvasExtensions: Record<string, unknown>;
  positionsChanged: boolean;
  objects: OntologyObject[];
  tags: Record<string, string[]>;
  selectedId: string | null;
  layout: LayoutId;
  query: string;
  hits: SearchHit[];
  highlightedIds: string[];
  highlightHops: string[][];
  highlightStep: number;
  paletteOpen: boolean;
  searchFocusNonce: number;
  tabs: WorkspaceTab[];
  activeTabId: string;
  diagnostics: Diagnostic[];
  notice: string | null;
  ragStatus: string | null;
  owlText: string;
  acceptance: AcceptanceRow[];
  filePath: string;
  fileText: string;
  role: Role;
  opAuth: OpAuth;
  auditOk: boolean;
  confirmed: boolean;
  guardPath: string;
  guardText: string;
  guardRevision: number;
  draftText: string;
  draftDirty: boolean;
  agentBase: number;
  checkpoints: Checkpoint[];
  checkpointPointer: number;
  blockers: string[];
  conflictName: string | null;
  wave3: AcceptanceRow[];
  wave4Open: boolean;
  wave5Open: boolean;
  impactIds: string[];
  themeMode: ThemeMode;
  locale: Locale;
  select: (id: string | null) => void;
  setLayout: (layout: LayoutId) => void;
  setQuery: (query: string) => void;
  togglePalette: (open?: boolean) => void;
  runCommand: (id: CommandId) => void;
  moveNode: (id: string, x: number, y: number) => void;
  trySetTitle: (id: string, title: string) => void;
  trySetStatus: (id: string, status: OntologyObject["properties"]["status"]) => void;
  writeCloseGap: (id: string, assignedTo: string, priority: string, dueDate: string) => boolean;
  tryAddRelation: (fromId: string, kind: RelationKind, targetId: string, label?: string) => void;
  setObjectTags: (id: string, tags: string[]) => void;
  writeFile: (text: string) => void;
  acceptFileRevision: () => void;
  renameLinkedFile: () => void;
  touchLinkedFile: () => void;
  associateExternal: (text: string) => void;
  advanceHighlight: () => void;
  runChecks: () => void;
  checkOwl: () => void;
  checkCycle: () => void;
  importCanvas: (text: string) => void;
  openTab: () => void;
  closeTab: (id: string) => void;
  detachWindow: (id: string) => void;
  pinTab: (id: string) => void;
  activateTab: (id: string) => void;
  reorderTabs: (fromId: string, toId: string) => void;
  setRole: (role: Role) => void;
  setOpAuth: (opAuth: OpAuth) => void;
  setAuditOk: (auditOk: boolean) => void;
  setConfirmed: (confirmed: boolean) => void;
  setDraftText: (text: string) => void;
  commitDraft: () => void;
  rememberAgentBase: () => void;
  agentRace: (who: "a" | "b") => void;
  probePath: (path: string) => void;
  toggleBlocker: (id: string) => void;
  snapshot: () => void;
  rollback: (steps: number) => void;
  probeMcp: (bind: string, tls: boolean) => void;
  runWave3: () => void;
  toggleWave4: (open?: boolean) => void;
  toggleWave5: (open?: boolean) => void;
  setImpactIds: (ids: string[]) => void;
  setThemeMode: (mode: ThemeMode) => void;
  setLocale: (locale: Locale) => void;
};

const GUARD_PATH = "notes/design.md";
const GUARD_TEXT = "结算规则：对局结束后入账。";

function toSearchDoc(object: OntologyObject, tags: string[]): Doc {
  const revision = Number(object.sources[0]?.sourceRevision);
  return {
    id: object.objectId,
    title: object.title,
    text: object.properties.summary,
    type: object.objectType,
    tags,
    status: object.properties.status,
    domain: object.face?.group ?? "order",
    access: "internal",
    path: object.sources[0]?.path ?? `${object.objectId}.md`,
    revision: Number.isFinite(revision) && revision > 0 ? revision : 1,
  };
}

function viewFor(objects: OntologyObject[], tags: Record<string, string[]>, query: string, role: Role) {
  const visible = visibleObjects(objects, role);
  if (!query.trim()) return { hits: [], highlightedIds: [], highlightHops: [] as string[][], highlightStep: 0, ragStatus: null };
  const found = searchHybrid(
    visible.map((object) => toSearchDoc(object, tags[object.objectId] ?? [])),
    query,
    { vector: false, scope: { maxAccess: "internal" } },
  );
  const hits = found.hits.map((hit) => ({
    objectId: hit.id,
    title: hit.title,
    score: hit.score,
    reason: hit.citation.locator,
  }));
  const highlightHops = relationHops(visible, hits.map((hit) => hit.objectId));
  return { hits, highlightedIds: highlightThrough(highlightHops, 0), highlightHops, highlightStep: 0, ragStatus: null };
}

let restoredTabs: WorkspaceTab[] | undefined;

export const useEvosim = create<State>((set, get) => {
  if (!windowId && !savedTabs && typeof fetch === "function") {
    try {
      void fetch("/db/session/load", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ sessionId: "main" }),
      })
        .then((response) => response.json())
        .then((body: unknown) => {
          const session = readServerSession(body);
          // 用户已编辑、切换标签或打开深链接时，迟到的服务器响应不得覆盖当前状态。
          if (!session || get().tabs !== initialTabs || get().activeTabId !== initialActive) return;
          const active = session.tabs.find((tab) => tab.id === session.activeTabId) ?? session.tabs[0];
          if (!active) return;
          const state = get();
          restoredTabs = session.tabs;
          set({
            tabs: session.tabs,
            activeTabId: session.activeTabId,
            layout: active.layout,
            query: active.query,
            ...viewFor(state.objects, state.tags, active.query, state.role),
          });
        })
        .catch(() => {});
    } catch {
      // Keep the sessionStorage tabs already copied into memory.
    }
  }
  return {
  canvasExtensions: {},
  positionsChanged: false,
  objects: initialObjects,
  tags: { ...ORDER_TAGS },
  selectedId: "order-service",
  layout: initialTab?.layout ?? "hierarchy",
  query: initialTab?.query ?? "",
  ...viewFor(initialObjects, ORDER_TAGS, initialTab?.query ?? "", "developer"),
  paletteOpen: false,
  searchFocusNonce: 0,
  tabs: initialTabs,
  activeTabId: initialActive,
  diagnostics: diagnose(initialObjects),
  notice: null,
  owlText: "",
  acceptance: [],
  filePath: "design/order-service.md",
  fileText: "# 订单服务\n统一管理订单的创建、支付与履约。\n",
  role: "developer",
  opAuth: "auto_accept_edit",
  auditOk: true,
  confirmed: false,
  guardPath: GUARD_PATH,
  guardText: GUARD_TEXT,
  guardRevision: 1,
  draftText: GUARD_TEXT,
  draftDirty: false,
  agentBase: 1,
  checkpoints: [{ id: 1, label: "基线", text: GUARD_TEXT, revision: 1 }],
  checkpointPointer: 0,
  blockers: [],
  conflictName: null,
  wave3: [],
  wave4Open: false,
  wave5Open: false,
  impactIds: [],
  themeMode: readTheme(),
  locale: readLocale(),
  select: (id) => {
    if (id === null || visibleObjects(get().objects, get().role).some((item) => item.objectId === id)) {
      set({ selectedId: id });
    }
  },
  setLayout: (layout) =>
    set((state) => ({
      layout,
      notice: LAYOUTS.find((item) => item.id === layout)?.editable
        ? "Free Workflow Canvas：可以拖动节点。"
        : "该布局只读。只有 Free Workflow Canvas 可以改位置。",
      tabs: state.tabs.map((tab) => (tab.id === state.activeTabId ? { ...tab, layout } : tab)),
    })),
  setQuery: (query) =>
    set((state) => ({
      query,
      ...viewFor(state.objects, state.tags, query, state.role),
      tabs: state.tabs.map((tab) => (tab.id === state.activeTabId ? { ...tab, query } : tab)),
    })),
  togglePalette: (open) => set((state) => ({ paletteOpen: open ?? !state.paletteOpen })),
  runCommand: (id) => {
    const layout = id.startsWith("layout-")
      ? (id.replace("layout-", "") as LayoutId)
      : null;
    if (layout && LAYOUTS.some((item) => item.id === layout)) {
      get().setLayout(layout);
      set({ paletteOpen: false });
      return;
    }
    if (id === "search-focus") {
      set((state) => ({ paletteOpen: false, searchFocusNonce: state.searchFocusNonce + 1 }));
      return;
    }
    if (id === "goto-order" || id === "goto-pay") {
      get().select(id === "goto-order" ? "order-service" : "pay-gateway");
      set({ paletteOpen: false });
      return;
    }
    if (id === "export-owl") {
      get().checkOwl();
      set({ paletteOpen: false });
      return;
    }
    set({
      paletteOpen: false,
      notice: "除 Free Workflow Canvas 外，布局只读。验收按钮在右侧检查器。",
    });
  },
  moveNode: (id, x, y) => {
    if (get().layout !== "free") {
      set({ notice: "该布局只读，仅 Free Workflow Canvas 可改拓扑。" });
      return;
    }
    set((state) => ({
      positionsChanged: true,
      objects: state.objects.map((object) => (object.objectId === id ? { ...object, x, y } : object)),
    }));
  },
  trySetTitle: (id, title) => {
    const next = recompute(
      get().objects.map((object) => (object.objectId === id ? { ...object, title } : object)),
    );
    const diagnostics = diagnose(next);
    const blocked = diagnostics.some((item) => item.objectId === id && item.field === "title");
    if (blocked) {
      set({ diagnostics, notice: "标题未写入：校验未通过。" });
      return;
    }
    set({ objects: next, diagnostics, notice: null, ...viewFor(next, get().tags, get().query, get().role) });
  },
  trySetStatus: (id, status) => {
    const next = recompute(
      get().objects.map((object) =>
        object.objectId === id ? { ...object, properties: { ...object.properties, status } } : object,
      ),
    );
    set({
      objects: next,
      diagnostics: diagnose(next),
      ...viewFor(next, get().tags, get().query, get().role),
      notice: "状态已更新，父系统完成度已重算。",
    });
  },
  writeCloseGap: (id, assignedTo, priority, dueDate) => {
    let wrote = false;
    const objects = get().objects.map((object) => {
      if (object.objectId !== id) return object;
      const next = applyCloseGap(object, assignedTo, priority, dueDate);
      if (!next) return object;
      wrote = true;
      return next;
    });
    if (!wrote) return false;
    const next = recompute(objects);
    set({
      objects: next,
      diagnostics: diagnose(next),
      ...viewFor(next, get().tags, get().query, get().role),
      notice: "缺口已回写到本体。",
    });
    return true;
  },
  tryAddRelation: (fromId, kind, targetId, label) => {
    const next = get().objects.map((object) =>
      object.objectId === fromId
        ? {
            ...object,
            relations: [
              ...object.relations,
              { id: `tmp-${kind}-${targetId}`, kind, targetId, label },
            ],
          }
        : object,
    );
    const recomputed = recompute(next);
    const diagnostics = diagnose(recomputed);
    const blocked = diagnostics.some((item) => item.objectId === fromId && item.field.startsWith("relations"));
    if (blocked) {
      set({ diagnostics, notice: "关系被拒绝，已保持原图。" });
      return;
    }
    set({
      objects: recomputed,
      diagnostics,
      notice: "关系已写入。",
      ...viewFor(recomputed, get().tags, get().query, get().role),
    });
  },
  setObjectTags: (id, tags) => {
    const result = acceptTags(TAG_LIBRARY, WORKSPACE_ID, tags);
    set((state) => {
      const nextTags = { ...state.tags, [id]: result.accepted };
      return {
        tags: nextTags,
        ...viewFor(state.objects, nextTags, state.query, state.role),
        notice:
          result.rejected.length > 0
            ? `受控词表拒绝：${result.rejected.join("、")}`
            : "标签已写入工作区，不改文件哈希。",
      };
    });
  },
  writeFile: (text) => {
    const path = get().filePath;
    const identity = identityFromText(path, text);
    if (!identity.ok) {
      set({ notice: "空文件不能建立内容身份。" });
      return;
    }
    const objects = markStale(get().objects, path, identity.identity.integrityHash);
    const stale = objects.some((object) =>
      object.sources.some((source) => source.path === path && source.stale),
    );
    set({
      fileText: text,
      objects,
      notice: stale ? "文件内容已变，引用标记为过期。" : "文件已保存，内容哈希未变。",
    });
  },
  acceptFileRevision: () => {
    const path = get().filePath;
    const identity = identityFromText(path, get().fileText);
    if (!identity.ok) return;
    const objects = get().objects.map((object) => ({
      ...object,
      sources: object.sources.map((source) =>
        source.path === path
          ? {
              ...source,
              kind: identity.identity.kind,
              sampledHash: identity.identity.sampledHash,
              integrityHash: identity.identity.integrityHash,
              sourceRevision: identity.identity.integrityHash,
              stale: false,
            }
          : source,
      ),
    }));
    set({ objects, notice: "已接受新修订，引用与当前哈希对齐。" });
  },
  renameLinkedFile: () => {
    const from = get().filePath;
    const to = from.endsWith("-v2.md") ? from : "gdd/combat-v2.md";
    if (from === to) {
      set({ notice: "文件已经在新路径上。" });
      return;
    }
    const next = rebindPath(get().objects, from, to);
    set({
      objects: next,
      filePath: to,
      notice: "文件已改名。内容身份未变，引用已重绑。",
      diagnostics: diagnose(next),
    });
  },
  touchLinkedFile: () => {
    const text = get().fileText;
    const next = text.includes("修订一句") ? text : `${text}\n修订一句。\n`;
    get().writeFile(next);
  },
  associateExternal: (text) => {
    const visible = visibleObjects(get().objects, get().role);
    const result = associateRag(visible, get().tags, text);
    const highlightHops = result.status === "linked" ? relationHops(visible, result.objectIds) : [];
    set({
      highlightHops,
      highlightStep: 0,
      highlightedIds: highlightThrough(highlightHops, 0),
      ragStatus:
        result.status === "linked"
          ? `已关联 ${highlightHops[0]?.length ?? 0} 个本体对象，第 1 跳`
          : "未找到图谱关联",
      selectedId: result.objectIds[0] ?? null,
    });
  },
  advanceHighlight: () => {
    const hops = get().highlightHops;
    const step = get().highlightStep;
    if (hops.length === 0) return;
    if (step + 1 >= hops.length) {
      set({ ragStatus: "已到最后一跳" });
      return;
    }
    const next = step + 1;
    set({
      highlightStep: next,
      highlightedIds: highlightThrough(hops, next),
      ragStatus: `第 ${next + 1} 跳`,
    });
  },
  runChecks: () => set({ acceptance: runAcceptance(), notice: "验收已跑完，看右侧清单。" }),
  checkOwl: () => {
    const visible = visibleObjects(get().objects, get().role);
    const xml = exportOwl(visible);
    const back = importOwl(xml);
    if (!back.ok) {
      set({ owlText: xml, notice: `OWL 导入失败：${back.error}` });
      return;
    }
    const ids = new Set(back.ids);
    const missing = visible.filter((object) => !ids.has(object.objectId));
    set({
      owlText: xml,
      notice:
        missing.length === 0
          ? `OWL 往返通过，${back.ids.length} 个对象。`
          : `OWL 往返丢了 ${missing.length} 个对象。`,
    });
  },
  checkCycle: () => {
    const back = importOwl(`<rdf:RDF evosim:cycle="System>Module>System"/>`);
    set({
      notice: !back.ok
        ? `环已拒绝：${back.cycle?.join(" → ") || back.error}`
        : "环检测没有拦住导入。",
    });
  },
  importCanvas: (text) => {
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      set({ notice: "文档不合法" });
      return;
    }
    const result = fromCanvas(parsed, new TextEncoder().encode(text).length);
    if (!result.ok) {
      set({ notice: result.error });
      return;
    }
    const objects = materializeCanvas(parsed as CanvasDocument);
    if (!objects || get().draftDirty) {
      set({ notice: get().draftDirty ? "请先保存当前草稿。" : "仅支持包含有效文本节点及坐标的 Canvas。" });
      return;
    }
    if (get().positionsChanged && !window.confirm(get().locale === "zh"
      ? "导入会替换当前节点位置。继续导入？" : "Importing will replace current node positions. Continue?")) return;
    set({ objects, tags: {}, positionsChanged: false, selectedId: null, diagnostics: [], impactIds: [], ragStatus: null,
      wave4Open: false, wave5Open: false, owlText: "", canvasExtensions: result.extensions });
    get().setQuery("");
    get().setLayout("free");
    set({ notice: `已导入 ${objects.length} 个 Canvas 节点。可拖动节点并导出保存。` });
  },
  openTab: () =>
    set((state) => {
      const id = `tab-${crypto.randomUUID()}`;
      const prefix = state.locale === "en" ? "View" : "视图";
      let number = state.tabs.length + 1;
      while (state.tabs.some(item => item.title === `${prefix} ${number}`)) number++;
      const tab: WorkspaceTab = {
        id,
        title: `${prefix} ${number}`,
        pinned: false,
        layout: state.layout,
        query: state.query,
      };
      return { tabs: [...state.tabs, tab], activeTabId: id };
    }),
  closeTab: (id) =>
    set((state) => {
      const tab = state.tabs.find((item) => item.id === id);
      if (!tab || tab.pinned || state.tabs.length === 1) {
        return { notice: tab?.pinned ? "固定标签不能关。" : "至少留一个标签。" };
      }
      const tabs = state.tabs.filter((item) => item.id !== id);
      const active = state.activeTabId === id ? tabs[tabs.length - 1] : tabs.find((item) => item.id === state.activeTabId)!;
      return {
        tabs,
        activeTabId: active.id,
        layout: active.layout,
        query: active.query,
        ...viewFor(state.objects, state.tags, active.query, state.role),
      };
    }),
  detachWindow: (id) => {
    const state = get();
    const moved = detachTab(state.tabs, id);
    if (!moved.detached || moved.remaining.length === 0) {
      set({ notice: "固定标签不能拆出去。" });
      return;
    }
    const search = windowSearch(moved.detached.id);
    if (!search) return;
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(windowHandoffKey(moved.detached.id), JSON.stringify(moved.detached));
    }
    if (typeof window !== "undefined") {
      if (!window.open(search, `evosim-${moved.detached.id}`, "popup,width=960,height=720")) {
        set({ notice: "浏览器拦截了新窗口，标签已保留。" });
        return;
      }
    }
    const active = state.activeTabId === id ? moved.remaining[moved.remaining.length - 1] : moved.remaining.find((tab) => tab.id === state.activeTabId);
    if (!active) return;
    set({
      tabs: moved.remaining,
      activeTabId: active.id,
      layout: active.layout,
      query: active.query,
      notice: "已拆到新窗口。",
      ...viewFor(state.objects, state.tags, active.query, state.role),
    });
  },
  pinTab: (id) =>
    set((state) => ({
      tabs: state.tabs.map((tab) => (tab.id === id ? { ...tab, pinned: !tab.pinned } : tab)),
    })),
  activateTab: (id) => {
    const tab = get().tabs.find((item) => item.id === id);
    if (!tab) return;
    set({
      activeTabId: id,
      layout: tab.layout,
      query: tab.query,
      ...viewFor(get().objects, get().tags, tab.query, get().role),
    });
  },
  reorderTabs: (fromId, toId) => set((state) => ({ tabs: reorderTabs(state.tabs, fromId, toId) })),
  setRole: (role) => {
    const state = get();
    const visible = visibleObjects(state.objects, role);
    const visibleIds = new Set(visible.map((object) => object.objectId));
    set({
      role,
      owlText: "",
      selectedId: state.selectedId && visibleIds.has(state.selectedId) ? state.selectedId : null,
      ...viewFor(state.objects, state.tags, state.query, role),
      notice: `${ROLE_LABEL[role]}可见 ${visible.length}/${state.objects.length}。检索在打分前按密级过滤。`,
    });
  },
  setOpAuth: (opAuth) =>
    set({
      opAuth,
      notice: `操作授权：${OP_AUTH_LABEL[opAuth]}。`,
    }),
  setAuditOk: (auditOk) => set({ auditOk, notice: auditOk ? "审计可以落盘。" : "审计落盘失败，写入会被拒绝。" }),
  setConfirmed: (confirmed) => set({ confirmed }),
  setDraftText: (text) =>
    set({
      draftText: text,
      draftDirty: text !== get().guardText,
    }),
  commitDraft: () => {
    const state = get();
    const result = tryWrite({
      file: { path: state.guardPath, revision: state.guardRevision, text: state.guardText },
      path: state.guardPath,
      baseRevision: state.guardRevision,
      text: state.draftText,
      agentId: "user",
      role: state.role,
      opAuth: state.opAuth,
      auditOk: state.auditOk,
      confirmed: state.confirmed,
    });
    if (!result.ok) {
      set({ notice: result.reason, conflictName: result.conflictName ?? null });
      return;
    }
    const pushed = pushCheckpoint(
      state.checkpoints,
      state.checkpointPointer,
      { text: result.file.text, revision: result.file.revision },
      "提交草稿",
    );
    set({
      guardText: result.file.text,
      guardRevision: result.file.revision,
      draftText: result.file.text,
      draftDirty: false,
      checkpoints: pushed.history,
      checkpointPointer: pushed.pointer,
      conflictName: null,
      notice: `已提交，修订 ${result.file.revision}。草稿在提交前不改已落盘文本。`,
    });
  },
  rememberAgentBase: () => {
    const revision = get().guardRevision;
    set({ agentBase: revision, notice: `Agent A 记住修订 ${revision}。` });
  },
  agentRace: (who) => {
    const state = get();
    const file = { path: state.guardPath, revision: state.guardRevision, text: state.guardText };
    const baseRevision = who === "b" ? state.guardRevision : state.agentBase;
    const text = who === "b" ? `${state.guardText}\nB 抢先写入。` : `${state.guardText}\nA 的旧修订。`;
    const result = tryWrite({
      file,
      path: file.path,
      baseRevision,
      text,
      agentId: who === "b" ? "agent-b" : "agent-a",
      role: "developer",
      opAuth: "auto_accept_edit",
      auditOk: true,
    });
    if (!result.ok) {
      set({
        notice: `${who === "b" ? "Agent B" : "Agent A"}：${result.reason}`,
        conflictName: result.conflictName ?? null,
      });
      return;
    }
    const pushed = pushCheckpoint(
      state.checkpoints,
      state.checkpointPointer,
      { text: result.file.text, revision: result.file.revision },
      who === "b" ? "Agent B" : "Agent A",
    );
    set({
      guardText: result.file.text,
      guardRevision: result.file.revision,
      draftText: result.file.text,
      draftDirty: false,
      checkpoints: pushed.history,
      checkpointPointer: pushed.pointer,
      conflictName: null,
      notice: `${who === "b" ? "Agent B" : "Agent A"} 写入成功，修订 ${result.file.revision}。`,
    });
  },
  probePath: (path) => {
    const state = get();
    const file = { path, revision: 1, text: "probe" };
    const result = tryWrite({
      file,
      path,
      baseRevision: 1,
      text: "probe-next",
      agentId: "probe",
      role: state.role,
      opAuth: state.opAuth,
      auditOk: state.auditOk,
      confirmed: state.confirmed,
    });
    set({
      notice: result.ok ? `${path} 允许写入。` : result.reason,
      conflictName: result.ok ? null : (result.conflictName ?? null),
    });
  },
  toggleBlocker: (id) =>
    set((state) => ({
      blockers: state.blockers.includes(id)
        ? state.blockers.filter((item) => item !== id)
        : [...state.blockers, id],
    })),
  snapshot: () => {
    const state = get();
    const active = state.draftDirty ? [...state.blockers, "uncommitted_draft"] : state.blockers;
    const result = takeSnapshot(active);
    set({
      notice: result.ok
        ? "静默期通过，可以 VACUUM INTO。"
        : `快照被阻断：${result.blocker}。`,
    });
  },
  rollback: (steps) => {
    const state = get();
    const result = rollbackPointer(state.checkpoints.length, state.checkpointPointer, steps);
    if (!result.ok) {
      set({ notice: `回退 ${steps} 步越界，指针仍在 ${state.checkpointPointer}。` });
      return;
    }
    const point = state.checkpoints[result.pointer];
    if (!point) {
      set({ notice: "回退目标不存在。" });
      return;
    }
    set({
      checkpointPointer: result.pointer,
      guardText: point.text,
      guardRevision: point.revision,
      draftText: point.text,
      draftDirty: false,
      notice: `已回退到「${point.label}」，修订 ${point.revision}。`,
    });
  },
  probeMcp: (bind, tls) => {
    const result = bindMcp(bind, tls);
    set({ notice: result.ok ? `MCP 可以监听 ${bind}。` : result.reason });
  },
  runWave3: () => {
    const rows = runWave3Acceptance(get().objects, get().tags);
    const passed = rows.filter((row) => row.pass).length;
    set({ wave3: rows, notice: `Wave 3 验收 ${passed}/${rows.length}。` });
  },
  toggleWave4: (open) =>
    set((state) => {
      const wave4Open = open ?? !state.wave4Open;
      return { wave4Open, wave5Open: wave4Open ? false : state.wave5Open };
    }),
  toggleWave5: (open) =>
    set((state) => {
      const wave5Open = open ?? !state.wave5Open;
      return { wave5Open, wave4Open: wave5Open ? false : state.wave4Open };
    }),
  setImpactIds: (ids) => set({ impactIds: ids }),
  setThemeMode: (mode) => {
    localStorage.setItem("evosim.theme", mode);
    set({ themeMode: mode });
  },
  setLocale: (locale) => {
    localStorage.setItem("evosim.locale", locale);
    set({ locale });
  },
  };
});

export function useVisibleObjects() {
  const objects = useEvosim((state) => state.objects);
  const role = useEvosim((state) => state.role);
  return useMemo(() => visibleObjects(objects, role), [objects, role]);
}

// 同一窗口只发送最新待保存状态，避免旧请求后到覆盖新标签。
let pending: string | undefined;
let saving = false;
async function flushTabs() {
  if (saving) return;
  saving = true;
  while (pending) {
    const body = pending;
    pending = undefined;
    try {
      await fetch("/db/session", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body,
        signal: AbortSignal.timeout(5000),
      });
    } catch {
      // 离线时仍可从当前窗口恢复。
    }
  }
  saving = false;
}

function persistTabs(tabs: WorkspaceTab[], activeTabId: string) {
  if (typeof sessionStorage !== "undefined") {
    sessionStorage.setItem(storageKey, JSON.stringify({ tabs, activeTabId }));
  }
  if (windowId || tabs === restoredTabs || typeof fetch !== "function") return;
  pending = JSON.stringify(sessionRequest(tabs, activeTabId));
  void flushTabs();
}

useEvosim.subscribe((state, previous) => {
  if (state.tabs === previous.tabs && state.activeTabId === previous.activeTabId) return;
  persistTabs(state.tabs, state.activeTabId);
  restoredTabs = undefined;
});

export function layoutEditable(layout: LayoutId) {
  return LAYOUTS.find((item) => item.id === layout)?.editable ?? false;
}
