# Tasks: 02-multimodal-canvas-layout-and-search

## 1. Contracts & Strategy Interfaces

- [ ] 1.1 定义 2.x 预留策略接口 `LayoutStrategy`（布局策略）与 `SearchStrategy`（搜索策略），以及 `GraphLayoutState`、`SearchQuery`、`SearchResultItem`、`IndexScope`、`WorkspaceSessionSnapshot` 跨端契约。
- [ ] 1.2 定义 `goto` 深链 hash 语法与统一 `data-node-*` / `data-edge-*` 语义 DOM 契约。

## 2. Rust Core: Canvas Exchange, Vector Index & Hybrid Search

- [ ] 2.1 创建 `crates/evosim-canvas-exchange/`，直接移植 `knovum/src-tauri/src/spaces/canvas_exchange/{contracts.rs,validation.rs,conversion/mod.rs,file_import.rs,import.rs,export/mod.rs}`，实现 `.canvas` 校验、32 MiB 限制、幂等收据、几何分组推导与原子 `publish` 重命名。
- [ ] 2.2 创建 `crates/evosim-vector-index/`，直接移植 `knovum/src-tauri/crates/vector-index/src/store.rs:1-250`（`lancedb 0.42` + `arrow 59`），集成查询 embedding LRU 缓存（500 条 / TTL 1h）。
- [ ] 2.3 创建 `crates/evosim-search/`，融合 `knovum`（FTS5 `trigram`/`unicode61`、`search_knowledge_hybrid`、`RRF_K = 61.0`、`Passages`/`Nodes` 聚合、`find_relation_path` BFS、`search_structure_global`）与 `spacedrive`（`pipeline::{order,window,narrow,page}`、`TagScope`、`IndexScope`、`GrepQuery`），实现四合一（F3）与三合一/对象查询（C19）引擎。
- [ ] 2.4 实现 KAG 同义词概念词典扩展、Domain Mapping 业务域聚类、NL2Ontology 自然语言到 `type:`/`rel:←/→` 映射、`chunkType` 路由与结构化影响因子数值计算。
- [ ] 2.5 接入 `file-change` 文件监听触发 FTS5 与 LanceDB 增量更新，并保证无 Embedding API Key 时自动降级纯词法检索。

## 3. Web / Canvas / Multi-Window UI

- [ ] 3.1 实现 ReactFlow 主画布与 `LayoutManager`，落地 15 种布局（12 RF 原生 + Mermaid Sequence / Swimlane / Frappe Gantt 桥接），接入 `mind-map` 布局算法（MindMap/Timeline/VerticalTimeline/Fishbone/Org/Catalog），强制非 `Free Workflow Canvas` 布局只读。
- [ ] 3.2 实现 `>= 1,000` 节点自动切换 Cytoscape.js 引擎，保持视口坐标、选中态与搜索高亮同步。
- [ ] 3.3 在 `packages/web/src/vendor-agpl/tagspaces-core/` 移植 `thumbsgenerator.ts:122-1187`、`ThumbGenerationContextProvider.tsx:68-116`（`runInPool` limit=6 + `AbortSignal`）、`CellVisibilityContext.tsx`（共享 `IntersectionObserver`）与开源 `grid`/`list` 资产视图（彻底剔除 6 个 Pro 视角与 `Pro.exportAsCsv`），并安装 MIT 包 `@tagspaces/tagspaces-search@4.9.3`。
- [ ] 3.4 移植 `mind-map/simple-mind-map/src/core/command/KeyCommand.js` 并集成 `⌘K`/`Ctrl+P` 全局命令面板（B12：`layout`/`search`/`goto`/`export`/`help`）与焦点白名单隔离。
- [ ] 3.5 实现浏览器式多任务标签页、拖出独立子窗口与 SQLite 会话自动恢复（F10）。

## 4. Compliance & Verification Gates

- [ ] 4.1 运行零 `tagspacespro/` 污染与 Pro 视角排除扫描，确认未引入任何 Pro 视角、Pro Context Provider 或 `@tagspacespro/*` 依赖：
  ```bash
  ! grep -rnE "tagspacespro|GalleryPerspective|StreamPerspective|MapiquePerspective|KanBanPerspective|FolderVizPerspective|CalendarPerspective|exportAsCsv" packages/ crates/ package.json
  ```
- [ ] 4.2 执行 **TC-03 / TC-04 / TC-19** 测试：验证拼写容错（“战头系统”→“战斗系统”）、`type:/tag:/status:` 与 `rel:←/→` 过滤、KAG 概念对齐（“支付”→“结算”）、强制引用链、`file-change` 增量更新、500 节点重建 `<30s` 及 100 节点延迟基准。
- [ ] 4.3 执行 **TC-10** 测试：验证 15 种布局切换、只读边界、1,000 节点自动切换 Cytoscape.js、JSON Canvas 1.0 往返保真与原子导出回滚。
- [ ] 4.4 执行 **TC-22（B12）** 与 **TC-27（F10）** 测试：验证 ⌘K 命令面板快捷键隔离、标签拖拽/固定/中键关闭、独立子窗口拆出及重启恢复。

## 5. 评审回填（未闭合，本 Change 不可归档）

- [ ] 5.1 `pick_engine` 返回 `cytoscape` 之前，必须真正加载 Cytoscape.js，并在 1000 节点时保持视口与选中态。
- [ ] 5.2 嵌入缓存换成 LanceDB，或在规格里把内存缓存写成未接入。文件变更要触发增量索引。
- [ ] 5.3 浏览器标签页读写 SQLite `workspace_sessions`，重启后恢复。纯函数快照不算 F10 完成。
- [ ] 5.4 补独立子窗口。中键关闭和固定不可拆已经有纯函数，不能据此勾掉拖出窗口。

