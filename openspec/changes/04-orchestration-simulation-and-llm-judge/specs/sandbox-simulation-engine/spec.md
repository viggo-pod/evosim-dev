# Spec Delta

## Purpose

定义 EvoSim 正向沙盘推演模式（F2）与 5.x 确定性逻辑工具升级（C13），确保变更影响范围与数值传播严格由确定性图传播引擎计算，LLM 仅负责结果解释与报告生成，并配套逐跳落图高亮与叙事回放。

## ADDED Requirements

### Requirement: Deterministic Impact Propagation Engine and LLM Separation
The system SHALL delegate change impact propagation and numeric impact factor calculations to a deterministic `ImpactPropagationEngine` (direction-aware BFS, topological ordering, cycle protection, and semantic edge weight accumulation), restricting LLMs strictly to interpreting the deterministic output and generating human-readable impact reports.

#### Scenario: Compute deterministic multi-hop impact set and report
- **WHEN** a user triggers sandbox simulation starting from a single node or imported spec2agent project slice
- **THEN** `ImpactPropagationEngine` SHALL compute repeatable `{ nodeIds, edgeKeys, depths, impactFactors }` strictly from typed graph data (never from canvas geometry), highlight hop-weighted intensity on canvas with pulse replay, and pass the deterministic result to the LLM for report synthesis

### Requirement: Single-Node Entry Validation and Boundary Safeguards
The system SHALL support starting simulation from either a full project or a single node ID, MUST validate input existence and schema conformance, MUST produce a non-empty bounded report for isolated nodes, and MUST enforce traversal depth/node limits on large graphs.

#### Scenario: Simulate isolated node with no outgoing impact edges
- **WHEN** a user initiates sandbox simulation on an isolated node that has zero connected edges
- **THEN** the engine SHALL set the impact set to the starting node itself and output a valid report stating that no propagation paths exist rather than returning an empty or error report

#### Scenario: Reject missing node ID or oversized traversal graph
- **WHEN** a user provides a non-existent starting node ID or a graph exceeding configured propagation depth/node limits
- **THEN** the system MUST guide the user to F3 search on missing ID, or abort gracefully with instructions to narrow the starting subgraph when traversal bounds are exceeded
