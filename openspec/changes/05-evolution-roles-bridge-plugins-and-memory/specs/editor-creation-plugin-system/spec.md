# Spec Delta

## Purpose

定义 EvoSim 的编辑器创造模式（B10）与 5.x 插件化及策略扩展生态（C1），支持将编辑器界面栏外接为全量 YAML/JSON 列表型可扩展组件并由 AI 在沙箱内安全改写，同时落地验证 2.x 预留的四项核心策略扩展接口。

## ADDED Requirements

### Requirement: Editor Creation Mode with Declarative YAML/JSON Components
The system SHALL expose editor chrome regions (top bar, bottom bar, sidebar, context menu, and multi-type style bars) as externalized YAML/JSON list components editable by AI via an internal-only CRUD API layer, validating all component definitions against compiled JSON Schemas and committing changes exclusively through the B8/B9 draft-commit-rollback workflow without modifying the core engine.

#### Scenario: AI modifies sidebar component list via internal API and commits safely
- **WHEN** an AI agent in Editor Creation Mode adds or updates a component entry in `editor-components.yaml` via the internal API
- **THEN** the change SHALL remain in draft state until B9 commit, pass compiled JSON Schema validation before persistence, and remain reversible via Checkpoint rollback

#### Scenario: Isolate failing custom editor component inside sandbox ErrorBoundary
- **WHEN** a user-defined or AI-generated editor component throws a runtime exception inside the sandbox
- **THEN** the component's `ErrorBoundary` sandbox MUST contain the fault, display a localized recovery fallback, and keep the core graph engine and other panels operational

### Requirement: Plugin Ecosystem and 2.x Reserved Strategy Implementations
The system SHALL support manifest-registered sandboxed plugins across layout (`data-node-*`/`data-edge-*` compliant), Agent CLI, and B10 editor component categories with `preload` and teardown lifecycles, and SHALL validate at least one extension for each reserved 2.x strategy (`LayoutStrategy`, `SearchStrategy`, `AgentStrategy`, `WorkflowStepStrategy`).

#### Scenario: Swap reserved 2.x strategy with registered plugin without breaking pipeline
- **WHEN** an operator enables a custom `LayoutStrategy`, `SearchStrategy`, `AgentStrategy`, or `WorkflowStepStrategy` plugin from the local plugin manifest
- **THEN** the system SHALL load the plugin in its sandbox, substitute the default strategy cleanly while preserving pipeline inputs/outputs and `data-*` interaction contracts, and revert to the default strategy cleanly when disabled

#### Scenario: Enforce zero TagSpaces Pro loader contamination in dynamic plugin loading
- **WHEN** static compliance scans inspect the dynamic perspective/component loader adapted from TagSpaces Core
- **THEN** zero references to `tagspacespro/`, `@tagspacespro/extensions`, or `public/modules/@tagspacespro/` SHALL exist
