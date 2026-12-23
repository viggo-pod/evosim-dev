# Proposal: 02-multimodal-canvas-layout-and-search

## Why

EvoSim 作为知识图谱中台，在节点超过 50 个后视觉扫描效率急剧下降，且单一树/流程图布局无法表达制造、研发与推演中的时间轴、因果鱼骨、概念域与自由工作流语义；同时跨项目检索、本地附件预览与多任务窗口管理缺少统一入口。本变更构建 EvoSim 的多布局图谱渲染底座、四合一/三合一混合检索引擎与浏览器式多任务命令工作台。

## What Changes

### In Scope
- **关联 EvoSim 功能编号与版本层**：
  - `F9`（2.x 知识图谱引擎与 15 种多布局渲染、1,000 节点切换 Cytoscape.js、JSON Canvas 1.0 双向交换、`LayoutStrategy` 预留、Grid/List 辅助资产视角与缩略图管线）
  - `F3`（2.x 图谱四合一搜索：模糊 + 语义 + 全文 + 图路径、`SearchStrategy` 预留、LRU 嵌入缓存、500 节点 <30s 重建）
  - `C19`（5.x 三合一全文/语义/对象检索：Domain Mapping 聚类、KAG 概念对齐同义词扩展、结构化字段检索与影响因子数值输出、`type:/rel:` 对象查询 + NL2Ontology、强制引用溯源 + `chunkType` 路由）
  - `F10`（2.x 浏览器式多任务窗口：拖拽排序/固定/中键关闭、拖出独立子窗口、会话自动恢复）
  - `B12`（4.x ⌘K / Ctrl+P 全局命令面板与快捷键冲突治理）
- 建立零 Tauri 耦合的 `evosim-vector-index`（LanceDB 0.42）、`evosim-search`（SQLite FTS5 `trigram`/`unicode61` + LanceDB RRF + 实时 `grep` + `TagScope` + 确定性分页）与 `evosim-canvas-exchange`（JSON Canvas 1.0）。
- 建立 ReactFlow 主画布 + `mind-map` 布局算法桥接/Headless 适配层 + `tagspaces` Core 缩略图与 `grid`/`list` 资产工作台。

### Out of Scope
- 检索期 RBAC / `governance.accessLevel` 权限过滤实现与 Space Grant 鉴权（由 `03-security-mcp-agent-write-and-checkpoints` 实现，本变更仅预留 `IndexScope` 权限下推插槽）。
- 草稿态节点编辑（B8）、提交修改 5 步工作流与 Checkpoint 回退（B9）（归属 `03-security-mcp-agent-write-and-checkpoints`）。
- Free Workflow Canvas 背后的 DAG 执行引擎（F4）与确定性影响传播算法（C13）（归属 `04-orchestration-simulation-and-llm-judge`）。
- 外部 RAG 检索消费（F8）与多格式项目导出（A5）（归属 `05-evolution-roles-bridge-plugins-and-memory`）。
- 任何 `tagspacespro/` 或 `@tagspacespro/*` 商业视角（Gallery/Stream/Mapique/KanBan/FolderViz/Calendar 永久禁止）。

## Capabilities

### New Capabilities
- `graph-engine-multi-layout`: 定义知识图谱导入落盘、15 种语义布局与只读/可编辑边界、1k+ 节点引擎切换、JSON Canvas 1.0 双向交换、`LayoutStrategy` 接口预留以及 Grid/List 资产视角与全格式缩略图管线。
- `semantic-hybrid-search`: 定义图谱四合一搜索（F3）、三合一+对象检索（C19）、RRF 混合融合与确定性分页、Domain Mapping 与 KAG 概念对齐、NL2Ontology 查询、强制引用溯源及 `SearchStrategy` 预留。
- `multi-window-workspace-ui`: 定义浏览器式多任务标签页、独立子窗口拆出与会话自动恢复（F10），以及统一 `⌘K`/`Ctrl+P` 全局命令面板与快捷键焦点隔离（B12）。

### Modified Capabilities
- 无。

## 4-Repo Reuse & License Compliance

> **上游需求基线**：`/root/codespace/docs/feature/evosim-feature-analysis.md`（`F9`、`F3`、`C19`、`F10`、`B12`、`TC-03`/`04`/`10`/`19`/`22`/`27`）

