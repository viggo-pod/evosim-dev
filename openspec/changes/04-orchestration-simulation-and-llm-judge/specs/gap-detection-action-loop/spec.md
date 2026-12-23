# Spec Delta

## Purpose

定义 EvoSim 的 Gap Detection 与主动式 AI 建议（F6）以及 5.x 动作闭环（C14），涵盖后台非阻塞对话缺口提取、图谱健康巡检与拓扑/历史只读推荐，以及强类型 Action 目录校验、两阶段幂等执行与本体状态回写。

## ADDED Requirements

### Requirement: Dual-Input Gap Detection and Read-Only Proactive Recommendations
The system SHALL detect missing nodes and broken links asynchronously via conversation-driven `/btw` stream parsing (non-blocking to the main session) and generate event-driven proactive priority/risk suggestions from graph topology (`edges.json`), five structured graph health checks (`unsupported-claim`, `contradicted-claim`, `ungrounded-evidence`, `answered-open-question`, `stale-provenance`), and historical quality scores, while strictly remaining read-only on graph nodes.

#### Scenario: Extract conversation gap without blocking main terminal session
- **WHEN** an embedded terminal session finishes an agent reply and emits an idle trigger
- **THEN** the backend SHALL asynchronously run `/btw` gap extraction, persist structured results to `btw_sessions/*.json`, display them in floating panels, and degrade cleanly on PTY session error without interrupting user chat

#### Scenario: Surface proactive topology suggestions without auto-mutating nodes
- **WHEN** a graph page loads or a B9 commit completes and historical low-score patterns or isolated/blocking nodes exist
- **THEN** the suggestion panel SHALL list ranked recommendations with clickable F3 focus links and "Handle" / "Ignore" controls (persisting ignored noise) and MUST NOT automatically modify any graph node

### Requirement: Typed Action Catalog and Gap-to-Action Execution Loop
The system SHALL maintain a typed Action Catalog with compiled Draft 2020-12 JSON Schema parameter validation and unified schema export, and SHALL upgrade confirmed gaps into `Action` Ontology Objects (`assignedTo`, `priority`, `dueDate`) that inject generation prompts, dispatch through immediate or durable two-phase execution with `PinnedRevision` consistency, and write execution outcomes back to the Ontology Object state.

#### Scenario: Convert detected gap into tracked Action object and write back outcome
- **WHEN** a detected missing-module gap is accepted into the C14 action loop
- **THEN** the system SHALL create a schema-validated `Action` Ontology Object, execute its generation prompt via durable run dispatch, and write completion or `blockedReason` status back to the Action object upon finish

#### Scenario: Reject action invocation violating compiled JSON Schema
- **WHEN** an agent or UI invokes a registered Action with missing or mistyped parameters
- **THEN** preflight validation MUST reject the invocation before executing side effects or creating durable run records
