# Design: 02-multimodal-canvas-layout-and-search

## Context

EvoSim 需要同时支持 15 种图谱语义布局（1k+ 节点切换 Cytoscape.js）、标准 `.canvas` 交换、高吞吐四合一/三合一混合检索（支持中文 trigram、向量 RRF 与实时 grep）以及流畅的多标签/命令面板桌面体验。本设计明确 ReactFlow 与 SimpleMindMap 的双层集成边界，并统一 Rust 侧向量库版本至 `lancedb 0.42` + `arrow 59`。

## Goals / Non-Goals

**Goals:**
- 以 ReactFlow（`@xyflow/react`）为唯一可编辑主画布（`Free Workflow Canvas`），通过 `LayoutManager` + `LayoutStrategy` 统一调度 15 种布局并满足 `data-node-*`/`data-edge-*` 一致交互契约。
- 落地 `evosim-canvas-exchange`（直接移植 `knovum` JSON Canvas 1.0 契约、校验、几何分组与原子发布）。
- 落地 `evosim-vector-index`（`lancedb 0.42`）+ `evosim-search`（融合 `knovum` FTS5 `trigram`/`unicode61` + RRF `K=61.0` + `validate_live_refs` 与 `spacedrive` 确定性分页 `pipeline.rs` + `TagScope` + `IndexScope` + 实时 `GrepQuery`）。
- 移植 `tagspaces` Core 的 `thumbsgenerator.ts`（6 并发池 + `AbortSignal`）与共享单一 `IntersectionObserver` 的 `grid`/`list` 资产视图（彻底排除全部 Pro 视角）。
- 移植 `mind-map` `KeyCommand.js` 实现 ⌘K 命令面板与终端/表单快捷键零冲突。

**Non-Goals:**
- 不实现外部 RAG 存储（由 ApiForge F3 提供）。
- 不实现草稿态编辑撤销栈（B8/B9 在 Change 03 中结合 `Command.js` 与 `backup.rs` 一并落地）。
- 不在前端用 SimpleMindMap 替代 ReactFlow 主画布。

## Architecture

```text
+-------------------------------------------------------------------------------+
|                     EvoSim Frontend (React + TypeScript)                      |
|  +------------------------+  +---------------------+  +--------------------+  |
|  | Multi-Window Shell     |  | Global Cmd Palette  |  | Asset Perspectives |  |
|  | (F10 Tabs / Detached   |  | (B12 Cmd+K / Ctrl+P |  | [Adapt: tagspaces] |  |
|  |  Windows + SessionDB)  |  |  KeyCommand.js)     |  | grid/ + list/ ONLY |  |
|  +-----------+------------+  +----------+----------+  | + thumbsgenerator  |  |
|              |                          |             +---------+----------+  |
|              v                          v                       |             |
|  +--------------------------------------------------------------+----------+  |
|  |                  LayoutManager (LayoutStrategy Registry)                |  |
|  |  +----------------------------------+  +-----------------------------+  |  |
|  |  | ReactFlow Primary Canvas (<1k)   |  | Bridged / Overflow Engines  |  |  |
|  |  | - Free Workflow Canvas (EDIT)    |  | - Cytoscape.js (>=1k nodes) |  |  |
|  |  | - Flowchart/Graph/ER/State/...   |  | - Mermaid (Sequence)        |  |  |
|  |  | - Headless mind-map Adapters:    |  | - Frappe Gantt (Gantt)      |  |  |
|  |  |   MindMap/Timeline/Fishbone/Org  |  | - Swimlane Container        |  |  |
|  |  +----------------+-----------------+  +-----------------------------+  |  |
|  +-------------------|-----------------------------------------------------+  |
+----------------------|--------------------------------------------------------+
                       | IPC / HTTP API (ts-rs 12 contracts)
                       v
+-------------------------------------------------------------------------------+
|                      EvoSim Rust Search & Canvas Core                         |
|  +---------------------------+   +-----------------------------------------+  |
|  | evosim-canvas-exchange    |   | evosim-search (SearchStrategy Registry) |  |
|  | [Direct Port: knovum]     |   | +---------------+   +-----------------+ |  |
|  | - JsonCanvasDocumentV1    |   | | SQLite FTS5   |   | evosim-vector-  | |  |
|  | - validation::validate()  |   | | trigram +     |   | index (LanceDB  | |  |
|  | - conversion::prepare()   |   | | unicode61     |   | 0.42 + LRU 500) | |  |
|  | - atomic publish/rename   |   | +-------+-------+   +--------+--------+ |  |
|  +---------------------------+   |         +--------+  +--------+          |  |
|                                  |                  v  v                   |  |
|                                  |     RRF Fusion (K=61.0) + Domain Map    |  |
|                                  |     + TagScope + IndexScope Pre-Filter  |  |
|                                  |     + GrepQuery + BFS Path + Citations  |  |
|                                  |     + pipeline::{order,window,narrow}   |  |
|                                  +-----------------------------------------+  |
+-------------------------------------------------------------------------------+
```

