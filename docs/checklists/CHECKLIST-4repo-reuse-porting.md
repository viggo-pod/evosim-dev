# EvoSim 四仓源码复用移植检查清单 (`CHECKLIST-4repo-reuse-porting.md`)

> **适用范围**：Wave 0–5 全部涉及四仓（`knovum`、`spacedrive`、`mind-map`、`tagspaces` Core）代码移植、适配与依赖集成的 PR 与里程碑验收。
> **上游需求真源**：`/root/codespace/docs/feature/evosim-feature-analysis.md`
> **一手核验矩阵**：[../reuse/rust-core-reuse-matrix.md](../reuse/rust-core-reuse-matrix.md) · [../reuse/web-canvas-tag-reuse-matrix.md](../reuse/web-canvas-tag-reuse-matrix.md) · 关联 ADR：`ADR-0002`、`ADR-0003`、`ADR-0005`、`ADR-0006`、`ADR-0007`、`ADR-0008`。

### 上游四仓移植基准总表

| 上游仓库 | GitHub 仓库地址 | 核验分支 / Commit | 许可证 | 归口目标层 |
|---|---|---|---|---|
| `knovum` | [https://github.com/madebyzan/knovum](https://github.com/madebyzan/knovum) | `main` · `d9e0bf1` | MIT | `evosim-auth` / `evosim-storage-sqlite` / `evosim-vector-index` / `evosim-search` / `evosim-canvas-exchange` / `evosim-actions` / `evosim-mcp-gateway` |
| `spacedrive` | [https://github.com/spacedriveapp/spacedrive](https://github.com/spacedriveapp/spacedrive) | `main` · `c3523cc` | Apache-2.0 | `evosim-content-id` / `evosim-fs-guard` / `evosim-auth` / `evosim-search` / `evosim-judge` / `evosim-mcp-gateway` |
| `mind-map` | [https://github.com/wanglin2/mind-map](https://github.com/wanglin2/mind-map) | `main` · `5ee941d` | MIT | `packages/web/src/vendor-mit/mind-map/` + ReactFlow Headless Layout Adapter / `Command.js` / `parse/*` / `Export*.js` |
| `tagspaces` (Core Only) | [https://github.com/tagspaces/tagspaces](https://github.com/tagspaces/tagspaces) | `develop` · `c5c3aac` | AGPL-3.0 Core / `@tagspaces/*` MIT（**严禁 `tagspacespro/`**） | `packages/web/src/vendor-agpl/tagspaces-core/` + MIT `@tagspaces/*` npm 依赖 |

---

## 1. Rust 工具链版本统一与零 Tauri 抽离检查（`ADR-0002`）

- [ ] **MSRV 与 Workspace 统一**：`evosim-rust/Cargo.toml` 锁定 `rust-version = "1.95"`，通过 `[workspace.dependencies]` 统一管理核心依赖版本，禁止子 crate 各自引入冲突主版本。
- [ ] **SQLite 栈统一（`sqlx 0.9`）**：全仓统一使用 `sqlx = "0.9.1"`（沿用 `knovum` 栈）；彻底剥离 `spacedrive` 的 `sqlx 0.8` 与 `sea-orm` 实体层，移植自 `spacedrive` 的持久化读写一律改为 Trait 注入。
- [ ] **HTTP / MCP 栈统一（`axum 0.8` + `rmcp 3.9`）**：全仓统一使用 `axum = "=0.8.9"` 与 `rmcp = "=3.9.0"`；将 `spacedrive`（`axum 0.7.9`）的传输安全检查与 `Limits` 适配为 `axum 0.8` 中间件，禁止引入双版本 `axum`。
- [ ] **向量索引栈统一（`lancedb 0.42` + `arrow 59`）**：全仓统一使用 `lancedb = "=0.42.1"` + `arrow = "59.3.3"`（直接承接 `knovum-vector-index`）；禁止引入 `spacedrive` 旧版 `lancedb 0.15` / `arrow 53.3`。
- [ ] **跨端类型契约统一（`ts-rs 12` + `schemars 1.2`）**：全仓统一使用 `ts-rs = "=12.0.1"` + `schemars = "=1.2.2"`；移植 `spacedrive` 结构体时，全部 `#[derive(Type)]`（`specta`）已替换为 `#[derive(TS)]`，`Cargo.lock` 中零 `specta` 依赖。
- [ ] **零 Tauri / 零桌面壳耦合门禁**：全部 10 个核心 crate（`evosim-content-id`、`evosim-fs-guard`、`evosim-auth`、`evosim-storage-sqlite`、`evosim-vector-index`、`evosim-search`、`evosim-canvas-exchange`、`evosim-actions`、`evosim-judge`、`evosim-mcp-gateway`）均可在无桌面环境的 Linux CI 容器下通过 `cargo test --workspace`；`cargo tree --workspace` 中零 `tauri`、`tauri-runtime`、`CoreContext`、`VolumeManager` 依赖。
- [ ] **核心纯算法依赖齐备**：`blake3 = "1.5.5"`、`globset = "0.4.15"`、`same-file`、`sha2`、`jsonschema = "0.58.6"`、`tokio-util` 已纳入 `[workspace.dependencies]` 并通过 `cargo-deny` 许可校验。

---

## 2. 仓库一：`knovum`（[https://github.com/madebyzan/knovum](https://github.com/madebyzan/knovum) · `main` · `d9e0bf1` · MIT）逐模块移植检查

- [ ] **权限与双模式 MCP（→ `evosim-auth` / `evosim-mcp-gateway` · `03-security-mcp-agent-write-and-checkpoints`）**：
  - [ ] `src-tauri/crates/spaces-db/src/authorization/{mod.rs:1-74, grant.rs:1-130, scope.rs:1-239}`：`AuthorizationContext`、`PrincipalKind::{User, BuiltinAgent, ExternalAgent}`、`RunScope::{Space, Application}`、`require_read`/`require_action`/`require_write_target`/`require_run_control`、`LOCAL_USER_GRANT_TTL_MS` (7d) / `EXTERNAL_AGENT_GRANT_TTL_MS` (8h)。
  - [ ] `src-tauri/src/spaces/actions/discovery/policy.rs:1-82`：`ExternalMcpPolicy::allows_action` 元数据动态工具投影（禁止退化为硬编码 action-ID 白名单）。
  - [ ] `src-tauri/src/spaces/agent_mcp_server/{mod.rs:1-223, session_mode.rs:11-50, access.rs:1-79, read_tools.rs:1-101, run_tools.rs:1-105, action_tools/mod.rs:1-310, transport.rs:1-26}`：`SpaceMcpServer`、`McpSessionMode::{AgentTurn, ExternalClient}`、4 路 `ToolRouter` 组合。
  - [ ] `src-tauri/src/local_gateway/{mcp_routes.rs:1-297, contracts.rs:1-120, audit.rs:1-133}`：`McpServicePool` 按 `policy_digest` 缓存与 `CancellationToken::cancel()` 热驱逐、RFC 9728 `WWW-Authenticate` 挑战、`OriginPolicy::DenyAll`、`validate_host`、`read_bounded_body_parts`；已剥离 `tauri::AppHandle`。
- [ ] **静默期快照与 FTS5 对齐（→ `evosim-storage-sqlite` · `03-security-mcp-agent-write-and-checkpoints`）**：
  - [ ] `src-tauri/src/spaces/backup.rs:1-125`：`reserve_maintenance()` 4 子系统准入预留、`assert_quiescent()` 13 类优先级运行态 blocker（允许未发送草稿通过）、`reindex_search()`、`assert_search_aligned()`。
  - [ ] `src-tauri/src/backup/database.rs:1-155`：`options(path)` 拒绝符号链接数据库、`PRAGMA integrity_check`、`_sqlx_migrations` 校验、`VACUUM INTO ?`、`baselines`/`fingerprint`/`restorable`/`upgrade` 迁移基线前缀保护。
  - [ ] `src-tauri/crates/spaces-db/migrations/0001_spaces.sql:79-85,342-350,791-873`：`spaces_structure_title_fts`（`unicode61`）与 `spaces_knowledge_fts`（`trigram` 中文无分词子串支持）及 CRUD 同步触发器。
- [ ] **向量索引与混合检索（→ `evosim-vector-index` / `evosim-search` · `02-multimodal-canvas-layout-and-search`）**：
  - [ ] `src-tauri/crates/vector-index/src/store.rs:1-250`：`KnowledgeVectorIndex`、`KnowledgeVectorTable::vector_search`、`merge_insert`、`generation_id`、`CompactionMode::{Incremental, MaterializeAllDeletions}`。
  - [ ] `src-tauri/crates/spaces-knowledge/src/projection/{search.rs:1-184, search_fusion.rs:1-125, search_lexical.rs:1-160}`、`retrieval/hybrid.rs:1-166`、`src-tauri/src/spaces/structure/search.rs:1-110`：`RRF_K = 61.0`、`SearchOutputMode::{Passages, Nodes}`、`aggregate_by_node`、向量服务降级纯词法、`search_structure_global` 双级兜底。
  - [ ] `src-tauri/crates/spaces-knowledge/src/grounding/citations/mod.rs:1-74`：`validate_live_refs`、`CurrentCitationRef` 活体引用校验。
  - [ ] `src-tauri/crates/spaces-knowledge/src/projection/{object_types.rs:1-66, relations.rs:64-181}` & `health.rs:1-167`：`VALID_RELATION_KINDS` 10 类、`find_relation_path`（扩展为 `ImpactPropagationEngine`）、`VALID_HEALTH_KINDS` 5 类图谱健康巡检。
- [ ] **JSON Canvas 1.0 交换（→ `evosim-canvas-exchange` · `02-multimodal-canvas-layout-and-search`）**：
  - [ ] `src-tauri/src/spaces/canvas_exchange/{contracts.rs:1-181, validation.rs:1-76, conversion/mod.rs:1-299, file_import.rs:1-112, import.rs:1-159, export/mod.rs:1-161}`：`JsonCanvasDocumentV1`（`extensions` 透传）、32 MiB 上限、`base_revision` 冲突、`assets/<filename>` 穿越校验、版本化原子 `publish()` 与失败清理。
- [ ] **Action 注册与幂等持久化执行（→ `evosim-actions` · `04-orchestration-simulation-and-llm-judge`）**：
  - [ ] `src-tauri/src/spaces/actions/{mod.rs:1-291, catalog/definition.rs:1-188}`、`action_execution/invocation/{contracts.rs:1-42, execute/mod.rs:1-243, execute/durable.rs:1-63, execute/authorization.rs:1-57}`、`contract_codegen/action_schemas.rs:1-48`：`SpaceActionDefinition`、`compiled_validator` (`LazyLock`)、`idempotency_key` + `request_digest`、`Immediate`/`Durable` 双态、`action_schemas::export` 跨 Action `$defs` 冲突检测。

---

## 3. 仓库二：`spacedrive`（[https://github.com/spacedriveapp/spacedrive](https://github.com/spacedriveapp/spacedrive) · `main` · `c3523cc` · Apache-2.0）逐模块移植检查

- [ ] **双层内容寻址 VDFS 身份（→ `evosim-content-id` · `01-foundation-ontology-vdfs-and-tags`）**：
  - [ ] `core/src/domain/content_identity.rs:1-402`：`ContentIdentity`、27 类 `ContentKind`（`Document=4`/`Code=6`/`Config=12`/`ModelEntry=25`/`Memory=26` 等）、`ContentHashGenerator::{generate_content_hash, generate_integrity_hash, generate_sampled_hash_with_backend}`、拒绝 0 字节文件（`ContentHashError::EmptyFile`）、`<=100 KiB` 全量采样与 `>100 KiB` 58 KiB 采样 + 1 MiB 流式完整 BLAKE3。
- [ ] **路径保护、并发写乐观锁与预检回退（→ `evosim-fs-guard` · `03-security-mcp-agent-write-and-checkpoints`）**：
  - [ ] `core/src/ops/grants/{scope.rs:1-250, protect.rs:1-313}`：`PROTECTED_NAMES`（`.git`/`AGENTS.md`/`CLAUDE.md`/`SKILL.md` + 8.3 短名）、`DEFAULT_PATTERNS`（`GEMINI.md`/`AGENT.md`/`.cursor/rules/**`/`.github/workflows/**`/`.env*`）、`scope::fold`（剥离 NTFS ADS / 零宽 Unicode / 尾点空格）、`Protection` 嵌套空间单调继承（`MAX_PATTERNS = 100`）、`no_protected_descendant`、`same_file` + `reachable()` + `still_inside()` TOCTOU 复验。
  - [ ] `core/src/ops/agent_write/{mod.rs:1-313, conflict.rs:1-83, state.rs:1-296, ops.rs:1-1089}`：`WriteTurn` 串行写令牌、`Precondition { revision, content_hash }`、`WriteError::{Stale, PreconditionRequired, Exists, Partial, Cancelled, Placeholder}`、目录 `listing_hash`、`conflict_name`（`name (agent conflict N).ext` 保扩展名）、`StagedReceive` + `trash::trash` 写前备份与 rename 失败恢复、`Effect` 日志。
  - [ ] `core/src/ops/files/undo/preflight.rs:1-120`：`FileUndoAction::validate` 检测 `undo.running`/`undo.changed`/`undo.occupied`/`undo.irreversible`。
- [ ] **零缓存授权、Fail-Closed 审计与 MCP 传输防护（→ `evosim-auth` / `evosim-mcp-gateway` · `03-security-mcp-agent-write-and-checkpoints`）**：
  - [ ] `core/src/ops/grants/{authorize.rs:1-450, audit.rs:1-160}`：零缓存 `grants::authorize`、`authority_epoch` 围栏（`Superseded`/`StaleEpoch`）、审计落盘失败强制返回 `GrantError::Internal`、`grant_audit_tally` 分钟级防洪泛计数、`RETENTION_ROWS = 1,000,000` / `RETENTION_DAYS = 30` 裁剪。
  - [ ] `core/src/service/agent_mcp/{mod.rs:1-559, limits.rs:1-160}`：拒绝 `0.0.0.0`/`::` 通配符监听、非 loopback 强制 TLS 1.2/1.3、仅 loopback 无代理头允许写能力、`Limits`（4 会话/4 并发/32 全局、`Bucket` 10 req/s 突发 30、`ByteWindow` 256 MiB/h 块读 8 GiB/h、30s 超时、20 次失败锁 5min、`grep` 互斥独占）。
- [ ] **搜索流水线与权限下推（→ `evosim-search` · `02-multimodal-canvas-layout-and-search`）**：
  - [ ] `core/src/ops/search/{pipeline.rs:1-91, tag_scope.rs:1-92, content/query.rs:1-176, grep/query.rs:1-307, semantic/query.rs:1-188}`：`order`/`window`/`narrow`/`page` 稳定分页打破平局、`TagScope` 交并过滤、`GrepQuery` + `CancelOnDrop`、`IndexScope { under, not_under, except_under }` 权限前置下推。
- [ ] **声明式 LLM-as-Judge 决策引擎（→ `evosim-judge` · `04-orchestration-simulation-and-llm-judge`）**：
  - [ ] `core/src/ops/decisions/{schema.rs:1-319, decide.rs:1-150, backend.rs:1-361, job.rs:1-120}`：`DecisionSchema`（内置 + `<data_dir>/decisions/*.json` 热覆盖 + 单文件损坏跳过）、`Question::{Choice, Score, Noul}`、`check_answers` 概率合法性校验、`DecisionBackend` trait + loopback/`.no_proxy()`/`redirect::Policy::none()` 本地隐私围栏、`DecisionJob`（`RESUMABLE = true`, `BATCH_SIZE = 16`）扩展支持 T1/T2/T3 与必填 `evidence_refs[]`。

---

## 4. 仓库三：`mind-map`（[https://github.com/wanglin2/mind-map](https://github.com/wanglin2/mind-map) · `main` · `5ee941d` · `simple-mind-map@0.14.0-fix.3` · MIT）移植与 ReactFlow 桥接检查

- [ ] **命令历史与快捷键作用域隔离（`03-security-mcp-agent-write-and-checkpoints` / `02-multimodal-canvas-layout-and-search`）**：
  - [ ] `simple-mind-map/src/core/command/Command.js:L12-L259`：已解耦 `this.mindMap` 改为 ReactFlow Draft Store；支持节流入栈、JSON 去重、n 步 `back(step)`/`forward(step)` 越界保护、`pause`/`recovery` 批处理、`emitDataUpdatesEvent` 惰性 `create`/`update`/`delete` 节点/边 Diff 明细。
  - [ ] `simple-mind-map/src/core/command/KeyCommand.js:L4-L248`：`editNodeClassList` 输入焦点白名单防终端/表单/搜索框快捷键劫持；`save`/`restore` 栈式快捷键接管用于 `⌘K` 命令面板。
- [ ] **无 DOM 纯函数双向解析器与多格式导出（`05-evolution-roles-bridge-plugins-and-memory`）**：
  - [ ] `simple-mind-map/src/parse/{markdownTo.js:L46-L113, toMarkdown.js:L16-L49, toTxt.js:L1-L35}`：扩展 `markdownTo.js` 保留正文段落/代码块至 `node-contents/{id}.json`（解决上游仅解析 Heading/List 限制）。
  - [ ] `simple-mind-map/src/parse/xmind.js:L18-L337` & `plugins/{Export.js:L17-L460, ExportPDF.js:L6-L71, ExportXMind.js:L4-L24}`：支持 XMind Zen/2023 + XMind 8 双代互通、`svgToPng` 超大画布 `maxCanvasSize` 等比降采样、PNG/JPG/SVG/PDF/XMind/MD/JSON 全链路导出。
- [ ] **ReactFlow ↔ SimpleMindMap 双层桥接边界核查（`ADR-0008` · `02-multimodal-canvas-layout-and-search`）**：
  - [ ] **严禁替换主画布**：ReactFlow（`@xyflow/react`）保持为 100% 统一图谱渲染底座；仅第 15 种 `Free Workflow Canvas` 允许拓扑编辑，其余 14 种布局严格只读。
  - [ ] **MVP 只读桥接检查**：若短期对 `Mindmap`/`Fishbone` 启用 `simple-mind-map` 桥接面板，必须强制 `setMode('readonly')`、对齐 `data-node-*`/`data-edge-*` 点击回桥（NodePopup/F3 搜索高亮/C15 回放一致），且节点数 `> 1000` 自动切换 Cytoscape.js。
  - [ ] **稳定版 Headless Layout Adapter 检查**：从 7 个实测布局类（`LogicalStructure.js`、`MindMap.js`、`OrganizationStructure.js`、`CatalogOrganization.js`、`Timeline.js`、`VerticalTimeline.js`、`Fishbone.js` + `fishboneUtils.js`；注意 `RIGHT_FISHBONE*` 未在 `Render.js:L45-L70` 默认注册）剥离 `@svgdotjs/svg.js` 渲染耦合，仅输出 `{ id, x, y, dir }` 纯坐标喂给 ReactFlow `LayoutStrategy`。
  - [ ] **协同感知与 IME 保护检查**：参考 `plugins/Cooperate.js:L13-L284`（`Y.Doc`/`Y.Map` + `awareness`）与 `plugins/RichText.js:L46-L884`（`compositionstart/update/end` 中文输入法防误触发）。

---

## 5. 仓库四：`tagspaces` Core（[https://github.com/tagspaces/tagspaces](https://github.com/tagspaces/tagspaces) · `develop` · `c5c3aac` · `v6.15.3` · AGPL-3.0 Core + MIT 包）移植检查

> **前置铁律**：移植以下任一模块前，必须先通过 [CHECKLIST-agpl-license-compliance.md](CHECKLIST-agpl-license-compliance.md) 的 `tagspacespro/` 零污染扫描，且所有 AGPL-3.0 移植文件集中放入 `packages/web/src/vendor-agpl/tagspaces-core/`。

- [ ] **MIT 公共包安全引入（Layer 1）**：仅按需安装已核验 MIT 包（`@tagspaces/tagspaces-common@4.8.9`、`@tagspaces/tagspaces-search@4.9.3` 等），核验 `package-lock.json` / `pnpm-lock.yaml` 零 `@tagspacespro/*`。
- [ ] **纯 TS 逻辑直移（Layer 2 · `01-foundation-ontology-vdfs-and-tags` / `03-..` / `05-..`）**：
  - [ ] `src/renderer/services/taglibrary-utils.ts:L14-L145` + `taglibrary-default.ts:L22-L205` + `smart-tags.ts:L1-L84`：保留 `workSpaceId` 隔离、`ExtTagLibrary` 只读外库、`setTagLibrary` 自动过滤 `locationId`/`readOnly`；移除 `geoTagging`/`dateTagging` Pro 门控；替换 `tsTagLibrary` → `evosimTagLibrary` 及品牌字样。
  - [ ] `src/renderer/services/zodObjects.ts:L19-L104`：`getZodTags` 受控枚举 + `ObjectSchema`/`imageDescriptionObj`/`getZodDescription`。
  - [ ] `src/renderer/services/{export-import-utils.ts:L49-L168, export-import-validators.ts:L29-L368, secure-crypto.ts:L157-L250, locations-transfer.ts:L25-L98}`：保留 `TransferEnvelope` (`EXPORT_VERSION = 1`)、`NON_IMPORTABLE_SETTINGS_KEYS`、`PBKDF2 600k + AES-256-GCM` 及 CBC-HMAC 降级、`evaluatePasswordStrength`；导出文件名前缀替换为 `evosim-*`。
  - [ ] `src/main/macUserTags.ts:L26-L94`：`parseMacUserTags`（Node 单测）+ `readMacOSTags`（`xattr` + `plutil` 绕开 `mdls`）。
  - [ ] `src/renderer/services/search.ts:L29-L58` & `tagspaces.namespace.d.ts:L99-L125`：`haveSearchFilters` + `TS.SearchQuery`（`tagsAND/OR/NOT`）。
- [ ] **边车标签与缩略图/双视角移植（剥离 MUI/Redux 与全部 `Pro.*`）**：
  - [ ] `src/renderer/hooks/TaggingActionsContextProvider.tsx:L249-L985` + `utils/CommonLocation.ts:L1246-L1308`：删除所有 `import { Pro }` 与 Pro 弹窗调用，保留文件名编码与 `.ts/` 边车 JSON 双模无锁读写。
  - [ ] `src/renderer/services/thumbsgenerator.ts:L122-L1187` + `hooks/ThumbGenerationContextProvider.tsx:L68-L116`：保留 8 类格式、30MB 上限、`isBlankCanvas`、`runInPool(limit=6)`、`AbortSignal`、`isStale()` 与 `URL.revokeObjectURL` 防泄漏清理。
  - [ ] `src/renderer/perspectives/{grid,list,common}/*`：仅移植 `grid` 与 `list` 两套 Core 视角（**彻底排除 6 个 Pro 视角、9 个 Pro Context Providers、10 个 Pro UI 与 `Pro.exportAsCsv`**）；保留 `CellVisibilityContext` 单实例 `IntersectionObserver` 与 `CellView` O(1) `Set` 选中隔离。

---

## 6. 移植回归门禁（Porting Regression Gates）

- [ ] **Rust 移植单测全绿**：
  - `evosim-fs-guard` 跑通移植自 `spacedrive` 的 `names_count_up_from_one_and_keep_the_extension`、`dotfiles_directories_and_bare_names_take_the_marker_at_the_end`、`every_named_field_must_match`、`a_directory_hash_moves_with_its_children`、`default_patterns_hold_at_any_depth`、`space_patterns_hold_inside_the_space` 及符号链接逃逸单测。
  - `evosim-search` 跑通移植自 `spacedrive` 的 `narrowing_preserves_everything_the_page_can_reach`、`equal_scores_tiebreak_deterministically` 与 `knovum` 混合检索测试。
  - `evosim-storage-sqlite` 跑通移植自 `knovum` 的 13 项静默期 blocker 拦截与 `VACUUM INTO` 后 FTS5 对齐单测。
  - `evosim-canvas-exchange` 跑通移植自 `knovum` 的导入校验、32 MiB 上限与原子导出故障清理单测。
  - `evosim-judge` 跑通移植自 `spacedrive` 的 `every_builtin_schema_validates`、`a_user_schema_replaces_a_builtin_and_a_broken_file_is_skipped`、`only_loopback_endpoints_are_accepted`、`answers_parse_from_the_wire_format`。
  - `evosim-mcp-gateway` 跑通移植自 `spacedrive` 的 `wildcards_and_names_are_refused`、`non_loopback_addresses_need_tls` 与 `knovum` `action_execution/invocation/tests/{digest,mod,trust}` 幂等重放测试。
- [ ] **Web 移植单测全绿**：
  - `Command.js` 移植版覆盖 `back(step)`/`forward(step)` 越界拦截、`pause`/`recovery` 与 `data_change_detail` Diff 测试。
  - `parse/{markdownTo,toMarkdown,xmind}` 覆盖跳级 Heading、段落保留与 XMind 2023/XMind 8 往返测试。
  - `taglibrary-utils`/`zodObjects`/`export-import-validators`/`secure-crypto`/`macUserTags` 全量 Vitest 单测通过（含 AES-GCM 与 CBC-HMAC 降级加解密往返）。