| 上游仓库 | GitHub 上游地址 | 许可证 | 复用策略 | 核验源码锚点 | 合规义务 |
|---|---|---|---|---|---|
| `knovum` (`main` · `d9e0bf1`) | [https://github.com/madebyzan/knovum](https://github.com/madebyzan/knovum) | **MIT** | `Direct Port` + `Adapt` | `src-tauri/src/spaces/canvas_exchange/{contracts.rs,validation.rs,conversion/mod.rs,file_import.rs,import.rs,export/mod.rs}`、`src-tauri/crates/vector-index/src/store.rs:1-250`、`src-tauri/crates/spaces-knowledge/src/projection/{search.rs,search_fusion.rs,search_lexical.rs,relations.rs}`、`src-tauri/crates/spaces-knowledge/src/retrieval/hybrid.rs:1-166`、`src-tauri/src/spaces/structure/search.rs:1-110` | 保留原 MIT `LICENSE` 与版权声明 |
| `spacedrive` (`main` · `c3523cc`) | [https://github.com/spacedriveapp/spacedrive](https://github.com/spacedriveapp/spacedrive) | **Apache-2.0** | `Adapt` | `core/src/ops/search/{pipeline.rs:1-91,tag_scope.rs:1-92,content/query.rs:1-176,grep/query.rs:1-307,semantic/query.rs:1-188}`、`crates/store/src/vectors.rs:988-1120` | 保留 `LICENSE`、`NOTICE` 及 §4(b) 修改说明；统一采用 `lancedb 0.42` + `arrow 59` |
| `mind-map` (`main` · `5ee941d`) | [https://github.com/wanglin2/mind-map](https://github.com/wanglin2/mind-map) | **MIT** | `NPM Dependency` + `Adapt` | `simple-mind-map/src/layouts/{Base.js,MindMap.js,LogicalStructure.js,OrganizationStructure.js,CatalogOrganization.js,Timeline.js,VerticalTimeline.js,Fishbone.js,fishboneUtils.js}`、`simple-mind-map/src/plugins/{Search.js,MiniMap.js}`、`simple-mind-map/src/core/command/KeyCommand.js:4-248` | 保留 `Copyright (c) 2021-2023 The MindMap Team` MIT 声明 |
| `tagspaces` Core (`develop` · `c5c3aac`) | [https://github.com/tagspaces/tagspaces](https://github.com/tagspaces/tagspaces) | **AGPL-3.0 Core** + `@tagspaces/*` **MIT** | `Direct Port` + `Adapt` + `NPM Dependency` | `src/renderer/services/thumbsgenerator.ts:122-1187`、`src/renderer/hooks/ThumbGenerationContextProvider.tsx:68-116`、`src/renderer/services/search.ts:29-58`、`src/renderer/perspectives/{grid,list,common}/*`、`src/renderer/perspectives/grid/hooks/CellVisibilityContext.tsx:56-133`；MIT 包 `@tagspaces/tagspaces-search@4.9.3` | **零 `tagspacespro/` 污染**：严格排除 6 个 Pro 视角、9 个 Pro Context Providers、`Pro.exportAsCsv` 等；EvoSim 遵守 AGPL-3.0 §13 |

## Acceptance Criteria & Test Coverage

- **TC-03 / TC-04（F3）**：输入“战头系统”容错命中“战斗系统”；`type:/tag:/status:` 过滤准确；点击结果图谱平移高亮且不干扰拖拽缩放；`file-change` 增量更新生效；查询 embedding 走 LRU 缓存（500 条 / TTL 1h）；500 节点全量重建 `< 30s`；100 节点下模糊 `< 10ms`、全文 `< 20ms`、语义 `< 200ms`、图路径 `< 5ms`。
- **TC-10（F9）**：导入项目正确落盘 `node-index.json` / `edges.json`；15 种布局自动推荐与手动切换生效；仅 Free Workflow Canvas 开放拓扑编辑；`>= 1,000` 节点自动切换 Cytoscape.js 引擎；JSON Canvas 1.0（`.canvas`）导入导出校验与原子写生效。
- **TC-19（C19）**：三合一检索 + Domain Mapping 概念域聚合 + KAG 概念对齐（搜“支付”命中“结算”）+ `type:`/`rel:`（含 `→`/`←` 方向）与 NL2Ontology 映射 + 强制来源引用链与 `chunkType` 路由。
- **TC-22（B12 部分）**：`⌘K` / `Ctrl+P` 统一命令面板覆盖布局切换、搜索、节点跳转（`goto` 深链）、导出与帮助，且不与输入框/终端快捷键冲突。
- **TC-27（F10）**：浏览器式标签页（拖拽/固定/中键关闭）、拖出独立子窗口与重启后会话自动恢复全部生效。

## Impact

- 新增 Rust crates：`crates/evosim-vector-index/`、`crates/evosim-search/`、`crates/evosim-canvas-exchange/`。
- 新增前端模块：ReactFlow + `LayoutManager`、SimpleMindMap 桥接/Headless 布局器、⌘K 全局命令面板、多窗口会话持久化与 `vendor-agpl/tagspaces-core/` 缩略图/Grid-List 资产视图。
