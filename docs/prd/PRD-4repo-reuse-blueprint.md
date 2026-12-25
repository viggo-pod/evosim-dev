# EvoSim 四仓开源复用工程蓝图（4-Repo Reuse Engineering Blueprint）

> **蓝图定位**：将 [PRD-evosim-master.md](PRD-evosim-master.md) 的每一项子系统需求，精确落地到四大开源仓库的一手核验代码边界，明确 **Direct Port / Adapt / Dependency / Headless Bridge / Build-From-Scratch** 工程决策、Rust↔React/ReactFlow 跨端契约、工具链统一方案及 AGPL-3.0 / `tagspacespro/` 排除门禁。
> **上游特性需求基线**：`/root/codespace/docs/feature/evosim-feature-analysis.md`
> **一手复用真源**：[docs/reuse/rust-core-reuse-matrix.md](../reuse/rust-core-reuse-matrix.md) · [docs/reuse/web-canvas-tag-reuse-matrix.md](../reuse/web-canvas-tag-reuse-matrix.md)

---

## 1. 四仓基线与许可兼容格局

| 仓库 | 上游 GitHub 仓库 URL | 本地绝对路径 | 核验分支 / Commit / 版本 | 许可证 | EvoSim 角色定位 | 关键合规边界 |
|---|---|---|---|---|---|---|
| **`knovum`** | https://github.com/madebyzan/knovum | `/root/codespace/source-code/knowledge-graphs/knovum` | `main` · `d9e0bf1` · Rust `1.94` | **MIT** | Rust 逻辑授权、静默快照/FTS5、RRF 混合检索、Action 执行器、MCP 网关、JSON Canvas 1.0 主蓝本 | 保留 `Copyright (c) 2026 Zan` 与 MIT 原文至 `THIRD_PARTY_LICENSES/` |
| **`spacedrive`** | https://github.com/spacedriveapp/spacedrive | `/root/codespace/source-code/dev-tools-verticals/spacedrive` | `main` · `c3523cc` · Rust `1.95` | **Apache-2.0** | Rust VDFS 双层内容指纹、零缓存验权与路径保护黑名单、乐观锁并发写与预检回退、声明式 Decision/Judge 引擎主蓝本 | 保留 `Apache-2.0` 原文 + **完整传播 `spacedrive/NOTICE`** + §4(b) 文件头修改说明 + 商标隔离（替换 `x-spacedrive-*`） |
| **`mind-map`** | https://github.com/wanglin2/mind-map | `/root/codespace/source-code/editors-charts/mind-map` | `main` · `5ee941d` · `0.14.0-fix.3` | **MIT** | 前端草稿命令历史栈/Diff 引擎、多布局树/时间轴/鱼骨图算法、Markdown/XMind 双向解析与多格式导出 | 保留 `Copyright (c) 2021-2023 The MindMap Team` 与 MIT 原文 |
| **`tagspaces` Core** | https://github.com/tagspaces/tagspaces | `/root/codespace/source-code/dev-tools-verticals/tagspaces` | `develop` · `c5c3aac` · `v6.15.3` | **AGPL-3.0**（Core）+ **MIT**（10 个 `@tagspaces/*` npm 包） | 工作区标签库、受控打标 Zod Schema、PBKDF2/AES-GCM 加密信封、8 类全格式缩略图管线、Grid/List 视角模式、双模无锁边车标签与 macOS `xattr` 桥接 | **HARD GATE：严禁引入 `tagspacespro/`、`@tagspacespro/*` 及任何 `Pro.*` 符号**；EvoSim 整体按 AGPL-3.0 发布并满足 §13 网络源码义务；清理 `TagSpaces` 品牌与 `ts*` 导出名 |

---

## 2. 端到端系统复用架构图（Rust 10-Crate Core + React/ReactFlow Web）

