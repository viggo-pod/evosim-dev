# EvoSim 主产品需求规格说明书（Master PRD）

> **产品全称**：EvoSim（演化推演 — Project Evolution & Sandbox Simulation System）
> **开源协议**：**AGPL-3.0**（100% 完全开源；严格排除任何商业闭源模块，包括 `tagspacespro/` 与 `@tagspacespro/*`）
> **架构基线**：Rust 服务端/核心引擎（10 个零 Tauri 耦合 `evosim-*` Crate）+ React / TypeScript / ReactFlow 多布局画布 + n8n 移植 DAG 编排内核
> **需求唯一真源**：`/root/codespace/docs/feature/evosim-feature-analysis.md` · **术语口径**：[GLOSSARY.md](../../GLOSSARY.md)
> **上游四仓复用源**：
> - `knovum`（MIT · `main` · `d9e0bf1`）：https://github.com/madebyzan/knovum
> - `spacedrive`（Apache-2.0 · `main` · `c3523cc`）：https://github.com/spacedriveapp/spacedrive
> - `mind-map`（MIT · `main` · `5ee941d`）：https://github.com/wanglin2/mind-map
> - `tagspaces`（AGPL-3.0 Core / `@tagspaces/*` MIT · `develop` · `c5c3aac`，严格排除 `tagspacespro/`）：https://github.com/tagspaces/tagspaces

---

## 1. 产品愿景、定位与三 App 生态边界

### 1.1 产品定位

EvoSim 面向电子烟制造业及广义软硬件研发、生产制造（MF）、跨境电商（CB）、营销内容（MC）与传统 OA/ERP 场景，是三 App 体系（**spec2agent** · **EvoSim** · **OmniWatch**）的**中台核心**：

- **Evolution（0→1 系统设计演化）**：依托行业模板引擎、预设 Agent 角色库与多 Agent 并行协同，将空白构想逐模块拆解为类型化知识图谱、GDD/实现文档并通过三层质量门禁产出可部署代码仓库（`result/`）。
- **Simulation（沙盘推演与质量反推）**：导入 spec2agent 项目数据、追溯数据或单节点，正向执行确定性变更影响传播分析（F2/C13），反向执行不良结果/图片多模态根因追溯与图谱更新质量审计（B3/C15）。

### 1.2 跨 App 职责边界（强制不变量）

```text
+-------------------------------------------------------------------------+
|                        Three-App Ecosystem Boundary                     |
+-------------------------------------------------------------------------+
|                                                                         |
|  +------------------+   F8: KB.Query (RAG/BM25)     +----------------+  |
|  |                  | <---------------------------- |                |  |
|  |    spec2agent      |   A4: Unix Socket / gRPC      |     EvoSim     |  |
|  | (Parse/RAG/Mock/ | <---------------------------- | (Graph/OAG/    |  |
|  |  Eval/CodeRead/  |   A5-P2: F2 Scan + F4 MCP/SDK |  DAG/Sim/      |  |
|  |  F5 Test Mock)   | ----------------------------> |  Multi-Agent)  |  |
|  +------------------+   B3: Trace Data Source       +-------+--------+  |
|                                                             |           |
|                             F4 API: POST /reasoning/run     | (Plus)    |
|                                     POST /workflow/{id}/run | (Ent.)    |
|                                                             v           |
|                                                     +----------------+  |
|                                                     |   OmniWatch    |  |
|                                                     | (Intel/Audit)  |  |
|                                                     +----------------+  |
+-------------------------------------------------------------------------+
```

1. **外部 RAG 检索不重造（F8）**：EvoSim 不承载外部知识库 RAG 存储与检索引擎，统一经 spec2agent 查询接口消费（无 Embedding 额度时自动使用 spec2agent 接口侧 BM25 兜底）。
2. **产出项目接口扫描不重造（A5 产物二）**：EvoSim 仅负责编排调度，经 A4 Scheduler 调用 spec2agent 的代码读取与 Skill/MCP 封装能力生成 SDK / OpenAPI / `SKILL.md` / MCP Server JSON。
3. **编排服务 API 分层对外（F4）**：`POST /reasoning/run`（固定推演模板，订阅层开放，供 OmniWatch A1 消费）与 `POST /workflow/{id}/run`（自定义 workflow DSL，企业级独占，双向 TLS + API Key + 审计）。

---

## 2. 目标用户与三层能力矩阵

| 用户层级 | 部署与付费形态 | 典型角色 | 关键断点与可用范围 |
|---|---|---|---|
| **普通用户（Free）** | SaaS Free / 本地 CLI 直连 | 独立工程师、方案设计师 | 2.x 全管线（F2–F10）、C13 确定性推演、C17 基础查询与待办写入、B8/B9 草稿回退、B11 BYOK；无 API Key 时 C19 降级全文；不含 A4/A5 导出与 B3 企业追溯。 |
| **增强用户（Plus 订阅）** | SaaS Plus 订阅 + 积分导出 | 研发骨干、行业顾问 | 完整 2.x + 3.x 订阅能力（A1 演化模式、A2 行业角色包、A4 spec2agent 调度、A5 代码库与接口资产导出、F4 `POST /reasoning/run` 推演模板）+ B10 自定义编辑器 + C19 语义增强。 |
| **企业协作（Business 私有化）** | 私有化 Docker / 集群部署 | 制造质量团队、企业研发管理、安全审计员 | 全量 2.x/3.x/4.x/5.x 能力：独占 B3 质量追溯与图谱审计、六角色 RBAC + C16 三维授权、B11 `/admin` 多模型配额中心、F4 自定义 workflow 编排 API、C17 全量本体治理与 C18 企业级图谱关联。 |