## Decisions

1. **ReactFlow 主画布 vs SimpleMindMap 双阶段边界**：
   - 短期（MVP）允许 `Fishbone` 与 `Mindmap` 经 `simple-mind-map` npm 包（MIT，`setMode('readonly')`）以只读桥接面板交付；中期将 `mind-map/simple-mind-map/src/layouts/{MindMap,Timeline,VerticalTimeline,Fishbone,OrganizationStructure,CatalogOrganization}.js` 的 3-Pass 坐标计算剥离 `@svgdotjs/svg.js`，封装为实现 `LayoutStrategy` 的 Headless 布局器直接输出 `{id, x, y, dir}` 喂给 ReactFlow，保证统一的 `data-node-*` 交互、NodePopup 与路径高亮。
2. **统一向量索引与混合融合架构**：
   - 选用 `knovum/src-tauri/crates/vector-index/src/store.rs:1-250`（`lancedb 0.42.1` + `arrow 59.3.3`，支持 `merge_insert`、`generation_id` 与压缩清理）而非 `spacedrive` 旧版 `lancedb 0.15`；融合 `knovum` `search_fusion.rs` 的 `RRF_K = 61.0` + `Passages`/`Nodes` 双视图与 `spacedrive/core/src/ops/search/pipeline.rs:1-91` 的稳定二级排序/窄化分页，及 `tag_scope.rs:1-92` + `IndexScope`（`under`/`not_under`/`except_under`）为 Change 03 的 C16 权限下推预留零修改接入点。
3. **中文容错检索方案**：
   - `knovum` 已有 `spaces_knowledge_fts`（`tokenize='trigram'`）与 `spaces_structure_title_fts`（`tokenize='unicode61'`），结合前端/检索层 `Fuse.js`（及 MIT 包 `@tagspaces/tagspaces-search@4.9.3`），天然覆盖中文拼写容错（如“战头系统”→“战斗系统”）与无空格子串匹配。
4. **高性能资产视角与缩略图控制**：
   - 移植 `tagspaces` Core 的 `CellVisibilityContext.tsx:L56-L133`（全网格共享单一 `IntersectionObserver`）、`CellView.tsx:L76-L354`（O(1) `Set` 选中隔离）及 `thumbsgenerator.ts:L122-L1187` + `runInPool(limit=6, signal)`，剥离 MUI/Redux 与全部 `Pro.*` 引用。
5. **JSON Canvas 1.0 原生保真**：
   - 直接移植 `knovum/src-tauri/src/spaces/canvas_exchange/`，借助 `#[serde(flatten)] pub extensions: BTreeMap<String, Value>` 透传 EvoSim `objectType`/`governance`/`layoutState`，保证与外部 JSON Canvas 1.0 工具互通无损。

## Risks / Trade-offs

- **风险 1（1,000 节点切换瞬时闪烁）**：ReactFlow 切换到 Cytoscape.js 时需保持视口中心坐标、缩放比例与当前选中/高亮节点集合同步，切换阈值通过配置项 `graph.engine_switch_nodes = 1000` 暴露便于调优。
- **风险 2（嵌入延迟抖动）**：语义检索受外部 Embedding API 延迟影响，严格启用 LRU 缓存（500 条 / TTL 1h）、`tokio::try_join!` 并行词法路，并在超时或无 Key 时自动降级纯词法结果。
- **风险 3（Pro 视角误引入）**：`tagspaces` 的 `perspectives/index.tsx` 同时注册了 6 个 Pro 视角，移植时严禁直接拷贝其注册数组，须新建仅注册 `grid` 与 `list` 的干净注册表。

## Migration / Compatibility

- `LayoutStrategy` 与 `SearchStrategy` 在 2.x 基座即定义为公开 Trait/Interface，默认注册内置实现；5.x `C1` 插件化直接实现同一接口，无需破坏性迁移。
