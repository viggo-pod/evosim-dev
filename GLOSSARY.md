# EvoSim Domain Glossary (`GLOSSARY.md`)

本术语表定义 EvoSim 规范体系中的核心领域概念、英文标准标识符、中文译名、关联功能编号与源码复用锚点。所有 PRD、ADR 与 OpenSpec 规格文档 **MUST** 使用本表中的标准拼写与语义口径。

---

## 1. 本体与知识图谱域（Ontology & Graph）

| 英文标准术语 | 中文名 | 领域定义 | 关联功能 | 复用锚点 |
|---|---|---|---|---|
| **Ontology** | 本体 | 对业务领域内对象类型、类型化属性、带基数关系、计算属性与治理元数据的形式化语义建模体系，是 EvoSim 5.x OAG 的核心语义层。 | `C17` | `OpenSPG` / `Palantir OAG` / `semantica` / `trustgraph` |
| **Ontology Object** | 本体对象 | `node-index.json` 节点升级后的结构化一等公民，包含 `objectType`、`objectId`、`properties`、`relations`、`sources`、`governance` 六大字段组。 | `C17`, `C19` | `C17` 规格 / `semantica` #6 |
| **Ontology Schema Registry** | 本体 Schema 注册表 | 由三域 YAML（`design` / `code` / `document`，前身 `node-types.yaml`）升级而来的强约束定义库，负责属性必填/枚举校验、关系基数（`1:1`/`1:N`/`0:N`）约束、声明式计算属性（`computedProperties`）与 OWL/RDF 往返序列化。 | `F9`, `C17` | `GDDWeaver` / `semantica` SHACL / `trustgraph` #2 |
| **KAG Mutual Indexing** | 知识-文本双向互索引 | 本体对象与原始文本/代码片段（`gdd/*.md`、`implementation/*.md`、源码行范围）之间的双向索引机制；查对象可溯原文，查文本可定位所属本体对象并高亮画布。 | `C17`, `C18`, `C19` | `OpenSPG/KAG` / `spacedrive` `ContentIdentity` |
| **Multi-Layout Graph Rendering** | 多布局图谱渲染 | 基于 `LayoutManager` 调度核心的 15 种语义图谱布局体系（12 种 ReactFlow 原生渲染 + 3 种桥接面板：Sequence/Swimlane/Gantt）；超过 `1000` 节点自动切换 Cytoscape.js 引擎。 | `F9`, `C1` | `ReactFlow` / `dagre` / `d3-hierarchy` / `mind-map` `layouts/` / `archify` #2 |
| **Free Workflow Canvas** | 自由工作流画布 | F9 的第 15 种布局，也是唯一开放拓扑可视化编辑的布局（其余 14 种保持只读语义切换）；承载 DAG 节点拖拽编排、孤岛标注与 `layoutState` 持久化。 | `F9`, `F4`, `B8` | `ReactFlow` / `Dify` 画布形态 |
| **JSON Canvas 1.0** | JSON Canvas 标准交换协议 | 开放标准的 `.canvas` 无限画布文件格式；EvoSim 用作图谱标准双向导入/导出与外部工具互通协议，配套 Schema 校验、类型转换与文件导入管线。 | `F9`, `A5` | `knovum` `src-tauri/src/spaces/canvas_exchange/` |
| **Workspace TagLibrary** | 工作区标签库 | 按 `workSpaceId` 作用域隔离、支持回退全局只读标签库、大小写不敏感去重排序与带版本/时间戳 JSON 导出的无锁边车标签管理机制，用于分类词表与行业预设标签包。 | `C17`, `A2`, `F3` | `tagspaces` Core `src/renderer/services/taglibrary-utils.ts`（**排除 `tagspacespro/`**） |
| **Domain Mapping** | 业务概念域聚合 | 将检索结果按业务概念域聚类组织（而非仅按文本相关度线性排序），并与 KAG 同义词概念词典扩展配合消除关键词概念盲区。 | `C19` | `Understand-Anything` / `KAG` |

---

## 2. VDFS、并发与快照一致性域（Storage & Consistency）