---

## 3. 版本演进与五阶段管线架构（2.x → 5.x）

### 3.1 版本能力递进规则

- **2.x（稳定版本 · RAG 基座）**：`F2`、`F3`、`F4`、`F5`、`F6`、`F8`、`F9`、`F10`，并预留 4 个策略模式扩展接口（`LayoutStrategy`、`SearchStrategy`、`AgentStrategy`、`WorkflowStepStrategy`），2.x 仅提供默认实现不落地扩展。
- **3.x（订阅版本 · 演化与桥接）**：`A1`、`A2`、`A4`、`A5`（`3.x > 2.x`）。
- **4.x（企业版本 · 治理与编辑回退）**：`B3`、`B8`、`B9`、`B10`、`B11`、`B12` 与六角色 `RBAC`（`4.x > 3.x`）。
- **5.x（可选扩展版本 · OAG 升级与生态扩展）**：OAG 七件套（`C13`–`C19`）+ 生态四扩展（`C1`–`C4`），依赖 2.x 策略接口与 4.x 记忆底座，不破坏 4.x 基础可用性。

### 3.2 五阶段端到端工程管线

```text
[Stage 1: Import & Graph]  ->  [Stage 2: Design Assist]  ->  [Stage 3: Sim & Verify]
  F9 (15-Layout Graph)           F5 (Multi-Agent/CLI)          F2 + C13 (Impact Engine)
  C17 (Ontology + VDFS)          F6 + C14 (Gap->Action)        B3 + C15 (Trace + Chain)
                                 A1/A2 (0->1 + Roles)          LLM-as-Judge (T1/T2/T3)
                                                                       |
                                                                       v
[Cross-Cutting Base]  <------------------------------------>  [Stage 5: Export & Eco]
  F4 (DAG->DSL->LLM) | B8-B9 (Draft-Commit-Checkpoint)         A4 (spec2agent Scheduler)
  F3/F8/C16/C18/C19 (Hybrid Search + Guardrails)               A5 (Code + API + Canvas)
  F10/B12 (Multi-Window + Cmd Palette) | B11 | RBAC | Memory   B10/C1 (Creation/Plugins)
```

---

## 4. 全量功能需求规格（按版本与编号穷举）

### 4.1 2.x 稳定版本（F2–F10）

#### F2：沙盘推演模式（`sandbox-simulation-engine`）
- **核心流程**：导入 spec2agent 项目数据或单个目标节点 → 执行图拓扑传播（结合语义边权重排序）→ 输出变更影响范围报告（支持分章叙事与交互式影响落图回放）。
- **异常处理与边界**：
  - 单节点 ID 不存在 → 提示未命中并引导 F3 搜索定位；导入数据与 Schema 不符 → 拒绝导入并逐字段列出差异。
  - 孤立节点推演 → 影响集为起点自身，报告明确标注“无可传播影响路径”，禁止输出空报告。
  - 超过本地传播深度/节点上限 → 提示缩小起点子图重试（大规模与精确数值化由 5.x C13 承接）。

#### F3：语义搜索引擎（图谱内四合一搜索，`semantic-hybrid-search`）
- **四合一编排（`SearchOrchestrator`）**：
  1. **模糊搜索**（Fuse.js / Trigram）：短输入与节点名拼写容错（如“战头系统”→“战斗系统”），100 节点 `<10ms`。
  2. **全文搜索**（MiniSearch + SQLite FTS5 `trigram`/`unicode61`）：索引节点内容与 `gdd/*.md`、`implementation/*.md` 正文，100 节点 `<20ms`。
  3. **语义搜索**（Embedding + LanceDB/向量库 + 查询 LRU 缓存 max 500 条 / TTL 1h）：自然语言问句匹配，100 节点 `<200ms`。
  4. **图结构查询**（BFS/DFS）：`战斗→伤害` 路径、邻域与可达性查询，100 节点 `<5ms`。
- **过滤与交互**：支持 `type:` / `tag:` / `status:` 过滤语法及 `tagsAND`/`tagsOR`/`tagsNOT` 布尔组合；侧边栏按来源图标分组（语义/全文/路径），点击结果驱动画布平移聚焦高亮且不干扰正常拖拽缩放；`file-change` 事件触发增量索引更新，500 节点全量重建 `<30s`。

