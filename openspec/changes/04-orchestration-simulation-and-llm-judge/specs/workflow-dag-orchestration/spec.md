# Spec Delta

## Purpose

定义 EvoSim 横切工作流编排引擎（F4），涵盖画布 DAG 编排、显式 Workflow DSL 契约与编译期拓扑校验、五类内置 Step 断点续跑执行、WorkflowStepStrategy 策略预留，以及分层对外暴露的编排服务 API 与推演模板接口。

## ADDED Requirements

### Requirement: Explicit Workflow DSL Contract and Compile-Time Topology Validation
The system SHALL serialize `Free Workflow Canvas` DAGs into a versioned Workflow DSL containing typed steps (`id`, `type`, `inputSchema`, `outputSchema`, `deps[]`, `retry`, `timeout`) and `layoutState` across five built-in step types (`llm`, `retrieve`, `tool`, `condition`, `code`) plus a reserved `WorkflowStepStrategy` interface, and MUST validate topological invariants before execution.

#### Scenario: Reject invalid workflow topology prior to execution
- **WHEN** a submitted Workflow DSL violates required edge reachability, declares an unbounded cycle without loop limits, or fails step input/output schema compatibility
- **THEN** the compiler MUST reject the DSL before creating any run state and return structured topology diagnostics

### Requirement: Durable Step Execution, Idempotency, and Resumable Checkpoints
The system SHALL execute Workflow DSL topologies (sequential, parallel fan-out, fan-in aggregation, conditional branch, bounded loop) with persisted run/step states (`pending`, `running`, `success`, `failed`, `retry`), idempotent invocation keys (`idempotency_key` + `request_digest`), and resumable checkpoint continuation after interruption, unifying Phase 0 through Phase 3.5 pipelines onto the engine.

#### Scenario: Resume interrupted workflow run from last committed step
- **WHEN** a multi-step Workflow DSL run is interrupted mid-execution and later resumed via run control
- **THEN** the engine SHALL skip already `success` steps using persisted state/receipts and resume execution from the interrupted step without duplicating prior side effects

#### Scenario: Replay idempotent invocation without duplicate execution
- **WHEN** a caller submits the same `idempotency_key` and matching `request_digest` twice
- **THEN** the engine SHALL return the existing committed receipt or accepted `runId` without spawning a second run

### Requirement: Tiered Remote Orchestration API and Reasoning Template Contract
The system SHALL expose authenticated, rate-limited, and audited remote HTTP endpoints strictly separating enterprise custom workflow orchestration (`POST /workflow/{id}/run`, `GET /workflow/{id}/status`, `GET /workflow/{id}/result`) from subscription-tier reasoning template calls (`POST /reasoning/run`, `GET /reasoning/{id}/report`), enforcing domain data isolation and mandatory public source citations on reasoning conclusions.

#### Scenario: Enforce citation evidence and domain isolation on reasoning report
- **WHEN** OmniWatch invokes `POST /reasoning/run` with `{ question, domain: { scope, filters } }`
- **THEN** retrieval steps MUST query only within the declared `domain` scope, every conclusion in `GET /reasoning/{id}/report` MUST attach verifiable source citations plus LLM-as-Judge credibility scores, and uncited guesses MUST be excluded

#### Scenario: Fail explicitly without deducting quota when reasoning API is unavailable
- **WHEN** a remote reasoning call fails due to timeout, authentication failure, or rate limiting
- **THEN** the system MUST return an explicit error without local fallback fabrication and MUST NOT deduct caller subscription quota