| 英文标准术语 | 中文名 | 领域定义 | 关联功能 | 复用锚点 |
|---|---|---|---|---|
| **VDFS ContentIdentity** | VDFS 内容身份 | 基于内容而非路径的文件持久化指纹，采用 `sampled_hash`（快速采样哈希）+ `integrity_hash`（全量校验哈希）双层结构及 27 类 `ContentKind`（含 `Document`、`Code`、`ModelEntry`、`Memory` 等），防止文件移动或重命名导致图谱/本体互索引断链。 | `C17`, `F3`, `A5` | `spacedrive` `core/src/domain/content_identity.rs` |
| **Optimistic Concurrency Control (`expect.content_hash`)** | 乐观锁内容哈希校验 | Agent 或客户端发起写入/修改前必须声明预期内容哈希 `expect.content_hash`；若底层内容已被并发改动则返回 `stale:` 冲突错误，阻止静默覆盖。 | `F5`, `B8`, `B9` | `spacedrive` `core/src/ops/agent_write/` |
| **Conflict-Safe Naming (`conflict_name`)** | 冲突安全命名 | 多 Agent 并发创建同名文件时的无损避让命名策略，生成 `name (agent conflict N).ext` 格式并正确保留复合扩展名（如 `.tar.gz`）、点文件（`.env`）与目录语义。 | `F5`, `B9` | `spacedrive` `core/src/ops/agent_write/conflict.rs` |
| **Quiescent Backup** | 静默期快照门禁 | 执行数据库备份、Checkpoint 固化或图谱快照前的强制一致性协议：先通过 `reserve_maintenance()` 获取维护锁，再经 `assert_quiescent()` 排查活跃运行态 blocker（`knovum` 13 类 blocker，含非终态 Run/Step、未决工具调用、待审批交互等），快照后通过 `reindex_search()` + `assert_search_aligned()` 防止 SQLite `VACUUM INTO` 重排 `rowid` 引起 FTS5 索引错位。 | `B9`, `F3`, `A5` | `knovum` `src-tauri/src/spaces/backup.rs` |
| **Draft-Commit-Checkpoint Lifecycle** | 草稿-提交-回退生命周期 | 节点与工作流编辑的严格两态机制：客户端编辑停留于 `draft` 态（不落盘、不触发 AI 工作流）；点击「提交修改」触发 5 步 AI 工作流并固化版本；支持前端命令栈回退（`Command.js`）与后端 cache 指针 n 步回退 + worktree 隔离。 | `B8`, `B9`, `B10` | `mind-map` `Command.js` / `dify` #1 / `knovum` `backup.rs` |
| **Canonical Diff** | 规范化差异 | 对图谱节点与边集合执行稳定 ID 排序与归一化后的结构差异计算，用于 B9 步骤溯源与 B3 更新审计，消除因序列化顺序变化产生的伪 diff 噪声。 | `B9`, `B3` | `archify` #14 / `semantica` `state_at()` |
| **Subtree Lock & Merge Queue** | 子树锁定与合并队列 | 多 Agent/多终端并行推进时的空间隔离机制：各子 Agent 锁定独立节点子树（`lock/*.lock`）并在独立 git worktree 内编写文档，跨终端冲突写入 `merge-queue.json`，清空合并队列为进入代码生成的前置条件。 | `F5`, `A1`, `B9` | `GDDWeaver` 多终端设计 |

---

## 3. 安全、权限与网关域（Security & Governance）

| 英文标准术语 | 中文名 | 领域定义 | 关联功能 | 复用锚点 |
|---|---|---|---|---|
| **Space Grant** | 空间授权凭证 | 绑定至特定项目/本体域（`space_id`）的细粒度权限凭证，在 `authorize_read`、`authorize_write`、`authorize_run_control` 入口强制校验作用域与动作许可。 | `C16`, `F4`, `A5` | `knovum` `src-tauri/src/spaces/authorization.rs` |
| **Dual-Mode MCP** | 双模式 MCP 会话 | 区分内部受控 Agent 回合（`McpSessionMode::AgentTurn`）与外部客户端接入（`McpSessionMode::ExternalClient`）的 MCP 服务鉴权与路由模型，配合本地网关审计日志记录每次调用。 | `C16`, `F4`, `A5`, `B3` | `knovum` `agent_mcp_server/access.rs` & `local_gateway/` |
| **Retrieval Security Guardrail** | 检索权限护栏 | 遵循「人类不可见 → AI 不可见」的 Fail-Closed 原则：在检索执行层（F3/F8/C19）即刻按 `governance.accessLevel` 与 RBAC 角色过滤本体对象与文本块，杜绝无权数据进入 LLM 上下文。 | `C16`, `F3`, `F8`, `C19` | `Palantir OAG` / `knovum` `authorization.rs` |
| **Three-Dimensional Authorization** | 三维授权模型 | 企业级治理权限矩阵：**六角色 RBAC**（访客/成员/审计员/设计师/开发者/管理员）× **数据可见范围**（`governance.accessLevel`）× **五档操作授权**（逐次确认/仅规划/自动接受编辑/智能批准/完全访问）。 | `RBAC`, `C16`, `B11` | `deepseek-harness` #11 / `WeKnora` HITL 审批门 |
| **Protected Path Blacklist** | 受保护路径黑名单 | 禁止 Agent 自动写入或删除的关键仓库与配置路径集合（含 `.git`、`AGENTS.md`、`CLAUDE.md`、`SKILL.md`、`GEMINI.md`、`.env*`、`.cursor/rules/**`、`.github/workflows/**`），配合软删除回收站与 `undo id` 防误毁。 | `F5`, `C16`, `B9` | `spacedrive` `core/src/service/agent_mcp/SKILL.md` & `agent_write/` |

