# ADR-0007: 声明式 LLM-as-Judge 决策引擎与幂等动作闭环

- **Status**: Accepted
- **Date**: 2026-12-23
- **EvoSim Feature IDs**: `C14`, `C15`, `C2`, `F4`, `F6`, `A1`, `B3`, `LLM-as-Judge T1-T3`
- **OpenSpec Change IDs**: `04-orchestration-simulation-and-llm-judge`
- **Upstream Feature Source**: `/root/codespace/docs/feature/evosim-feature-analysis.md`
- **Upstream Provenance**: `spacedrive` ([https://github.com/spacedriveapp/spacedrive](https://github.com/spacedriveapp/spacedrive), Apache-2.0 · `main` · `c3523cc`, `core/src/ops/decisions/`), `knovum` ([https://github.com/madebyzan/knovum](https://github.com/madebyzan/knovum), MIT · `main` · `d9e0bf1`, `src-tauri/src/spaces/actions/`, `src-tauri/src/spaces/action_execution/`, `src-tauri/src/contract_codegen/action_schemas.rs`, `src-tauri/crates/spaces-knowledge/src/health.rs`)

---

## Context

EvoSim 在质量评估与自动演进环路上需要统一解决三个紧密耦合的需求：

1. **三 App 共享 LLM-as-Judge 模板体系（A1 Phase 1.5 / B3 / C2 T1–T3）**：需要一套声明式评分 Schema，支持 T1 单对象评分、T2 多对象排序评分、T3 A/B 对比评分，执行「规则 → 嵌入 → LLM」三层递进降本，共享默认质量门（`aggregate >= 75` 且无单维 `< 40`），并强制附带证据引用 `evidence_refs[]`。
2. **Gap Detection 升级为动作闭环（F6 → C14）**：从对话/拓扑发现缺口后，自动创建类型化 `Action` 待办对象、经 Schema 校验后触发幂等执行，并将结果回写本体状态与 Run/Step 轨迹。
3. **编排执行与前后端契约零漂移（F4 / C15）**：Action/Step 定义必须在 Rust 后端、外部 MCP 客户端与前端表单之间保持单一真相 JSON Schema，且持久化 Run 必须支持 `Pause`/`Resume`/`Cancel`/`Retry` 与事件流溯源。

---

## Decision

整合 **`spacedrive` 声明式概率决策引擎（`evosim-judge`）** 与 **`knovum` 强类型 Action 目录、两阶段幂等执行器、图谱健康巡检与 JSON Schema 聚合代码生成（`evosim-actions`）**：

```
  +-------------------------------------------------------------------+
  |  evosim-judge (Adapted from spacedrive core/src/ops/decisions/)   |
  |  - Builtin JSON + <data_dir>/decisions/*.json hot-override        |
  |  - DecisionSubject: File/Node (T1) | Group (T2) | Pairwise (T3)   |
  |  - Question: Choice | Score (rubric) | Noul (probability)         |
  |  - 3-tier gate: Rule -> Embedding -> LLM (DecisionBackend Trait)  |
  |  - check_answers(): strict type + finite [0,1] probability check  |
  |  - Verdict: passed / passed_with_warnings / failed (>=75, >=40)   |
  |  - DecisionJob (RESUMABLE=true, version-aware pending work queue) |
  +-------------------------------------------------------------------+
                                   |
                   (Gap / Low Score / Health Issue)
                                   v
  +-------------------------------------------------------------------+
  |  evosim-actions (Adapted from knovum actions/ & action_execution) |
  |  - health::list_in_connection (5 structural gap/health checks)    |
  |  - SpaceActionDefinition + LazyLock<jsonschema::Validator>        |
  |  - action_schemas::export -> Draft 2020-12 unified JSON Schema    |
  |  - invoke_with_app():                                             |
  |      1. Preflight: Grant Auth + Active Parent Run + Idempotency   |
  |      2. Immediate -> Projection / CommittedReceipt (+ citations)  |
  |      3. Durable   -> spaces_runs + spaces_run_steps (AcceptedRun) |
  |  - RunControlCommand: Pause / Resume / Cancel / Retry + Events    |
  +-------------------------------------------------------------------+
```

1. **声明式 Judge Schema 注册表与 T1/T2/T3 泛化（Adapt `spacedrive` `decisions/schema.rs` + `decide.rs` + `backend.rs`）**：
   - 移植「内置 `builtin.json` + 用户目录 `<data_dir>/decisions/*.json` 同 ID 覆盖 + 损坏文件跳过告警」加载模型（`load_registry`, `SchemaOrigin::{Builtin, User}`），通过 `version` 字段递增自动触发增量重评。
   - 保留三类问题原语 `Question::{Choice, Score, Noul}` 及 `DecisionSchema::validate()` 启动期校验，扩展 EvoSim 专属字段：`dimensions[]` 权重、`evidence_required: bool`、`thresholds { aggregate_min: 75.0, dimension_min: 40.0 }` 与三层递进降级配置（规则 → 嵌入 → LLM）。
   - 将 `DecisionSubject::{File, DuplicateGroup}` 泛化为：
     - `SingleObject`（T1 单对象评分，复用 `Decider::file`）
     - `RankedGroup`（T2 多对象排序，复用 `Decider::group` 选项概率拆回机制）
     - `PairwiseComparison`（T3 A/B 对比评分，落地 C2，输出胜出结论、概率置信度与 `evidence_refs[]`）。
   - 保留独立于后端的 `check_answers()` 强校验（强制每个问题回答类型匹配、概率有限且 ∈ `[0.0, 1.0]`、选项键全覆盖），并将 `DecisionBackend` trait 接入 EvoSim B11 统一 LLM 适配层（同时保留 `Ollama` 的 `local_endpoint` + `no_proxy` + 禁重定向模式供涉密私有化本地部署使用）。
   - 复用 `DecisionJob`（`RESUMABLE = true`, `BATCH_SIZE = 16`, `asked_before` 强制重跑游标），确保批量评审可断点续跑且模型故障时不覆盖已有有效评分。
2. **强类型 Action 目录与两阶段幂等执行器（Adapt `knovum` `actions/` + `action_execution/` + `contract_codegen/`）**：
   - 移植 `SpaceActionDefinition`（`id`, `version`, `category`, `impact`, `execution_mode`, `scope`, `tier`, `input_consistency`, `parameters_schema`, `output_contract`）与进程级 `LazyLock` 编译 `jsonschema::Validator`。
   - 移植 `action_schemas::export()` 生成统一 Draft 2020-12 `SpaceActionParameters` Schema（自动拦截跨 Action 同名类型定义冲突），同时服务于前端 UI、C14 待办动作与外部 MCP `list_actions`。
   - 移植 `invoke_with_app()` 两阶段模型：在执行任何网络/磁盘/向量副作用前，先经 `preflight_invocation` 完成 Grant 授权 + 父 Run 活跃性检查（`require_active_parent`）+ `(idempotency_key, request_digest)` 幂等重放；`Immediate` 在事务内返回 `Projection`/`CommittedReceipt`（检索/读动作自动编号引用 ID），`Durable` 原子写入 `spaces_runs` + `spaces_run_steps`（`maxAttempts: 3`）返回 `AcceptedRun { run_id }`，并由 `RunControlCommand::{Pause, Resume, Cancel, Retry}` 与 `get_run(include_events, after_sequence)` 提供 C15 推演轨迹与 F4 断点控制。
3. **结构化图谱健康巡检驱动 Gap 闭环（Adapt `knovum` `health.rs`）**：
   - 移植 `list_knowledge_health_issues` 5 类 SQL 巡检（`unsupported-claim`, `contradicted-claim`, `ungrounded-evidence`, `answered-open-question`, `stale-provenance`），作为 F6 拓扑主动建议与 C14 自动创建 `Action` 待办对象的确定性触发源之一。

---

## Alternatives Considered

1. **在 TypeScript 层用自由 Prompt 字符串拼接实现 LLM-as-Judge 与动作触发**
   - 缺点：缺乏 Schema 版本重跑机制、无概率合法性校验（`check_answers`）、无 SQLite 事务级幂等收据与断点续跑游标，在批量评估与长链路 C14 动作闭环中极易重复扣费或产生半提交脏状态。
2. **仅使用 `spacedrive` 决策引擎的 Ollama 本地 `/v1/systemone` 端点**
   - 缺点：EvoSim 需支持多云/BYOK/企业 B11 模型路由；因此保留 `DecisionBackend` trait 与 `check_answers` 契约，除本地 Ollama 实现外，同时提供对接统一 LLM 适配层（Structured Output / JSON Schema）的标准后端实现。

---

## Consequences

- **Positive**：
  - T1/T2/T3 评分与 C14 动作闭环共享强类型 Schema、幂等收据与可恢复作业框架，显著降低 LLM 不可靠输出对系统的破坏面。
  - `DecisionRow` 的概率分布、置信度与 `spaces_run_events` 事件流共同为 C15 推演链双视图（Trajectory + 因果决策链）提供一手结构化审计数据。
- **Negative**：
  - 需将通用 LLM 的 Structured Output 响应映射为 `Answer::{Choice, Score, Noul}` 契约（当底层模型不原生返回 token 级概率分布时，需明确区分模型自评置信度与采样概率并在 `DecisionRow` 标记来源）。
- **Mitigations**：
  - 在 `Answer` 扩展 `calibration_mode: NativeLogprobs | RubricScore` 元数据，保证评测统计口径透明不混淆。

---

## Source-Verified Anchors

| 上游仓库 | 核验文件路径与行号 | 核心符号 |
|---|---|---|
| `spacedrive` | `core/src/ops/decisions/schema.rs:1-319`, `builtin.json:1-95` | `DecisionSchema`, `DecisionSubject`, `DecisionReads`, `Question::{Choice, Score, Noul}`, `DecisionSchema::validate`, `load_registry`, `find_schema`, `SchemaOrigin` |
| `spacedrive` | `core/src/ops/decisions/backend.rs:1-361` | `DecisionBackend`, `Answer`, `Answers`, `DecisionRequest`, `BackendError`, `Ollama`, `local_endpoint`, `check_answers` |
| `spacedrive` | `core/src/ops/decisions/{decide.rs:1-150, run.rs:1-228, job.rs:1-120}` | `Decider::{file, group}`, `Outcome::{Decided, Skipped, Waiting, Failed}`, `DecisionRunAction`, `DecisionJob` (`RESUMABLE = true`, `BATCH_SIZE = 16`) |
| `knovum` | `src-tauri/src/spaces/actions/{mod.rs:1-291, catalog/definition.rs:1-188}` | `SpaceActionDefinition`, `SpaceActionCategory`, `SpaceActionImpact`, `SpaceActionExecutionMode`, `SpaceActionScope`, `SpaceActionTier`, `compiled_validator`, `validate_parameters` |
| `knovum` | `src-tauri/src/spaces/action_execution/invocation/{contracts.rs:1-42, execute/mod.rs:1-243, execute/durable.rs:1-63, execute/authorization.rs:1-57}` | `ActionInvocationRequest`, `ActionInvocationOutcome`, `invoke_with_app`, `preflight_invocation`, `durable::create`, `require_active_parent` |
| `knovum` | `src-tauri/src/contract_codegen/action_schemas.rs:1-48`, `src-tauri/src/spaces/agent_mcp_server/run_tools.rs:1-105`, `src-tauri/crates/spaces-knowledge/src/health.rs:1-167` | `action_schemas::export`, `RunControlCommand`, `get_run`, `control_run`, `list_knowledge_health_issues`, `VALID_HEALTH_KINDS` |

---

## Compliance & Verification

1. **对应验收用例**：`TC-05`（F4 拓扑执行与断点续跑）、`TC-07`（F6 缺口与风险信号）、`TC-11`（A1 质量门 `aggregate >= 75` & `dim >= 40`）、`TC-17`（C14 缺口→待办→回写 + C15 推理链）、`TC-24`（C2 T3 对比评分 + 证据引用）。
2. **核心单测要求**：
   - 决策 Schema 校验：验证用户目录 JSON 覆盖内置 Schema、损坏 JSON 不阻塞其余 Schema 加载、`version` 升级使历史行重新变为 pending、`check_answers` 拦截概率 `NaN` / `> 1.0` / 缺失选项键。
   - 动作幂等与控制：重复提交相同 `(idempotency_key, request_digest)` 必须重放缓存收据且零重复副作用；不同请求复用同 `idempotency_key` 必须报错；跨主体调用 `control_run` 必须返回 `permission-denied`。
3. **合规门禁**：遵循 ADR-0001 标注 `spacedrive` Apache-2.0 修改声明及 `knovum` MIT 归属。
