# EvoSim 规格一致性与端到端验收门禁检查清单 (`CHECKLIST-spec-and-acceptance-gates.md`)

先写[分项 E2E 脚本](../../scripts/e2e/README.md)，再运行集成测试。按[实测矩阵](../checklists/workbench-grok-review.md)区分本地回归与完整验收。

> **适用范围**：Wave 0 规格冻结、Wave 1–5 里程碑退出与 GA 发布总验收。
> **上游需求与验收真源**：`/root/codespace/docs/feature/evosim-feature-analysis.md`
> **上游四仓参考地址**：
> - `knovum`（MIT · `main` · `d9e0bf1`）：[https://github.com/madebyzan/knovum](https://github.com/madebyzan/knovum)
> - `spacedrive`（Apache-2.0 · `main` · `c3523cc`）：[https://github.com/spacedriveapp/spacedrive](https://github.com/spacedriveapp/spacedrive)
> - `mind-map`（MIT · `main` · `5ee941d`）：[https://github.com/wanglin2/mind-map](https://github.com/wanglin2/mind-map)
> - `tagspaces`（AGPL-3.0 Core / `@tagspaces/*` MIT · `develop` · `c5c3aac`，严格排除 `tagspacespro/`）：[https://github.com/tagspaces/tagspaces](https://github.com/tagspaces/tagspaces)
> **仓库关联真源**：OpenSpec 能力注册表 [../../openspec/specs/README.md](../../openspec/specs/README.md) · Rust 核心复用 [../reuse/rust-core-reuse-matrix.md](../reuse/rust-core-reuse-matrix.md) · Web 复用 [../reuse/web-canvas-tag-reuse-matrix.md](../reuse/web-canvas-tag-reuse-matrix.md)。

---

## 1. OpenSpec 规格与文档一致性门禁（Wave 0 & 每次变更）

- [x] **OpenSpec CLI 严格校验零错误**：
  ```bash
  # 在仓库根目录安装锁定依赖后执行
  node_modules/.bin/openspec list --json
  bash scripts/run-openspec.sh
  ```
- [x] **5 大 Change ID 与 15 个 Capability 100% 映射闭环**：
  - [x] `01-foundation-ontology-vdfs-and-tags` → `ontology-vdfs-data-layer`
  - [x] `02-multimodal-canvas-layout-and-search` → `graph-engine-multi-layout`, `semantic-hybrid-search`, `multi-window-workspace-ui`
  - [x] `03-security-mcp-agent-write-and-checkpoints` → `security-rbac-mcp-guardrails`, `multi-agent-parallel-collab`, `draft-commit-checkpoint`
  - [x] `04-orchestration-simulation-and-llm-judge` → `workflow-dag-orchestration`, `gap-detection-action-loop`, `sandbox-simulation-engine`, `quality-traceability-judge`
  - [x] `05-evolution-roles-bridge-plugins-and-memory` → `evolution-mode-role-library`, `cross-app-bridge-export`, `editor-creation-plugin-system`, `memory-hub-and-canvas-ai`
- [ ] **四件套结构完整**：每个 Change 均包含 `proposal.md`（含 `In Scope`/`Out of Scope`/功能编号/许可声明）、`specs/<capability>/spec.md`（含 `## ADDED Requirements`、`### Requirement:`、`SHALL`/`MUST`、`#### Scenario:` `WHEN`/`THEN` 及 `tagspacespro/` 零污染场景）、`design.md`（含纯 ASCII 架构图与核验源码锚点）、`tasks.md`（含验证命令与 `TC-*`）。
- [ ] **跨文档追踪一致性**：`TODO.md`、`docs/roadmap/WAVES.md`、`docs/adr/ADR-0001..0008`、`docs/prd/PRD-evosim-master.md`、`docs/prd/PRD-4repo-reuse-blueprint.md` 与 `openspec/specs/README.md` 中的 Change ID、Capability ID、ADR ID 与 Feature ID 完全一致，且符合终态本体原则（Zero Delta Bleed）。

---

## 2. 全量功能验收测试用例门禁（`TC-02` 至 `TC-27`）

> **编号核验说明**：`/root/codespace/docs/feature/evosim-feature-analysis.md` 验收用例表共定义 **23 项**可测试用例，编号范围为 `TC-02` 至 `TC-27`（上游基线编号刻意跳过 `TC-01`、`TC-08`、`TC-16`、`TC-21` 四个历史空位；下表 100% 全覆盖全部 23 项上游用例，禁止漏测）。

勾选范围为本机单用户场景。TC-03 的性能指标覆盖本机 HTTP，TC-05 通过回环 HTTP 调用，TC-06 使用本地子进程注入 CLI 失败，TC-09 使用本地 429 响应，TC-14 使用单机适配器与独占目录。未勾选的项目也有分项测试，具体限制见[实测矩阵](workbench-grok-review.md)。

| 勾选 | TC ID | 关联 Feature | 关联 OpenSpec Change | 关联 Capability | 验收操作与必达判据（Pass/Fail） |
|---|---|---|---|---|---|
| [ ] | **TC-02** | `F2` | `04-orchestration-simulation-and-llm-judge` | `sandbox-simulation-engine` | 触发变更影响分析 → 输出影响范围报告（2.x 简化图传播 + LLM 报告生成；孤立节点明确“无可传播影响路径”）；同一场景可经 5.x `C13` `ImpactPropagationEngine` 复验一致 |
| [x] | **TC-03** | `F3` | `02-multimodal-canvas-layout-and-search` | `semantic-hybrid-search` | 输入「战头系统」模糊查询并叠加 `type:/tag:/status:` 过滤 → 容忍拼写错误命中「战斗系统」（100 节点 `<10ms`）；过滤准确；点击结果画布平移高亮且不干扰正常拖拽缩放 |
| [ ] | **TC-04** | `F3` | `02-multimodal-canvas-layout-and-search` | `semantic-hybrid-search` | 编辑 `gdd/*.md` / `implementation/*.md` 触发 `file-change` → 增量更新生效；重复语义查询命中 LRU 缓存（500 条 / TTL 1h）；500 节点全量重建 `<30s` |
| [x] | **TC-05** | `F4` | `04-orchestration-simulation-and-llm-judge` | `workflow-dag-orchestration` | 执行含依赖 step 的 workflow DSL 并在中途中断后恢复 → 按依赖拓扑执行 + 编译期校验通过 + 断点续跑成功；远程调用 `/workflow/{id}/*` 与 `/reasoning/*` 编排服务 API 正常 |
| [x] | **TC-06** | `F5` | `03-security-mcp-agent-write-and-checkpoints` | `multi-agent-parallel-collab` | 多终端并行推进同一项目并注入多 CLI 失败 → 子树锁（`lock/*.lock`）+ worktree 隔离无写冲突；`merge-queue.json` 清空方可进代码生成；多 CLI 能力标签与不强制场景选择生效；失败重试 2 次后降级单 Agent |
| [ ] | **TC-07** | `F6` | `04-orchestration-simulation-and-llm-judge` | `gap-detection-action-loop` | 结束一轮对话 → PTY 闲置触发 `/btw` + `StreamParser` 自动 gap 分析并在 `BtwPanel` 展示缺口、可反哺追问补全；拓扑/历史风险建议触发且只读不自动改节点 |
| [x] | **TC-09** | `F8` | `05-evolution-roles-bridge-plugins-and-memory` | `cross-app-bridge-export` | 经 spec2agent 查询接口发起跨库检索并停用 Embedding 额度复测 → 跨库命中附引用链；无额度时 spec2agent 接口侧 BM25 兜底可用；接口不可用时明确报错（EvoSim 不自建外部 RAG 引擎） |
| [ ] | **TC-10** | `F9` | `02-multimodal-canvas-layout-and-search` | `graph-engine-multi-layout` | 导入项目 + 切换 15 种布局 + 加载 `1000+` 节点 → 生成 ReactFlow 图谱且 `node-index.json`/`edges.json` 落盘正确；15 种布局自动推荐与手动切换正常（仅 Free Workflow Canvas 可编辑）；`1k+` 节点切换 Cytoscape.js |
| [ ] | **TC-11** | `A1` | `05-evolution-roles-bridge-plugins-and-memory` | `evolution-mode-role-library` | 空白起步 → 行业模板 → 完整方案 → `result/` 代码 → Phase 1.5 质量门（`aggregate >= 75` 且无维度 `< 40`）拦截低质量；Phase 2 `pre-goal.sh` 7 步校验生效；生成代码测试经 spec2agent 补齐 |
| [ ] | **TC-12** | `A2` | `05-evolution-roles-bridge-plugins-and-memory` | `evolution-mode-role-library` | 加载游戏/制造/物联网/电商/合规行业模板 → 预设 Agent 角色 + Skill 链 + 校验规则与只读官方行业标签包生效 |
| [ ] | **TC-13** | `B3` | `04-orchestration-simulation-and-llm-judge` | `quality-traceability-judge` | 输入不良结果/图片反推根因 + 执行多轮图谱更新查看审计 → 定位问题节点并高亮可疑链路（支持 Fishbone 因果视图）；输出基于 trace 的「越用越准/越用越脏」审计结论 |
| [x] | **TC-14** | `A4` | `05-evolution-roles-bridge-plugins-and-memory` | `cross-app-bridge-export` | 前端调度 spec2agent 适配任务（`parse`/`read-code`/`preview`/`gen-eval --with-mock`/`export-rag`/`package`/`export-project`）→ 全部 7 种 EvoSim 任务可调度、单容器单任务排队、结果回调前端 |
| [ ] | **TC-15** | `A5` | `05-evolution-roles-bridge-plugins-and-memory` | `cross-app-bridge-export` | 导出产物一（`result/` 包 + 图谱快照）与产物二（部署后接口资产）→ ZIP/tar.gz 含代码/构建脚本/部署配置（1h 签 URL，2GB 分批）+ 自包含 HTML/PNG/SVG/PDF/XMind/JSON Canvas；部署后项目经 A4 调 spec2agent 产出 SDK/OpenAPI/SKILL.md/MCP JSON |
| [ ] | **TC-17** | `C13-C16` | `03-..` & `04-..` | `sandbox-simulation-engine`, `gap-detection-action-loop`, `quality-traceability-judge`, `security-rbac-mcp-guardrails` | 联合验证：`C13` 确定性引擎精确计算影响传播与因子；`C14` 缺口→自动建 `Action` 待办→注入 prompt→状态回写；`C15` Trajectory 与因果决策链双视图可查推理依据与访问对象；`C16` 无权对象在检索层即剔除 |
| [ ] | **TC-18** | `C17` | `01-foundation-ontology-vdfs-and-tags` | `ontology-vdfs-data-layer` | 节点升级本体对象并注入非法字段/基数 → 实时 Schema 校验拦截非法状态；`ContentIdentity` 双层哈希保证文件移位/改名后对象 ↔ 文本/代码 KAG 双向互索引可回溯不断链 |
| [ ] | **TC-19** | `C18-C19` | `01-..` & `02-..` | `ontology-vdfs-data-layer`, `semantic-hybrid-search` | 外部 RAG 检索回溯图谱高亮（无关联明确提示不做空高亮）；三合一检索 + Domain Mapping 概念域聚合 + KAG 概念对齐（搜「支付」命中「结算」）+ `type:/rel:` 对象查询 & NL2Ontology + 强制来源引用链 + `chunkType` 路由 |
| [ ] | **TC-20** | `B8-B10` | `03-..` & `05-..` | `draft-commit-checkpoint`, `editor-creation-plugin-system` | `B8` 草稿不落盘 + 多端冲突检测；`B9` 提交触发 5 步 AI 工作流 + Canonical Diff 记录 + 侧边栏步骤溯源 + 前端/后端 cache 指针 n 步回退 + 越界拦截；`B10` 各栏 YAML/JSON 组件外接 + 内部 API CRUD + 沙箱隔离运行 |
| [ ] | **TC-22** | `B12, B11` | `02-..` & `03-..` | `multi-window-workspace-ui`, `security-rbac-mcp-guardrails` | `B12` `⌘K` 统一命令面板（布局/检索/跳转/导出/帮助，焦点白名单防快捷键冲突）；`B11` `/admin` 多模型/配额/访问码管理（受 RBAC 控制）+ BYOK 凭据 AES-256-GCM 加密存储 |
| [ ] | **TC-23** | `C1` | `05-evolution-roles-bridge-plugins-and-memory` | `editor-creation-plugin-system` | 为 2.x 预留的 4 项策略接口提供至少 1 个扩展实现并加载外部插件 → 替换默认策略后管线全通；布局/Agent/组件插件在沙箱运行不影响核心引擎 |
| [ ] | **TC-24** | `C2` | `04-orchestration-simulation-and-llm-judge` | `quality-traceability-judge` | 运行 LLM-as-Judge T3 A/B 对比评分 → 输出合法概率分布、排序对比结论与非空 `evidence_refs[]` |
| [ ] | **TC-25** | `C3` | `05-evolution-roles-bridge-plugins-and-memory` | `memory-hub-and-canvas-ai` | 执行跨项目经验迁移、Graphiti 双时态事实失效/版本回溯与团队记忆资产导出 → 三项能力全部生效并可审计 |
| [ ] | **TC-26** | `C4` | `05-evolution-roles-bridge-plugins-and-memory` | `memory-hub-and-canvas-ai` | 画布 prompt 流式生图（含节点上下文、vision 参考图与风格指南 tag 约束）+ 空图位图槽增强回填 → 产物作为节点附件经 B8/B9 草稿-提交工作流落盘且可回退 |
| [ ] | **TC-27** | `F10` | `02-multimodal-canvas-layout-and-search` | `multi-window-workspace-ui` | 拖拽排序/固定/中键关闭浏览器式标签页 + 拖出独立子窗口 + 重启应用 → 标签交互、多窗口独立运行与会话自动恢复全部生效 |

---

## 3. 统一 LLM-as-Judge（T1–T3）专项门禁（`ADR-0007`）

- [ ] **Schema 校验与热覆盖**：全部内置 `DecisionSchema` 通过 `DecisionSchema::validate()`；用户目录 `<data_dir>/decisions/*.json` 覆盖同 `id` 生效，故意注入 1 个非法 JSON 文件时仅记 `warn!` 跳过、不阻断其他 Schema 加载。
- [ ] **输出合法性硬断言（`check_answers`）**：
  - 模拟模型返回 `NaN`、`<0`、`>1` 概率或缺失/多余选项键时，`check_answers` 必须硬拒绝入库。
  - 模拟模型输出缺失 `evidence_refs[]` 时，强制判定不合格并拒绝作为有效推演结论返回。
- [ ] **三档模板与共享门限**：
  - **T1 单对象评分**：对低质量文档（`aggregate < 75` 或任一维度 `< 40`）返回 `verdict = failed` 并阻断 A1 Phase 1.5 质量门；边界值（`aggregate = 75` 且全维度 `>= 40`）通过。
  - **T2 多对象排序**：多候选输入输出确定性排序与各候选概率分布。
  - **T3 对比评分（C2）**：A/B 对比输出胜者、分维评分、对比结论与证据引用链。
- [ ] **三层递进降本与断点续跑**：规则层与嵌入层先行过滤，仅低分项升级调用 LLM；`DecisionJob`（`RESUMABLE = true`）中断后从游标续跑，失败项不覆盖已有有效评审结果；本地隐私模型后端拒绝非 loopback 端点并禁用代理与重定向。

---

## 4. 静默期快照与 FTS5 对齐专项测试（`ADR-0006`）

- [ ] **13 项运行态 Blocker 逐项拦截测试**（`evosim-storage-sqlite`）：分别构造以下 13 类活跃记录调用 `assert_quiescent()`，确认全部返回对应 blocker 错误，同时构造「未发送草稿」确认**不阻断**快照：
  1. `non-terminal Run`
  2. `non-terminal Run step`
  3. `active Run attempt lease`
  4. `active Agent model call`
  5. `unsettled tool operation`
  6. `pending tool approval or elicitation`
  7. `active External Agent`
  8. `recoverable External Agent publication`
  9. `staged External Agent output`（对应 `merge-queue.json` 非空）
  10. `unpublished speech/media asset owner work`
  11. `staged speech/media render`
  12. `queued or active knowledge preparation`
  13. `active knowledge derivation`
- [ ] **维护准入锁与符号链接防御**：`reserve_maintenance()` 并发互斥生效；指向符号链接 SQLite 文件时 `options(path)` 立即拒绝打开。
- [ ] **`VACUUM INTO` 后 FTS5 重建与零容忍对齐**：
  - 构造经多次删除/插入产生 `rowid` 空洞的源库（含中文 GDD 文档），执行 `VACUUM INTO` 快照；
  - 验证未重建前 `rowid` 可能偏移，执行 `reindex_search()` 后 `assert_search_aligned()` 通过（`LEFT JOIN` 零缺失、零 `chunk_id`/`structure_node_id` 错配），且中文子串（`trigram`）与标题（`unicode61`）检索结果与源库 100% 一致。
- [ ] **迁移基线前缀保护**：`fingerprint()` / `restorable()` 正确允许旧版备份前向 `upgrade()`，同时拒绝未来版本降级备份与被篡改的 `_sqlx_migrations` 校验和，失败不污染生产库。

---

## 5. 乐观锁、并发冲突与双通道 Undo 专项测试（`ADR-0005`）

- [ ] **乐观锁前置校验（`evosim-fs-guard`）**：
  - 对既有文件发起写/移/删但 `Precondition` 全空 → 返回 `WriteError::PreconditionRequired`。
  - 提供过期 `content_hash` 或 `revision` → 返回 `WriteError::Stale { path, current }` 且绝不覆写原文件。
  - 目录变更（增/删/改子项）触发目录 `listing_hash` 变化并被 `state::check` 准确捕获。
- [ ] **无损冲突命名与原子替换**：
  - 并发无 `expect` 创建同名文件：`exclusive = true` 返回 `WriteError::Exists`；否则经 `conflict_name` 生成 `name (agent conflict 1).ext`、`name (agent conflict 2).ext`，保留复合/常规扩展名且对 `.env`/目录后置标记。
  - 替换既有文件走 `StagedReceive` → `trash::trash` → 原子 `rename`；模拟 `rename` 失败确认自动 `trash::restore` 零数据丢失。
- [ ] **Undo 预检与双通道回退（B8/B9）**：
  - `FileUndoAction::validate` 在目标文件事后被修改时返回 `undo.changed`、原路径被占时返回 `undo.occupied`、作业运行中返回 `undo.running`。
  - 前端 `Command.js` Draft Store 执行单步与 n 步 `back(step)` / `forward(step)` 与越界拦截均正确；未提交前不落盘、不触发 5 步 AI 工作流。
  - 后端 cache 指针 n 步回退与越界拒绝测试通过；回退后若违反 C17 Schema 校验必须阻断并提示差异。

---

## 6. Fail-Closed MCP / RBAC 与路径防逃逸安全测试（`ADR-0004`）

- [ ] **零缓存验权与纪元围栏**：撤销 Grant 后下一次请求毫秒级立即拒绝（零缓存窗口）；递增 `authority_epoch` 后旧令牌返回 `GrantError::Superseded`、旧纪元写请求返回 `GrantError::StaleEpoch`；跨主体调用 `require_run_control` 暂停/取消他人 Run 被拒绝。
- [ ] **Fail-Closed 审计阻断测试**：向审计表注入写入失败（如只读/满盘/锁故障），确认已认证请求**强制返回 `GrantError::Internal` 拒绝放行**；模拟高频无效 Token 攻击，确认仅写入 `grant_audit_tally` 分钟级聚合表不撑爆主表，且超过 1,000,000 行 / 30 天触发自动裁剪。
- [ ] **检索层 C16 权限下推零泄露测试**：以「访客」角色分别通过 F3 全文/模糊/语义检索、C19 对象检索、F8 跨库检索与 MCP `search_nodes` 查询仅「管理员/设计师」可见的本体对象与文本块 → 验证权限条件已下推至 SQL `WHERE` 与 LanceDB `IndexScope`（`not_under` / `accessLevel`），候选集阶段即 0 命中、LLM Prompt 日志中零机密字节出现。
- [ ] **受保护路径黑名单与绕过渗透测试**：
  - 尝试经 Agent 写/移/删 `.git`、`AGENTS.md`、`CLAUDE.md`、`SKILL.md`、`GEMINI.md`、`AGENT.md`、`.cursor/rules/**`、`.github/workflows/**`、`.env*` 全部拒绝。
  - 尝试绕过变体（大小写变体、`AGENTS.md:ads` NTFS ADS、`.g\u{200c}it` 零宽 Unicode、`git~1`/`agents~1.md` 8.3 短名、`..` 路径穿越、指向工作区外或受保护文件的符号链接、重命名包含受保护子文件的父目录、`still_inside()` TOCTOU 竞争）全部拦截。
  - 嵌套 Space 保护规则测试：外层 Space 保护模式在内层 Space 依然生效，内层无法削弱外层规则。
- [ ] **MCP 传输层纵深防御与限流测试**：
  - 尝试绑定 `0.0.0.0` / `::` 或非 loopback 无 TLS 启动 → 进程拒绝启动。
  - 非 loopback 或携带反向代理头的请求尝试申请 `GrantCap::ReadWrite` → 拒绝写能力。
  - `OriginPolicy::DenyAll` 与非法 `Host` 头被网关拦截；策略变更后旧 `McpServicePool` 会话经 `CancellationToken::cancel()` 立即失效。
  - 压测验证 `Limits`：超 4 并发/Grant、超 `Bucket`（10 req/s 突发 30）、超 `ByteWindow`（256 MiB/h）、连续 20 次认证失败触发 5 分钟 IP 锁定、并发双 `grep` 互斥独占均准确生效。