```text
+======================================================================================+
|                    EvoSim Frontend (React + TS + ReactFlow + Vite)                   |
|                                                                                      |
|  +---------------------------+   +---------------------------+   +----------------+  |
|  |  Graph & Workflow Canvas  |   |  Draft Undo & Cmd Layer   |   | Tag & Asset    |  |
|  |  - ReactFlow (12 native)  |   |  - [mind-map] Command.js  |   | Workbench      |  |
|  |  - [mind-map] Headless    |   |    (n-step back/forward + |   | - [tagspaces]  |  |
|  |    Layouts (MindMap /     |   |     data_change_detail)   |   |   taglibrary-  |  |
|  |    Timeline / Fishbone /  |   |  - [mind-map] KeyCommand  |   |   utils.ts     |  |
|  |    Org / Catalog)         |   |    (focus whitelist)      |   | - zodObjects   |  |
|  |  - [mind-map] parse/      |   |  - B12 Cmd Palette (CmdK) |   | - thumbsgen +  |  |
|  |    (MD / XMind / Export)  |   |  - B10 Sandbox Registry   |   |   runInPool(6) |  |
|  |  - Bridge: Mermaid/Gantt  |   |    ([tagspaces] Boundary) |   | - Grid / List  |  |
|  +-------------+-------------+   +-------------+-------------+   +-------+--------+  |
+================|===============================|=========================|===========+
                 |  ts-rs 12 + schemars 1.2 JSON Schema Contracts          |
                 |  Axum 0.8 (REST / WS / SSE)  +  rmcp 3.9 Streamable MCP |
+================v===============================v=========================v===========+
|                 EvoSim Rust Workspace (10 Zero-Tauri Crates · AGPL-3.0)              |
|                                                                                      |
|  [P0 Security & Consistency Spine]                                                   |
|  +-----------------------+  +-----------------------+  +--------------------------+  |
|  | evosim-content-id     |  | evosim-fs-guard       |  | evosim-auth              |  |
|  | [spacedrive Direct]   |  | [spacedrive Direct]   |  | [knovum + spacedrive]    |  |
|  | ContentIdentity,      |  | scope::resolve/fold,  |  | AuthorizationContext,    |  |
|  | 27 ContentKind,       |  | Protection blacklist, |  | 6-Role RBAC + 5-Tier,    |  |
|  | sampled+integrity B3  |  | Precondition,WriteTurn|  | authority_epoch,         |  |
|  +-----------------------+  | conflict_name, Undo   |  | fail-closed Audit+Tally  |  |
|                             +-----------------------+  +--------------------------+  |
|  +--------------------------------------------------------------------------------+  |
|  | evosim-storage-sqlite [knovum Direct + Adapt]                                  |  |
|  | sqlx 0.9, reserve_maintenance, assert_quiescent (13 blockers), VACUUM INTO,    |  |
|  | reindex_search + assert_search_aligned (unicode61 + trigram FTS5), baselines   |  |
|  +--------------------------------------------------------------------------------+  |
|                                                                                      |
|  [P1 Search, Canvas & MCP]                     [P2 Actions, Judge & External Engine] |
|  +-----------------------+  +---------------+  +------------------+  +------------+  |
|  | evosim-vector-index   |  | evosim-canvas |  | evosim-actions   |  | evosim-    |  |
|  | [knovum-vector-index] |  | -exchange     |  | [knovum Adapt]   |  | judge      |  |
|  | lancedb 0.42 + gen_id |  | [knovum Port] |  | SpaceActionDef,  |  | [spacedrive|  |
|  +-----------------------+  | JSON Canvas1.0|  | Idempotent Run,  |  |  Adapt]    |  |
|  | evosim-search         |  +---------------+  | contract_codegen |  | Decision   |  |
|  | [knovum + spacedrive] |  | evosim-mcp-   |  +------------------+  | Schema     |  |
|  | FTS5+LanceDB RRF 61,  |  | gateway       |  | Build / Other:   |  | T1/T2/T3   |  |
|  | IndexScope, TagScope, |  | [knovum+sd]   |  | - n8n DAG Engine |  | check_ans  |  |
|  | Grep, pipeline, BFS   |  | rmcp 3.9 +TLS |  | - ImpactPropEng  |  | DecisionJob|  |
|  +-----------------------+  +---------------+  +------------------+  +------------+  |
+======================================================================================+
```

---

## 3. 子系统级四仓复用决策与边界矩阵

### 3.1 子系统一：本体数据层、VDFS 内容寻址与工作区标签库（`01-foundation-ontology-vdfs-and-tags`）

