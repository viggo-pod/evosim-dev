# Design: 04-orchestration-simulation-and-llm-judge

## Context

Change 04 将 EvoSim 的编排、推演、缺口闭环与质量裁判收束为统一架构：以 n8n DAG 引擎移植 + `knovum` 幂等持久化 Run/Step 状态机承载 F4，以 `knovum` Action Catalog + 健康巡检承载 F6/C14，以 `knovum` 关系图扩展的 `ImpactPropagationEngine` 承载 F2/C13，以 `spacedrive` `DecisionSchema`/`Decider`/`DecisionJob` 泛化承载统一 LLM-as-Judge（T1/T2/T3）与 B3/C15 质量追溯。

## Goals / Non-Goals

**Goals:**
- 建立 `evosim-actions`（移植适配 `knovum` `actions/` + `action_execution/invocation/` + `contract_codegen/action_schemas.rs`）与 `evosim-judge`（移植适配 `spacedrive` `ops/decisions/`）。
- 明确 F4 DAG→DSL→LLM 编译期校验、幂等执行、断点续跑与对外双层 API（企业自定义编排 vs 订阅 `POST /reasoning/run`）边界。
- 确保 C13 确定性传播完全脱离 LLM 数值幻觉，B3/C15 双视图推演链与 `validate_live_refs` 引用校验打通。
- 复用 `tagspaces` Core `zodObjects.ts`（图片缺陷结构化抽取）与 `mind-map` `Fishbone.js`（因果鱼骨视图）/`Demonstrate.js`（步骤回放状态机）。

**Non-Goals:**
- 不实现 0→1 行业代码生成与 spec2agent CLI 调度（由 Change 05 实现）。
- 不重做鉴权与审计落盘底座（直接调用 Change 03 的 `evosim-auth` 与 `grant_audit`）。

## Architecture

```text
+---------------------------------------------------------------------------------+
|                      External Callers / EvoSim Web UI                           |
|  OmniWatch (POST /reasoning/run) | Enterprise API (POST /workflow/{id}/run)     |
|  Free Workflow Canvas (F4)       | Traceability Dual-View (Trajectory / Causal) |
+-------------------+---------------------------------------------+---------------+
                    |                                             |
                    v                                             v
+-----------------------------------------+   +-----------------------------------+
|  F4 DAG -> DSL -> LLM Orchestrator      |   |  B3 / C15 Quality & Traceability  |
|  - n8n Graph Compiler (SCC / bounds<=3) |   |  - Reverse Root-Cause BFS +       |
|  - evosim-actions [Adapt: knovum]       |   |    Fishbone View (mind-map)       |
|    * SpaceActionDefinition + Validator  |   |  - Vision Zod (tagspaces Core)    |
|    * Idempotent Preflight + Receipts    |   |  - Graph Update Audit (knovum     |
|    * Immediate / Durable Run & Steps    |   |    health.rs + spacedrive audit)  |
|  - Builtin Steps: llm/retrieve/tool/    |   |  - Trajectory + Causal Dual View  |
|    condition/code + WorkflowStepStrategy|   +-----------------+-----------------+
+---------+------------------------+------+                     |
          |                        |                            |
          v                        v                            v
+--------------------------+  +-------------------------+  +----------------------+
| F2 / C13 Deterministic   |  | F6 / C14 Gap & Action   |  | evosim-judge (T1-T3) |
| ImpactPropagationEngine  |  | - /btw StreamParser     |  | [Adapt: spacedrive]  |
| [Adapt: knovum relations]|  | - 5 Health Checks       |  | - DecisionSchema     |
| - Directed BFS + TopoSort|  | - Gap -> Action Object  |  |   (builtin + user)   |
| - Edge Weight Scoring    |  | - Prompt Inject ->      |  | - Choice/Score/Noul  |
| - LLM Report Only        |  |   Writeback Status      |  | - check_answers()    |
+--------------------------+  +-------------------------+  | - Rule->Emb->LLM     |
                                                           | - DecisionJob Resume |
                                                           +----------------------+
```

