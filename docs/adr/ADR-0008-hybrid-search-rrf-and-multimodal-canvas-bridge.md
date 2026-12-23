# ADR-0008: 混合检索 RRF 流水线、JSON Canvas 1.0 与 ReactFlow/SimpleMindMap 桥接

- **Status**: Accepted
- **Date**: 2026-12-23
- **EvoSim Feature IDs**: `F3`, `F9`, `C19`, `C18`, `A5`, `B12`, `C1`
- **OpenSpec Change IDs**: `02-multimodal-canvas-layout-and-search`, `05-evolution-roles-bridge-plugins-and-memory`
- **Upstream Feature Source**: `/root/codespace/docs/feature/evosim-feature-analysis.md`
- **Upstream Provenance**: `knovum` ([https://github.com/madebyzan/knovum](https://github.com/madebyzan/knovum), MIT · `main` · `d9e0bf1`, `src-tauri/crates/spaces-knowledge/`, `src-tauri/crates/vector-index/`, `src-tauri/src/spaces/canvas_exchange/`, `src-tauri/src/spaces/structure/search.rs`), `spacedrive` ([https://github.com/spacedriveapp/spacedrive](https://github.com/spacedriveapp/spacedrive), Apache-2.0 · `main` · `c3523cc`, `core/src/ops/search/`, `crates/store/src/vectors.rs`), `mind-map` ([https://github.com/wanglin2/mind-map](https://github.com/wanglin2/mind-map), MIT · `main` · `5ee941d`, `simple-mind-map/src/layouts/`, `simple-mind-map/src/parse/`, `simple-mind-map/src/plugins/`), `tagspaces` Core ([https://github.com/tagspaces/tagspaces](https://github.com/tagspaces/tagspaces), AGPL-3.0 Core / `@tagspaces/*` MIT · `develop` · `c5c3aac`, excluding `tagspacespro/`, `src/renderer/services/search.ts`, `src/renderer/perspectives/{grid,list}/`, `src/renderer/services/thumbsgenerator.ts`)

---

## Context

EvoSim 的知识图谱与检索工作台（F3/F9/C18/C19/A5）同时面临两项高复杂度集成抉择：

1. **多策略混合检索规模化与权限一致**：2.x F3 要求模糊/语义/全文/图路径四合一检索且 500 节点重建 <30s，5.x C19 升级为三合一 + 结构化字段 + 对象查询（`type:`/`rel:`）+ 引用溯源，并强制满足 C16 检索期权限下推。纯前端 MiniSearch/Fuse.js 在千级节点、长文档片段与严格服务端权限过滤下力不从心。
2. **15 种图谱布局、标准画布交换与前端引擎统一**：F9 规定 ReactFlow 为统一渲染底座（12 种原生 + 3 种桥接；1k+ 节点切换 Cytoscape.js；仅第 15 种 `Free Workflow Canvas` 开放拓扑编辑），并需要开放的 `.canvas` 标准交换格式与 XMind/Markdown 互通。`mind-map`（SimpleMindMap）拥有成熟的 Mindmap/Timeline/Fishbone/Org 布局与双向解析，但其底层强绑定 `@svgdotjs/svg.js` 与单根树模型，不能直接取代 ReactFlow。

---

## Decision

确立 **「后端 Rust 混合检索 RRF 引擎 + JSON Canvas 1.0 标准交换 + 前端 ReactFlow 主画布 / SimpleMindMap 双阶段桥接与 Headless 抽取」** 协同架构：

```
+-----------------------------------------------------------------------------+
|  Frontend Workspace (React + ReactFlow + Cytoscape 1k+ threshold)           |
|  - Unified data-node-*/data-edge-* contract (NodePopup / Highlight / Story) |
|  - Free Workflow Canvas (editable DAG + Command.js Draft Undo)              |
|  - 14 Read-Only Semantic Layouts:                                           |
|      * Native RF: Flowchart/Graph/ER/Concept/State/Matrix/Cycle             |
|      * Mindmap/Timeline/VerticalTimeline/Fishbone/Org/Catalog:              |
|          Phase 1 (MVP): simple-mind-map readonly bridge + ExportXMind/PDF   |
|          Phase 2 (Std): Headless Layout Adapter -> RF {id, x, y, dir}       |
|  - Auxiliary Views: TagSpaces Core Grid/List + thumbsgenerator (pool=6)     |
|  - Instant Parse: mind-map parse/{markdownTo,toMarkdown,toTxt,xmind}.js     |
+-----------------------------------------------------------------------------+
                    |                                     |
        (Search / Goto / C19)                  (Import / Export .canvas)
                    v                                     v
+------------------------------------------+  +-------------------------------+
|  evosim-search (knovum + spacedrive)     |  | evosim-canvas-exchange        |
|  - Pre-filter: IndexScope (under /       |  | (Direct Port knovum)          |
|    not_under / except_under) + TagScope  |  | - JsonCanvasDocumentV1        |
|    + C16 governance.accessLevel          |  |   + extensions passthrough    |
|  - Parallel Recall (tokio::try_join!):   |  | - validation::validate        |
|      1. SQLite FTS5 trigram + unicode61  |  | - conversion::prepare (Group  |
|      2. LanceDB 0.42 vector_search       |  |   containment -> Sections)    |
|      3. Live GrepQuery (CancelOnDrop)    |  | - file_import (<=32MiB,       |
|      4. Graph BFS (find_relation_path)   |  |   idempotent digest, rollback)|
|  - RRF Fusion (RRF_K = 61.0) +           |  | - export::publish (atomic     |
|    pipeline::{order, window, narrow,     |  |   sync_all + rename)          |
|    page} deterministic tiebreaks         |  +-------------------------------+
|  - Output: Passages/Nodes + cite refs +  |
|    includeObjects (C18 graph backlink)   |
+------------------------------------------+
```

1. **后端多策略混合检索与权限下推（Adapt `knovum` `spaces-knowledge/` + `vector-index/` + `spacedrive` `ops/search/`）**：
   - **权限与作用域前置下推**：采纳 `spacedrive` 的 `IndexScope { under, not_under, except_under }` 与 `TagScope`（`include` 交集、`exclude` 并集），叠加 `knovum` `resolve_scope_node_ids`（`section_id`/`kind`/`tag`/`node_ids` 交集，硬排除 `credential`/`portal`）与 EvoSim `governance.accessLevel`，在词法、向量与实时扫描执行前即完成权限裁剪。
   - **并行双路 RRF 融合**：移植 `knovum` `retrieval/hybrid.rs` 与 `projection/search.rs`——`tokio::try_join!` 并行执行 SQLite FTS5 `trigram`（含短词 `search_substring` 兜底）与 `knovum-vector-index`（LanceDB 0.42 `KnowledgeVectorTable::vector_search`，代际 `generation_id` 隔离），使用 `rrf_rank_score(index) = 1.0 / (61.0 + index)` 融合；向量不可用或无 Embedding 额度时自动降级为纯词法结果，并支持 `CancellationToken` 中途取消。
   - **跨库单次嵌入复用与双输出模式**：多 Space/多域检索复用 `embed_search_query` 仅计算一次查询向量（上限 24 Space）；支持 `SearchOutputMode::{Passages, Nodes}` 与 `includeObjects`（对齐 C18 回溯本体对象高亮）以及 `validate_live_refs` 强制引用溯源。
   - **确定性分页与实时扫描**：移植 `spacedrive` `pipeline::{order, window, narrow, page}` 消除翻页与按键抖动（二级确定性 tiebreak：小写名 ASC → ID ASC），移植 `GrepQuery`（`CancelOnDrop` + 跳过二进制/>1 MiB 统计）与 `knovum` `search_structure_global`（支撑 B12 ⌘K 瞬时标题跳转），并以 `find_relation_path` BFS 支撑 F3/C19 `rel:` 图路径查询。
2. **JSON Canvas 1.0 标准画布交换协议（Direct Port `knovum` `canvas_exchange/`）**：
   - 将 `JsonCanvasDocumentV1`（含所有实体上的 `#[serde(flatten)] extensions` 字段）确立为 EvoSim 图谱标准交换格式，无损透传 `objectType`/`governance`/`layoutState`。
   - 完整保留 `validation::validate`（ID 唯一、安全整数坐标、`#` subpath、颜色校验）、`conversion::prepare`（Group 矩形包含推导、拒绝 <`240×160` 过小 Group 与歧义隶属）、`file_import`（32 MiB 上限、幂等收据摘要、`SpaceEditRevisionConflict` 与失败资产清理）以及 `export::publish`（`assets/<file>` 防穿越、`sync_all()` + `std::fs::rename` 原子替换）。
3. **ReactFlow 主画布与 SimpleMindMap 双阶段集成边界（`mind-map` MIT + `tagspaces` Core）**：
   - **硬约束**：ReactFlow 始终为 EvoSim 唯一主画布底座，严禁用 SimpleMindMap 替代 ReactFlow。
   - **Phase 1（2.x MVP 极速交付）**：直接引入 `simple-mind-map`（MIT）作为只读桥接面板承接带鱼头鱼尾美学的 `Fishbone` 与 `Mindmap`，同步 Direct Port 纯无 DOM 的 `parse/{markdownTo,toMarkdown,toTxt,xmind}.js` 支撑 A1 大纲解析与 A5 XMind/Markdown 双向互通，复用 `Export.js`/`ExportPDF.js`/`ExportXMind.js`。
   - **Phase 2（2.x 稳定 / 5.x C1 策略化）**：将 `MindMap.js`、`LogicalStructure.js`、`OrganizationStructure.js`、`CatalogOrganization.js`、`Timeline.js`、`VerticalTimeline.js`、`Fishbone.js`（+ `fishboneUtils.js`）中的 3-Pass 坐标计算剥离 `@svgdotjs/svg.js`，封装为实现 2.x `LayoutStrategy` 接口的 Headless Layout Adapter，直接向 ReactFlow 输出 `{ id, x, y, dir }` 节点坐标，统一 `data-node-*`/`data-edge-*` 交互、NodePopup 与 C15 路径回放。
   - **辅助资产视角**：在图谱附件/设计文档面板按需适配 `tagspaces` Core 的 `Grid`/`List` 视角（共享单 `IntersectionObserver` + O(1) `Set` 选中隔离）与 `thumbsgenerator.ts`（8 类格式 + `runInPool(limit=6)` + `AbortSignal`），并引入 MIT 包 `@tagspaces/tagspaces-search` 辅助纯前端即时过滤。

---

## Alternatives Considered

1. **全部检索下沉到前端（Fuse.js + MiniSearch + 浏览器端向量），不做 Rust 后端混合检索**
   - 缺点：无法在数据层强制执行 C16 RBAC 权限过滤（前端已拿到明文数据），大项目首次加载全量文档与向量内存开销大，且无法被外部 MCP 客户端共享同一套检索逻辑。
2. **直接用 SimpleMindMap 替换 ReactFlow 渲染脑图/树/时间轴并开放编辑**
   - 缺点：SimpleMindMap 强依赖单根树结构与 SVG DOM，无法表达一般 DAG / 环路依赖边，且会破坏 `Free Workflow Canvas` 唯一可编辑的布局边界与统一 `NodePopup`/搜索高亮交互契约。

---

## Consequences

- **Positive**：
  - 前后端搜索共用同一 RRF + 权限下推内核，满足 C16 零泄漏与 F3/C19 毫秒级响应；前端本地模糊筛选仍可对已加载视图节点做到 <10ms 即时响应。
  - 图谱具备开放生态互通能力（JSON Canvas 1.0 `.canvas` + XMind 2023/8 + Markdown），避免供应商锁定。
  - ReactFlow 统一画布与 SimpleMindMap 布局算法兼得：短期快速上线，中期无缝收口为纯坐标 `LayoutStrategy` 插件。
- **Negative**：
  - Phase 1 到 Phase 2 期间，桥接面板（Mindmap/Fishbone）与 ReactFlow 主画布存在短暂的渲染引擎双轨期。
- **Mitigations**：
  - 在 Phase 1 即强制通过统一 `GraphProjection` 适配器（单向只读投影）向桥接面板供数，禁止在桥接面板内直接写回节点状态，确保 Phase 2 切换 Headless Layout Adapter 时业务层零改造。

---

## Source-Verified Anchors

| 上游仓库 | 核验文件路径与行号 | 核心符号 |
|---|---|---|
| `knovum` | `src-tauri/crates/spaces-knowledge/src/projection/{search.rs:1-184, search_fusion.rs:1-125, search_lexical.rs:1-160, relations.rs:64-181}` | `SearchFilter`, `SearchOutputMode`, `search_knowledge_hybrid`, `embed_search_query`, `fuse_matches`, `aggregate_by_node`, `resolve_scope_node_ids`, `find_relation_path` |
| `knovum` | `src-tauri/crates/spaces-knowledge/src/retrieval/hybrid.rs:1-166`, `src-tauri/crates/vector-index/src/store.rs:1-250`, `src-tauri/src/spaces/structure/search.rs:1-110` | `rrf_rank_score` (`RRF_K = 61.0`), `reciprocal_rank_fusion`, `KnowledgeVectorIndex`, `KnowledgeVectorTable::vector_search`, `CompactionMode`, `search_structure_global` |
| `knovum` | `src-tauri/src/spaces/canvas_exchange/{contracts.rs:1-181, validation.rs:1-76, conversion/mod.rs:1-299, file_import.rs:1-112, import.rs:1-159, export/mod.rs:1-161}` | `JsonCanvasDocumentV1`, `JsonCanvasNodeV1`, `JsonCanvasEdgeV1`, `validation::validate`, `conversion::prepare`, `memberships`, `file_import::import`, `import::import_nodes`, `export::write`, `export::publish` |
| `spacedrive` | `core/src/ops/search/{pipeline.rs:1-91, tag_scope.rs:1-92, content/query.rs:1-176, grep/query.rs:1-307, semantic/query.rs:1-188}`, `crates/store/src/vectors.rs:988-1120` | `pipeline::{order, window, narrow, page}`, `TagScope`, `ContentSearchQuery`, `GrepQuery`, `IndexScope`, `SemanticSearchQuery`, `HybridSearch`, `sd_store::hybrid_search` |
| `mind-map` | `simple-mind-map/src/layouts/{Base.js, MindMap.js, LogicalStructure.js, OrganizationStructure.js, CatalogOrganization.js, Timeline.js, VerticalTimeline.js, Fishbone.js, fishboneUtils.js}`, `src/parse/{markdownTo.js, toMarkdown.js, toTxt.js, xmind.js}`, `src/plugins/{Export.js, ExportPDF.js, ExportXMind.js}` | `Base`, 7 布局类, `transformMarkdownTo`, `transformToMarkdown`, `parseXmindFile`, `transformToXmind`, `Export`, `ExportPDF`, `ExportXMind` |
| `tagspaces` Core | `src/renderer/services/{search.ts:29-58, thumbsgenerator.ts:122-1187}`, `src/renderer/hooks/ThumbGenerationContextProvider.tsx:68-116`, `src/renderer/perspectives/{grid,list,common}/` | `haveSearchFilters`, `generateThumbnailPromise`, `runInPool` (`limit=6`), `CellVisibilityProvider`, `CellView` |

---

## Compliance & Verification

1. **对应验收用例**：`TC-03`（F3 四合一搜索与过滤）、`TC-04`（增量更新 + 500 节点 <30s）、`TC-10`（F9 15 布局 + 1k+ 节点切换 Cytoscape）、`TC-15`（A5 多格式导出）、`TC-19`（C18 图谱回溯 + C19 三合一/对象查询/引用溯源）、`TC-23`（C1 `LayoutStrategy` 插件落地）。
2. **必过自动化测试**：
   - 混合检索确定性测试：验证 `pipeline::narrow` 分区窄化与全量分页结果完全一致；验证向量服务不可用时平滑降级为 FTS5 词法结果不报错；验证 `not_under` 权限过滤在候选阶段生效。
   - JSON Canvas 1.0 往返测试：导入含自定义 `extensions` 的 `.canvas` → 导出 `.canvas` → 重新校验，断言坐标、分组关系、边与扩展字段 100% 保真；超 32 MiB、非整数坐标、悬空边引用与非法资源路径全部拒绝。
   - 格式解析往返测试：Markdown 跳级标题与 XMind 2023/XMind8 双向解析单测通过。
3. **合规门禁**：`tagspaces` Core 的 `Grid`/`List` 移植时严禁引入 6 个 Pro 视角与 `Pro.exportAsCsv`（见 ADR-0001）。