| 能力组件 | 策略 | 上游源与一手核验路径 / 符号 | 改造与自研边界 |
|---|---|---|---|
| **双层内容身份（防文件搬家断链）** | `Direct Port` | `spacedrive`: `core/src/domain/content_identity.rs:1-402` (`ContentIdentity`, 27 类 `ContentKind`, `ContentHashGenerator::{generate_content_hash, generate_integrity_hash}`) | 抽取为独立 `evosim-content-id` crate；剥离 `VolumeBackend` 改用轻量 `AsyncReadAt` trait，支持本地与 S3/WebDAV 58 KiB 采样 BLAKE3。 |
| **本体对象类型与关系定义** | `Adapt` | `knovum`: `src-tauri/crates/spaces-knowledge/src/projection/object_types.rs:1-66` (`list_object_types`, `VALID_RELATION_KINDS`), `src-tauri/crates/spaces-knowledge/src/grounding/citations/mod.rs:1-74` (`validate_live_refs`) | 扩展 `spaces_object_types` 增加 C17 关系基数（`1:1`/`1:N`/`0:N`）、`computedProperties` 与 `governance.accessLevel`。 |
| **工作区标签库与行业标签包** | `Direct Port` | `tagspaces` Core: `src/renderer/services/taglibrary-utils.ts:14-145` (`getTagLibrary`, `setTagLibrary`, `getAllTags`, `prepareTagGroupsForExport`, `getTagColors`), `src/renderer/reducers/taglibrary-default.ts:22-205` | 替换 `localStorage` 键名（`tsTagLibrary` → `evosimTagLibrary`）与导出文件名前缀；将官方行业包挂载为 `readOnly: true` 外部只读库。 |
| **双模无锁边车标签与 OS 桥接** | `Adapt` + `Direct Port` + `NPM Dependency` | `tagspaces` Core: `src/renderer/hooks/TaggingActionsContextProvider.tsx:249-985`, `src/renderer/utils/CommonLocation.ts:1246-1308` (`loadFileMetaDataPromise`/`loadDirMetaDataPromise`), `src/main/macUserTags.ts:26-94` (`parseMacUserTags`, `readMacOSTags`)；MIT npm 包 `@tagspaces/tagspaces-common@4.8.9` | 直接依赖 MIT 包解析文件名编码标签；移植 `.ts/` 边车 JSON 读写（剥离 `Pro` 地理/日期弹窗分支）与 `macUserTags.ts`（`xattr -px` + `plutil`）；优先推荐边车模式以保持原文件 BLAKE3 哈希稳定。 |
| **受控标签与视觉属性 Zod 工厂** | `Direct Port` | `tagspaces` Core: `src/renderer/services/zodObjects.ts:19-104` (`getZodTags`, `ObjectSchema`, `imageDescriptionObj`, `getZodDescription`) | 零改造移植，支撑 C17 受控词表 LLM 枚举打标与 B3/C4 视觉结构化输出。 |
| **SHACL 实时校验与 OWL/RDF 往返** | `Build-From-Scratch`（参考 `semantica`/`trustgraph`） | *四仓未覆盖 OWL/Turtle 与 SHACL 引擎* | 基于 C17 本体 Schema 注册表自研 TS/Rust 双端校验器与 RDF/XML 导出器。 |

### 3.2 子系统二：多模态图谱画布、15 种布局与混合检索（`02-multimodal-canvas-layout-and-search`）

