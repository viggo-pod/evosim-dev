# Proposal: 04-orchestration-simulation-and-llm-judge

## Why

EvoSim 的中台核心价值在于将硬编码管线升级为可编排的 `DAG → DSL → LLM` 工作流引擎（F4），并通过确定性影响传播（F2/C13）、对话+拓扑双路 Gap 检测与动作闭环（F6/C14）、双向质量追溯与双视图推演链（B3/C15）以及三 App 共享的声明式 LLM-as-Judge 评分体系（T1/T2/T3 & C2），实现「可推演、可追溯、可量化验证」的闭环中台。

## What Changes

### In Scope
- **关联 EvoSim 功能编号与版本层**：
  - `F4`（2.x workflow 编排引擎：DAG 拖拽编排 → Workflow DSL 契约与编译期拓扑校验 → 5 类内置 step 执行与断点续跑、Phase 0→3.5 管线 workflow 化、`WorkflowStepStrategy` 预留、对外编排服务 API 与订阅层 `POST /reasoning/run` 推演模板接口）
  - `F6`（2.x Gap Detection 对话驱动 `/btw` 缺口发现 + 拓扑/历史主动建议）与 `C14`（5.x 动作闭环：自动创建 `Action` 本体对象 → 注入生成 Prompt → 结果回写状态）
  - `F2`（2.x 沙盘推演模式）与 `C13`（5.x 确定性逻辑工具 `ImpactPropagationEngine`：拓扑排序 + 权重传播精确计算，LLM 仅做解释与报告）
  - `B3`（4.x 企业级质量追溯：从不良结果/图片反推根因高亮 + 图谱更新质量审计“越用越准/越用越脏”）、`C15`（5.x 推演链双视图可见性：Trajectory 轨迹视图 + 决策因果链视图 + 图谱侧路径脉冲回放）与 `C2`（5.x 统一 LLM-as-Judge T1/T2/T3 对比评分落地）
- 建立零 Tauri 耦合的 `evosim-actions`（Action 目录、Draft 2020-12 Schema 校验、两阶段幂等执行器与 Durable Run/Step 状态机）与 `evosim-judge`（声明式 JSON `DecisionSchema`、`Choice`/`Score`/`Noul`、`DecisionBackend`、`check_answers` 与 `DecisionJob` 断点续跑）。

### Out of Scope
- 0→1 演化模式行业模板、spec2agent 调度与代码/接口资产导出（归属 `05-evolution-roles-bridge-plugins-and-memory`）。
- 编辑器创造模式组件与插件市场（归属 `05-evolution-roles-bridge-plugins-and-memory`）。
- 底层 Space Grant 鉴权与静默快照机制（已在 `03-security-mcp-agent-write-and-checkpoints` 定义，本变更直接消费）。
- 任何 `tagspacespro/` 或 `@tagspacespro/*` 商业模块（永久禁止）。

## Capabilities

### New Capabilities
- `workflow-dag-orchestration`: 定义 DAG→DSL→LLM 闭环、Step 契约与编译期拓扑校验、断点续跑与 Phase 管线化、`WorkflowStepStrategy` 预留，以及企业级自定义编排 API 与订阅层 `POST /reasoning/run` 推演模板契约。
- `gap-detection-action-loop`: 定义对话驱动 Gap Detection、图谱健康巡检与拓扑/历史主动建议（F6），以及 5.x C14 强类型 Action 注册、幂等执行与状态回写闭环。
- `sandbox-simulation-engine`: 定义正向变更沙盘推演（F2）与确定性 `ImpactPropagationEngine`（C13）、单节点入口边界处理、逐跳强度落图与推演叙事回放。
- `quality-traceability-judge`: 定义反向质量追溯（含多模态图片缺陷 Zod 抽取与鱼骨根因视图）与图谱更新审计（B3）、Trajectory + 决策因果链双视图（C15）以及三 App 共享 LLM-as-Judge T1/T2/T3 声明式评分引擎（C2）。

### Modified Capabilities
- 无。

## 4-Repo Reuse & License Compliance

> **上游需求基线**：`/root/codespace/docs/feature/evosim-feature-analysis.md`（`F4`、`F6`、`C14`、`F2`、`C13`、`B3`、`C15`、`C2`、`LLM-as-Judge T1-T3`、`TC-02`/`05`/`07`/`13`/`17`/`24`）