#### F4：workflow 编排引擎（DAG→DSL→LLM，横切基座，`workflow-dag-orchestration`）
- **DAG 编排层**：挂载于 F9 第 15 种布局 **Free Workflow Canvas**（唯一开放拓扑编辑的布局），复用 B8/B9 草稿态-提交-回退机制；5 类可视化节点一一映射引擎 Step：`llm`、`retrieve`、`tool`、`condition`、`code`。
- **DSL 契约**：显式序列化为 JSON/YAML（含 `layoutState`），Step Schema 为 `{ id, type, inputSchema, outputSchema, deps[], retry, timeout }`；支持顺序/并行/扇入聚合/条件分支/循环原语；编译期执行拓扑与语义校验（允许的根/终点、必经边/路径），运行态持久化支持 `pending -> running -> success/failed/retry` 断点续跑。
- **Phase 管线工作流化**：将 Phase 0→1→1.5（三层评分 + 质量门）→2（`pre-goal.sh` 7 步校验）→3（代码生成）→3.5（多终端并行）重构为显式 Step 拓扑。
- **对外编排服务 API**：
  - 企业级（API Key + 双向 TLS + 租户限流 + 不可变审计）：`POST /workflow/{id}/run`、`GET /workflow/{id}/status`、`GET /workflow/{id}/result`。
  - 订阅层（固定推演模板，供 OmniWatch A1 消费）：`POST /reasoning/run`（请求含 `question`、`domain: { scope, filters }` 数据域逻辑隔离）、`GET /reasoning/{id}/report`（响应每条结论强制附带公开资料 `citations` 与 `credibility: { level, judgeRef }`，无源结论不得输出；接口异常不扣额度、无本地降级兜底）。

#### F5：多 Agent 并行与协同（`multi-agent-parallel-collab`）
- **并行执行隔离**：主 Agent 编排 + 多子 Agent 独立上下文推进，强制启用四重保护：① 子树锁定（`lock/*.lock`）；② 集中式 git worktree 隔离（`GDDWEAVER_WORKTREE_ROOT`）；③ 锁定前基线快照；④ 跨终端冲突写入 `merge-queue.json`（队列清空为进入代码生成的硬前置条件）。
- **并发写安全防御**：结合乐观锁 `expect.content_hash`（过时返回 `stale:`）、无损冲突安全命名（`name (agent conflict N).ext`）及受保护路径黑名单（禁止自动写 `.git`、`AGENTS.md`、`CLAUDE.md`、`SKILL.md`、`GEMINI.md`、`.env*`、`.cursor/rules/**`、`.github/workflows/**`）。
- **多 CLI 协同与三模型分层**：接入多个真实 Agent CLI（如 `claude-code-cli`、Codex 等），按官方特性打能力画像标签；前端按场景/领域推荐对应 Agent 但**推荐不强制**；调用失败自动重试 `2` 次，仍失败降级单 Agent 执行并告警；支持主模型/规划模型/快速小模型三层降本调度及嵌入式终端（xterm.js + node-pty，`claude -p + NDJSON` 自动降级）。

#### F6：Gap Detection 与主动式 AI 建议（`gap-detection-action-loop`）
- **双路输入共享“发现→反哺”回路**（只读不自动改节点）：
  1. **对话驱动 Gap 发现**：PTY 闲置检测 → 后台注入 `/btw` → `StreamParser` 提取 `<btw_result>` → 落盘 `btw_sessions/*.json` → 多浮窗展示并引导追问补全（PTY 无效经 `gap-detect-error` 降级）。
  2. **拓扑与历史驱动主动建议**：事件驱动刷新（图谱加载/B9 提交/Gap 落图），基于图依赖出/入度、阻塞链路、孤立节点、5 类知识健康巡检与 `quality-history.ts` 历史低分模式输出 Top-N 建议，支持“处理（跳转定位）”与“忽略（写入噪声表）”。

#### F8：RAG 知识库检索（经 spec2agent 接口，`cross-app-bridge-export`）
- 在搜索框提供与 F3 并列的「知识库」域，面向企业级外部知识库；查询经 spec2agent 接口执行（个人/Plus 本地 CLI 直连，订阅/企业经 A4 Scheduler），返回命中强制附来源引用链；接口不可用时明确报错等待恢复，无 Embedding 额度时接口侧 BM25 兜底保持可用。

#### F9：知识图谱引擎与多布局图谱渲染（`graph-engine-multi-layout`）
- **图谱底座**：Phase 0 导入/创建项目 → 解析拆解为节点知识图谱 → ReactFlow（`@xyflow/react`）统一渲染（`GraphCanvas` + `NodePopup`），持久化 `node-index.json`、`edges.json` 与 `node-contents/{nodeId}.json`；支持三域独立 YAML 节点类型注册表（`design`/`code`/`document`）与标准 **JSON Canvas 1.0（`.canvas`）** 双向导入导出。
- **15 种语义多布局（`LayoutManager` + 自动推荐 + 手动切换）**：
  - **ReactFlow 原生 12 种**：`Flowchart`、`Tree`、`Graph`、`Mindmap`、`ER Diagram`、`Concept Map`、`Timeline`、`State`、`Fishbone`、`Matrix`、`Cycle`、`Free Workflow Canvas`。
  - **桥接面板 3 种**：`Sequence`（Mermaid.js）、`Swimlane`（自研泳道容器）、`Gantt`（Frappe Gantt）；另支持 TagSpaces Core `Grid`/`List` 辅助资产双视角。
- **硬边界约束**：① 仅 `Free Workflow Canvas` 开放可视化拓扑编辑，其余 14 种保持只读语义切换；② 图谱规模达到 **`1000` 节点阈值**时自动切换 Cytoscape.js 渲染引擎；③ 15 种布局镜像统一 `data-node-*`/`data-edge-*` 交互契约（NodePopup/搜索/高亮与布局解耦）。