| 能力组件 | 策略 | 上游源与一手核验路径 / 符号 | 改造与自研边界 |
|---|---|---|---|
| **JSON Canvas 1.0 交换协议** | `Direct Port` + `Adapt` | `knovum`: `src-tauri/src/spaces/canvas_exchange/{contracts.rs:1-181, validation.rs:1-76, conversion/mod.rs:1-299, file_import.rs:1-112, export/mod.rs:1-161}` | 抽取为 `evosim-canvas-exchange` crate；利用 `#[serde(flatten)] extensions` 无损透传 `objectType`/`governance`/`layoutState`，复用 32 MiB 限制与原子 `publish()` rename。 |
| **Mindmap / Timeline / Fishbone / Org 布局算法** | `Headless Bridge`（中期 `Adapt`）+ `NPM Dependency`（短期） | `mind-map`: `simple-mind-map/src/layouts/{Base.js, MindMap.js, LogicalStructure.js, OrganizationStructure.js, CatalogOrganization.js, Timeline.js, VerticalTimeline.js, Fishbone.js, fishboneUtils.js}`, `simple-mind-map/src/plugins/MindMapLayoutPro.js` | **关键边界**：ReactFlow 始终为 EvoSim 主画布（统一 `data-node-*`/`data-edge-*` 交互面）。短期对鱼骨图/脑图可用 `simple-mind-map` 只读面板桥接；中期剥离 `@svgdotjs/svg.js` 将 3-Pass 几何计算抽取为 Headless `LayoutStrategy`，直接输出 `{id, x, y, dir}` 喂给 ReactFlow。 |
| **Markdown / XMind / PDF / PNG 双向解析导出** | `Direct Port` + `Adapt` | `mind-map`: `simple-mind-map/src/parse/{markdownTo.js:46-113, toMarkdown.js:16-49, toTxt.js:12-35, xmind.js:18-337}`, `simple-mind-map/src/plugins/{Export.js:17-460, ExportPDF.js:6-71, ExportXMind.js:4-24}` | `parse/*` 与 `ExportPDF` 零 DOM 依赖直接移植（扩展 `markdownTo.js` 保留正文段落至 `node-contents/`）；`Export.js::svgToPng` 的超大画布 DPR 限幅与裁剪适配到 ReactFlow SVG 导出。 |
| **本地资产 Grid/List 双视角与 8 类缩略图管线** | `Direct Port`（管线）+ `Adapt`（UI） | `tagspaces` Core: `src/renderer/services/thumbsgenerator.ts:122-1187`, `src/renderer/hooks/ThumbGenerationContextProvider.tsx:68-116` (`runInPool`), `src/renderer/perspectives/grid/hooks/{CellVisibilityContext.tsx, SortedDirContextProvider.tsx}`, `src/renderer/perspectives/common/CellView.tsx` | 直接移植 `thumbsgenerator.ts`、`runInPool(limit=6, signal)` 与单实例 `CellVisibilityProvider`；剥离 MUI/Redux 与全部 `Pro.Perspectives.*` / `Pro.exportAsCsv` 挂点，按 EvoSim 设计体系重建卡片/行组件。 |
| **四合一 / 三合一混合检索 + RRF + 权限下推** | `Adapt` + `NPM Dependency` | `knovum`: `src-tauri/crates/spaces-knowledge/src/{retrieval/hybrid.rs, projection/{search.rs, search_fusion.rs, search_lexical.rs, relations.rs}}`, `src-tauri/crates/vector-index/src/store.rs`<br>`spacedrive`: `core/src/ops/search/{pipeline.rs, tag_scope.rs, content/query.rs, grep/query.rs, semantic/query.rs}`<br>`tagspaces`: `src/renderer/services/search.ts` + MIT `@tagspaces/tagspaces-search@4.9.3`<br>`mind-map`: `simple-mind-map/src/plugins/Search.js` | 后端融合为 `evosim-vector-index`（LanceDB 0.42）+ `evosim-search`（FTS5 `trigram`/`unicode61` + LanceDB RRF `K=61.0` + `IndexScope` 权限下推 + `TagScope` + `GrepQuery` + `pipeline` 确定性分页）；前端保留轻量即时筛选与只读高亮游标；NL2Ontology 与 Domain Mapping 聚类在 EvoSim 应用层自研叠加。 |
| **浏览器式多窗口（F10）与 1k+ 引擎切换** | `Build-From-Scratch`（参考 `cherry-studio`/`gloomberb`/Cytoscape） | `mind-map`: `simple-mind-map/src/core/command/KeyCommand.js`（仅复用 B12 快捷键焦点白名单） | 多窗桌面壳与 1000 节点切换 Cytoscape.js 由前端基础设施层按主 PRD 自研。 |

### 3.3 子系统三：安全鉴权、MCP 网关、多 Agent 写保护与 Checkpoint 回退（`03-security-mcp-agent-write-and-checkpoints`）

