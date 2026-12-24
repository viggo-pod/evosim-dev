# Tasks: 04-orchestration-simulation-and-llm-judge

## 1. Contracts & Schemas

- [ ] 1.1 定义 Workflow DSL Schema（step 契约、`layoutState`、`semanticChecks`）、`WorkflowStepStrategy` 预留接口、企业级编排 API 与订阅层 `POST /reasoning/run` / `GET /reasoning/{id}/report` 协议契约。
- [ ] 1.2 定义 `Action` 本体对象 Schema（`assignedTo`/`priority`/`dueDate`/`blockedReason`）、`ImpactPropagationResult`、`TrajectoryEvent`、`CausalDecisionEdge` 与 `UnifiedJudgeSchema`（T1/T2/T3）。

## 2. Rust Core: Actions, Orchestration, Simulation & LLM-as-Judge

- [ ] 2.1 创建 `crates/evosim-actions/`：适配 `knovum` `spaces/actions/`、`action_execution/invocation/`、`run_tools.rs` 与 `contract_codegen/action_schemas.rs:1-48`，实现 Action 目录、`LazyLock` 编译 JSON Schema 校验、两阶段幂等执行（`idempotency_key` + `request_digest`）、`Immediate`/`Durable` Run/Step 状态机及跨 Action `$defs` 冲突检测导出。
- [ ] 2.2 移植适配 n8n DAG 执行图与拓扑校验（结合 `evosim-actions` Durable Run/Step），实现 5 类内置 step（`llm`/`retrieve`/`tool`/`condition`/`code`）、断点续跑、Phase 0→3.5 管线 workflow 化及双层远程 HTTP API（含 `domain` 数据域隔离与故障不扣额度语义）。
- [ ] 2.3 扩展 `knovum` `projection/relations.rs:64-181` 实现确定性 `ImpactPropagationEngine`（F2/C13：方向感知 BFS、拓扑排序、环保护、边权重传播、孤立节点处理与规模上限保护），并剥离 LLM 仅作报告解释。
- [ ] 2.4 适配 `knovum` `spaces-knowledge/src/health.rs:1-167` 实现 5 类图谱健康巡检，结合 `/btw` 后台流式解析与历史质量库落地 F6 只读主动建议及 C14 Gap→Action→回写闭环。
- [ ] 2.5 创建 `crates/evosim-judge/`：适配 `spacedrive` `ops/decisions/{schema.rs,decide.rs,backend.rs,job.rs}`（文件头注明 Apache-2.0 §4(b) 修改说明），落地热加载注册表、损坏文件跳过隔离、`Choice`/`Score`/`Noul`、`check_answers` 概率校验、T1/T2/T3（C2）模板、三层递进降本、强制 `evidence_refs[]`、共享门限（`aggregate >= 75`, 单维 `>= 40`）与 `DecisionJob` 断点续跑。
- [ ] 2.6 实现 B3 反向根因追溯与图谱更新质量审计（融合 `knovum` `health.rs` + `spacedrive` `grant_audit` + Canonical Diff），输出「越用越准/越用越脏」量化审计结论。

## 3. Web UI: Workflow Canvas, Replay & Dual-View Traceability

- [ ] 3.1 将 `Free Workflow Canvas` 节点编排与 F4 Workflow DSL 双向序列化、编译期错误标红及运行态高亮打通。
- [ ] 3.2 移植 `tagspaces` Core `zodObjects.ts:19-104` 对接 B3 图片不良特征抽取，接入 `mind-map` `Fishbone.js` 根因因果视图与 `Demonstrate.js` 步骤回放状态机。
- [ ] 3.3 实现 C15 质量追溯双视图面板（虚拟滚动 Trajectory 轨迹视图 + 决策因果链视图切换 + 图谱侧路径脉冲回放）与 F6/C14 浮窗及待办 Action 面板。

## 4. Compliance & Verification Gates

- [ ] 4.1 运行零 `tagspacespro/` 污染静态门禁：
  ```bash
  ! grep -rnE "tagspacespro|@tagspacespro|AiGenerationDialog" packages/ crates/ package.json Cargo.toml
  ```
- [ ] 4.2 执行 **TC-02 / TC-05 / TC-07** 测试：验证确定性影响传播与孤立节点处理、Workflow DSL 编译期校验/中断续跑/远程 API 幂等与引用链、`/btw` 非阻塞缺口发现与只读建议。
- [ ] 4.3 执行 **TC-13 / TC-17（C13-C15） / TC-24（C2）** 测试：验证图片反推根因与图谱更新审计结论、C14 Gap→Action 回写、C15 双视图切换与活引用校验、T1/T2/T3 概率合法性与门限拦截及损坏用户 Schema 跳过隔离。

## 5. 评审回填（未闭合，本 Change 不可归档）

- [ ] 5.1 T2 在调用方提供向量时按余弦重排。没有向量时保持规则层。没有语言模型，不得写成 LLM-as-Judge 已完成。
- [x] 5.2 `/impact` 返回节拍，孤立起点为空。面板可以逐拍点亮。
- [x] 5.3 `close-gap` 回写本体，并带上 `assignedTo`、`priority`、`dueDate`。
- [ ] 5.4 `POST /reasoning/run` 与 `POST /workflow/{id}/run` 已有。没有 n8n，F4 仍未完成。