#### F10：浏览器式多任务窗口（`multi-window-workspace-ui`）
- 提供浏览器式标签页（拖拽重排、固定、中键关闭、全局快捷键）、任意标签拖出为独立子窗口（窗口对账持久化）以及应用重启后的会话自动恢复，覆盖图谱页、搜索侧栏、终端与质量追溯面板多任务并行操作。

---

### 4.2 3.x 订阅版本（A1–A5）

#### A1：演化模式（0→1，`evolution-mode-role-library`）
- 端到端产品化管线：空白起步 → 选择行业模板骨架（`project.json` + `gdd/` + `implementation/`，支持 Markdown 大纲双向解析）→ 逐模块设计 → **Phase 1.5 质量评估门禁**（三层递进评分，`aggregate >= 75` 且无单维度 `< 40`）→ **Phase 2 `pre-goal.sh` 7 步校验**（前端按钮级 + 模态弹窗 + Hook 脚本三层防御）→ **Phase 3 代码生成至 `result/`** → 经 spec2agent 补齐自动化测试。

#### A2：预设 Agent 角色库（`evolution-mode-role-library`）
- 提供覆盖游戏、制造、物联网、电商、合规等行业的预设 Agent 角色配置注册表（内置只读官方包 + 工作区可扩展包），每份模板包含 Agent 角色定义、方法论 Skill 链、行业受控标签包与校验规则；与 F5 多 CLI 能力标签互补（A2 定方法论，F5 定执行者能力）。

#### A4：spec2agent 调度器（`cross-app-bridge-export`）
- 订阅/企业部署下由 EvoSim 前端图形化调度 spec2agent 适配任务（`parse` / `read-code` / `preview` / `gen-eval --with-mock` / `export-rag` / `package` / `export-project`），采用单容器单任务排队 + 进程级水平扩展，经 Unix Socket（单机）或 gRPC（跨节点）零公网暴露通信，任务状态与产出回调前端。

#### A5：导出代码库与接口资产（`cross-app-bridge-export`）
- **产物一 · 代码库与图谱资产包**：异步打包服务端 `/data/[project]/result/`（含构建脚本、Dockerfile、README）为 ZIP/tar.gz（单包上限 `2GB`，超限提示按子目录分批；临时签名下载链接 TTL `1h`，过期凭清单免重打包重签）+ 图谱可视化快照（自包含离线 HTML、PNG/SVG/PDF、XMind/Markdown/JSON Canvas 1.0，导出收据绑定 spec SHA-256）+ 支持 PBKDF2/AES-256-GCM 加密配置信封（`.tsec`/`.json`）；两条导出链路解耦互不阻塞。
- **产物二 · 产出项目的接口资产**：前置校验（必须为软件/系统类项目且 Docker 应用已运行）→ 经 A4 调度 spec2agent 扫描并封装为 SDK / OpenAPI JSON / `SKILL.md` / MCP Server JSON 写入共享卷 `/data/output/`；失败重试 `1` 次，部分成功保留已生成格式；无暴露接口返回正常完成态提示。

---

### 4.3 4.x 企业版本（B3, B8–B12, RBAC）

#### B3：质量追溯与图谱更新质量审计（`quality-traceability-judge`）
- **反向根因追溯**：导入 spec2agent 追溯数据或单个“结果”节点（支持多模态图片不良输入经 vision LLM + Zod 结构化解析；无图降级为纯追溯数据反推）→ 反向定位可疑根因节点并在图谱/鱼骨图上逐跳脉冲高亮可疑链路。
- **图谱更新质量审计（数据闭环）**：基于 Langfuse trace + Fail-Closed 审计日志 + Canonical Diff + 5 类图谱健康巡检，分析重复节点、错误关系、无溯源证据与更新频率，定期输出“图谱越用越准”或“越用越脏”审计结论并反哺 C17 治理。

#### B8：用户自定义节点操作（`draft-commit-checkpoint`）
- 在对话驱动之上新增用户直接操作图谱能力：节点增删改、单选/多选子图级复制粘贴（含关联边）、移入/移出父节点重新挂载；同时服务于 F4 Free Workflow Canvas。
- **严格草稿态与异常防护**：未点击「提交修改」前仅停留客户端 `draft` 态（本地暂存防刷新丢失），绝不落盘、绝不触发 AI 工作流；提交时基于节点版本号/内容哈希执行乐观锁冲突检测，冲突则拒绝盲覆盖并展示合并差异；B8 期间开启 C17 实时 Schema 校验标红非法修改。

#### B9：提交修改与 Checkpoint 回退工作流（`draft-commit-checkpoint`）
- **5 步提交 AI 工作流**：点击「提交修改」→ ① 影响范围检查（复用 C13 确定性传播）→ ② 工具/Skill 更新节点 JSON 并执行 Schema 校验 → ③ Gap 分析（复用 C14）→ ④ 数值化结果总结（节点变化百分比/影响因子数值）→ ⑤ RAG/OAG 知识库联动更新报告 → 合并 worktree 落盘。
- **双通道 Checkpoint 回退与静默期门禁**：
  - **提交前前端回退**：基于 `Command.js` 移植命令栈支持单步/n 步回退与惰性节点级 Diff 侧边栏溯源（何时/何节点/何变更/触发者）。
  - **后端 cache 指针与静默快照**：执行快照/固化前必须通过维护锁与 **13 项静默期门禁（`assert_quiescent`）**；SQLite `VACUUM INTO` 后强制执行 `reindex_search()` + `assert_search_aligned()` 防 FTS5 错位；文件变更经 `Effect` 日志 + 写前移入回收站 + 回退前 `preflight` 漂移检测，回退步数越界或 Schema 校验失败均拦截并报错；支持版本化幂等迁移器与本地/WebDAV/S3 备份恢复。

