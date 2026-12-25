# EvoSim Rust 核心源码复用矩阵（Knovum + Spacedrive）

> **调研基准**：基于对两大本地开源仓库一手 Rust 源码的逐文件核验生成，所有文件路径、符号名（struct / enum / trait / fn / const）、SQL/FTS5 定义与行号区间均直接核验自磁盘源码。
>
> - **目标需求基线**：`/root/codespace/docs/feature/evosim-feature-analysis.md`（2.x / 3.x / 4.x / 5.x + 统一 LLM-as-judge 模板体系 + Acceptance Criteria）
> - **上游仓库 1**：`knovum` — [https://github.com/madebyzan/knovum](https://github.com/madebyzan/knovum) · 本地克隆 `/root/codespace/source-code/knowledge-graphs/knovum`（MIT · `main` · `d9e0bf1`，Rust `1.94`，`sqlx 0.9.1` + `axum 0.8.9` + `rmcp 3.9.0` + `lancedb 0.42.1` + `ts-rs 12.0.1`）
> - **上游仓库 2**：`spacedrive` — [https://github.com/spacedriveapp/spacedrive](https://github.com/spacedriveapp/spacedrive) · 本地克隆 `/root/codespace/source-code/dev-tools-verticals/spacedrive`（Apache-2.0 · `main` · `c3523cc`，Rust `1.95`，`sqlx 0.8` + `sea-orm` + `axum 0.7.9` + `lancedb 0.15` + `blake3 1.5.5` + `globset 0.4.15` + `specta`）
> - **许可前提**：EvoSim 整体以 **AGPL-3.0** 开源发布，合法单向兼容 `MIT` 与 `Apache-2.0` 源码的直接移植（Direct Port）与适配改造（Adapt）。

---

## 目录

1. [全量需求-源码复用矩阵（Feature-to-Source Matrix）](#1-全量需求-源码复用矩阵feature-to-source-matrix)
2. [验收标准与测试判据映射（Acceptance Criteria & TC Coverage）](#2-验收标准与测试判据映射acceptance-criteria--tc-coverage)
3. [核心子系统深度拆解（Deep Module Breakdown）](#3-核心子系统深度拆解deep-module-breakdown)
   - [3.1 Auth & MCP Access Guardrails（权限与 MCP 安全护栏）](#31-auth--mcp-access-guardrails权限与-mcp-安全护栏)
   - [3.2 Quiescent Snapshot & FTS5 Alignment（静默期快照与 FTS5 索引一致性）](#32-quiescent-snapshot--fts5-alignment静默期快照与-fts5-索引一致性)
   - [3.3 Content-Addressed VDFS Identity & Conflict Isolation（双层内容寻址与并发写隔离）](#33-content-addressed-vdfs-identity--conflict-isolation双层内容寻址与并发写隔离)
   - [3.4 Declarative LLM-as-Judge & Decision Engine（声明式评审与动作执行引擎）](#34-declarative-llm-as-judge--decision-engine声明式评审与动作执行引擎)
   - [3.5 Hybrid Multi-Strategy Search（多策略混合检索与图谱/引用融合）](#35-hybrid-multi-strategy-search多策略混合检索与图谱引用融合)
   - [3.6 JSON Canvas 1.0 Exchange（标准画布双向交换协议）](#36-json-canvas-10-exchange标准画布双向交换协议)
4. [EvoSim Rust Crate/Module 边界规划与依赖冲突治理](#4-evosim-rust-cratemodule-边界规划与依赖冲突治理)
5. [MIT / Apache-2.0 许可合规与归属清单（Attribution Checklist）](#5-mit--apache-20-许可合规与归属清单attribution-checklist)

---

## 1. 全量需求-源码复用矩阵（Feature-to-Source Matrix）

> **策略定义**：
> - **Direct Port**：数据结构、算法逻辑或 SQL 契约几乎零语义改动即可直接抽取到 EvoSim Rust crate 中复用（仅剥离宿主 Tauri `AppHandle` / SeaORM `CoreContext` 胶水层）。
> - **Adapt**：核心状态机/协议/流水线骨架高度匹配，需结合 EvoSim 本体对象模型（C17）、六角色 RBAC 或多模型适配层扩展字段与语义。
> - **Design Reference**：核心思想、数据结构或安全不变式可借鉴，但 EvoSim 已明确主蓝本（如 n8n、ReactFlow、spec2agent）或运行在前端/外部进程，仅作 Rust 侧接口对齐参考。
> - **N/A (Non-Rust / Frontend / External)**：该需求主要落在前端 UI 或跨 App 外部调度，无需从 `knovum`/`spacedrive` Rust 核心复用。

### 1.1 2.x 稳定版本（F2–F10）

| 需求 ID | 模块名称 | 复用源 | 核验源码路径与行号 | 核心符号（struct / enum / trait / fn） | 复用策略 | 工作量 / 风险评估 |
|---|---|---|---|---|---|---|
| **F2** | 沙盘推演模式 | `knovum` | `src-tauri/crates/spaces-knowledge/src/projection/relations.rs:64-181` | `find_relation_path`, `build_graph`, `find_path`, `unwind`, `RelationEdge`, `PathPredecessor` | **Adapt** | **低（1–2d）**：现有为最短路径 BFS，扩展为方向感知全可达子图 + 边权重累计即可承接 2.x 简化传播与 5.x C13 基座。 |
| **F3** | 语义搜索引擎（图谱内四合一） | `knovum` + `spacedrive` | `knovum`: `src-tauri/crates/spaces-knowledge/src/projection/{search.rs:1-184, search_fusion.rs:1-125, search_lexical.rs:1-160}`, `src-tauri/crates/spaces-knowledge/src/retrieval/hybrid.rs:1-166`, `src-tauri/src/spaces/structure/search.rs:1-110`, `src-tauri/crates/vector-index/src/store.rs:1-250`<br>`spacedrive`: `core/src/ops/search/{pipeline.rs:1-91, tag_scope.rs:1-92, content/query.rs:1-176, grep/query.rs:1-307, semantic/query.rs:1-188}`, `crates/store/src/vectors.rs:988-1120` | `SearchFilter`, `SearchOutputMode`, `search_knowledge_hybrid`, `fuse_matches`, `reciprocal_rank_fusion`, `rrf_rank_score` (`RRF_K=61.0`), `KnowledgeVectorIndex`, `KnowledgeVectorTable::vector_search`, `search_structure_global`<br>`pipeline::{order, window, narrow, page}`, `TagScope::{resolve_if_active, admits}`, `HybridSearch`, `sd_store::hybrid_search`, `sd_store::fuse` | **Adapt** | **中（4–6d）**：`knovum` 已有独立 crate `knovum-spaces-knowledge` + `knovum-vector-index`（LanceDB + FTS5 trigram/unicode61 + RRF）；`spacedrive` 补齐确定性分页排序 `pipeline.rs`、实时 `grep` 与 `TagScope` 交并过滤。需注意两者 LanceDB 版本差（`0.42.1` vs `0.15`），统一采用 `knovum` 的新栈。 |
| **F4** | workflow 编排引擎（DAG→DSL→LLM，横切基座） | `knovum` | `src-tauri/src/spaces/action_execution/invocation/{contracts.rs:1-42, execute/mod.rs:1-243, execute/durable.rs:1-63, execute/authorization.rs:1-57}`<br>`src-tauri/src/spaces/agent_mcp_server/run_tools.rs:1-105`<br>`src-tauri/src/local_gateway/{mcp_routes.rs:1-297, audit.rs:1-133}` | `ActionInvocationRequest`, `ActionInvocationOutcome::{Projection, CommittedReceipt, AcceptedRun}`, `invoke_with_app`, `durable::create`, `RunControlCommand::{Pause, Resume, Cancel, Retry}`, `control_run`, `get_run`, `McpServicePool`, `handle_mcp_request`, `record_audit` | **Adapt** | **中（4–5d）**：DAG 执行引擎主蓝本为 n8n，但 `knovum` 的**幂等调用消化（`idempotency_key` + `request_digest`）、持久化 Run/Step 表结构、Pause/Resume/Cancel/Retry 控制面、网关 Bearer/OAuth 认证+限流+审计**可直接承接 F4 的编排服务 API 与断点续跑状态机。 |
| **F5** | 多 Agent 并行与协同 | `spacedrive` + `knovum` | `spacedrive`: `core/src/ops/agent_write/{mod.rs:1-313, ops.rs:1-1089, conflict.rs:1-83, state.rs:1-296}`, `core/src/ops/grants/{protect.rs:1-313, scope.rs:1-250}`<br>`knovum`: `src-tauri/crates/spaces-db/src/authorization/{mod.rs:1-74, scope.rs:1-239}` | `WriteTurn`, `Precondition`, `PathState`, `WriteOutcome`, `WriteError::{Stale, PreconditionRequired, Exists, Partial}`, `conflict_name`, `write_file_in`, `move_path_in`, `delete_in`, `Protection`, `PROTECTED_NAMES`, `DEFAULT_PATTERNS`<br>`PrincipalKind::{User, BuiltinAgent, ExternalAgent}`, `RunScope` | **Direct Port**（`conflict.rs` / `protect.rs` / `state.rs`）+ **Adapt**（`ops.rs`） | **中（3–4d）**：完美补齐多 CLI 并发写入冲突防御（乐观锁 `expect.content_hash` + `conflict_name` 保扩展名不覆写 + 保护路径黑名单防 Agent 改写 `.git`/`AGENTS.md`/`CLAUDE.md`/`SKILL.md`/`.env*`）。需剥离 `CoreContext` / `VolumeManager` 依赖，替换为 EvoSim worktree/project 路径句柄。 |
| **F6** | Gap Detection 与主动式 AI 建议 | `knovum` | `src-tauri/crates/spaces-knowledge/src/health.rs:1-167`<br>`src-tauri/src/spaces/agent_mcp_server/action_tools/mod.rs:47-97` | `list_knowledge_health_issues`, `list_in_connection`, `VALID_HEALTH_KINDS` (`unsupported-claim`, `contradicted-claim`, `ungrounded-evidence`, `answered-open-question`, `stale-provenance`) | **Adapt** | **低（1–2d）**：`knovum` 的 5 类结构化图谱健康巡检 SQL（缺失支撑、矛盾声明、无溯源证据、已答未闭环问题、过期溯源）可直接转化为 F6 拓扑主动建议与质量风险检测引擎。 |
| **F8** | RAG 知识库检索（经 spec2agent 接口） | `knovum` | `src-tauri/src/spaces/agent_mcp_server/query/search.rs:146-241` | `search_multi_space`, `MAX_MULTI_SPACE_SEARCH`, 跨 Space 轮询交错合并排序逻辑 | **Design Reference** | **低（<1d）**：EvoSim 不承载外部 RAG 引擎（由 spec2agent 提供）；可借鉴 `search_multi_space` 的跨库结果交错归并（position ASC + strength DESC）与共享单次 query embedding 模式。 |
| **F9** | 知识图谱引擎与多布局图谱渲染 | `knovum` | `src-tauri/src/spaces/canvas_exchange/{contracts.rs:1-181, validation.rs:1-76, conversion/mod.rs:1-299, file_import.rs:1-112, import.rs:1-159, export/mod.rs:1-161}` | `JsonCanvasDocumentV1`, `JsonCanvasNodeV1`, `JsonCanvasEdgeV1`, `NodeFrameV1`, `validation::validate`, `conversion::prepare`, `file_import::import`, `import::import_nodes`, `export::write`, `export::publish` | **Direct Port**（`contracts.rs` + `validation.rs` + `export::publish`）+ **Adapt**（`conversion` / `import`） | **中（2–3d）**：前端 15 布局由 ReactFlow/SimpleMindMap 承担；后端图谱持久化与标准 `.canvas`（JSON Canvas 1.0）导入导出直接复用 `knovum` 整套强校验与原子落盘管线。 |
| **F10** | 浏览器式多任务窗口 | — | — | — | **N/A (Frontend / Desktop Shell)** | 前端标签页与桌面多窗由 React + 桌面壳（cherry-studio/gloomberb 蓝本）承担，无 Rust 核心复用项。 |

### 1.2 3.x 订阅版本（A1–A5）

| 需求 ID | 模块名称 | 复用源 | 核验源码路径与行号 | 核心符号（struct / enum / trait / fn） | 复用策略 | 工作量 / 风险评估 |
|---|---|---|---|---|---|---|
| **A1** | 演化模式（0→1） | `spacedrive` + `knovum` | `spacedrive`: `core/src/ops/decisions/{schema.rs:1-319, decide.rs:1-150, backend.rs:1-361}`<br>`knovum`: `src-tauri/src/spaces/backup.rs:64-125` | `DecisionSchema`, `Decider`, `check_answers`<br>`assert_quiescent` | **Adapt** | **低（2d）**：复用 `spacedrive` 决策引擎支撑 Phase 1.5 三层质量门（aggregate ≥ 75 且单维 ≥ 40），复用 `knovum` 静默检查支撑 Phase 2 pre-goal 门禁前状态确认。 |
| **A2** | 预设 Agent 角色库 | `knovum` + `spacedrive` | `knovum`: `src-tauri/src/spaces/actions/discovery/policy.rs:1-82`, `src-tauri/src/spaces/actions/mod.rs:17-160`<br>`spacedrive`: `core/src/ops/decisions/schema.rs:176-256` | `ExternalMcpPolicy`, `SpaceActionDefinition`, `SpaceActionTier`<br>`load_registry`, `SchemaOrigin::{Builtin, User}`, `user_schema_dir` | **Design Reference** | **低（1d）**：借鉴 `spacedrive` 的「内置 JSON + 用户目录热覆盖 + 单文件损坏隔离」注册表加载模式管理行业角色模板与校验规则。 |
| **A4** | spec2agent 调度器 | `knovum` | `src-tauri/src/spaces/backup.rs:3-9`, `src-tauri/src/spaces/action_execution/invocation/execute/durable.rs:1-63` | `reserve_maintenance` (`JobAdmissionReservation`), `durable::create` | **Design Reference** | **低（1d）**：A4 调度器通过 Unix Socket / gRPC 调 spec2agent 容器，可借鉴 `knovum` 的维护准入预留（`JobAdmissionReservation`）与持久化任务表。 |
| **A5** | 导出代码库与接口资产（含 MCP Server 封装） | `knovum` + `spacedrive` | `knovum`: `src-tauri/src/spaces/agent_mcp_server/{mod.rs:1-223, read_tools.rs:1-101, run_tools.rs:1-105, action_tools/mod.rs:1-310, transport.rs:1-26}`, `src-tauri/src/local_gateway/{mcp_routes.rs:1-297, contracts.rs:1-120}`, `src-tauri/src/spaces/canvas_exchange/export/mod.rs:1-161`<br>`spacedrive`: `core/src/service/agent_mcp/{mod.rs:1-559, limits.rs:1-160, rest.rs:1-90, tools.rs:1-200, SKILL.md:1-167}` | `SpaceMcpServer`, `McpServicePool`, `StreamableHttpService`, `handle_mcp_request`, `export::write`, `export::publish`<br>`agent_mcp::{listen_addr, transport, tls_config, start}`, `Limits`, `Bucket`, `ByteWindow`, `Tool`, `SKILL` | **Direct Port**（MCP Server 骨架 + 限流桶 + 原子导出）+ **Adapt**（OAuth/TLS 路由） | **中（4–5d）**：`knovum` 提供基于官方 `rmcp 3.9` 的 Streamable HTTP MCP Server + OAuth RFC 9728 挑战；`spacedrive` 提供极严格的传输层安全（禁止 wildcard bind、非 loopback 强制 TLS、每小时字节预算 `ByteWindow` 与令牌桶 `Bucket`）。二者互补融合，直接构成 EvoSim MCP 网关与资产导出底座。 |

### 1.3 4.x 企业版本（B3, B8–B12, RBAC）

| 需求 ID | 模块名称 | 复用源 | 核验源码路径与行号 | 核心符号（struct / enum / trait / fn） | 复用策略 | 工作量 / 风险评估 |
|---|---|---|---|---|---|---|
| **B3** | 质量追溯与图谱更新质量审计 | `knovum` + `spacedrive` | `knovum`: `src-tauri/src/local_gateway/audit.rs:1-133`, `src-tauri/crates/spaces-knowledge/src/health.rs:1-167`, `src-tauri/crates/spaces-knowledge/src/projection/relations.rs:64-181`<br>`spacedrive`: `core/src/ops/grants/audit.rs:1-160` | `record_audit`, `list_audit_log`, `GatewayAuditEvent`, `list_knowledge_health_issues`, `find_relation_path`<br>`audit::{Decision, AuditResult, TallyKind, RequestMeta}`, `RETENTION_ROWS`, `RETENTION_DAYS` | **Adapt** | **中（2–3d）**：`spacedrive` 的 **fail-closed 审计写入（审计落盘失败则拒绝响应）** + 防洪泛分钟级计数表（`grant_audit_tally`）+ 百万行/30天自动裁剪，远强于 `knovum` 500 行上限日志；结合 `knovum` 5 类图谱健康巡检，直接支撑"图谱越用越准/越用越脏"审计闭环。 |
| **B8** | 用户自定义节点操作（草稿态 + 冲突检测） | `knovum` + `spacedrive` | `knovum`: `src-tauri/src/spaces/canvas_exchange/{file_import.rs:60-76, import.rs:69-85}`<br>`spacedrive`: `core/src/ops/agent_write/{mod.rs:94-110, state.rs:195-217}` | `SpaceEditRevisionConflict`, `base_revision`, `receipts::find_typed`<br>`Precondition`, `state::check`, `WriteError::Stale` | **Adapt** | **低（1–2d）**：前端草稿态由 React 维护；后端提交时复用 `knovum` 的 `base_revision` 乐观锁 + 幂等收据 `mutation_id` + `digest`，以及 `spacedrive` 的字段/文件级 `Precondition` 比对，精确检测多端编辑冲突。 |
| **B9** | 提交修改与 Checkpoint 回退工作流 | `knovum` + `spacedrive` | `knovum`: `src-tauri/src/spaces/backup.rs:1-125`, `src-tauri/src/backup/database.rs:1-155`<br>`spacedrive`: `core/src/ops/agent_write/ops.rs:287-412,1045-1089`, `core/src/ops/files/undo/preflight.rs:1-120` | `reserve_maintenance`, `assert_quiescent` (13 blockers), `reindex_search`, `assert_search_aligned`, `database::{snapshot, validate, baselines, restorable, upgrade}`<br>`Effect::{Created, Replaced, Moved, Trashed, Attributes}`, `append_journal_for`, `FileUndoAction`, `ValidatedAction::validate`, `reversals` | **Direct Port**（`backup.rs` + `database.rs` 核心算法）+ **Adapt**（`Effect` 日志与预检回退） | **高收益 · 中（4–5d）**：`knovum` 的静默期快照 + `VACUUM INTO` 后 FTS5 重建校验 + 迁移基线指纹 `fingerprint()` 是 SQLite Checkpoint 落盘的黄金标准；`spacedrive` 的写前备份进 Trash + `Effect` 操作日志 + 回退前 `preflight` 检测文件漂移（`CHANGED` / `OCCUPIED` / `IRREVERSIBLE`）完美支撑单步/多步可逆回退。 |
| **B10** | 编辑器创造模式（YAML/JSON 可扩展组件） | `knovum` | `src-tauri/src/contract_codegen/action_schemas.rs:1-48`, `src-tauri/src/spaces/actions/mod.rs:220-258` | `action_schemas::export`, `compiled_validator` (`jsonschema::Validator`), `validate_parameters` | **Design Reference** | **低（1–2d）**：复用 `knovum` 的 Draft 2020-12 JSON Schema 聚合导出与启动期 `LazyLock` 编译校验器模式，对 B10 的 `editor-components.yaml` / JSON 组件声明执行强 Schema 校验。 |
| **B11** | 多模型管理 Admin Panel | `knovum` | `src-tauri/src/spaces/actions/mod.rs:193-212`, `src-tauri/crates/ai/src/` | `RequestedModelTarget`, `TaskTargetSelection` | **Design Reference** | **低（<1d）**：B11 主蓝本为 Dify-Plus/spec2agent；仅参考 `knovum` 的 `RequestedModelTarget { connection_id, model_id }` 按动作路由覆盖模型接口。 |
| **B12** | 全局命令面板 | `knovum` | `src-tauri/src/spaces/structure/search.rs:30-90` | `search_structure_global`（FTS5 + `instr(lower())` 双级兜底） | **Adapt** | **低（1d）**：前端 ⌘K 交互参考 Gloomberb；后端节点/分组瞬时跳转检索可直接复用 `search_structure_global`。 |
| **RBAC** | 六角色权限体系（横切） | `knovum` + `spacedrive` | `knovum`: `src-tauri/crates/spaces-db/src/authorization/{mod.rs:1-74, grant.rs:1-130, scope.rs:1-239}`, `src-tauri/src/spaces/actions/discovery/policy.rs:1-82`<br>`spacedrive`: `core/src/ops/grants/authorize.rs:1-450` | `AuthorizationContext`, `Principal`, `PrincipalKind`, `RunScope`, `ExternalMcpAccessLevel`, `ExternalMcpPolicy`<br>`authorize`, `Access`, `GrantCap`, `GrantError`, `retire`, `fence` (`authority_epoch`) | **Adapt** | **中（3–4d）**：基于 `knovum` Grant 数据模型 + `spacedrive` 零缓存实时验权与 `authority_epoch` 纪元围栏，扩展出 EvoSim 六角色（访客/成员/审计员/设计师/开发者/管理员）的数据层与操作层双维鉴权。 |

### 1.4 5.x 可选扩展与 OAG 升级（C1–C4, C13–C19）

| 需求 ID | 模块名称 | 复用源 | 核验源码路径与行号 | 核心符号（struct / enum / trait / fn） | 复用策略 | 工作量 / 风险评估 |
|---|---|---|---|---|---|---|
| **C1** | 插件化与策略扩展 | `spacedrive` + `knovum` | `spacedrive`: `core/src/ops/decisions/{schema.rs:176-256, backend.rs:94-101}`<br>`knovum`: `src-tauri/src/spaces/actions/mod.rs:214-258`, `src-tauri/src/spaces/agent_mcp_server/extensions/` | `DecisionBackend` trait, `load_registry`, `SpaceActionDefinition`, `compiled_validator` | **Design Reference** | **低（1–2d）**：2.x 策略接口落地与扩展清单热加载参考 `spacedrive` 的 Trait + 目录 JSON 注册表模式与 `knovum` 的 `extensions` 代理。 |
| **C2** | LLM-as-judge T3 对比评分落地 | `spacedrive` | `core/src/ops/decisions/{schema.rs:29-174, decide.rs:84-121, backend.rs:34-68,233-297}` | `DecisionSubject::DuplicateGroup`, `Decider::group`, `Question::{Choice, Score, Noul}`, `Answer`, `check_answers` | **Adapt** | **低（2d）**：`DuplicateGroup` 本质即「多候选对象横向择优并输出每个候选的概率分布」，泛化为 `DecisionSubject::ComparisonGroup` 即完美落地 T2 排序评分与 T3 A/B 对比评分。 |
| **C3** | 记忆中枢深度集成 | `spacedrive` | `core/src/domain/content_identity.rs:64-100` | `ContentKind::Memory = 26`, `ContentKind::ModelEntry = 25` | **Design Reference** | **低（<1d）**：C3 主蓝本为 TencentDB Agent Memory + Graphiti；仅复用 `ContentKind` 枚举分类，确保记忆资产与模型产物纳入统一内容身份体系。 |
| **C4** | 画布 AI 生图 | `knovum` | `src-tauri/src/spaces/actions/catalog/definition.rs:14-27`, `src-tauri/src/spaces/actions/mod.rs:269-280` | `canvas_image_action`, `is_image_transform`, `SpaceActionCategory::ImageEditing`, `SpaceActionInputRole::Image` | **Design Reference** | **低（<1d）**：C4 主蓝本为 OpenPencil；可参考 `knovum` 将图像生成/变换动作统一纳入 `SpaceActionExecutionMode::Durable` 与资产版本修订流。 |
| **C13** | 确定性逻辑工具（F2 升级） | `knovum` | `src-tauri/crates/spaces-knowledge/src/projection/relations.rs:64-181` | `find_relation_path`, `build_graph`, `find_path`, `is_symmetric_kind` | **Adapt** | **中（2–3d）**：在 `knovum` 的 SQLite 关系图装载器基础上升级为 `ImpactPropagationEngine`（支持有向/无向边权重、拓扑排序、环检测与逐跳深度传播）。 |
| **C14** | 动作闭环（F6 升级） | `knovum` | `src-tauri/src/spaces/actions/{mod.rs:1-291, catalog/definition.rs:1-188, discovery/policy.rs:1-82}`<br>`src-tauri/src/spaces/action_execution/invocation/{contracts.rs:1-42, execute/mod.rs:1-243, execute/durable.rs:1-63}`<br>`src-tauri/src/contract_codegen/action_schemas.rs:1-48` | `SpaceActionDefinition`, `SpaceActionImpact`, `SpaceActionExecutionMode`, `ActionInvocationRequest`, `ActionInvocationOutcome`, `invoke_with_app`, `durable::create`, `action_schemas::export` | **Adapt** | **中（3–4d）**：`knovum` 的 Action Catalog → JSON Schema 编译校验 → 幂等收据 → Immediate/Durable 分发 → TS/JSON Schema 契约导出，是 C14「缺口 → 待办 Action 对象 → 自动执行 → 回写状态」最完整的现成 Rust 实现。 |
| **C15** | 推演链可见性（B3 升级） | `knovum` + `spacedrive` | `knovum`: `src-tauri/crates/spaces-knowledge/src/grounding/citations/mod.rs:1-74`, `src-tauri/src/spaces/agent_mcp_server/run_tools.rs:11-31`<br>`spacedrive`: `core/src/ops/decisions/{decide.rs:130-150, backend.rs:34-59}` | `validate_conversation_citations`, `CurrentCitationRef`, `get_run` (`include_events` + `after_sequence`), `DecisionRow`, `Answer::{Choice, Score, Noul}` (`probabilities`, `confidence`) | **Adapt** | **低（2d）**：组合 `knovum` 的 Run/Step/Event 序列日志 + 引用块防篡改校验，以及 `spacedrive` 决策结果中的概率分布与置信度字段，提供可验证的推理审计数据底座。 |
| **C16** | 检索权限护栏（F8/F3 升级） | `knovum` + `spacedrive` | `knovum`: `src-tauri/crates/spaces-db/src/authorization/{mod.rs:1-74, grant.rs:1-130, scope.rs:1-239}`, `src-tauri/src/spaces/agent_mcp_server/access.rs:1-79`, `src-tauri/src/spaces/actions/discovery/policy.rs:1-82`<br>`spacedrive`: `core/src/ops/grants/{authorize.rs:1-450, protect.rs:1-313, scope.rs:1-250}`, `core/src/ops/search/grep/query.rs:188-295` | `authorize_read`, `authorize_write`, `authorize_run_control`, `require_space`, `AuthorizationContext::{require_read, require_action, require_write_target}`, `ExternalMcpPolicy::allows_action`<br>`grants::authorize`, `Protection::find_below`, `scope::resolve`, `IndexScope` (`under` / `not_under` / `except_under` 前置过滤) | **Direct Port**（`scope.rs` / `protect.rs` / `AuthorizationContext`）+ **Adapt**（`IndexScope` 下推 `governance.accessLevel`） | **高收益 · 中（3–4d）**：严格落实 OAG「人类不可见 → AI 不可见」——检索 SQL 与向量过滤（`not_under` / `space_id` / `accessLevel`）在候选生成前下推过滤，而非生成后清洗；同时集成 `spacedrive` 的路径防逃逸与受保护文件黑名单。 |
| **C17** | OAG 结构化数据层（本体对象模型 + Schema 注册表 + KAG 互索引） | `spacedrive` + `knovum` | `spacedrive`: `core/src/domain/content_identity.rs:1-402`<br>`knovum`: `src-tauri/crates/spaces-knowledge/src/projection/object_types.rs:1-66`, `src-tauri/crates/spaces-knowledge/src/grounding/citations/mod.rs:1-74`, `src-tauri/crates/spaces-db/migrations/0001_spaces.sql:79-85,342-350` | `ContentIdentity`, `ContentKind` (27 类), `ContentHashGenerator::{generate_content_hash, generate_integrity_hash, generate_sampled_hash_with_backend}`<br>`list_object_types`, `VALID_RELATION_KINDS` (10 类), `VALID_RELATION_STATUSES`, `validate_live_refs` | **Direct Port**（`content_identity.rs`）+ **Adapt**（`object_types` + `citations`） | **高收益 · 中（3–4d）**：`spacedrive` 双层哈希（58KB 采样哈希 + 全量 BLAKE3 校验哈希）彻底根治本地代码/文档搬家或改名导致的本体↔源文件互索引断链；`knovum` 已内置 `spaces_object_types`（含 `fields` JSON、`validStatuses`）与 10 种强类型关系（含 `DependsOn`、`Supports`、`Contradicts`、`DerivesFrom`、`CausedBy`）。 |
| **C18** | 图谱关联检索（RAG 增强） | `knovum` | `src-tauri/src/spaces/agent_mcp_server/query/search.rs:116-144`, `src-tauri/crates/spaces-knowledge/src/retrieval/related/` | `enrich_search_response` (`include_objects`), `retrieval::related::list` | **Adapt** | **低（2d）**：`knovum` 的 `search_nodes(includeObjects=true)` 已将文本/URL 命中自动关联到 Knowledge Graph 本体对象并返回，可直接作为 C18 外部 RAG 文档回溯图谱高亮的 Rust 聚合模式。 |
| **C19** | 三合一全文检索（F3 升级 + 引用溯源） | `knovum` + `spacedrive` | `knovum`: `src-tauri/crates/spaces-knowledge/src/projection/{search.rs:1-184, search_fusion.rs:1-125, search_lexical.rs:1-160}`, `src-tauri/crates/spaces-knowledge/src/grounding/citations/mod.rs:1-74`<br>`spacedrive`: `core/src/ops/search/{pipeline.rs:1-91, tag_scope.rs:1-92, content/query.rs:1-176, semantic/query.rs:1-188}`, `crates/store/src/vectors.rs:988-1120` | `SearchFilter` (`node_ids`/`roles`/`kind`/`tag`/`section_id`/`mode`), `aggregate_by_node`, `fuse_matches`, `validate_live_refs`<br>`TagScope`, `HybridSearch`, `sd_store::hybrid_search`, `ContentSearchOutput` (`pending_files`) | **Adapt** | **中（4–5d）**：融合 `knovum` 的 `Passages`/`Nodes` 双视图 + 强制 `chunkId`/`sourceRevision`/`locator` 引用溯源，与 `spacedrive` 的 `not_under`/`except_under` 权限下推 + `TagScope` 集合运算 + 确定性分页。 |

### 1.5 统一 LLM-as-Judge 模板体系（T1–T3）

| 模板类型 | EvoSim 语义 | 复用源 | 核验源码路径与行号 | 核心符号 | 复用策略 | 说明 |
|---|---|---|---|---|---|---|
| **T1 单对象评分** | 单文档/节点按维度注册表 0–100 打分 + verdict 三档判定 | `spacedrive` | `core/src/ops/decisions/{schema.rs:53-174, decide.rs:54-81, backend.rs:34-68,233-297}` | `DecisionSubject::File`, `Question::{Score, Choice, Noul}`, `Decider::file`, `Answer::Score`, `check_answers` | **Adapt** | 扩展 `DecisionSchema` 增加维度权重、证据引用必填字段 `evidence_refs[]`、三档阈值（默认 `aggregate >= 75` 且单维 `>= 40`）与规则→嵌入→LLM 三层递进升级逻辑。 |
| **T2 多对象排序评分** | 多对象横向打分排序（如 OmniWatch 情报质量排序） | `spacedrive` | `core/src/ops/decisions/{schema.rs:29-39, decide.rs:84-121}` | `DecisionSubject::DuplicateGroup`, `Decider::group`, `Answer::Choice { probabilities }` | **Adapt** | `Decider::group` 将 `copy_1..copy_N` 选项概率拆回每个对象的 `Answer::Noul`，改造成多对象打分与概率排序即可覆盖 T2。 |
| **T3 对比评分（C2）** | A/B 两方案对比评分 + 对比结论与证据引用 | `spacedrive` | `core/src/ops/decisions/{schema.rs:29-174, decide.rs:84-121, job.rs:1-120}` | `DecisionSubject::DuplicateGroup`, `DecisionJob` (`RESUMABLE = true`), `DecisionBackend` | **Adapt** | 新增 `DecisionSubject::PairwiseComparison`，复用 `check_answers` 概率合法性校验（有限值且 ∈ `[0,1]`）及 `DecisionJob` 断点续跑框架。 |

---

## 2. 验收标准与测试判据映射（Acceptance Criteria & TC Coverage）

下表将 `evosim-feature-analysis.md` 中的核心可测试验收用例（TC）映射到可直接移植或参考的 Rust 单元测试与运行时断言：

| 测试用例 | 关联需求 | Rust 核心可复用的验证机制与源码位置 | 需在 EvoSim 补齐的验证点 |
|---|---|---|---|
| **TC-02 / TC-17** | F2 / C13 | `knovum`: `spaces-knowledge/src/projection/relations.rs` 路径图构建与 BFS 测试 | 补齐带边权重拓扑排序 + 环路保护 + 确定性影响因子数值断言 |
| **TC-03 / TC-04 / TC-19** | F3 / C19 | `knovum`: `spaces-knowledge/src/retrieval/tests/`, `spaces/backup.rs::assert_search_aligned`<br>`spacedrive`: `ops/search/pipeline.rs`（`narrowing_preserves_everything_the_page_can_reach`、`equal_scores_tiebreak_deterministically`） | 补齐中文拼写容错（trigram + fuzzy）基准测试与 500 节点 <30s 重建压测 |
| **TC-05** | F4 | `knovum`: `action_execution/invocation/tests/{digest.rs, mod.rs, trust.rs}` 幂等重放与 Run 控制测试 | 补齐 n8n DSL 拓扑编译期校验与 step 断点续跑集成测试 |
| **TC-06** | F5 | `spacedrive`: `ops/agent_write/conflict.rs`（`names_count_up_from_one_and_keep_the_extension`、`dotfiles_directories_and_bare_names_take_the_marker_at_the_end`）、`ops/agent_write/state.rs`（`every_named_field_must_match`、`a_directory_hash_moves_with_its_children`） | 补齐多 CLI 子树锁与 `merge-queue.json` 冲突入队测试 |
| **TC-07 / TC-13** | F6 / B3 | `knovum`: `spaces-knowledge/src/health.rs` 5 类健康巡检 + `local_gateway/audit.rs` | 补齐 AI 更新图谱 trace 聚合输出「越用越准/越用越脏」指标测试 |
| **TC-10 / TC-15** | F9 / A5 | `knovum`: `canvas_exchange/tests/{import.rs, mod.rs}`, `canvas_exchange/export/tests/mod.rs`<br>`spacedrive`: `service/agent_mcp/mod.rs`（`wildcards_and_names_are_refused`、`non_loopback_addresses_need_tls`） | 补齐 EvoSim `node-index.json`/`edges.json` ↔ JSON Canvas 1.0 往返保真测试 |
| **TC-11 / TC-24** | A1 / C2 / Judge | `spacedrive`: `ops/decisions/schema.rs`（`every_builtin_schema_validates`、`a_user_schema_replaces_a_builtin_and_a_broken_file_is_skipped`）、`ops/decisions/backend.rs`（`only_loopback_endpoints_are_accepted`、`answers_parse_from_the_wire_format`） | 补齐 T1/T2/T3 阈值门限（aggregate ≥ 75, dim ≥ 40）与证据引用必填校验 |
| **TC-17 / TC-18** | C16 / C17 | `knovum`: `src-tauri/crates/spaces-db/src/authorization/tests/scope.rs`<br>`spacedrive`: `core/src/ops/grants/protect.rs`（`default_patterns_hold_at_any_depth`、`space_patterns_hold_inside_the_space`）、`core/src/ops/grants/scope.rs`（逃逸与符号链接测试） | 补齐访客角色 `governance.accessLevel` 在 SQL/向量检索前即过滤的零泄漏测试 |
| **TC-20** | B8 / B9 | `knovum`: `src-tauri/src/backup/tests/mod.rs`（13 项静默期拦截 + `VACUUM INTO` 后 FTS5 对齐）<br>`spacedrive`: `ops/files/undo/preflight.rs`（`CHANGED` / `OCCUPIED` / `IRREVERSIBLE` 预检） | 补齐后端 cache 指针 n 步回退与越界拦截测试 |

---

## 3. 核心子系统深度拆解（Deep Module Breakdown）

### 3.1 Auth & MCP Access Guardrails（权限与 MCP 安全护栏）

`knovum` 与 `spacedrive` 分别在**逻辑知识域授权（Space/Action/Run Grant）**与**物理文件系统授权（路径逃逸防御/受保护路径黑名单/操作可逆审计）**两个正交维度做到生产级严谨，合并后完整覆盖 EvoSim 的 **C16（检索权限护栏）、RBAC、F5（并发写安全）、A5（MCP 网关）**。

#### A. Knovum 双模式 Grant 与声明式策略投影

1. **核心授权模型**（`knovum/src-tauri/crates/spaces-db/src/authorization/scope.rs:4-236` & `grant.rs:6-130`）：
   - `Principal { kind: PrincipalKind::{User, BuiltinAgent, ExternalAgent}, id: String }`
   - `RunScope::{Space { space_id }, Application}`：强制隔离 Space 域操作与应用级操作（`local_user_grant` 明确拒绝给 `Application` 授予任何 `action_ids`）。
   - `AuthorizationContext`：持久化于 `spaces_authorization_grants` 表，包含 `read_space_ids`、`write_space_ids`、`action_ids`、`valid_until`（本地用户 TTL 7 天 `LOCAL_USER_GRANT_TTL_MS`，外部 Agent TTL 8 小时 `EXTERNAL_AGENT_GRANT_TTL_MS`）及 `revoked_at`。
   - 四个强制校验入口：
     - `AuthorizationContext::require_read(space_id, now)`（校验过期 + Scope 归属 + `read_space_ids`）
     - `AuthorizationContext::require_action(space_id, action_id, now)`（校验过期 + Scope + `write_space_ids` + `action_ids`）
     - `AuthorizationContext::require_write_target(target_space_id, now)`（跨 Space 迁移双边写授权，见 `action_execution/invocation/execute/authorization.rs:42-55`）
     - `require_run_control(pool, grant_id, space_id, run_id)`（校验 Run 归属同一个 `principal_kind` + `principal_id` + `RunScope`，防止跨主体暂停/取消他人 Run，见 `src-tauri/crates/spaces-db/src/authorization/mod.rs:19-46`）。

2. **MCP 双会话模式与非硬编码能力投影**（`knovum/src-tauri/src/spaces/agent_mcp_server/{session_mode.rs:11-50, access.rs:5-79}` & `actions/discovery/policy.rs:8-82`）：
   - `McpSessionMode::{AgentTurn(AgentTurns), ExternalClient(ExternalMcpPolicy)}`：桌面内置对话轮次与外部 MCP 客户端共享同一 `SpaceMcpServer`（基于 `rmcp 3.9` 的 `ToolRouter` 组合：`read_router + action_router + run_router + extension_skill_router`）。
   - `ExternalMcpPolicy` 按 `ExternalMcpAccessLevel::{ReadOnly, Capture, ReadWrite}` 与显式开关 `allow_delete: bool` + `allowed_space_ids: Option<BTreeSet<String>>`，通过 `allows_action(definition: &SpaceActionDefinition)` **依据 Action 元数据（`category`/`impact`/`execution_mode`/`scope`）动态投影可见工具**，杜绝硬编码 action-ID 白名单漂移。
   - **网关防护与热缓存驱逐**（`knovum/src-tauri/src/local_gateway/mcp_routes.rs:36-297`）：
     - 请求前置按序检查：`OriginPolicy::DenyAll` → `validate_host` → Bearer 鉴权（静态令牌 `TOKEN_PREFIX` 或 OAuth 访问令牌 `ACCESS_TOKEN_PREFIX`，未认证探测返回 RFC 9728 `WWW-Authenticate` 且不污染失败限流器与审计日志）→ `mcp_limiter` 按 `client.id` 限流 → `read_bounded_body_parts` 防超大包。
     - `McpServicePool` 按 `policy_digest`（`updated_at:name:access_level:allowed_space_ids`）缓存 `StreamableHttpService`，策略变更立即 `CancellationToken::cancel()` 旧会话。

#### B. Spacedrive 零缓存验权、路径防逃逸与受保护路径黑名单

1. **单一强制验权与纪元围栏**（`spacedrive/core/src/ops/grants/authorize.rs:78-450`）：
   - 每次请求均调用 `grants::authorize(context, &Access)`，**不缓存 grant 撤销/过期状态**，撤销立即生效。
   - `retire(grant, authority_epoch)` 与 `fence(access.epoch, authority_epoch)`：签名令牌携带签发纪元 `epoch`，发生权限交接/升级时递增 `authority_epoch`，旧令牌与旧纪元写请求分别返回 `GrantError::Superseded` / `GrantError::StaleEpoch`。
   - **Fail-Closed 审计**（`authorize.rs:190-217` & `audit.rs:1-160`）：任何已识别 Grant 的请求必须在 `grant_audit` 表落盘后才放行；**若审计写入失败，强制返回 `GrantError::Internal("audit: ...")` 拒绝服务**。针对高频攻击（`UnknownToken` / `LockedOut` / `RateLimited`），按客户端 IP / Grant 写入分钟级聚合计数表 `grant_audit_tally`，并按 1,000,000 行或 30 天自动裁剪。

2. **多文件系统语义折叠与受保护路径黑名单**（`spacedrive/core/src/ops/grants/{scope.rs:170-214, protect.rs:31-218}`）：
   - **硬编码全仓保护名** `scope::PROTECTED_NAMES`：`[".git", "AGENTS.md", "CLAUDE.md", "SKILL.md"]`，并显式拦截 Windows 8.3 短文件名（`git~1`、`agents~N.md`、`claude~N.md`）。
   - **默认保护 Glob 模式** `protect::DEFAULT_PATTERNS`：`["GEMINI.md", "AGENT.md", ".cursor/rules/**", ".github/workflows/**", ".env*"]`。
   - **绕过防御折叠** `scope::fold(name)`：剥离 NTFS Alternate Data Stream（`:` 后缀）、剔除 HFS+ 忽略的不可见 Unicode 码点（`\u{200c}..\u{200f}`, `\u{202a}..\u{202e}`, `\u{206a}..\u{206f}`, `\u{feff}`，防止 `.g\u{200c}it` 绕过）、去除 Windows 尾部点号与空格再小写化。
   - **嵌套空间继承单调性**（`protect.rs:124-184`）：外层 Space 定义的保护规则（上限 `MAX_PATTERNS = 100`）对其内部嵌套 Space 依然强制生效，内层只能增保护、不能削弱；且 `dir/**` 同时保护 `dir` 目录自身，防止通过重命名父目录绕过（移动/删除目录前还会递归执行 `no_protected_descendant`，见 `agent_write/ops.rs:845-895`）。
   - **句柄级防逃逸**：`scope::resolve` 拒绝 `..` 与悬空符号链接，通过 `same_file::is_same_file` 校验祖先设备号/inode（穿透 macOS firmlink），再通过 `reachable()`（`contain::reach_beneath`）句柄打开复验，写入落盘前 `still_inside()` 二次复验防止 TOCTOU 符号链接替换。

3. **MCP 传输层纵深防御与限流预算**（`spacedrive/core/src/service/agent_mcp/{mod.rs:107-243, limits.rs:15-160}`）：
   - `listen_addr` 严禁通配符地址（`0.0.0.0` / `::`）；`transport` 强制非 loopback 地址必须配置 TLS 1.2/1.3（`rustls` + `ring`）且在缺乏句柄隔离的 Windows 上禁止非 loopback 监听；网络来源直接拒绝写能力（仅 loopback 直连且无代理头允许 `GrantCap::ReadWrite`）。
   - `Limits::default()`：每 Grant 4 会话、4 并发调用、全局 32 并发、令牌桶 `Bucket`（10 req/s，突发 30）、每小时出站字节预算 `ByteWindow`（256 MiB/h，块读独立 8 GiB/h）、单次调用超时 30s、每分钟 20 次认证失败触发 5 分钟 IP 锁定、`grep` 互斥独占执行（`Tool::exclusive`）。

> **EvoSim 融合建议**：在 `evosim-auth` 中融合 `knovum` 的 `AuthorizationContext` + `ExternalMcpPolicy`（承担 C16 六角色 RBAC × 本体域 × 五档操作授权）与 `spacedrive` 的 `scope::resolve` + `Protection` + fail-closed `audit` + `Limits`（承担本地代码/worktree 写护栏与对外 MCP 网关安全）。

---

### 3.2 Quiescent Snapshot & FTS5 Alignment（静默期快照与 FTS5 索引一致性）

`knovum` 解决了本地 SQLite + FTS5 应用在热备份与 Checkpoint 恢复中最隐蔽的两类生产级数据损坏问题：**（1）快照捕获到半提交的异步 Run/Agent 副作用导致恢复后脏重放；（2）`VACUUM INTO` 重排非 INTEGER PRIMARY KEY 表的隐式 `rowid`，导致按 `rowid` 关联的 FTS5 虚拟表静默错位。**

#### A. 维护准入锁与 13 项静默期门禁（`knovum/src-tauri/src/spaces/backup.rs:3-125`）

1. **`reserve_maintenance()`**：原子获取 4 把子系统维护准入预留 `[packages, imports, media, canvas]`（`JobAdmissionReservation`），阻止快照期间新任务进入；调用 `prepare_package_staging()` 先对暂存包做对账。
2. **`assert_quiescent(connection)`**：单条按 `priority` 升序排列的 `UNION ALL ... ORDER BY priority LIMIT 1` SQL，按严格优先级拦截 **13 类活跃运行态 blocker**（同时明确允许未发送草稿不阻断快照）：

| Priority | 拦截项（Blocker Reason） | 核验表与谓词 | 映射 EvoSim B9 语义 |
|---:|---|---|---|
| 1 | `non-terminal Run` | `spaces_runs` 中 `completed_at IS NULL` 或非终态 | 活跃 F4 Workflow Run 阻断 Checkpoint |
| 2 | `non-terminal Run step` | `spaces_run_steps` 非 `succeeded/failed/skipped/blocked/cancelled` | 未终态 Step 阻断 |
| 3 | `active Run attempt lease` | `spaces_run_attempts` 为 `claimed/executing/waiting_external` | 持租约执行中的重试尝试阻断 |
| 4 | `active Agent model call` | `spaces_builtin_agent_model_calls` 为 `requesting` | 在途 LLM 调用阻断 |
| 5 | `unsettled tool operation` | `spaces_conversation_tool_operations` 未完成且 `outcome_unknown` 未人工裁决 | 未决工具调用阻断 |
| 6 | `pending tool approval or elicitation` | `spaces_conversation_mcp_interactions` 中 `response IS NULL` | 待人工 HITL 审批阻断（对齐 C16 逐次确认档） |
| 7 | `active External Agent` | `spaces_external_agent_conversations` 连接中或 `turns` 运行中 | 活跃多 CLI（F5）会话阻断 |
| 8 | `recoverable External Agent publication` | 已完成 turn 但 `output_publication_state <> 'committed'` 且 Run 未取消 | 待提交的外部 Agent 产出阻断 |
| 9 | `staged External Agent output` | `spaces_external_output_staging` 非空 | 暂存区未合并产出阻断（对齐 `merge-queue.json`） |
| 10 | `unpublished speech asset owner work` | `spaces_speech_asset_publications` 非空 | 媒体/附件未发布资产阻断（可映射 C4 生图附件） |
| 11 | `staged speech render` | `spaces_speech_renders` 为 `staged` | 暂存渲染任务阻断 |
| 12 | `queued or active knowledge preparation` | `spaces_enrichment_jobs` 为 `pending/running/awaiting_configuration` | 后台文档解析/富化作业阻断 |
| 13 | `active knowledge derivation` | `spaces_knowledge_derivations` 为 `running` | 后台派生知识/索引构建阻断 |

#### B. `VACUUM INTO` 快照、FTS5 重建与双向校验（`backup/database.rs:73-155` & `spaces/backup.rs:23-62`）

1. **FTS5 双表 DDL 与触发器设计**（`src-tauri/crates/spaces-db/migrations/0001_spaces.sql:79-85,342-350,791-873`）：
   - 标题检索表：`spaces_structure_title_fts USING fts5(structure_node_id UNINDEXED, space_id UNINDEXED, kind UNINDEXED, title, tokenize='unicode61')`
   - 知识块正文表：`spaces_knowledge_fts USING fts5(chunk_id UNINDEXED, space_id UNINDEXED, node_id UNINDEXED, text, tokenize='trigram')`（trigram 天然支持中文/CJK 无分词子串检索，完美契合 EvoSim 中文 GDD 文档！）
   - 常规写入由 `AFTER INSERT/UPDATE/DELETE` 触发器以 `rowid = NEW.rowid / OLD.rowid` 维护同步。
2. **快照全流程（`database::snapshot`）**：
   - `options(path)` 先经 `std::fs::symlink_metadata` 拒绝符号链接数据库；
   - `validate_connection` 执行 `PRAGMA integrity_check` 并逐条比对 `_sqlx_migrations` 的 `(version, success, checksum)` 与当前二进制内嵌 `Migrator`；
   - 源库调用 `assert_quiescent`；
   - 执行 `VACUUM INTO ?` 生成脱机一致性副本；
   - **打开快照副本执行 `reindex_search`**：清空并按副本新 `rowid` 全量重建 `spaces_structure_title_fts` 与 `spaces_knowledge_fts`；
   - 对快照副本调用 `validate`（含 `PRAGMA integrity_check` + migration 校验 + `assert_quiescent` + `assert_search_aligned`）。
3. **`assert_search_aligned` 零容忍断言**：对两张主表与 FTS5 表按 `f.rowid = owner.rowid` 做 `LEFT JOIN`，一旦存在任何缺失行或 `f.chunk_id <> c.id` / `f.structure_node_id <> n.id` 立即返回 `spaces-search-index-misaligned`。
4. **跨版本恢复兼容性**（`database::{baselines, fingerprint, restorable, upgrade}`）：用 SHA-256 对每个迁移的 `(version, checksum)` 计算前缀指纹；恢复时 `restorable()` 验证备份基线必须是当前版本迁移序列的前缀（拒绝降级或篡改分支），并在暂存副本上调用 `upgrade()` 前向迁移，失败不污染生产库。

---

### 3.3 Content-Addressed VDFS Identity & Conflict Isolation（双层内容寻址与并发写隔离）

`spacedrive` 的内容身份系统与 Agent 安全写引擎直接补齐 EvoSim 的 **C17（本体↔文件/代码互索引不断链）**、**F5（多 CLI 并发写保护）** 与 **B9（可逆回退日志）**。

#### A. 双层内容身份与 27 类内容分类（`spacedrive/core/src/domain/content_identity.rs:17-340`）

1. **`ContentIdentity` 结构体**：同时承载 `uuid: Uuid`、`kind: ContentKind`、`content_hash: String`（采样哈希）与 `integrity_hash: Option<String>`（全量流式校验哈希）。
2. **`ContentKind`（`#[repr(i32)]` 共 27 类）**：覆盖 `Document=4`, `Archive=5`, `Code=6`, `Text=7`, `Database=8`, `Config=12`, `Spreadsheet=17`, `Presentation=18`, `Web=22`, `Package=24`, `ModelEntry=25`, `Memory=26` 等全量研发与办公资产。
3. **双层 BLAKE3 哈希算法（`ContentHashGenerator`）**：
   - **快速采样层（`sampled_hash`）**：
     - 拒绝 0 字节空文件（返回 `ContentHashError::EmptyFile`，避免所有空文件碰撞为同一身份）。
     - 文件 `<= MINIMUM_FILE_SIZE`（100 KiB）：全量读入，`blake3(size_le_u64 || bytes)` 截断前 16 位十六进制。
     - 文件 `> 100 KiB`：通过 `VolumeBackend::read_range` 仅读取 **~58 KiB** —— `size_le_u64` + 头部 8 KiB（`HEADER_OR_FOOTER_SIZE`）+ 4 段均匀分布的 10 KiB 采样（`SAMPLE_COUNT=4`, `SAMPLE_SIZE=10 KiB`）+ 尾部 8 KiB，兼顾本地与对象存储极速去重。
   - **完整校验层（`generate_integrity_hash`）**：在 `spawn_blocking` 中用 1 MiB `BufReader` 全量流式 BLAKE3 哈希输出完整 64 位 hex，仅在需要绝对确定性（如重复组裁决、发布收据）时按需触发。

#### B. 乐观锁并发控制、冲突安全命名与可逆写日志（`spacedrive/core/src/ops/agent_write/`）

1. **进程级串行写令牌与可取消哈希**（`ops.rs:47-89`）：
   - 全局 `static WRITES: Mutex<()>` 封装为 `WriteTurn`，确保同进程内多 Agent 不会在「前置条件检查 ↔ 落盘 ↔ 写日志」之间交叉污染；同时通过 `AtomicBool` 在耗时哈希阶段支持超时/撤销即时取消（`WriteError::Cancelled`），但一旦开始实质变更则保证完整提交或回滚。
2. **双字段乐观锁 `Precondition` 与目录列表哈希**（`mod.rs:94-110` & `state.rs:23-217`）：
   - 任何修改/移动/删除既有路径的请求必须提供 `expect: Precondition { revision: Option<String>, content_hash: Option<String> }`（全空拒绝并返回 `WriteError::PreconditionRequired`）。
   - `state::disk` 对文件流式计算完整 BLAKE3（每 256 KiB 检查取消标记，拒绝未下载的云占位符 `WriteError::Placeholder`）；对目录按子节点名排序拼接 `name\0kind:size:mtime_ns\n` 计算 `listing_hash`；对符号链接对 link target 计算哈希。
   - 失配返回 `WriteError::Stale { path, current: Box<PathState> }`，携带最新状态但不替 Agent 盲目合并。
3. **无损冲突命名与原子暂存提交**（`conflict.rs:1-44` & `ops.rs:287-412,960-1035`）：
   - 无 `expect` 的 `write_file` 语义为「只创建、永不静默覆写」：`exclusive: true` 时若同名已存在直接返回 `WriteError::Exists`；否则调用 `conflict_name(path, is_dir)` 生成 `name (agent conflict N).ext`（保留最后一个扩展名以便关联应用打开，对目录/`.env`/`Makefile` 后置标记）。
   - 新内容先写入同级隐藏临时文件 `StagedReceive::create`，落盘前复验 `Subject::still_holds`（防外部进程竞态）+ `still_inside()`（防符号链接替换）；替换既有文件时**先经 `trash::trash` 将旧字节移入回收站**再 `commit_new` 原子 rename；若 rename 失败自动 `trash::restore` 还原旧文件。
4. **Effect 审计日志与 `files.undo` 预检回退**（`ops.rs:1045-1089` & `ops/files/undo/preflight.rs:1-120`）：
   - 每次写操作记录 `Vec<Effect>`（`Created`/`Replaced`/`Moved`/`Trashed`/`Attributes`）并通过 `append_journal_for(JobId(id), grant_id, effects)` 持久化，返回 `WriteOutcome { requested, state, conflict, undo: Option<Uuid> }`。
   - 撤销时 `FileUndoAction::validate` 执行前置检查，识别任务运行中（`undo.running`）、目标文件事后被修改（`undo.changed`）、原位置被新文件占用（`undo.occupied`）及不可逆项（`undo.irreversible`），避免盲目回退覆盖新工作。

---

### 3.4 Declarative LLM-as-Judge & Decision Engine（声明式评审与动作执行引擎）

本模块由两套高度互补的机制组成：**`spacedrive` 的声明式概率决策/评审引擎**（映射 EvoSim **统一 LLM-as-judge T1/T2/T3** 与 **A1 Phase 1.5 质量门**）+ **`knovum` 的强类型 Action 注册表、幂等执行器与 Schema 代码生成**（映射 EvoSim **C14 动作闭环** 与 **F4 Step 契约**）。

#### A. Spacedrive 声明式决策引擎（`spacedrive/core/src/ops/decisions/`）

1. **纯数据 Schema 注册表与热覆盖**（`schema.rs:21-256` & `builtin.json:1-95`）：
   - 内置 4 套生产 Schema（`document_type`、`photo_triage`、`image_tags`、`duplicate_keeper`），启动时加载 `<data_dir>/decisions/*.json`（支持单对象或数组 `OneOrMany`），用户同 `id` Schema 可无代码覆盖内置版本，单个损坏文件仅记录 `warn!` 跳过不拖垮注册表。
   - `DecisionSchema { id, version, title, subject, reads, extensions, questions }`：变更 `version` 自动使旧版决策记录变为 pending 触发重评。
   - **三类强类型问题原语** `Question`：
     - `Choice { instructions, criteria: BTreeMap<String, String> }`（单选分类，带各选项概率与置信度）
     - `Score { instructions, criteria: Vec<String> }`（有序 rubric 量表打分，返回概率加权连续分 `score: f64` + 各档概率）
     - `Noul { instructions }`（是非判断，返回 `noul: f64` 肯定概率）
   - `DecisionSchema::validate()` 在作业启动前强制校验标识符 slug（≤64 字符小写字母/数字/下划线）、`version >= 1`、`Choice`/`Score` 至少 2 档、`DuplicateGroup` 仅允许无显式 `criteria` 的 `Choice` 等约束。

2. **后端契约与严格输出校验**（`backend.rs:34-297` & `decide.rs:30-150`）：
   - `DecisionBackend` trait 极简抽象（仅 `fn model(&self) -> String` + `async fn decide(&self, DecisionRequest) -> Result<Answers, BackendError>`），可零成本接入 EvoSim 统一 LLM 适配层（B11/spec2agent）。
   - `Ollama` 默认后端实现了严格的本地隐私围栏：`local_endpoint()` 仅允许 loopback 地址，HTTP 客户端强制 `.no_proxy()` + `redirect::Policy::none()`（EvoSim 私有化/涉密部署可直接复用此安全模式）。
   - `check_answers(questions, answers)` 独立于具体模型后端执行，强制验证每个问题的返回类型匹配、所有概率值 `is_finite() && (0.0..=1.0).contains(&p)`、选项键集合与 Schema 定义精确一致，杜绝半残分布入库。
   - `Decider` 将单次评审输出归一化为 4 态 `Outcome::{Decided, Skipped, Waiting, Failed}`，配合 `DecisionJob`（`RESUMABLE = true`，`BATCH_SIZE = 16`，游标 `cursor`/`hash_cursor` + `asked_before` 强制重跑时间戳）实现天然断点续跑与失败不覆写旧结果的幂等语义。

#### B. Knovum Action 注册表、幂等执行器与契约导出（`knovum/src-tauri/src/spaces/actions/` & `action_execution/` & `contract_codegen/`）

1. **元数据驱动的 Action 定义**（`actions/mod.rs:17-258` & `actions/catalog/definition.rs:1-188`）：
   - `SpaceActionDefinition` 声明完整契约：`id`, `version`, `category`（8 类）, `impact`（`ReadOnly`/`CreatesResource`/`MutatesResource`/`DeletesResource`）, `execution_mode`（`Immediate`/`Durable`）, `scope`（`SingleSpace`/`CrossSpace`）, `tier`（`Core`/`BuiltinCore`/`OnDemand`/`CanvasOnly`）, `input_consistency`（`PinnedRevision`）, `parameters_schema`（`schemars` 生成）, `output_contract`（22 种强类型收据）。
   - `compiled_validator` 在进程内用 `LazyLock<HashMap<&'static str, jsonschema::Validator>>` 预编译全部 Action 参数 Schema，调用前统一校验。
2. **两阶段幂等执行管线**（`action_execution/invocation/{contracts.rs:1-42, execute/mod.rs:28-243, execute/durable.rs:1-63}`）：
   - 入口 `ActionInvocationRequest` 携带 `invocation_id`、`idempotency_key`、`grant_id`、`expected_revisions`、`parent_run_id`。
   - **Pre-flight 预检**（`preflight_invocation`）：在执行任何网络/磁盘/向量副作用前，先校验 Grant 权限 + 活跃父 Run（`require_active_parent`）+ 查重 `store::load_existing(digest)`，命中幂等键直接重放旧收据，并清理多余暂存资产。
   - **分发执行**：`Immediate` 在写事务内立即执行并返回 `Projection`（只读）或 `CommittedReceipt`（写），并自动为检索/阅读类输出编号引用 ID（`grounding::number_passages`）；`Durable` 在同一事务内写入 `spaces_runs` + `spaces_run_steps`（初始 `state='ready'`, `budget={"maxAttempts": 3}`）返回 `AcceptedRun { run_id }`。
3. **单一真相 JSON Schema 聚合导出**（`contract_codegen/action_schemas.rs:1-48`）：
   - 遍历 `actions::definitions()`，提取所有 `$defs` 并检测跨 Action 同名类型定义冲突（`Action schemas disagree on the type {name}`），输出统一的 Draft 2020-12 `SpaceActionParameters` JSON Schema 供前端与外部 MCP 客户端生成类型绑定。

---

### 3.5 Hybrid Multi-Strategy Search（多策略混合检索与图谱/引用融合）

`knovum` 与 `spacedrive` 在混合检索上高度互补，前者深耕**知识图谱节点/Chunk/引用/LanceDB 向量**，后者深耕**本地文件系统实时 grep/Tag 集合/确定性分页**，合并后完美支撑 EvoSim **F3（四合一搜索）** 与 **C19（三合一检索 + 对象查询 + 引用溯源）**。

#### A. Knovum 混合检索与图谱/引用融合

1. **双引擎 RRF 融合**（`src-tauri/crates/spaces-knowledge/src/retrieval/hybrid.rs:15-166` & `src-tauri/crates/spaces-knowledge/src/projection/{search.rs:1-184, search_fusion.rs:1-125, search_lexical.rs:1-160}`）：
   - **词法路**：SQLite FTS5 `spaces_knowledge_fts`（`trigram` 分词，`bm25()` 排序 + `snippet(..., 28)` 高亮）+ 短词/无 FTS 命中自动回退 `search_substring`；结构标题搜索（`structure/search.rs`）采用 `unicode61` FTS5 + `instr(lower())` 双级兜底。
   - **语义路**：`knovum-vector-index`（`src-tauri/crates/vector-index/src/store.rs:24-250`）封装 LanceDB `KnowledgeVectorIndex`（支持 `merge_insert` 增量 upsert、代际隔离 `generation_id`、`CompactionMode::{Incremental, MaterializeAllDeletions}` 压缩及版本清理）。
   - **倒数排名融合（RRF）**：统一采用 `rrf_rank_score(index) = 1.0 / (61.0 + index as f64)`（`RRF_K = 61.0`），并行 `tokio::try_join!` 词法检索与 query embedding，支持 `CancellationToken` 取消与向量服务不可用时平滑降级为纯词法结果。
   - **双输出模式与单次嵌入多库复用**：支持 `SearchOutputMode::{Passages, Nodes}`（`aggregate_by_node` 聚合同节点命中计数与最佳片段）；跨 Space 搜索（`agent_mcp_server/query/search.rs:169-219`）仅计算一次 `embed_search_query` 复用至最多 24 个授权 Space，并按排名位次交错归并。
   - **结构化前置过滤**：`resolve_scope_node_ids` 在检索前解析 `section_id` 子树、`kind`、`tag`（`json_each`）与显式 `node_ids` 交集，并硬排除 `credential`/`portal` 等敏感节点。
2. **引用防篡改校验**（`src-tauri/crates/spaces-knowledge/src/grounding/citations/mod.rs:1-74`）：
   - `validate_live_refs` 校验每条引用 `(chunk_id, node_id, source_revision)` 在 `spaces_current_knowledge_chunks` 中依然有效且修订一致，直接支撑 C19 强制来源引用链与反幻觉验证。
3. **图谱关系路径与对象类型投影**（`projection/{relations.rs:8-181, object_types.rs:1-66}`）：
   - `find_relation_path` 在 SQLite `spaces_relations` 上构建邻接表（支持对称边 `is_symmetric_kind`），以有界深度 `max_depth` BFS 返回 `[{traversedFrom, traversedTo, relation}]`。

#### B. Spacedrive 多策略流水线、标签域与权限下推

1. **确定性全局排序与分区窄化分页**（`spacedrive/core/src/ops/search/pipeline.rs:19-91`）：
   - `order()` 强制二级稳定打破平局（主字段 → 小写文件名 ASC → `file.id` ASC），保证按键防抖与翻页过程结果不抖动；
   - `window()` + `narrow()` 证明了多分区并行检索时各分区只需保留 `offset + limit` 条最优候选即可在全局合并后保证零漏页。
2. **四路独立检索引擎与范围权限下推**：
   - **索引元数据搜索**：`FileSearchQuery`（`ops/search/query.rs`）+ `TagScope`（`tag_scope.rs:21-60`，`include` 标签取交集、`exclude` 标签取并集并剔除，且在跨副本标签语义不全时主动降级剔除未授权副本防止错误答案）。
   - **全文索引搜索**：`ContentSearchQuery`（`content/query.rs`）返回高亮 `SnippetFragment` 与 `pending_files` 滞后计数。
   - **实时磁盘正则扫描**：`GrepQuery`（`grep/query.rs`）自带 `CancelOnDrop` 断连取消与跳过统计（跳过二进制、>1 MiB、云占位符）。
   - **混合语义搜索**：`SemanticSearchQuery`（`semantic/query.rs`）调用 `sd_store::hybrid_search`（`crates/store/src/vectors.rs:1012-1120`），采用「任意词 BM25 + 向量召回」RRF 融合，并通过 `IndexScope { under, not_under, except_under }` 在**底层索引查询阶段直接排除隐藏/无权嵌套空间**（这是 C16 权限下推的最佳范本）。

---

### 3.6 JSON Canvas 1.0 Exchange（标准画布双向交换协议）

`knovum/src-tauri/src/spaces/canvas_exchange/` 提供了业内最严谨的 Rust **JSON Canvas 1.0（`.canvas`）** 双向交换实现，可直接作为 EvoSim **F9 图谱标准交换格式**与 **A5 资产快照包**的通用载体。

1. **完整规范契约与扩展字段无损保留**（`contracts.rs:6-181`）：
   - 定义 `JsonCanvasDocumentV1 { nodes, edges, extensions }`、`JsonCanvasNodeV1::{Text, File, Link, Group}`、`JsonCanvasEdgeV1`、`NodeFrameV1`、`BackgroundStyleV1`、`NodeSideV1`、`EdgeEndV1`。
   - 所有结构体均附带 `#[serde(flatten)] pub extensions: BTreeMap<String, Value>` 与 `ts_rs::TS` 导出宏，天然保留 EvoSim 自定义本体扩展属性（如 `objectType`/`governance`/`layoutState`）且不破坏第三方 JSON Canvas 1.0 工具兼容性。
2. **严格协议校验**（`validation.rs:5-76`）：
   - 校验节点/边 ID 非空且唯一、`File.subpath` 必须以 `#` 开头、坐标与宽高为有限安全整数（`|v| <= 2^53 - 1`, `fract() == 0.0`, `width/height > 0`）、边 `fromNode`/`toNode` 引用完整性、颜色合法性（预设 `"1".."6"` 或 `#RRGGBB`）。
3. **几何分组推导与关系映射**（`conversion/mod.rs:19-299`）：
   - `memberships()` 基于矩形包围检测（`contains(parent, child)`）将 `Group` 转为 Section（拒绝小于 `240×160` 的过小 Group、拒绝归属多 Group 的歧义节点、拒绝连向 Group 的非法边），并计算子节点的相对局部坐标 `(frame.x - group.frame.x, frame.y - group.frame.y)`。
4. **安全导入与幂等回滚**（`file_import.rs:16-112` & `import.rs:47-159`）：
   - 硬限制单文件 ≤ 32 MiB；通过 `receipts::digest(&(&request, &raw))` + `mutation_id` 实现导入幂等；检查 `base_revision` 冲突返回 `SpaceEditRevisionConflict`；导入全程可取消，任一步骤失败自动清理已拷贝的外部资源文件（`delete_assets`），并在同一事务内写入历史快照 `history::record`。
5. **原子导出与故障清理**（`export/mod.rs:27-161`）：
   - 校验所有导出资源路径严格匹配 `assets/<filename>`（杜绝路径穿越与 `\` 分隔符）且与文档内引用集合完全相等；
   - `publish()` 创建独立版本化资源目录 `canvas-assets-<uuid>` 与隐藏临时文件 `.canvas-export-<uuid>`，全量 `sync_all()` 落盘后再 `std::fs::rename` 原子替换目标 `.canvas`；中途任何失败自动清理临时文件与目录，保证不覆盖原有有效导出。

---

## 4. EvoSim Rust Crate/Module 边界规划与依赖冲突治理

### 4.1 上游工具链与依赖版本差异（必须提前统一）

一手核验两仓 `Cargo.toml` 发现显著的依赖代差，**严禁直接将两仓源码混编在同一 crate 中而不解耦**：

| 维度 | `knovum`（`src-tauri/Cargo.toml`） | `spacedrive`（`Cargo.toml`） | EvoSim 统一选型建议 |
|---|---|---|---|
| **MSRV (`rust-version`)** | `1.94` | `1.95` | 统一基线 **`1.95`**（edition `2021` 或 `2024`） |
| **SQLite 栈** | `sqlx = "0.9.1"`（纯 SQL + 迁移） | `sqlx = "0.8"` + `sea-orm` | **统一采用 `sqlx 0.9`**，剥离 `spacedrive` 的 `sea-orm` 实体层，改以轻量 trait 注入存储 |
| **HTTP / MCP 栈** | `axum = "=0.8.9"` + `rmcp = "=3.9.0"` | `axum = "0.7.9"` + 手写 HTTP/MCP | **统一采用 `axum 0.8` + `rmcp 3.9`**，将 `spacedrive` 的 TLS/限流/主机头安全检查移植为 `axum 0.8` middleware |
| **向量库栈** | `lancedb = "=0.42.1"` + `arrow = "59.3.3"` | `lancedb = "0.15"` + `arrow = "53.3"` | **统一采用 `lancedb 0.42` + `arrow 59`**（直接承接 `knovum-vector-index`） |
| **TS 契约生成** | `ts-rs = "=12.0.1"` + `schemars = "=1.2.2"` | `specta`（git main） | **统一采用 `ts-rs 12` + `schemars 1.2`**，移植 `spacedrive` 结构体时替换 `#[derive(Type)]` 为 `#[derive(TS)]` |
| **核心纯算法依赖** | `sha2`, `jsonschema = "0.58.6"`, `tokio-util` | `blake3 = "1.5.5"`, `globset = "0.4.15"`, `same-file` | 无冲突，全部引入 EvoSim workspace |
| **宿主耦合点** | `tauri::AppHandle`（主要集中在 `src-tauri/src/`，**`crates/*` 已基本解耦**） | `CoreContext` / `Library` / `VolumeManager`（集中在 `core/src/`） | **直接复用 `knovum/src-tauri/crates/*` 的解耦边界**，对 `spacedrive` 模块做去 `CoreContext` Trait 抽象 |

### 4.2 建议的 EvoSim Rust Workspace 分层架构

```text
evosim-rust/
├── Cargo.toml                         # Workspace root (AGPL-3.0, MSRV 1.95, sqlx 0.9, axum 0.8, lancedb 0.42)
├── LICENSE                            # AGPL-3.0 完整文本
├── NOTICE                             # 汇总 Spacedrive (Apache-2.0) 与 Knovum (MIT) 版权及修改声明
├── THIRD_PARTY_LICENSES/
│   ├── knovum-MIT.txt                 # 原样保留 Knovum LICENSE
│   └── spacedrive-Apache-2.0.txt      # 原样保留 Spacedrive LICENSE + NOTICE
└── crates/
    ├── evosim-content-id/             # [Direct Port: spacedrive] ContentIdentity, ContentKind (27类), ContentHashGenerator (sampled + integrity BLAKE3)
    ├── evosim-fs-guard/               # [Direct Port: spacedrive] scope::resolve, protect::Protection, conflict_name, Precondition, WriteTurn, Effect & Undo Preflight
    ├── evosim-auth/                   # [Adapt: knovum + spacedrive] AuthorizationContext, 六角色 RBAC + 五档操作授权, ExternalMcpPolicy, authority_epoch, fail-closed Audit + Tally
    ├── evosim-storage-sqlite/         # [Direct Port + Adapt: knovum] SQLite 迁移基线指纹, assert_quiescent (EvoSim 静默门禁), VACUUM INTO + reindex_search + assert_search_aligned
    ├── evosim-vector-index/           # [Direct Port: knovum-vector-index] LanceDB 0.42 封装, 代际索引, upsert/compact/prune
    ├── evosim-search/                 # [Adapt: knovum + spacedrive] FTS5 (trigram/unicode61) + LanceDB RRF + 实时 Grep + TagScope + IndexScope 权限下推 + pipeline 确定性分页 + 关系路径 BFS + 引用校验
    ├── evosim-canvas-exchange/        # [Direct Port: knovum] JSON Canvas 1.0 契约、校验、几何分组转换与原子导入导出
    ├── evosim-actions/                # [Adapt: knovum] SpaceActionDefinition 目录、jsonschema 校验、两阶段幂等执行器、Durable Run/Step 状态机、action_schemas 聚合导出
    ├── evosim-judge/                  # [Adapt: spacedrive decisions] 声明式 JSON Judge Schema (T1/T2/T3), Choice/Score/Noul, check_answers 校验, DecisionBackend Trait, 断点续跑评估作业
    └── evosim-mcp-gateway/            # [Adapt: knovum + spacedrive] rmcp 3.9 Streamable HTTP MCP Server, RFC 9728 OAuth, McpServicePool, 非 loopback 强制 TLS, 令牌桶/字节预算 Limits
```

**关键架构边界约束**：
1. **零 Tauri / 零桌面壳耦合**：上述 10 个 crate 全部为纯服务端/CLI 可编译 Rust 库，既可被 EvoSim Docker 后端（Axum 服务）加载，也可被桌面壳本地直连。
2. **安全不变式单点收敛**：所有文件写入必须经 `evosim-fs-guard`，所有跨项目/本体读写与检索必须经 `evosim-auth`（检索权限参数下推至 `evosim-search`），禁止业务层绕过直连 `std::fs` 或裸 SQLite。
3. **分阶段落地优先级**：
   - **P0（底座先建）**：`evosim-content-id` → `evosim-fs-guard` → `evosim-auth` → `evosim-storage-sqlite`（直接封堵 F5 并发写冲突、B9 脏快照与 FTS5 错位、C16 权限越界、C17 断链四大高危风险）。
   - **P1（核心能力）**：`evosim-vector-index` + `evosim-search` + `evosim-canvas-exchange` + `evosim-mcp-gateway`（落地 F3/C19、F9/A5）。
   - **P2（闭环与评审）**：`evosim-actions` + `evosim-judge`（落地 C14 动作闭环、A1 质量门与 T1/T2/T3 LLM-as-judge）。

---

## 5. MIT / Apache-2.0 许可合规与归属清单（Attribution Checklist）

根据 FSF / GNU 与 Apache 官方许可兼容性定义，EvoSim 采用 **AGPL-3.0** 发布时可合法并入 `MIT` 与 `Apache-2.0` 源码，交付与发版前必须逐项勾选以下合规条目：

- [ ] **仓库根许可证与网络源码义务（AGPL-3.0 §13）**：EvoSim 仓库根目录保留完整 AGPL-3.0 `LICENSE`，并在对外提供的 Web UI / MCP 网关元数据中提供对应版本完整源代码的获取入口。
- [ ] **Knovum（MIT）版权保留**：
  - 原样保留上游 `LICENSE` 文本（`Copyright (c) 2026 Zan`，Commit `d9e0bf1`）至 `THIRD_PARTY_LICENSES/knovum-MIT.txt`。
  - 在每个移植/派生自 `knovum` 的 Rust crate 顶部 `lib.rs` 及对应模块文件头注明 `Ported/Adapted from Knovum (MIT License, Copyright (c) 2026 Zan)`。
- [ ] **Spacedrive（Apache-2.0 §4）强制合规项**：
  - **§4(a)**：原样保留 Apache-2.0 完整文本至 `THIRD_PARTY_LICENSES/spacedrive-Apache-2.0.txt`。
  - **§4(b) 显著修改声明**：凡修改自 `spacedrive` 的源文件内容（如剥离 `CoreContext`/`sea-orm`、扩展 `DecisionSchema` 支持 T1–T3），必须在文件头部添加显式修改声明（例如 `Modified for EvoSim: decoupled from CoreContext and adapted to sqlx 0.9`）。
  - **§4(c) 版权与专利声明保留**：不得删除上游文件中的原始版权、专利、商标及归属注释。
  - **§4(d) `NOTICE` 传播义务**：上游 `spacedrive/NOTICE` 包含必须传播的归属文本：
    > `Spacedrive`
    > `Copyright 2026 Spacedrive Technology Inc.`
    > `This product includes software developed at Spacedrive Technology Inc. (https://spacedrive.com).`
    > `Licensed under the Apache License, Version 2.0. See LICENSE for the full terms.`
    > `Releases prior to 2026-03-24 were published under AGPL-3.0 and remain available under that license.`
    必须在 EvoSim 根目录 `NOTICE` 文件、二进制分发包文档或 About 页面中完整保留该段文本。
- [ ] **商标隔离（Apache-2.0 §6）**：不得在 EvoSim 品牌、域名、CLI 名称或 MCP `Implementation::new(...)` 中混用 `Knovum` 或 `Spacedrive` 商标（移植 `knovum/src-tauri/src/spaces/agent_mcp_server/mod.rs:206` 与 `spacedrive/core/src/service/agent_mcp/SKILL.md` 时务必替换产品名与 HTTP 头名如 `x-spacedrive-*` → `x-evosim-*`）。
- [ ] **上游依赖传递许可检查**：引入 `knovum` / `spacedrive` 涉及的第三方 Cargo crate（如 `lancedb`、`rmcp`、`sqlx`、`blake3`、`globset`、`jsonschema`）均为主流 MIT / Apache-2.0 许可，CI 中建议沿用 `knovum/deny.toml` 模式配置 `cargo-deny` 持续校验传递依赖许可。