| 能力组件 | 策略 | 上游源与一手核验路径 / 符号 | 改造与自研边界 |
|---|---|---|---|
| **Space Grant + 六角色 RBAC + Fail-Closed 审计** | `Adapt` | `knovum`: `src-tauri/crates/spaces-db/src/authorization/{mod.rs, grant.rs, scope.rs}`, `src-tauri/src/spaces/agent_mcp_server/access.rs`, `src-tauri/src/spaces/actions/discovery/policy.rs`<br>`spacedrive`: `core/src/ops/grants/{authorize.rs, audit.rs}` | 合并为 `evosim-auth` crate：以 `knovum` `AuthorizationContext`/`ExternalMcpPolicy` 为逻辑权限骨架，接入 `spacedrive` 零缓存实时验权、`authority_epoch` 纪元围栏及 Fail-Closed `grant_audit` + 分钟级防洪泛 `grant_audit_tally`；扩展六角色 RBAC 与五档操作授权（含 HITL 逐次确认）。 |
| **MCP 网关与传输层防御** | `Direct Port` + `Adapt` | `knovum`: `src-tauri/src/spaces/agent_mcp_server/*` (`rmcp 3.9`), `src-tauri/src/local_gateway/mcp_routes.rs` (`McpServicePool`, RFC 9728 OAuth)<br>`spacedrive`: `core/src/service/agent_mcp/{mod.rs, limits.rs}` (`Limits`, `Bucket`, `ByteWindow`, 禁 wildcard + 非 loopback 强制 TLS) | 合并为 `evosim-mcp-gateway` crate（Axum 0.8 + `rmcp 3.9`），将 `spacedrive` 的 TLS/禁通配符/令牌桶/字节预算/IP 锁定移植为 Axum 中间件。 |
| **多 Agent 并发写乐观锁、路径保护与预检回退** | `Direct Port` + `Adapt` | `spacedrive`: `core/src/ops/grants/{protect.rs, scope.rs}`, `core/src/ops/agent_write/{mod.rs, ops.rs, conflict.rs, state.rs}`, `core/src/ops/files/undo/preflight.rs` | 抽取为 `evosim-fs-guard` crate：剥离 `CoreContext`/`VolumeManager`，绑定 EvoSim 项目根与 git worktree；完整保留 `PROTECTED_NAMES`、`DEFAULT_PATTERNS`、HFS+/NTFS `fold()`、`Precondition` 乐观锁、`conflict_name`、`StagedReceive`、写前 `trash::trash` 及 `FileUndoAction::validate`；外层叠加 `lock/*.lock` 子树锁与 `merge-queue.json`（自研）。 |
| **13 项静默期门禁与 FTS5 对齐快照** | `Direct Port` + `Adapt` | `knovum`: `src-tauri/src/spaces/backup.rs:1-125` (`reserve_maintenance`, `assert_quiescent`, `reindex_search`, `assert_search_aligned`), `src-tauri/src/backup/database.rs:1-155` | 抽取为 `evosim-storage-sqlite` crate；将 13 类 blocker 映射到 EvoSim Run/Step/Agent/MergeQueue/C4 附件状态表，保留 `VACUUM INTO` 后强制 FTS5 重建与双向 `rowid` 对齐断言及迁移基线 SHA-256 指纹。 |
| **前端草稿撤销/重做与节点级 Diff** | `Direct Port` + `Adapt` | `mind-map`: `simple-mind-map/src/core/command/Command.js:12-259` (`addHistory`, `back(step)`, `forward(step)`, `pause/recovery`, `emitDataUpdatesEvent`) | 解耦 `this.mindMap` 依赖，改写为 ReactFlow Draft Store（同时追踪 `nodes` 与 `edges` UID Map），零开销产出 B9 侧边栏步骤 Diff 溯源记录；对接后端 `base_revision` 冲突校验与 cache 指针回退。 |
| **BYOK 密钥与配置加密信封** | `Direct Port` | `tagspaces` Core: `src/renderer/services/{secure-crypto.ts, export-import-utils.ts, export-import-validators.ts, locations-transfer.ts}` | 零修改移植为 B11 客户端 BYOK 凭据加密与 A5 `.tsec`/`.json` 配置导入导出验证模块。 |
| **多 Agent 协同前端在线感知** | `Adapt` | `mind-map`: `simple-mind-map/src/plugins/Cooperate.js:13-284` (`ydoc`/`ymap`/`awareness`) | 参考「树↔UID Map」事务差量同步与 `awareness` 状态广播，展示多 Agent/多终端锁定子树与活动焦点。 |