#### B10：编辑器创造模式（`editor-creation-plugin-system`）
- 将编辑器底部栏、顶部栏、侧边栏、右键菜单、多类型样式栏全部外接为 YAML/JSON 列表型可扩展组件；暴露纯内部 API 接口层允许 AI 在项目内对组件列表执行 CRUD，经 JSON Schema 校验与 B9 草稿-提交流程持久化；所有用户/AI 自定义组件运行在独立沙箱与 React `ErrorBoundary` 隔离边界内，不改核心引擎。

#### B11：多模型管理 Admin Panel（`security-rbac-mcp-guardrails`）
- 面向 spec2agent 统一 LLM 适配层提供企业级管理面：服务端 JSON 多模型注册表（按租户隔离 SYSTEM/CUSTOM Provider）、`/admin` 管理面板（模型管理、访问码、配额/额度、调用量与成本可观测，按 RBAC 角色开放）及全层可用的 **BYOK**（支持 OpenAI 兼容端点，本地/服务端采用 PBKDF2+AES-256-GCM 静态加密凭据）。

#### B12：全局命令面板（`multi-window-workspace-ui`）
- 将 F3 的 `⌘K` / `Ctrl+P` 搜索框升级为全局统一命令入口，收纳布局切换（`layout flowchart`）、语义/全文/对象检索（`search ...`）、节点深链跳转（`goto sys-battle`，对齐 hash 扁平 query 分享格式）、导出（`export project`）与帮助；内置焦点白名单快捷键防劫持机制，不与编辑器/终端按键冲突。

#### RBAC：六角色权限体系（横切，`security-rbac-mcp-guardrails`）
- 企业级专属六角色：**访客 / 成员 / 审计员 / 设计师 / 开发者 / 管理员**（三权分立 + SDLC 模型），构建「**RBAC 角色 × 数据可见范围（`governance.accessLevel`）× 五档操作授权（逐次确认 / 仅规划 / 自动接受编辑 / 智能批准 / 完全访问）**」三维授权模型；「逐次确认」档接入 HITL 审批门，审批等待不受工具默认超时中断。

---

### 4.4 5.x OAG 全面升级与可选扩展（C13–C19, C1–C4）

#### C13：确定性逻辑工具（F2 升级，`sandbox-simulation-engine`）
- 遵循 Palantir Logic Tools 范式：影响传播与数值聚合完全委托确定性 `ImpactPropagationEngine`（拓扑排序 + 有向/无向边权重传播 + 环路保护），输出精确影响集与数值化影响因子对接 C19/B9；LLM 严格限定为“只消费确定性结果生成解释与报告”。

#### C14：动作闭环（F6 升级，`gap-detection-action-loop`）
- 将 Gap Detection 升级为端到端动作执行闭环：发现缺失节点/链路 → 自动创建强类型 `Action` 本体对象（含 `assignedTo` / `priority` / `dueDate` / 状态机 + tombstone + `blockedReason`）→ 经幂等 Action 执行器（JSON Schema 预编译校验 + `Immediate`/`Durable` 分发）注入生成 Prompt → 执行结果自动回写本体对象状态。

#### C15：推演链可见性（B3 升级，`quality-traceability-judge`）
- 在根因追溯链之上增加完整推理透明度，前端双视图共存可切换：**主选 Trajectory 轨迹视图**（按轮次展示分离式 `thinkingDetail` 推理块、访问的本体对象/工具调用 `callId`、`subtool` 嵌套谱系、耗时、时间线选区聚焦与虚拟滚动）+ **备选 Causal Decision Chain 因果决策图**（`CAUSED` / `INFLUENCED` / `PRECEDENT_FOR` 三型因果边），并与图谱侧逐跳脉冲路径回放联动。

#### C16：检索权限护栏（F8/F3 升级，`security-rbac-mcp-guardrails`）
- 强制践行 OAG「**人类不可见 → AI 不可见**」Fail-Closed 原则：`governance.accessLevel`、`Space Grant` 与 `IndexScope`（`under`/`not_under`/`except_under`）必须在 SQL/FTS5/向量检索与 MCP 入口层即刻过滤，禁止生成后清洗；访客角色的问答与检索结果严禁泄露任何无权本体内容；结合零缓存实时验权与 `authority_epoch` 纪元围栏确保权限撤销即刻生效。

#### C17：OAG 结构化数据层（5.x 核心，`ontology-vdfs-data-layer`）
- **节点升级为本体对象**：包含 `objectType`、`objectId`、`properties`、`relations`（带 `relationType`/`target`/`weight`）、`sources`（`chunkType` + 源文件引用）与 `governance`（`schemaVersion`/`accessLevel`/`createdBy`/`updatedAt`）。
- **本体 Schema 注册表**：升级 `node-types.yaml`，支持属性类型/必填/枚举约束、关系目标类型与基数约束（`1:1`/`1:N`/`0:N`）、声明式计算属性（`computedProperties`）、实时 SHACL/Schema 校验拦截、W3C OWL/RDF-XML 往返序列化保真测试及「官方 + 社区」分域本体目录（Catalogue）。
- **VDFS 内容身份与 KAG 互索引**：采用双层内容指纹（`sampled_hash` + `integrity_hash` + 27 类 `ContentKind`）与无锁边车/文件名标签库（`workSpaceId` 隔离 + `.ts/` 边车 + macOS `xattr` 桥接），确保本地文档/代码移动改名后本体↔源文件双向互索引不丢链。