## Decisions

1. **n8n 执行图 + Knovum 持久化 Run/Step 互补**：
   - DAG 图拓扑/环检测移植自本地 `n8n`（`packages/@n8n/engine/src/graph/`）；
   - 服务化控制面与持久化契约适配 `knovum/src-tauri/src/spaces/action_execution/invocation/{contracts.rs,execute/mod.rs,execute/durable.rs}` 与 `run_tools.rs`（`idempotency_key` + `request_digest`、`Pause`/`Resume`/`Cancel`/`Retry`、单事务写入 `spaces_runs` + `spaces_run_steps` 初始 `maxAttempts = 3`），并对齐 `archify #13` 的编译期 `semanticChecks` 与 `<= 3` 轮有界反馈。
2. **Spacedrive `DecisionSchema` 泛化落地 T1/T2/T3**：
   - 复用 `spacedrive/core/src/ops/decisions/{schema.rs,decide.rs,backend.rs,job.rs}`：
     - `DecisionSubject::File` → T1 单对象评分（Phase 1.5 文档/节点质量门）；
     - `DecisionSubject::DuplicateGroup` 泛化为 `DecisionSubject::RankedGroup` / `PairwiseComparison` → T2 多对象排序与 T3（C2）A/B 对比评分；
     - 在 `DecisionSchema` 上扩展 `rubric`、`dimensions[]`、`evidence_refs[]` 必填校验与共享门限（`aggregate >= 75` 且无维度 `< 40`），并在 `Decider` 前端挂载「规则 → 嵌入 → LLM」三层递进降本开关；保留 `Ollama` 后端的 loopback + `.no_proxy()` + `redirect::Policy::none()` 隐私围栏供离线/私有化部署使用。
3. **确定性影响传播与引用防篡改**：
   - 在 `knovum/src-tauri/crates/spaces-knowledge/src/projection/relations.rs:64-181`（`find_relation_path`/`build_graph`/`is_symmetric_kind`）基础上升级 `ImpactPropagationEngine`，计算逐跳深度、边权重衰减与数值影响因子，结果直接作为不可变事实注入 LLM 解释 Prompt；所有推理引用均经 `knovum` `validate_live_refs` 校验。
4. **C14 Action 契约单一真相**：
   - 直接适配 `knovum/src-tauri/src/contract_codegen/action_schemas.rs:1-48`，通过启动期 `LazyLock` 编译 `jsonschema::Validator` 并检测跨 Action 同名 `$defs` 冲突，自动导出前端与外部 MCP 统一类型契约。
5. **B3 视觉不良抽取与鱼骨根因视图**：
   - 移植 `tagspaces` Core `zodObjects.ts:19-104`（`getZodDescription`/`ObjectSchema`/`getZodTags`）约束多模态 Vision LLM 对不良图片的缺陷属性抽取；前端在图谱路径高亮之外提供 `mind-map` `Fishbone.js` 因果鱼骨视图，辅助制造业「人机料法环测」根因分析。

## Risks / Trade-offs

- **风险 1（长轨迹面板渲染卡顿）**：复杂多子 Agent 推演可能产出数千条事件；Trajectory 视图必须强制采用虚拟滚动与按时间线区间选区过滤（`get_run(include_events, after_sequence)` 增量拉取）。
- **风险 2（Judge 成本与概率幻觉）**：若全量内容直接走 LLM-as-Judge 成本过高；严格执行规则→嵌入→LLM 三层递进，且 `check_answers()` 拒绝任何 `NaN`/越界概率或缺失 `evidence_refs[]` 的模型输出。

## Migration / Compatibility

- `WorkflowStepStrategy` 在 2.x 基座预留标准 Trait，5.x `C1` 自定义 step 类型插件无缝接入；`DecisionSchema` 通过 `version` 递增自动触发待重评，旧版评分记录保留用于审计对比。