### 3.4 子系统四：编排闭环、确定性推演、质量追溯与 LLM-as-Judge（`04-orchestration-simulation-and-llm-judge`）

| 能力组件 | 策略 | 上游源与一手核验路径 / 符号 | 改造与自研边界 |
|---|---|---|---|
| **Action 注册表、幂等执行器与契约代码生成** | `Adapt` | `knovum`: `src-tauri/src/spaces/actions/{mod.rs, catalog/definition.rs}`, `src-tauri/src/spaces/action_execution/invocation/{contracts.rs, execute/mod.rs, execute/durable.rs}`, `src-tauri/src/contract_codegen/action_schemas.rs` | 抽取为 `evosim-actions` crate，支撑 C14 动作闭环（`Action` 对象创建→JSON Schema 编译校验→幂等收据→`Immediate`/`Durable` 分发→状态回写）及 F4 编排服务 API 控制面（`Pause`/`Resume`/`Cancel`/`Retry`）。 |
| **声明式 LLM-as-Judge 引擎（T1/T2/T3）** | `Adapt` | `spacedrive`: `core/src/ops/decisions/{schema.rs, builtin.json, decide.rs, backend.rs, job.rs}` | 抽取为 `evosim-judge` crate：保留热加载 `<data_dir>/decisions/*.json`、`Question::{Choice, Score, Noul}`、`check_answers` 严格分布校验与断点续跑 `DecisionJob`；扩展 `DecisionSubject::PairwiseComparison`（T3/C2）、`evidence_refs[]` 强制非空字段、三层递进（规则→嵌入→LLM）与 `aggregate >= 75 && min_dim >= 40` 门禁。 |
| **图谱健康巡检与最短路径基座** | `Adapt` | `knovum`: `src-tauri/crates/spaces-knowledge/src/{health.rs:1-167, projection/relations.rs:64-181}` | 复用 5 类健康巡检 SQL 支撑 F6 主动建议与 B3 图谱质量审计；基于 `relations.rs` 图装载器扩展出 C13 确定性 `ImpactPropagationEngine`（带权重拓扑排序与环检测）。 |
| **DAG 执行内核与推演链双视图** | `Build-From-Scratch` / 外部蓝本移植 | 复用 n8n（DAG 执行核心）、`deepseek-harness` Trajectory + `semantica` 决策链（C15 双视图）；仅参考 `mind-map`: `simple-mind-map/src/plugins/Demonstrate.js` 与 `simple-mind-map/src/plugins/AssociativeLine.js` 做图谱节拍回放交互 | 四仓外主蓝本按原始 `evosim-feature-analysis.md` 规范集成，确保共享同一 `evosim-actions` 幂等与 `evosim-auth` 鉴权入口。 |

### 3.5 子系统五：演化模式、跨 App 桥接、创造模式插件与记忆/生图（`05-evolution-roles-bridge-plugins-and-memory`）

| 能力组件 | 策略 | 上游源与一手核验路径 / 符号 | 改造与自研边界 |
|---|---|---|---|
| **插件双阶段注册与沙箱错误隔离** | `Design Reference` | `mind-map`: `simple-mind-map/index.js:68-147,731-767` (`addPlugin`/`removePlugin`/`preload`)<br>`tagspaces` Core: `src/renderer/perspectives/index.tsx:126-234`, `src/renderer/components/RenderPerspective.tsx:186-250` (`PerspectiveBoundary` `ErrorBoundary`)<br>`knovum`: `src-tauri/src/contract_codegen/action_schemas.rs`（JSON Schema 校验） | 在 EvoSim 自研 B10 YAML/JSON 组件沙箱与 C1 四大策略插件注册表时，直接沿用双阶段生命周期、`React.lazy` 缓存与单组件 `ErrorBoundary` 故障隔离契约。 |
| **A1/A4/F8/C3/C4 主体能力** | `Build-From-Scratch` / 外部蓝本 | 模板引擎继承 GDDWeaver；A4/F8 对接 spec2agent；C3 对接 TencentDB Agent Memory + Graphiti；C4 改写 OpenPencil（仅复用 `tagspaces` Core: `src/renderer/services/zodObjects.ts` 做风格 tag 枚举与 `src/renderer/services/thumbsgenerator.ts` `resizeImg` 生成产物缩略图） | 保持与 `evosim-content-id`（`ContentKind::Memory`/`ModelEntry`）和 B8/B9 草稿-提交工作流的统一接入契约。 |