#### C18：图谱关联检索（F8 升级，`ontology-vdfs-data-layer`）
- F8 外部 RAG 返回知识库文档后（单条点开或批量完成），通过来源引用链与 C17 KAG 互索引（未直接命中时走同义词概念对齐二次匹配）自动回溯关联本体对象，在当前布局画布以逐跳强度高亮并反哺对象回链缓存；无交集时明确提示“未发现图谱关联”，不做空高亮。

#### C19：三合一全文检索与结构化字段检索（F3 升级，`semantic-hybrid-search`）
- **四路并行融合**：在查询前经 KAG 概念词典执行同义词归一化扩展（如搜“支付”命中“结算”）→ 并行执行全文（MiniSearch/FTS5）+ 语义（LanceDB 向量 RRF）+ 对象查询（`type:system`、`rel:depends-on←(sys-battle)` 方向感知 + **NL2Ontology** 自然语言转结构化图查询）+ 结构化字段检索（JSON/YAML 字段精确/范围/布尔匹配）→ 结果经 **Domain Mapping** 按业务概念域分组聚合、文本→本体对象回链、强制来源引用溯源（`chunkId`/`sourceRevision` 活体校验）+ `chunkType` 路由 → 过 C16 权限过滤输出；并协同 C13 为 B9 输出数值化影响因子报告。

#### C1–C4：可选生态扩展
- **C1 插件化与策略扩展（`editor-creation-plugin-system`）**：落地 2.x 预留的四项策略接口（`LayoutStrategy`、`SearchStrategy`、`AgentStrategy`、`WorkflowStepStrategy`），建立本地插件目录 + 清单注册 + 沙箱运行机制，覆盖布局插件（自证 `data-node-*`/`data-edge-*` 交互契约）、Agent CLI 插件与 B10 组件插件市场。
- **C2 LLM-as-Judge T3 对比评分（`quality-traceability-judge`）**：落地 A/B 两方案对比评分（见 §5.1），服务 EvoSim 方案对比与 OmniWatch 数据源排序。
- **C3 记忆中枢深度集成（`memory-hub-and-canvas-ai`）**：在 4.x 双层记忆底座上扩展跨项目低分/成功经验迁移、Graphiti 双时态事实失效/版本回退高级应用及团队 Skill/Wiki/FAQ 记忆资产可移植导出。
- **C4 画布 AI 生图（`memory-hub-and-canvas-ai`）**：移植改写 OpenPencil 能力块——Prompt 流式落图到画布、选中节点上下文注入/图生图迭代、Vision 参考生图、风格指南 tag 模糊匹配约束（对齐 C1）、空图位图槽增强自动回填、位图矢量化进入 B10 组件生态；凭证归 B11 管理，产物作为节点附件经 B8/B9 草稿-提交工作流落盘与回退。

---

## 5. 横切基础设施规格

### 5.1 统一 LLM-as-Judge 模板体系（三 App 共享）

- **输入 Schema**：`{ subject, task, dimensions[], rubric, evidence[], context }`
- **输出 Schema**：`{ scores: { [dimension]: { score: 0..100, reason, evidence_refs[] } }, aggregate, verdict: 'passed' | 'passed_with_warnings' | 'failed' }`
- **维度注册表**：共享 5 维（完整性/准确性/一致性/证据支撑/可执行性·语义覆盖）+ EvoSim 专属（GDD 一致性/接口完整性/OAG 增强有效性）+ OmniWatch 专属 + spec2agent 预留。
- **三类模板**：`T1` 单对象评分（A1 Phase 1.5）、`T2` 多对象排序评分、`T3` A/B 对比评分（5.x C2）；统一基于「规则 → 嵌入 → LLM」三层递进降本与声明式热扩展 JSON `DecisionSchema` 执行。
- **共享默认门限**：`aggregate >= 75` 且无任何单维度 `< 40`（允许各 App 配置覆盖），强制每条结论附带非空 `evidence_refs[]`。

### 5.2 双层记忆中枢（消费者接入模式）

EvoSim 不自建底层记忆存储，以**消费者**接入双层记忆底座：
- **TencentDB Agent Memory**：承载 F5 多 Agent 团队级 Chat Memory、A2 行业 Skill 库装备与企业六角色 ACL 定向共享，以及 F6 历史经验共享。
- **Graphiti 双时态事实图**：承载 C17 本体对象受治理时序记忆、事实失效追踪与 B9 Checkpoint 版本回退对齐。

---

## 6. 非功能性需求与性能调优预算（NFR & SLA）