---

## 4. 编排、推演、评估与记忆域（Orchestration, Simulation & Memory）

| 英文标准术语 | 中文名 | 领域定义 | 关联功能 | 复用锚点 |
|---|---|---|---|---|
| **DAG→DSL→LLM Orchestration** | DAG→DSL→LLM 编排闭环 | EvoSim 横切工作流基座：画布 DAG 拖拽编排 → 序列化为显式 Workflow DSL（含 `id`/`type`/`inputSchema`/`outputSchema`/`deps`/`retry`/`timeout` 与 `layoutState`，支持编译期拓扑校验与断点续跑）→ 引擎执行 `llm`/`retrieve`/`tool`/`condition`/`code` 五类 step。 | `F4`, `F9` | `n8n` 引擎移植 / `Paperclip` / `archify` #13 |
| **ImpactPropagationEngine** | 确定性影响传播引擎 | 5.x C13 升级的确定性逻辑工具（Palantir Logic Tools 范式），基于拓扑排序与边权重计算节点变更的精确影响集与数值影响因子，LLM 仅消费结果生成解释与报告。 | `F2`, `C13`, `C19` | `Palantir Logic Tools` / `archify` #6 |
| **Gap Detection & Action Loop** | 缺口检测与动作闭环 | 由对话驱动（`/btw` + `StreamParser`）与拓扑/历史驱动双路发现图谱缺失节点或风险；5.x C14 升级为自动创建 `Action` 本体对象（含 `assignedTo`/`priority`/`dueDate`）、注入生成 Prompt 并将执行结果回写状态。 | `F6`, `C14` | `GDDWeaver` / `knovum` `actions/` & `action_execution/` / `deepseek-harness` #8 |
| **DecisionSchema / LLM-as-Judge** | 声明式决策模板与 LLM 裁判体系 | 结合 `spacedrive` 可热扩展 JSON `DecisionSchema`（`choice`/`score`/`noul` + `version` 重跑）与三 App 统一 `LLM-as-Judge` 模板体系（`T1` 单对象评分、`T2` 多对象排序、`T3` A/B 对比评分），采用「规则 → 嵌入 → LLM」三层递进降本，共享默认质量门限 `aggregate >= 75` 且无单维度 `< 40`，强制输出 `evidence_refs[]`。 | `A1`, `B3`, `C2`, `F4` | `spacedrive` `core/src/ops/decisions/schema.rs` / `evaluateDoc.ts` |
| **Trajectory & Causal Decision Chain** | 双视图推演链 | C15 质量追溯与推演可解释性双视图：主选 **Trajectory 轨迹视图**（按轮次展示推理 `thinkingDetail`、工具/对象访问调用链、耗时与虚拟滚动）与备选 **Causal Decision Chain 决策因果图**（`CAUSED`/`INFLUENCED`/`PRECEDENT_FOR`），辅以图谱侧脉冲路径回放。 | `B3`, `C15` | `deepseek-harness` #18 / `semantica` #2 / `archify` #6/#7 |
| **Dual-Layer Memory Hub** | 双层记忆中枢 | EvoSim 作为记忆消费者接入的分层记忆底座：`TencentDB Agent Memory` 承接多 Agent 团队级 Chat Memory、Skill 装备与 ACL 定向共享；`Graphiti` 双时态事实图承接本体对象时序版本化、事实失效与历史回溯。 | `C3`, `F5`, `F6`, `B9` | `TencentDB-Agent-Memory` / `Graphiti` / `WeKnora` #14 |
| **Editor Creation Mode** | 编辑器创造模式 | 将编辑器顶部栏、底部栏、侧边栏、右键菜单与多类型样式栏外接为全量 YAML/JSON 列表型可扩展组件，通过内部 API 层允许 AI 在沙箱内对编辑器自身组件组装执行 CRUD 并经 B9 工作流校验落盘。 | `B10`, `C1` | `deepseek-harness` 创造模式 / `codebase-memory` |
| **Cross-App Bridge (spec2agent / OmniWatch)** | 三 App 跨应用桥接 | 界定 EvoSim 的上下游协议契约：经 F8/A4（本地 CLI 或 Unix Socket/gRPC 调度器）消费 spec2agent RAG 查询与代码/MCP 封装；经 F4 `POST /reasoning/run`（订阅层推演模板）与 `POST /workflow/{id}/run`（企业级自定义编排）向 OmniWatch 提供受控推演服务。 | `F4`, `F8`, `A4`, `A5` | `evosim-omniwatch-bridge` / `https://github.com/my-viggo-pod/spec2agent` |