| 上游仓库 | GitHub 上游地址 | 许可证 | 复用策略 | 核验源码锚点 | 合规义务 |
|---|---|---|---|---|---|
| `knovum` (`main` · `d9e0bf1`) | [https://github.com/madebyzan/knovum](https://github.com/madebyzan/knovum) | **MIT** | `Adapt` | `src-tauri/src/spaces/actions/{mod.rs,catalog/definition.rs,discovery/policy.rs}`、`src-tauri/src/spaces/action_execution/invocation/{contracts.rs,execute/mod.rs,execute/durable.rs}`、`src-tauri/src/spaces/agent_mcp_server/run_tools.rs`、`src-tauri/src/contract_codegen/action_schemas.rs:1-48`、`src-tauri/crates/spaces-knowledge/src/{health.rs:1-167,projection/relations.rs:64-181,grounding/citations/mod.rs:1-74}` | 保留原 MIT `LICENSE` 与版权声明 |
| `spacedrive` (`main` · `c3523cc`) | [https://github.com/spacedriveapp/spacedrive](https://github.com/spacedriveapp/spacedrive) | **Apache-2.0** | `Adapt` | `core/src/ops/decisions/{schema.rs:1-319,decide.rs:1-150,backend.rs:1-361,job.rs:1-120,builtin.json}`、`core/src/ops/grants/audit.rs:1-160` | 保留 `LICENSE`、`NOTICE` 及 §4(b) 修改说明；替换 `specta` 为 `ts-rs 12` |
| `mind-map` (`main` · `5ee941d`) | [https://github.com/wanglin2/mind-map](https://github.com/wanglin2/mind-map) | **MIT** | `Adapt` + `Design Reference` | `simple-mind-map/src/layouts/Fishbone.js:9-567`、`simple-mind-map/src/plugins/{Demonstrate.js:21-444,AssociativeLine.js:30-765,OuterFrame.js:50-413}` | 保留原 MIT `LICENSE` 与版权声明 |
| `tagspaces` Core (`develop` · `c5c3aac`) | [https://github.com/tagspaces/tagspaces](https://github.com/tagspaces/tagspaces) | **AGPL-3.0 Core** | `Direct Port` | `src/renderer/services/zodObjects.ts:19-104`（`getZodDescription`, `ObjectSchema`, `getZodTags` 用于 B3 图片不良特征结构化抽取） | **零 `tagspacespro/` 污染**：严禁引入 `tagspacespro/`、`@tagspacespro/*` 或任何 Pro AI 弹窗；遵守 AGPL-3.0 §13 |

> 注：F4 DAG 执行图主蓝本同时对齐本地 `n8n` 源码移植（`packages/@n8n/engine/src/graph/` 与 `packages/core/src/execution-engine/`）。

## Acceptance Criteria & Test Coverage

- **TC-02（F2）与 TC-17（C13/C14/C15）**：变更影响分析由 `ImpactPropagationEngine` 确定性计算并输出报告（孤立节点不输出空报告）；缺口自动创建 `Action` 对象 → 注入 Prompt → 回写状态；Trajectory 与决策因果链双视图可查推理依据与访问对象。
- **TC-05（F4）**：含依赖 step 的 workflow DSL 经编译期拓扑校验后按序/并行执行，中途中断可断点续跑；编排服务 API 与 `POST /reasoning/run` 可远程调用且结论强制附带公开引用链。
- **TC-07（F6）**：对话结束自动触发 `/btw` gap 分析并展示缺口可追问补全；事件驱动的拓扑/历史主动建议可触发且只读不自动改节点。
- **TC-13（B3）**：从不良结果/图片反推根因节点并高亮可疑链路；图谱更新 trace 审计输出「越用越准/越用越脏」结论。
- **TC-24（C2 / Judge）**：T1/T2/T3 评分引擎输出合法概率/0–100 分数、三档 verdict（共享门限 `aggregate >= 75` 且无维度 `< 40`）与强制 `evidence_refs[]`。

## Impact

- 新增 Rust crates：`crates/evosim-actions/`、`crates/evosim-judge/`，并在 `evosim-search` / 图谱关系引擎上扩展 `ImpactPropagationEngine`。
- 新增前端推演回放面板、Gap/Action 浮窗、Trajectory + 决策因果双视图追溯面板与 Free Workflow Canvas DAG 编排绑定。