| 维度 | 指标参数 | 强制预算 / 阈值 | 关联功能 |
|---|---|---|---|
| **检索延迟（100 / 500 / 1000 节点）** | `search.fuzzy_latency` | `<10ms` / `<15ms` / `<25ms` | `F3` |
| **全文检索延迟（100 / 500 / 1000 节点）** | `search.fulltext_latency` | `<20ms` / `<30ms` / `<50ms` | `F3` / `C19` |
| **语义检索延迟（100 / 500 / 1000 节点）** | `search.semantic_latency` | `<200ms` / `<500ms` / `<1000ms`（LRU 缓存 500 条 / TTL 1h） | `F3` / `C19` |
| **图路径查询延迟（100 / 500 / 1000 节点）** | `search.graph_latency` | `<5ms` / `<20ms` / `<50ms` | `F3` / `C13` |
| **索引全量重建预算** | `search.rebuild_budget_500` | 500 节点全量重建 `<30s` | `F3` |
| **大规模渲染引擎切换** | `graph.engine_switch_nodes` | `1000` 节点自动切换 Cytoscape.js（视觉扫描阈值 50 节点提示使用搜索） | `F9` / `F3` |
| **工作流与重试上限** | `workflow.feedback_rounds_max` / `multiagent.cli_retry_max` / `agent.cli_retry_max` | 自动布局反馈 `<= 3` 轮；F5 多 CLI 重试 `2` 次降级；A5 CLI 重试 `1` 次 | `F4` / `F5` / `A5` |
| **质量门与授权档位** | `quality_gate.*` / `approval.tiers` | `aggregate >= 75` 且 `dim >= 40`；`pre-goal` 7 步校验；5 档操作授权 | `A1` / `C16` / `Judge` |
| **导出体积与链接有效期** | `export.package_max_size` / `export.signed_url_ttl` | 单包上限 `2GB`（超限分批）；签名链接 TTL `1h` | `A5` |
| **MCP 网关安全与预算** | `Limits`（复用 `spacedrive`） | 禁 `0.0.0.0`/`::` 监听；非 loopback 强制 TLS 1.2/1.3；单次调用超时 `30s`；每 Grant `4` 并发 / `256 MiB/h` 字节预算；每分钟 20 次认证失败触发 5 分钟锁定 | `A5` / `C16` / `F4` |

---

## 7. 安全、一致性与开源合规强制不变量

1. **AGPL-3.0 全开源与 §13 网络源码义务**：组合发布包统一以 **AGPL-3.0** 开源；所有网络服务形态（Web IDE / 编排 API / MCP 网关）必须提供显著的对应源代码获取入口。
2. **`tagspacespro/` 零污染红线**：严禁复制、导入、依赖或引用 `tagspacespro/`、`@tagspacespro/tagspacespro`、`@tagspacespro/extensions` 及一切 `Pro.*` 运行时符号；严禁使用 TagSpaces / Knovum / Spacedrive 商标标识。
3. **五项不可破坏的架构红线**（对齐 [AGENTS.md](../../AGENTS.md) §4）：草稿-提交隔离（B8/B9）、检索入口层 Fail-Closed 权限过滤（C16）、多 Agent 并发写乐观锁与受保护路径黑名单（F5/B9）、确定性引擎计算与证据引用链（C13/F4/Judge）、跨 App 职责与 14 只读布局边界（F8/A5/F9）。

---

## 8. 全量验收标准矩阵（Acceptance Criteria · TC-02 至 TC-27）

> 说明：用例编号与 `/root/codespace/docs/feature/evosim-feature-analysis.md` 验收章节完全一致（原始文档跳过 `TC-01`、`TC-08`、`TC-16`、`TC-21` 历史保留号，本表完整覆盖全部 23 条现行验收用例）。

