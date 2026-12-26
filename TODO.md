# EvoSim Master Engineering TODO (`TODO.md`)

> **项目形态**：100% 开源（组合发布许可证 **AGPL-3.0**） · **规格治理**：OpenSpec (`spec-driven`)
> **上游需求真源**：`/root/codespace/docs/feature/evosim-feature-analysis.md`
> **上游四仓参考地址**：
> - `knovum`（MIT · `main` · `d9e0bf1`）：[https://github.com/madebyzan/knovum](https://github.com/madebyzan/knovum)
> - `spacedrive`（Apache-2.0 · `main` · `c3523cc`）：[https://github.com/spacedriveapp/spacedrive](https://github.com/spacedriveapp/spacedrive)
> - `mind-map`（MIT · `main` · `5ee941d`）：[https://github.com/wanglin2/mind-map](https://github.com/wanglin2/mind-map)
> - `tagspaces`（AGPL-3.0 Core / `@tagspaces/*` MIT · `develop` · `c5c3aac`，严格排除 `tagspacespro/`）：[https://github.com/tagspaces/tagspaces](https://github.com/tagspaces/tagspaces)
> **本地核验矩阵与术语**：Rust 核心复用 [docs/reuse/rust-core-reuse-matrix.md](docs/reuse/rust-core-reuse-matrix.md) · 前端画布/标签复用 [docs/reuse/web-canvas-tag-reuse-matrix.md](docs/reuse/web-canvas-tag-reuse-matrix.md) · 术语表 [GLOSSARY.md](GLOSSARY.md)
> **关联文档**：路线图 [docs/roadmap/WAVES.md](docs/roadmap/WAVES.md) · 检查清单中心 [docs/checklists/README.md](docs/checklists/README.md) · PRD [docs/prd/PRD-evosim-master.md](docs/prd/PRD-evosim-master.md) & [docs/prd/PRD-4repo-reuse-blueprint.md](docs/prd/PRD-4repo-reuse-blueprint.md) · ADR [docs/adr/README.md](docs/adr/README.md)

---

## 优先级与依赖图例

- **优先级**：`[P0]` 架构红线/核心阻塞项 · `[P1]` 核心产品闭环与高复用交付 · `[P2]` 进阶扩展与体验增强
- **依赖标记**：`Depends:` 后列前置任务 ID（如 `W0-01`）或前置 Wave
- **关联标识**：每项显式绑定 `Change`（`01-..` 至 `05-..`）、`Capability`、`ADR`（`ADR-0001..0008`）、`Feature`（`F2-F10`/`A1-A5`/`B3`/`B8-B12`/`C1-C4`/`C13-C19`/`RBAC`/`LLM-as-Judge T1-T3`）及经一手核验的四仓源码锚点

## 归档判定（2026-12-24）

[本地逐项核验记录](docs/checklists/workbench-grok-review.md)涵盖 Wave 0–5。五个 OpenSpec Change 均不可归档。结构校验与产品功能验收分别记录。`openspec/specs/` 尚未同步 capability 规格。判定记录见 [openspec/changes/archive/README.md](openspec/changes/archive/README.md)。下面各 Wave 的「评审回填」是对照清单后仍未闭合的增量，不把已有内核行为勾成完成。

---

## Wave 0：规格基线、许可合规与 Rust/Web 工程骨架（Spec & Compliance Baseline）

> **目标**：冻结全量 OpenSpec 规格、8 份 ADR、主/复用 PRD、AGPL-3.0 合规门禁与零 Tauri 10-crate Rust Workspace + React/TS 前端脚手架，建立 CI 硬门禁。
> **关联 ADR**：`ADR-0001`、`ADR-0002` · **关联清单**：[CHECKLIST-agpl-license-compliance.md](docs/checklists/CHECKLIST-agpl-license-compliance.md)、[CHECKLIST-spec-and-acceptance-gates.md](docs/checklists/CHECKLIST-spec-and-acceptance-gates.md)

- [ ] `W0-01` `[P0]` **AGPL-3.0 开源许可与 `tagspacespro/` 零污染 CI 硬门禁** · `ADR: ADR-0001` · `Feature: Compliance` · `Depends: -`
  - 落盘仓库根 `LICENSE`（AGPL-3.0）、`NOTICE`（完整传播 `spacedrive/NOTICE` 文本）、`THIRD_PARTY_LICENSES/`（`knovum-MIT.txt`、`spacedrive-Apache-2.0.txt`、`mind-map-MIT.txt`、`tagspaces-AGPL-3.0.txt`、`tagspaces-MIT-packages.txt`）。
  - 在 CI 中配置静态扫描门禁，拦截任何 `tagspacespro/`、`@tagspacespro/tagspacespro`、`@tagspacespro/extensions`、`@tagspaces/tagspaces-pro-*`、`src/renderer/pro/index.ts`、`src/renderer/services/iap.ts`、`Pro.Perspectives`、`Pro.contextProviders`、`Pro.UI`、`Pro.exportAsCsv` 引用，并沿用 `knovum/deny.toml` 范式启用 `cargo-deny`。
  - 核验锚点：`tagspaces`: `LICENSING.md:L19-L51,L85-L91`, `package.json:L207-L209`, `release/app/package.json:L25-L27`；`spacedrive`: `NOTICE`；`knovum`: `LICENSE` (`d9e0bf1`)；`mind-map`: `LICENSE` (`5ee941d`)。
- [x] `W0-02` `[P0]` **OpenSpec 5 大 Change 与 15 个 Capability 严格校验闭环** · `Change: 01..05` · `ADR: ADR-0001..0008` · `Feature: All` · `Depends: -`
  - 完成全部 5 个 Change（`01-foundation-ontology-vdfs-and-tags` 至 `05-evolution-roles-bridge-plugins-and-memory`）四件套（`proposal.md`、`specs/*/spec.md`、`design.md`、`tasks.md`）并执行 `openspec validate --all --strict` 零错误通过。
- [x] `W0-03` `[P0]` **零 Tauri 10-Crate Rust Workspace 与版本代差统一初始化** · `ADR: ADR-0002` · `Feature: Platform` · `Depends: W0-01`
  - 创建 `evosim-rust/` Workspace（MSRV `1.95`），统一锁定 `sqlx 0.9`（弃用 `spacedrive` 的 `sqlx 0.8` + `sea-orm`）、`axum 0.8` + `rmcp 3.9`（升级 `spacedrive` `axum 0.7.9`）、`lancedb 0.42` + `arrow 59`（升级 `spacedrive` `lancedb 0.15` + `arrow 53.3`）、`ts-rs 12` + `schemars 1.2`（替代 `spacedrive` `specta`），引入 `blake3 1.8.5`（满足 Lance 15 的最低版本）、`globset 0.4.15`、`same-file`、`sha2`、`jsonschema 0.58.6`、`tokio-util`。
  - 预创建全部 10 个零 Tauri crate：`evosim-content-id`、`evosim-fs-guard`、`evosim-auth`、`evosim-storage-sqlite`、`evosim-vector-index`、`evosim-search`、`evosim-canvas-exchange`、`evosim-actions`、`evosim-judge`、`evosim-mcp-gateway`。
- [x] `W0-04` `[P0]` **React + TypeScript 前端工程与 AGPL 隔离目录初始化** · `ADR: ADR-0001, ADR-0002` · `Feature: Platform` · `Depends: W0-01`
  - 建立 `packages/web/`（React + TypeScript + `@xyflow/react`）与清晰许可边界目录 `packages/web/src/vendor-agpl/tagspaces-core/`（隔离 AGPL-3.0 移植源码）与 `packages/web/src/vendor-mit/mind-map/`。
  - 安装经核验的 MIT 包 `@tagspaces/tagspaces-common@4.8.9`、`@tagspaces/tagspaces-search@4.9.3`，并在前端「关于 / 设置」页挂接 AGPL-3.0 §13 `Corresponding Source` 源码获取入口。
- [ ] `W0-05` `[P1]` **2.x 四项策略扩展接口契约冻结** · `Change: 02, 04, 05` · `ADR: ADR-0002, ADR-0008` · `Feature: F9, F3, F5, F4, C1` · `Depends: W0-03, W0-04`
  - 冻结 `LayoutStrategy`、`SearchStrategy`、`AgentStrategy`、`WorkflowStepStrategy` 接口签名与 `ts-rs 12` 跨端类型导出流水线（2.x 仅提供默认实现，5.x `C1` 落地扩展）。

### 评审回填（未闭合，阻止把 Wave 0 当成已归档）

- [x] `W0-R1` `cargo-deny` 在 `.github/workflows/wave0.yml` 里执行。
- [x] `W0-R2` CI 安装 OpenSpec 后执行 `openspec validate --all --strict`。
- [x] `W0-R3` `lancedb` 由 `evosim-vector-index` 引用，`rmcp` 由 `evosim-mcp-gateway` 引用，`ts-rs` 与 `schemars` 由 `evosim-actions` 引用。
- [x] `W0-R4` 锁文件固定 `@tagspaces/tagspaces-common@4.8.9` 与 `@tagspaces/tagspaces-search@4.9.3`，没有 `@tagspacespro/*`。
- [x] `W0-R5` `scripts/negative-gate.sh` 在 CI 里跑负例。

---

## Wave 1：数据底座——本体对象、VDFS 内容身份与无锁标签（Foundation: Ontology, VDFS & Tags）

> **OpenSpec Change**：`01-foundation-ontology-vdfs-and-tags`
> **覆盖 Capability**：`ontology-vdfs-data-layer`
> **关联 ADR**：`ADR-0002`、`ADR-0003` · **覆盖功能**：`C17`、`C18`（基础层先行落地，支撑 2.x–5.x 全链路）

- [ ] `W1-01` `[P0]` **移植 `evosim-content-id` 双层 BLAKE3 内容身份与 27 类 `ContentKind`** · `Change: 01-foundation-ontology-vdfs-and-tags` · `ADR: ADR-0003` · `Feature: C17` · `Depends: W0-03`
  - Direct Port `spacedrive`: `core/src/domain/content_identity.rs:1-402`（`ContentIdentity`、`ContentKind` 27 类含 `Document=4`/`Code=6`/`Config=12`/`ModelEntry=25`/`Memory=26`、`ContentHashGenerator::{generate_content_hash, generate_integrity_hash, generate_sampled_hash_with_backend}`、`ContentHashError::EmptyFile`、58 KiB 采样 `MINIMUM_FILE_SIZE=100 KiB` + 1 MiB 流式完整校验）。
  - 剥离 `CoreContext`/`VolumeManager`，以轻量 `RangeReader` trait 接入本地文件系统与对象存储。
- [ ] `W1-02` `[P0]` **构建本体对象模型、三域 Schema 注册表与 SHACL/Zod 实时校验** · `Change: 01-foundation-ontology-vdfs-and-tags` · `ADR: ADR-0003` · `Feature: C17` · `Depends: W1-01`
  - 适配 `knovum`: `src-tauri/crates/spaces-knowledge/src/projection/object_types.rs:1-66`（`list_object_types`、`VALID_RELATION_KINDS` 10 类、`VALID_RELATION_STATUSES`）与 `src-tauri/crates/spaces-db/migrations/0001_spaces.sql:79-85,342-350`。
  - 实现 `node-index.json` → `Ontology Object`（`objectType`/`objectId`/`properties`/`relations`/`sources`/`governance`）与 `node-types.yaml`（`design`/`code`/`document` 三域、必填/枚举/关系基数 `1:1`/`1:N`/`0:N`、`computedProperties` 聚合表达式）实时校验；支持 OWL/RDF 往返序列化与环依赖检测。
- [ ] `W1-03` `[P0]` **构建 KAG 对象 ↔ 文本/代码双向互索引与引用活体校验** · `Change: 01-foundation-ontology-vdfs-and-tags` · `ADR: ADR-0003` · `Feature: C17, C18` · `Depends: W1-01, W1-02`
  - 适配 `knovum`: `src-tauri/crates/spaces-knowledge/src/grounding/citations/mod.rs:1-74`（`validate_live_refs`、`CurrentCitationRef`），将本体 `sources[]` 绑定至 `ContentIdentity.content_hash` + `integrity_hash`，确保文件移动/改名不断链。
- [ ] `W1-04` `[P1]` **移植工作区标签库、双模无锁标签存储、Zod 受控词表与 macOS 标签桥接** · `Change: 01-foundation-ontology-vdfs-and-tags` · `ADR: ADR-0001, ADR-0003` · `Feature: C17, A2` · `Depends: W0-04`
  - Direct Port `tagspaces` Core（**严禁 `tagspacespro/`**）：
    - `src/renderer/services/taglibrary-utils.ts:L14-L145`（`getTagLibrary`、`setTagLibrary`、`getAllTags` `workSpaceId` 隔离与 `ExtTagLibrary` 只读外库、`prepareTagGroupsForExport`、`exportTagGroups`、`getTagColors`），替换 `tsTagLibrary` → `evosimTagLibrary`、`tagspaces` 品牌字样 → `evosim`。
    - `src/renderer/services/zodObjects.ts:L19-L104`（`getZodTags` 受控枚举防幻觉、`ObjectSchema`、`imageDescriptionObj`、`getZodDescription`）。
    - `src/main/macUserTags.ts:L26-L94`（`parseMacUserTags`、`readMacOSTags` 经 `xattr` + `plutil` 绕开 `mdls`）。
  - Adapt `src/renderer/hooks/TaggingActionsContextProvider.tsx:L249-L985`（剥离 `geoTagging`/`dateTagging` Pro 门控）与 `src/renderer/utils/CommonLocation.ts:L1246-L1308`（`loadFileMetaDataPromise`、`loadDirMetaDataPromise`），支持文件名编码（经 MIT `@tagspaces/tagspaces-common/paths`）与 `.ts/` 边车 JSON 双模无锁标签，零修改原文件内容哈希。
- [ ] `W1-05` `[P1]` **实现外部 RAG 文档回溯图谱关联高亮管线（C18）** · `Change: 01-foundation-ontology-vdfs-and-tags` · `ADR: ADR-0003, ADR-0008` · `Feature: C18` · `Depends: W1-03, W2-03`
  - 适配 `knovum`: `src-tauri/src/spaces/agent_mcp_server/query/search.rs:116-144`（`enrich_search_response(include_objects)`）与 `src-tauri/crates/spaces-knowledge/src/retrieval/related/`（`retrieval::related::list`），实现外部 RAG 命中文档 → 互索引/概念对齐 → 本体对象清单 → 画布逐跳高亮；无关联明确提示不做空高亮。

### 评审回填（未闭合）

- [ ] `W1-R1` RDF 往返只接受本仓库写出的子集。任意 RDF/XML 会得到「无法解析」。这不是通用 OWL 解析器。
- [x] `W1-R2` 标签库按契约重写，不是 `taglibrary-utils.ts` 原文。`MAC_XATTR` 标为「未接入」，不调用 macOS `xattr`。
- [x] `W1-R3` 搜索与 Spec2Agent 外部命中支持关联可见节点，侧栏「下一跳」沿关系扩展。无关联时清除高亮并提示。
- [x] `W1-R4` `rebind_chunk` 在整文件哈希不变时保留文本块或代码块跨度。

---

## Wave 2：多模态画布、15 种布局、四合一/三合一搜索与多窗口（Canvas, Layout, Search & Windowing）

> **OpenSpec Change**：`02-multimodal-canvas-layout-and-search`
> **覆盖 Capability**：`graph-engine-multi-layout`、`semantic-hybrid-search`、`multi-window-workspace-ui`
> **关联 ADR**：`ADR-0008` · **覆盖功能**：`F9`、`F3`、`C19`、`F10`、`B12`

- [ ] `W2-01` `[P0]` **构建 ReactFlow 知识图谱引擎与 15 种多布局渲染（含 1k+ 节点 Cytoscape 切换）** · `Change: 02-multimodal-canvas-layout-and-search` · `ADR: ADR-0008` · `Feature: F9` · `Depends: W0-04, W0-05, W1-02`
  - 实现 `LayoutManager` 注册表与 15 种布局（12 种 ReactFlow 原生 + 3 种桥接：Sequence/Swimlane/Gantt），严格锁定仅第 15 种 `Free Workflow Canvas` 开放拓扑可视化编辑，其余 14 种保持只读语义切换；节点数超过 `1000` 自动切换 Cytoscape.js 引擎。
  - 实现 `node-index.json`、`edges.json`、`node-contents/{nodeId}.json` 持久化与 `data-node-*`/`data-edge-*` 统一语义交互契约（archify #1/#2/#3/#4/#8/#9/#12）。
- [ ] `W2-02` `[P0]` **集成 `mind-map` 树/时间轴/鱼骨布局与 `knovum` JSON Canvas 1.0 双向交换** · `Change: 02-multimodal-canvas-layout-and-search` · `ADR: ADR-0008` · `Feature: F9, A5` · `Depends: W2-01`
  - Direct Port `evosim-canvas-exchange` 自 `knovum`: `src-tauri/src/spaces/canvas_exchange/{contracts.rs:1-181, validation.rs:1-76, conversion/mod.rs:1-299, file_import.rs:1-112, import.rs:1-159, export/mod.rs:1-161}`（`JsonCanvasDocumentV1`、`extensions` 无损保留、32 MiB 上限、`SpaceEditRevisionConflict`、版本化原子 `publish()`）。
  - 集成 `mind-map`：`layouts/{Base.js:L7-L682, MindMap.js:L6-L417, LogicalStructure.js, OrganizationStructure.js, CatalogOrganization.js, Timeline.js:L6-L363, VerticalTimeline.js:L6-L437, Fishbone.js:L9-L567, fishboneUtils.js:L3-L248}` 与 `plugins/{AssociativeLine.js:L30-L765, OuterFrame.js:L50-L413}`——MVP 先以 `simple-mind-map` 只读桥接面板交付 `Mindmap`/`Fishbone`，稳定版剥离 `@svgdotjs/svg.js` 抽取 Headless Layout Adapter 输出 `{id, x, y, dir}` 驱动 ReactFlow。
- [ ] `W2-03` `[P0]` **移植 `evosim-vector-index`（LanceDB 0.42）与 `evosim-search` 混合检索引擎** · `Change: 02-multimodal-canvas-layout-and-search` · `ADR: ADR-0002, ADR-0008` · `Feature: F3, C19` · `Depends: W0-03, W1-02, W1-03`
  - Direct Port `knovum`: `src-tauri/crates/vector-index/src/store.rs:1-250`（`KnowledgeVectorIndex`、`KnowledgeVectorTable::vector_search`、`merge_insert`、`generation_id`、`CompactionMode`）。
  - Adapt `knovum`: `src-tauri/crates/spaces-knowledge/src/projection/{search.rs:1-184, search_fusion.rs:1-125, search_lexical.rs:1-160}`, `retrieval/hybrid.rs:1-166`, `src-tauri/src/spaces/structure/search.rs:1-110`（FTS5 `trigram` + `unicode61`、`RRF_K = 61.0`、`SearchOutputMode::{Passages, Nodes}`、`aggregate_by_node`、`search_structure_global`）。
  - Adapt `spacedrive`: `core/src/ops/search/{pipeline.rs:1-91, tag_scope.rs:1-92, content/query.rs:1-176, grep/query.rs:1-307, semantic/query.rs:1-188}`（确定性分页排序 `order`/`window`/`narrow`/`page`、`TagScope` 交并过滤、`GrepQuery` + `CancelOnDrop`、`IndexScope::{under, not_under, except_under}` 权限下推）。
  - 集成前端四合一 `SearchOrchestrator`（模糊 Fuse.js / `@tagspaces/tagspaces-search` `<10ms` + 全文 MiniSearch/FTS5 `<20ms` + 语义 Embedding LRU 500/1h `<200ms` + 图路径 BFS/DFS `<5ms`；500 节点重建 `<30s`；`file-change` 增量更新）及 5.x `C19`（Domain Mapping 聚类 + KAG 同义词概念对齐 + `type:/rel:` 对象查询 + NL2Ontology + 结构化字段过滤 + 强制来源引用链 + `chunkType` 路由）。
- [ ] `W2-04` `[P1]` **移植本地资产 Grid/List 双视图与全格式离屏缩略图管线** · `Change: 02-multimodal-canvas-layout-and-search` · `ADR: ADR-0001, ADR-0008` · `Feature: F9, F8, C4` · `Depends: W0-04, W1-04`
  - Direct Port `tagspaces` Core（剥离全部 `Pro.*` 分支与 `Pro.exportAsCsv`）：`src/renderer/services/thumbsgenerator.ts:L122-L1187`（`generateThumbnailPromise`、`resizeImg`、`extractPDFcontent`、`isBlankCanvas`、8 类格式与 30MB 上限）、`src/renderer/hooks/ThumbGenerationContextProvider.tsx:L68-L116`（`runInPool` `limit=6` + `AbortSignal`）、`src/renderer/perspectives/grid/hooks/CellVisibilityContext.tsx:L56-L133`（单实例 `IntersectionObserver`）。
  - Adapt `src/renderer/perspectives/common/CellView.tsx:L76-L354`（O(1) `Set` 选中隔离 + Shift/Ctrl 多选）、`SortedDirContextProvider.tsx:L55-L142`、`grid/` 与 `list/components/RowCell.tsx:L88-L250` 改用 EvoSim UI 组件库（去除 MUI/Redux）。
- [ ] `W2-05` `[P1]` **实现浏览器式多任务窗口（F10）与 ⌘K 全局命令面板（B12）** · `Change: 02-multimodal-canvas-layout-and-search` · `ADR: ADR-0008` · `Feature: F10, B12` · `Depends: W2-01, W2-03`
  - 实现标签页拖拽/固定/中键关闭、标签拖出独立子窗口与会话自动恢复（参考 `cherry-studio` #4 + `gloomberb` #11 + `tagspaces` `TS.BroadcastMessage` / `utils-io.ts:L1128`）。
  - Adapt `mind-map`: `simple-mind-map/src/core/command/KeyCommand.js:L4-L248`（`editNodeClassList` 输入焦点白名单防劫持、`save`/`restore` 快捷键栈）与 `simple-mind-map/src/plugins/Search.js:L12-L325`（只读态高亮游标）集成至 `⌘K` 命令面板（`layout`/`search`/`goto`/`export`/`help`）并与 `knovum` `search_structure_global` 对接。

### 评审回填（未闭合）

- [x] `W2-R1` ReactFlow 支持小图，节点数达到 1000 时切换 Cytoscape.js。自由布局支持拖动。项目加载后按规模和连边推荐初始布局。
- [ ] `W2-R2` 项目每 500ms 轮询，按文件元数据复用未变正文，变更后重建图视图。问号查询使用 hash-32 和进程内 LRU，仍需接入真实嵌入及 LanceDB 增量持久化。
- [x] `W2-R3` 浏览器通过 `POST /db/session` 与 `POST /db/session/load` 读写 `workspace_sessions`。服务不在时退回 `sessionStorage`。
- [x] `W2-R4` 未固定标签用 `window.open` 拆到新浏览器窗口。固定标签拆不出去。这不是独立桌面壳。

---

## Wave 3：安全护栏、多 Agent 并发写保护与草稿-提交-静默快照（Security, MCP, Agent Write & Checkpoints）

> **OpenSpec Change**：`03-security-mcp-agent-write-and-checkpoints`
> **覆盖 Capability**：`security-rbac-mcp-guardrails`、`multi-agent-parallel-collab`、`draft-commit-checkpoint`
> **关联 ADR**：`ADR-0004`、`ADR-0005`、`ADR-0006` · **覆盖功能**：`RBAC`、`C16`、`B11`、`F5`、`B8`、`B9`

- [ ] `W3-01` `[P0]` **构建 `evosim-auth` 三维授权模型、零缓存验权与 Fail-Closed 审计** · `Change: 03-security-mcp-agent-write-and-checkpoints` · `ADR: ADR-0004` · `Feature: RBAC, C16` · `Depends: W0-03, W1-02`
  - Adapt `knovum`: `src-tauri/crates/spaces-db/src/authorization/{mod.rs:1-74, grant.rs:1-130, scope.rs:1-239}`（`AuthorizationContext`、`PrincipalKind::{User, BuiltinAgent, ExternalAgent}`、`RunScope::{Space, Application}`、`require_read`/`require_action`/`require_write_target`/`require_run_control`、`LOCAL_USER_GRANT_TTL_MS` 7d / `EXTERNAL_AGENT_GRANT_TTL_MS` 8h）与 `src-tauri/src/spaces/actions/discovery/policy.rs:1-82`（`ExternalMcpPolicy::allows_action` 元数据动态投影）。
  - Adapt `spacedrive`: `core/src/ops/grants/{authorize.rs:1-450, audit.rs:1-160}`（零缓存实时 `grants::authorize`、`authority_epoch` 纪元围栏 `retire`/`fence`、**Fail-Closed 审计落盘失败拒绝服务**、`grant_audit_tally` 分钟级聚合防洪泛、`RETENTION_ROWS = 1,000,000` / `RETENTION_DAYS = 30` 自动裁剪）。
  - 落地六角色 RBAC（访客/成员/审计员/设计师/开发者/管理员）× 数据可见范围（`governance.accessLevel` 下推至 `evosim-search` `IndexScope` 与 SQL `WHERE`，检索期即刻过滤）× 五档操作授权（逐次确认 HITL / 仅规划 / 自动接受编辑 / 智能批准 / 完全访问）。
- [ ] `W3-02` `[P0]` **构建 `evosim-mcp-gateway` Dual-Mode MCP 与传输层纵深防御** · `Change: 03-security-mcp-agent-write-and-checkpoints` · `ADR: ADR-0004` · `Feature: C16, F4, A5` · `Depends: W3-01`
  - Adapt `knovum`: `src-tauri/src/spaces/agent_mcp_server/{mod.rs:1-223, session_mode.rs:11-50, access.rs:1-79, read_tools.rs:1-101, run_tools.rs:1-105, action_tools/mod.rs:1-310, transport.rs:1-26}` 与 `src-tauri/src/local_gateway/{mcp_routes.rs:1-297, audit.rs:1-133}`（`SpaceMcpServer`、`McpSessionMode::{AgentTurn, ExternalClient}`、`McpServicePool` 按 `policy_digest` 缓存与 `CancellationToken::cancel()` 驱逐、RFC 9728 OAuth 挑战、`OriginPolicy::DenyAll`、`validate_host`）。
  - Direct Port + Adapt `spacedrive`: `core/src/service/agent_mcp/{mod.rs:1-559, limits.rs:1-160}`（禁止 `0.0.0.0`/`::` 通配符绑定、非 loopback 强制 TLS 1.2/1.3、仅 loopback 直连允许写能力、`Limits`：4 会话/Grant、4 并发/Grant、32 全局并发、`Bucket` 10 req/s 突发 30、`ByteWindow` 256 MiB/h 块读 8 GiB/h、30s 超时、20 次失败锁定 5 分钟、`grep` 互斥独占）；商标头统一替换为 `x-evosim-*`。
- [ ] `W3-03` `[P0]` **移植 `evosim-fs-guard` 并发写隔离、乐观锁、受保护路径黑名单与预检回退** · `Change: 03-security-mcp-agent-write-and-checkpoints` · `ADR: ADR-0004, ADR-0005` · `Feature: F5, B8, B9, C16` · `Depends: W0-03, W1-01`
  - Direct Port `spacedrive`:
    - `core/src/ops/grants/{scope.rs:1-250, protect.rs:1-313}`（`PROTECTED_NAMES`: `.git`/`AGENTS.md`/`CLAUDE.md`/`SKILL.md` 及 8.3 短文件名、`DEFAULT_PATTERNS`: `GEMINI.md`/`AGENT.md`/`.cursor/rules/**`/`.github/workflows/**`/`.env*`、`scope::fold` 剥离 ADS 与零宽 Unicode、`Protection` 嵌套空间单调继承、`no_protected_descendant`、TOCTOU `still_inside()` 句柄复验）。
    - `core/src/ops/agent_write/{mod.rs:1-313, conflict.rs:1-83, state.rs:1-296}`（`WriteTurn` 串行写令牌、`Precondition { revision, content_hash }`、`WriteError::{Stale, PreconditionRequired, Exists, Partial, Cancelled, Placeholder}`、目录 `listing_hash`、`conflict_name` 生成 `name (agent conflict N).ext` 保扩展名）。
  - Adapt `core/src/ops/agent_write/ops.rs:1-1089` & `core/src/ops/files/undo/preflight.rs:1-120`（`StagedReceive` 暂存原子替换 + `trash::trash` 写前备份与失败恢复、`Effect::{Created, Replaced, Moved, Trashed, Attributes}` 日志、`FileUndoAction::validate` 检出 `CHANGED`/`OCCUPIED`/`IRREVERSIBLE`）。
  - 集成多 Agent 并行工作流：子树锁（`lock/*.lock`）、worktree 隔离（`GDDWEAVER_WORKTREE_ROOT`）、`merge-queue.json` 合并队列、多 CLI 协同能力标签/推荐不强制场景选择（失败重试 2 次降级单 Agent）以及前端 `mind-map` `plugins/Cooperate.js:L13-L284`（`Y.Doc`/`Y.Map` 协同锁定与头像感知）。
- [ ] `W3-04` `[P0]` **移植 `evosim-storage-sqlite` 静默期快照门禁与 FTS5 重建对齐引擎** · `Change: 03-security-mcp-agent-write-and-checkpoints` · `ADR: ADR-0006` · `Feature: B9, F3, A5` · `Depends: W0-03, W2-03`
  - Direct Port + Adapt `knovum`: `src-tauri/src/spaces/backup.rs:1-125` & `src-tauri/src/backup/database.rs:1-155`（`reserve_maintenance()` 四子系统维护锁、`assert_quiescent()` 13 项优先级运行态 blocker 检查且允许未发送草稿通过、拒绝符号链接数据库、`PRAGMA integrity_check`、`_sqlx_migrations` 校验、`VACUUM INTO ?`、`reindex_search()` 重建 `spaces_structure_title_fts`/`spaces_knowledge_fts`、`assert_search_aligned()` 零容忍断言、`fingerprint()`/`restorable()`/`upgrade()` 迁移前缀校验）。
- [ ] `W3-05` `[P0]` **实现 B8 草稿态编辑、B9 提交 5 步 AI 工作流与双通道 Checkpoint 回退** · `Change: 03-security-mcp-agent-write-and-checkpoints` · `ADR: ADR-0005, ADR-0006` · `Feature: B8, B9` · `Depends: W2-01, W3-03, W3-04`
  - Direct Port + Adapt `mind-map`: `simple-mind-map/src/core/command/Command.js:L12-L259`（改造为 ReactFlow Draft Store：节流快照、去重、n 步 `back(step)`/`forward(step)` 越界拦截、`pause`/`recovery` 批处理、`emitDataUpdatesEvent` 惰性 `create`/`update`/`delete` 节点级 Diff 明细）与 `Render.js:L243-L378`、`RichText.js:L46-L884`（IME 组合态保护）。
  - 实现草稿不落盘/不触发 AI 工作流、提交时 `base_revision` + `Precondition` 乐观锁冲突检测、点击「提交修改」触发 5 步 AI 工作流（影响范围检查 → Schema 校验更新 JSON → Gap 分析 → 节点变化数值总结 → RAG/OAG 联动更新报告）、worktree 隔离、Canonical Diff 侧边栏溯源、前端直接回退 + 后端 cache 指针 n 步回退与越界拦截。
- [ ] `W3-06` `[P1]` **实现 B11 多模型管理 Admin Panel 与 BYOK 客户端凭据加密** · `Change: 03-security-mcp-agent-write-and-checkpoints` · `ADR: ADR-0001, ADR-0004` · `Feature: B11, RBAC` · `Depends: W3-01, W0-04`
  - Direct Port `tagspaces` Core: `src/renderer/services/secure-crypto.ts:L157-L250`（PBKDF2 600k + AES-256-GCM 及 CBC-HMAC 降级）与 `src/renderer/services/export-import-validators.ts:L129-L144,L303-L368`（`locationsHaveCredentials`、`evaluatePasswordStrength`）。
  - 实现按租户隔离的服务端多模型注册表、`/admin` 管理面板（按 RBAC 开放，管理模型/配额/访问码/可观测）与 BYOK（OpenAI 兼容自定义端点），参考 `knovum` `RequestedModelTarget`（`spaces/actions/mod.rs:193-212`）。

### 评审回填（未闭合）

- [x] `W3-R1` 原有 open_worktree 提供目录隔离。独立 evosim-agent 调用 git worktree，持有子树锁并自动将未提交的路径冲突入队。支持按场景推荐、手选 CLI、模型分层、超时后两次重试及单代理降级。该工具仅运行受信命令。
- [x] `W3-R2` 审计写入失败时 `authorize_write` 返回 `AuditFailed`，已认证请求不再继续。
- [ ] `W3-R3` `issue_token` / `accept_issued` 能签发并校验本地令牌。没有 OAuth 发牌服务器，也没有对外监听套接字。
- [x] `W3-R4` `submit_steps(true)` 依次执行影响范围、结构校验、缺口分析、变化总结、联动报告。结构不合法时一步都不跑。
- [x] `W3-R5` 四把维护锁会挡住快照。打开数据库前拒绝符号链接。

---

## Wave 4：编排引擎、确定性推演、动作闭环、质量追溯与 LLM-as-Judge（Orchestration, Simulation & Judge）

> **OpenSpec Change**：`04-orchestration-simulation-and-llm-judge`
> **覆盖 Capability**：`workflow-dag-orchestration`、`gap-detection-action-loop`、`sandbox-simulation-engine`、`quality-traceability-judge`
> **关联 ADR**：`ADR-0007`、`ADR-0008` · **覆盖功能**：`F4`、`F6`、`C14`、`F2`、`C13`、`B3`、`C15`、`C2`、`LLM-as-Judge T1-T3`

- [ ] `W4-01` `[P0]` **移植 n8n DAG 引擎并融合 `evosim-actions` 持久化编排服务 API（F4）** · `Change: 04-orchestration-simulation-and-llm-judge` · `ADR: ADR-0007` · `Feature: F4` · `Depends: W2-01, W3-02, W3-05`
  - 基于 n8n（`packages/@n8n/engine/src/graph/` + `packages/core/src/execution-engine/`）改造 DAG→DSL→LLM 执行引擎，支持 5 类 step（`llm`/`retrieve`/`tool`/`condition`/`code`）、编译期拓扑校验（`allowedRoots`/`allowedTerminals`/`requiredEdges`/`requiredPaths`）与 `layoutState` 序列化。
  - Adapt `knovum`: `src-tauri/src/spaces/action_execution/invocation/{contracts.rs:1-42, execute/mod.rs:1-243, execute/durable.rs:1-63, execute/authorization.rs:1-57}` 与 `src-tauri/src/spaces/agent_mcp_server/run_tools.rs:1-105`（`ActionInvocationRequest`、`idempotency_key` + `request_digest`、`RunControlCommand::{Pause, Resume, Cancel, Retry}`、断点续跑与 Phase 0→3.5 管线 workflow 化）。
  - 暴露分层编排 API：企业级 `POST /workflow/{id}/run` + `GET /workflow/{id}/{status,result}`（mTLS/API key + 限流 + 审计）；订阅层 `POST /reasoning/run` + `GET /reasoning/{id}/report`（数据域逻辑隔离、强制引用链、无源结论剔除、不可用明确报错不扣额度）。
- [ ] `W4-02` `[P0]` **构建确定性影响传播引擎 `ImpactPropagationEngine` 与沙盘推演回放（F2/C13）** · `Change: 04-orchestration-simulation-and-llm-judge` · `ADR: ADR-0008` · `Feature: F2, C13` · `Depends: W1-02, W2-01, W2-03`
  - Adapt `knovum`: `src-tauri/crates/spaces-knowledge/src/projection/relations.rs:64-181`（`find_relation_path`、`build_graph`、`find_path`、`is_symmetric_kind`），升级为支持方向感知全可达子图、拓扑排序、环路保护、边权重传播与确定性影响因子数值计算（LLM 仅消费确定性结果生成解释与报告）。
  - 集成单节点/spec2agent 项目导入校验、孤立节点空影响集处理、图谱逐跳强度高亮与节拍脉冲回放（参考 `mind-map` `Demonstrate.js:L21-L444` + `archify` #6/#7）。
- [ ] `W4-03` `[P1]` **实现 Gap Detection、拓扑健康巡检与 C14 动作闭环（F6/C14）** · `Change: 04-orchestration-simulation-and-llm-judge` · `ADR: ADR-0007` · `Feature: F6, C14` · `Depends: W1-02, W4-01`
  - Adapt `knovum`:
    - `src-tauri/crates/spaces-knowledge/src/health.rs:1-167`（`list_knowledge_health_issues`、`VALID_HEALTH_KINDS` 5 类：`unsupported-claim`/`contradicted-claim`/`ungrounded-evidence`/`answered-open-question`/`stale-provenance`）承接拓扑/历史主动风险建议（只读不自动改图）。
    - `src-tauri/src/spaces/actions/{mod.rs:1-291, catalog/definition.rs:1-188}` & `src-tauri/src/contract_codegen/action_schemas.rs:1-48`（`SpaceActionDefinition`、`compiled_validator`、`action_schemas::export` Draft 2020-12 聚合导出）。
  - 集成 `/btw` + `StreamParser` 对话缺口发现与 C14 闭环：发现缺口 → 自动创建 `Action` 本体对象（`assignedTo`/`priority`/`dueDate`）→ 自动注入生成 Prompt → 结果回写本体状态。
- [ ] `W4-04` `[P0]` **移植 `evosim-judge` 声明式统一 LLM-as-Judge 模板体系（T1/T2/T3 & C2）** · `Change: 04-orchestration-simulation-and-llm-judge` · `ADR: ADR-0007` · `Feature: LLM-as-Judge T1-T3, C2, A1` · `Depends: W0-03, W3-06`
  - Adapt `spacedrive`: `core/src/ops/decisions/{schema.rs:1-319, decide.rs:1-150, backend.rs:1-361, job.rs:1-120}`（`DecisionSchema` + 内置/用户目录热覆盖 `load_registry` + 单文件损坏隔离、`Question::{Choice, Score, Noul}`、`check_answers` 概率合法性校验、`DecisionBackend` trait + loopback/`.no_proxy()` 涉密围栏、`DecisionJob` `RESUMABLE=true` 断点续跑）。
  - 扩展 `DecisionSubject` 支持 **T1 单对象评分**（`File`/节点）、**T2 多对象排序**（泛化 `DuplicateGroup`）、**T3 A/B 对比评分（C2）**（`PairwiseComparison`）；强制输出 `evidence_refs[]`、支持三层递进（规则 → 嵌入 → LLM）与共享默认门限（`aggregate >= 75` 且无维度 `< 40`）。
- [ ] `W4-05` `[P1]` **实现企业级质量追溯（B3）与双视图推演链可见性（C15）** · `Change: 04-orchestration-simulation-and-llm-judge` · `ADR: ADR-0007, ADR-0008` · `Feature: B3, C15` · `Depends: W2-02, W3-01, W4-02, W4-04`
  - 结合 `tagspaces` Core `zodObjects.ts:L19-L104`（`getZodDescription` / `getZodTags` 图片不良输入结构化解析）、`mind-map` `Fishbone.js:L9-L567`（因果鱼骨根因图）、`knovum` `health.rs` + `citations/mod.rs` + `run_tools.rs`（`include_events` / `after_sequence`）与 `spacedrive` Fail-Closed 审计日志，实现不良结果/图片反推根因高亮与「越用越准 / 越用越脏」图谱更新质量审计。
  - 实现 C15 前端双视图切换：主选 Trajectory 轨迹视图（`thinkingDetail` + 工具/本体访问日志 + 虚拟滚动）+ 备选因果决策链视图（`CAUSED`/`INFLUENCED`/`PRECEDENT_FOR`）+ 图谱脉冲路径回放。

### 评审回填（未闭合）

- [ ] `W4-R1` T2 可用调用方向量重排。模型评审及影响解释已接 Ollama 回环协议，已验证异常与引用约束，待真实模型推理。
- [x] `W4-R2` `/impact` 返回节拍。孤立起点返回 `empty`。面板「下一拍」逐个点亮下游节点。
- [x] `W4-R3` 处理建议会把 `assignedTo`、`priority`、`dueDate` 写回本体。
- [ ] `W4-R4` 已验证 /workflow/{id}/start、resume、run 和 /reasoning/run。SQLite 记录步骤结果，恢复时跳过已执行步骤。待接入 n8n 和远程副作用去重。

---

## Wave 5：演化模式、行业角色、跨 App 桥接、创造模式插件、记忆中枢与画布生图（Evolution, Bridge, Plugins & Memory）

> **OpenSpec Change**：`05-evolution-roles-bridge-plugins-and-memory`
> **覆盖 Capability**：`evolution-mode-role-library`、`cross-app-bridge-export`、`editor-creation-plugin-system`、`memory-hub-and-canvas-ai`
> **关联 ADR**：`ADR-0001`、`ADR-0003`、`ADR-0007`、`ADR-0008` · **覆盖功能**：`A1`、`A2`、`F8`、`A4`、`A5`、`B10`、`C1`、`C3`、`C4`

- [ ] `W5-01` `[P1]` **实现 0→1 演化模式（A1）与预设行业 Agent 角色库（A2）** · `Change: 05-evolution-roles-bridge-plugins-and-memory` · `ADR: ADR-0003, ADR-0007` · `Feature: A1, A2` · `Depends: W1-04, W3-04, W4-01, W4-04`
  - Direct Port `mind-map`: `simple-mind-map/src/parse/{markdownTo.js:L46-L113, toMarkdown.js:L16-L49, toTxt.js:L1-L35}` 扩展段落保留，支撑 `gdd/*.md` ↔ 图谱双向转换。
  - 结合 `tagspaces` Core `taglibrary-utils.ts`（只读官方行业包 + 工作区自定义隔离）与 `spacedrive` `load_registry` 模式构建 `agent registry`（游戏/制造/物联/电商/合规模板 + Skill 链 + 校验规则）；对接 Phase 0–3 管线、Phase 1.5 质量门（`aggregate >= 75` 且无维度 `< 40`）、Phase 2 `pre-goal.sh` 7 步校验（含 `assert_quiescent`）与 `result/` 代码生成。
- [ ] `W5-02` `[P1]` **实现 F8 外部 RAG 消费、A4 spec2agent 调度器与 A5 双类资产导出** · `Change: 05-evolution-roles-bridge-plugins-and-memory` · `ADR: ADR-0001, ADR-0004, ADR-0008` · `Feature: F8, A4, A5` · `Depends: W2-02, W3-02, W5-01`
  - F8：接入 spec2agent 查询接口（本地 CLI 或 A4 Scheduler），保留接口侧 BM25 兜底，EvoSim 不自建外部 RAG 存储引擎；参考 `knovum` `search_multi_space`（`agent_mcp_server/query/search.rs:146-241`）跨库交错归并。
  - A4：基于 Unix Socket（单机）/ gRPC（跨节点）调度 spec2agent 适配任务，单容器单任务排队 + 进程级隔离 + 结果回调前端（参考 `knovum` `reserve_maintenance` + `durable::create`）。
  - A5 产物一（`result/` 代码包 + 图谱快照）：Direct Port `mind-map` `plugins/{Export.js:L17-L460, ExportPDF.js:L6-L71, ExportXMind.js:L4-L24}` + `parse/xmind.js:L18-L337`（PNG/SVG/PDF/XMind/MD/JSON）与 `tagspaces` Core `export-import-utils.ts:L49-L168` + `export-import-validators.ts:L29-L368` + `secure-crypto.ts:L157-L250`（`.tsec` 加密配置信封），叠加自包含单文件 HTML + `spec SHA-256` 交付收据 + 1h 签名下载 URL（2GB 上限分批）。
  - A5 产物二（产出项目接口资产）：前置校验非文档类且 Docker 应用就绪，经 A4 调度 spec2agent 输出 SDK/OpenAPI/SKILL.md/MCP JSON 到 `/data/output/`（失败重试 1 次并保留部分产出）。
- [ ] `W5-03` `[P1]` **实现 B10 编辑器创造模式与 C1 插件化/策略扩展落地** · `Change: 05-evolution-roles-bridge-plugins-and-memory` · `ADR: ADR-0002, ADR-0007` · `Feature: B10, C1` · `Depends: W0-05, W3-05, W4-03`
  - 外接底部栏/顶部栏/侧边栏/右键菜单/多类型样式栏为 `editor-components.yaml`/JSON 列表型组件，经 `knovum` `compiled_validator` 模式校验 Schema，走 B8/B9 草稿-提交工作流落盘；参考 `tagspaces` Core `RenderPerspective.tsx:L186-L250`（`React.lazy` + `PerspectiveBoundary` `ErrorBoundary` 沙箱）与 `mind-map` `index.js:L113-L147,L731-L767`（双阶段插件生命周期）实现组件与插件沙箱隔离。
  - 落地 2.x 四项预留策略接口（`LayoutStrategy`/`SearchStrategy`/`AgentStrategy`/`WorkflowStepStrategy`）至少各 1 个扩展实现并验证替换后管线全通。
- [ ] `W5-04` `[P2]` **实现 C3 双层记忆中枢深度集成与 C4 画布 AI 生图扩展** · `Change: 05-evolution-roles-bridge-plugins-and-memory` · `ADR: ADR-0003, ADR-0008` · `Feature: C3, C4` · `Depends: W1-01, W2-04, W3-05, W3-06`
  - C3：作为消费者接入 `TencentDB Agent Memory`（团队级 Chat Memory、Skill 装备、ACL 定向共享）+ `Graphiti`（双时态事实图、版本回退），归类至 `evosim-content-id` `ContentKind::Memory = 26`，实现跨项目经验迁移、双时态回溯与团队记忆资产导出。
  - C4：改写移植 `openpencil` 能力块（prompt 流式生图、节点上下文注入、vision 参考图生图、空图位图槽增强、矢量化），复用 `tagspaces` Core `zodObjects.ts::getZodTags` 约束风格指南 tag 与 `thumbsgenerator.ts::resizeImg` 生成附件缩略图，凭证走 B11，产物作为节点附件经 B8/B9 草稿-提交工作流落盘且可回退。
- [ ] `W5-05` `[P0]` **全量验收回归与 AGPL-3.0 开源发布门禁总检** · `Change: 01..05` · `ADR: ADR-0001..0008` · `Feature: All` · `Depends: W5-01, W5-02, W5-03, W5-04`
  - 按 [CHECKLIST-spec-and-acceptance-gates.md](docs/checklists/CHECKLIST-spec-and-acceptance-gates.md) 跑通全部 23 项 `TC-02..TC-27` 验收用例、LLM-as-Judge T1–T3 门禁、静默快照/FTS5 对齐回归、乐观锁/冲突/Undo 回归与 Fail-Closed MCP/RBAC 渗透测试，复检 [CHECKLIST-agpl-license-compliance.md](docs/checklists/CHECKLIST-agpl-license-compliance.md) 全部通过后方可发版。

### 可独立核验的子任务

- [x] `W5-01` 七项前置校验逐项拒绝，行业包返回工作区归属及只读标记。
- [x] `W5-02` EvoSim 侧检索引用校验、任务串行调度、接口资产预检与重试。测试替身仅在 Unix Socket 边界使用。
- [x] `W5-02` 用上传的 [Spec2Agent](docs/spec2agent.md) 0.1.0 验证 CLI、引用、任务映射、Docker 运行状态与四类接口文件。
- [ ] `W5-02` 多用户授权、真实业务部署、跨节点调度、完整 result/ 代码包及签名分批下载。
- [x] `W5-05` 每个验收编号至少有一个可运行的分项脚本，先写脚本再执行端到端集成测试。

### 评审回填（未闭合）

- [ ] `W5-R1` 阶段三门禁、组件草稿和品牌词检查有内核入口。Spec2Agent CLI 已接入，完整行业项目生成与部署仍待实现。
- [x] `W5-R2` `POST /strategy/resolve` 可以换成 hierarchy、reverse、plan-only、code。未知 id 返回错误，不回退到默认实现。
- [ ] `W5-R3` 23 个编号已有[分项脚本](scripts/e2e/README.md)。真实模型、插件、授权、部署和发布验收仍见[实测矩阵](docs/checklists/workbench-grok-review.md)。