---

## 4. Rust ↔ React/ReactFlow 关键集成接口契约

1. **类型与 Schema 单一真源（Zero Drift）**：
   - Rust 侧统一使用 `ts-rs = "12"` + `schemars = "1.2"`，通过 `evosim-actions`（移植 `knovum`: `src-tauri/src/contract_codegen/action_schemas.rs`）导出统一 Draft 2020-12 JSON Schema 与 TypeScript 类型声明，供前端 ReactFlow 节点/边、C17 本体对象、B10 组件 Schema 与 MCP 客户端共享。
2. **协议通道划分**：
   - **Axum 0.8 REST/WS/SSE**：承载图谱 CRUD、B9 提交工作流进度流（SSE）、F3/C19 检索、`file-change` 增量刷新（WS）、F4 编排 API 与 C4 生图流式落图。
   - **`rmcp 3.9` Streamable HTTP MCP**：承载内部 `AgentTurn` 与外部 `ExternalClient` 双模式工具调用，由 `McpServicePool` 按策略摘要热驱逐失效会话。
3. **双通道编辑与回退握手契约（B8/B9）**：
   - **草稿期（仅前端）**：用户在 ReactFlow `Free Workflow Canvas` 执行操作 → 写入 `Command.js` 移植历史栈（`back(step)`/`forward(step)` + `data_change_detail`），自动本地暂存草稿，不发后端写请求。
   - **提交期（前后端协同）**：前端携带 `base_revision` + `expect.content_hash` + `mutation_id`（幂等键）+ `canonical_diff` 发起提交 → 后端 `evosim-storage-sqlite` 校验静默期与修订版本 → `evosim-fs-guard` 原子写入并记录 `Effect` 与 `undo_id` → 推进后端 cache 指针并返回数值化影响总结；后端回退 n 步先经 `FileUndoAction::validate` 预检再安全回滚。
4. **ReactFlow 与 SimpleMindMap 双层画布协同**：
   - 所有图谱状态唯一驻留在 EvoSim Ontology/ReactFlow Store；当切换至 `Mindmap`/`Timeline`/`Fishbone` 布局时，优先通过 Headless Layout Adapter 计算节点坐标回写 ReactFlow `nodes[].position`，确保 F3 搜索高亮、NodePopup、C15 路径脉冲回放与 archify #2 `data-node-*` 语义契约 100% 一致；仅在用户显式触发 XMind/鱼骨美学导出时调用 `mind-map`: `simple-mind-map/src/parse/xmind.js` 或只读渲染导出通道。

---

## 5. Rust 工具链与传递依赖统一决策（对齐 `ADR-0002`）

| 依赖域 | `knovum` 原版本 | `spacedrive` 原版本 | EvoSim Workspace 统一锁定 | 工程治理动作 |
|---|---|---|---|---|
| Rust MSRV | `1.94` | `1.95` | **`1.95`** | 根 `Cargo.toml` 声明 `rust-version = "1.95"` |
| SQLite 访问层 | `sqlx 0.9.1` | `sqlx 0.8` + `sea-orm` | **`sqlx 0.9`** | 剥离 `spacedrive` 的 `sea-orm` 实体，改由轻量 trait 注入 |
| HTTP / MCP | `axum 0.8.9` + `rmcp 3.9.0` | `axum 0.7.9` + 手写 MCP | **`axum 0.8` + `rmcp 3.9`** | `spacedrive` 安全/限流中间件适配至 `axum 0.8` |
| 向量索引 | `lancedb 0.42.1` + `arrow 59` | `lancedb 0.15` + `arrow 53` | **`lancedb 0.42` + `arrow 59`** | 弃用 `spacedrive` 旧版 LanceDB，直接承接 `knovum-vector-index` |
| TS 绑定生成 | `ts-rs 12.0.1` + `schemars 1.2.2` | `specta` | **`ts-rs 12` + `schemars 1.2`** | 移植 `spacedrive` 类型时替换 `#[derive(Type)]` 为 `#[derive(TS)]` |
| 宿主解耦 | `tauri::AppHandle`（仅在 `src-tauri/src/`） | `CoreContext` / `Library` | **零 Tauri / 零桌面壳耦合** | 10 个 `evosim-*` crate 均支持纯服务端与 CLI 独立编译测试 |