| 用例 ID | 关联功能 | 所属 OpenSpec Change | 输入 / 操作场景 | QA 可判定 Pass/Fail 预期输出 |
|---|---|---|---|---|
| **TC-02** | `F2` | `04-orchestration-simulation-and-llm-judge` | 触发单节点或项目变更影响分析 | 输出影响范围报告（2.x 简化图传播 + LLM 报告）；同一场景在 5.x C13 确定性引擎复验结果一致且可落图高亮 |
| **TC-03** | `F3` | `02-multimodal-canvas-layout-and-search` | 输入「战头系统」模糊查询并叠加 `type:/tag:/status:` 过滤 | 容忍拼写错误命中「战斗系统」；过滤语法准确筛选；点击结果画布平移高亮且不干扰缩放拖拽 |
| **TC-04** | `F3` | `02-multimodal-canvas-layout-and-search` | 编辑 `gdd/*.md` 触发 `file-change`；对 500 节点全量重建 | 增量索引更新生效；重复语义查询命中 LRU 缓存；500 节点全量重建耗时 `<30s` |
| **TC-05** | `F4` | `04-orchestration-simulation-and-llm-judge` | 执行含依赖 Step 的 workflow DSL 并在中途强制中断后恢复 | 按拓扑顺序执行；断点续跑成功不重复产生副作用；编排服务 API 远程可调且带审计记录 |
| **TC-06** | `F5` | `03-security-mcp-agent-write-and-checkpoints` | 多终端并行推进同一项目；多 CLI 协同并注入调用失败 | 子树锁 + worktree + 乐观锁生效无写冲突；`merge-queue.json` 清空方可进入代码生成；场景选择推荐不强制；失败重试 2 次降级单 Agent |
| **TC-07** | `F6` | `04-orchestration-simulation-and-llm-judge` | 结束一轮对话并查看主动建议面板 | 自动触发后台 `/btw` gap 分析展示缺口且可追问补全；拓扑阻塞与历史低分风险信号可触发 Top-N 建议 |
| **TC-09** | `F8` | `05-evolution-roles-bridge-plugins-and-memory` | 经 spec2agent 查询接口跨库检索；停用 Embedding 额度复测 | 外部 RAG 命中并附来源引用链；无 Embedding 额度时接口侧 BM25 兜底仍可返回结果（EvoSim 不承载 RAG 引擎） |
| **TC-10** | `F9` | `02-multimodal-canvas-layout-and-search` | 导入项目；自动/手动切换 15 种布局；加载 1,000+ 节点 | 生成 ReactFlow 图谱并正确落盘 `node-index.json`/`edges.json`；15 种布局切换与自动推荐正常（14 只读 + 1 可编辑）；1k+ 节点切换 Cytoscape.js |
| **TC-11** | `A1` | `05-evolution-roles-bridge-plugins-and-memory` | 空白起步 → 选行业模板 → 完整方案 → 代码生成 | 产出 `result/` 代码；质量门（`aggregate >= 75` 且无维 `< 40`）拦截低质量产物；生成代码经 spec2agent 补齐测试 |
| **TC-12** | `A2` | `05-evolution-roles-bridge-plugins-and-memory` | 加载指定行业模板（如制造/物联网） | 对应行业 Agent 角色、Skill 链、预设标签包与校验规则自动生效 |
| **TC-13** | `B3` | `04-orchestration-simulation-and-llm-judge` | 输入不良结果/图片反推根因；执行多轮图谱更新后查看审计 | 高亮可疑根因链路；AI 图谱更新 trace 聚合输出「越用越准/越用越脏」审计结论 |
| **TC-14** | `A4` | `05-evolution-roles-bridge-plugins-and-memory` | 从 EvoSim 前端依次调度 spec2agent 适配任务 | 全部 7 种 EvoSim 任务可调度；单容器单任务排队不互踩；执行结果准确回调前端 |
| **TC-15** | `A5` | `05-evolution-roles-bridge-plugins-and-memory` | 导出 `result/` 包与图谱快照；对已部署容器导出接口资产 | ZIP/tar.gz 含代码/构建/部署配置 + 图谱快照可用；扫描封装产出 SDK/OpenAPI/`SKILL.md`/MCP JSON |
| **TC-17** | `C13–C16` | `03` / `04` | 分别验证确定性传播、缺口闭环、推理链与访客检索隔离 | C13 确定性精确计算；C14 缺口自动建待办→注 Prompt→回写；C15 双视图推理链可查；C16 无权对象在检索层零泄露 |
| **TC-18** | `C17` | `01-foundation-ontology-vdfs-and-tags` | 节点升级本体对象并注入缺必填/越基数非法字段；移动关联源文件 | Schema 实时校验拦截非法编辑；对象↔文本互索引可双向回溯且文件搬家后基于 VDFS 内容哈希不断链 |
| **TC-19** | `C18–C19` | `01` / `02` | 执行外部 RAG 回溯、三合一检索、同义词扩展与对象查询 | C18 文档命中自动高亮关联图谱节点；C19 Domain Mapping 聚合生效、搜「支付」命中「结算」、`type:/rel:` 返回结构化对象、强制来源引用链与 `chunkType` 路由生效 |
| **TC-20** | `B8–B10` | `03` / `05` | 草稿态编辑节点、模拟并发冲突、提交并执行 n 步回退；外接 YAML 组件 | B8 草稿不落盘且检测并发冲突；B9 触发 5 步工作流 + 静默门禁 + Diff 溯源 + 前后端双通道回退与越界拦截；B10 沙箱组件 CRUD 生效 |
| **TC-22** | `B12`, `B11` | `02` / `03` | 触发 `⌘K` 全局命令面板；打开 `/admin` 配置多模型与 BYOK | B12 命令路由（layout/search/goto/export/help）无快捷键冲突；B11 多模型/配额/访问码与加密 BYOK 生效 |
| **TC-23** | `C1` | `05-evolution-roles-bridge-plugins-and-memory` | 注册自定义布局/搜索/Agent/Step 扩展策略与本地插件 | 替换默认策略后管线仍可用；沙箱内插件异常不拖垮核心引擎 |
| **TC-24** | `C2` | `04-orchestration-simulation-and-llm-judge` | 运行 LLM-as-Judge T3 A/B 对比评分 | 输出两方案分维分数、对比结论及非空证据引用链 |
| **TC-25** | `C3` | `05-evolution-roles-bridge-plugins-and-memory` | 触发跨项目经验迁移、双时态历史回溯与团队记忆导出 | 项目 A 低分/成功经验迁移至项目 B 生效；Graphiti 双时态可查失效事实；团队 Skill/Wiki 记忆可移植导出 |
| **TC-26** | `C4` | `05-evolution-roles-bridge-plugins-and-memory` | 画布输入 Prompt（附参考图与风格 tag）、触发空图位回填并提交 | SSE 流式落图、节点上下文注入与 vision 参考生效、风格 tag 约束生效、图槽自动回填、产物作为节点附件经 B9 提交落盘且可回退 |
| **TC-27** | `F10` | `02-multimodal-canvas-layout-and-search` | 拖拽/固定/中键关闭标签页；拖出独立子窗口；重启应用 | 标签交互完整；子窗口独立运行与主窗同步；重启后会话与窗口布局自动恢复 |