---

## 6. AGPL-3.0 合规与 `tagspacespro/` 零污染工程门禁（对齐 `ADR-0001`）

### 6.1 严禁引入的黑名单（CI 自动阻断）

以下任意路径、npm 包或运行时符号一旦出现在 EvoSim 代码库（合规禁令文档除外）或 `package.json`/lockfile 中，CI 门禁 **MUST** 立即失败：

- **禁止目录与私有包**：`tagspacespro/`、`@tagspacespro/tagspacespro`、`@tagspacespro/extensions`、`public/modules/@tagspacespro/`、`web/modules/@tagspacespro/`、`src/renderer/pro/index.ts`、`src/renderer/services/iap.ts`。
- **禁止 6 个 Pro 视角**：`GalleryPerspective`、`StreamPerspective`、`MapiquePerspective`、`KanBanPerspective`、`FolderVizPerspective`、`CalendarPerspective` 及其 `Pro.Perspectives.*` 默认配置。
- **禁止 9 个 Pro Context 与 10 个 Pro UI 组件**：`Pro.contextProviders.{Bookmarks,KanBanImportDialog,ThumbDialog,BgndDialog,AiTemplates,FileTemplates,WorkSpaces,ExifExtraction,ExtractTagsDialog}*`、`Pro.UI.{AiGenerationDialog,CreateAudio,CustomBackgroundDialog,DateTagEditor,DownloadUrlDialog,GeoTagEditor,IgnorePatternDialog,LinksGraph,SetupTOTPDialog,ShareFilesDialog}`、`Pro.exportAsCsv.ExportAsCsv`、`Pro.EULAContent`、`Pro.keys.*`。

### 6.2 仓库结构隔离与法务归属清单

1. **物理隔离 AGPL-3.0 移植代码**：将源自 `tagspaces` Core（AGPL-3.0）的移植文件集中放置于 `packages/web/src/vendor-agpl/tagspaces-core/`，保留原始 AGPL-3.0 头部版权声明并追加 EvoSim 修改年份与说明；10 个 MIT `@tagspaces/*` 公共库（`@tagspaces/tagspaces-common`、`@tagspaces/tagspaces-search` 等）仅通过常规 npm 依赖声明。
2. **完整归属文件**：仓库根目录配置 `LICENSE`（AGPL-3.0）、`NOTICE`（完整传播 `spacedrive/NOTICE` 原文及 Apache-2.0 §4(b) 变更说明）与 `THIRD_PARTY_LICENSES/`（汇总 `knovum` MIT、`spacedrive` Apache-2.0、`mind-map` MIT、`@tagspaces/*` MIT 全文）。
3. **AGPL-3.0 §13 与商标清理**：Web UI「关于」弹窗与 MCP 网关元信息内置 Corresponding Source 下载链接；全面清理 `TagSpaces`、`Knovum`、`Spacedrive` 商标字样与私有头/存储键前缀（`tsTagLibrary` → `evosimTagLibrary`、`x-spacedrive-*` → `x-evosim-*`）。
4. **CI 自动化门禁**：
   - 前端依赖与源码扫描：静态拦截 `tagspacespro`、`@tagspacespro/`、`Pro\.Perspectives`、`Pro\.contextProviders`、`Pro\.UI`、`Pro\.exportAsCsv`。
   - Rust 许可扫描：配置 `cargo-deny` 校验全部传递依赖仅允许 `MIT` / `Apache-2.0` / `BSD-*` / `ISC` / `MPL-2.0` / `AGPL-3.0` 等兼容开源协议。
