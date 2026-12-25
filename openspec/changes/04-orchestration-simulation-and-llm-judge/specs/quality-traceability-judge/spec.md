# Spec Delta

## Purpose

定义 EvoSim 企业级质量追溯与图谱更新质量审计（B3）、双视图推演链可见性（C15）以及三 App 共享的声明式 LLM-as-Judge 评分体系（T1/T2/T3 与 C2），保障根因反推、推理透明与量化质量门禁可验证可追溯。

## ADDED Requirements

### Requirement: Reverse Quality Traceability and Graph Update Quality Audit
The system SHALL support reverse root-cause tracing from imported spec2agent traceability data, a single result node, or defect images (extracted via controlled Zod visual schemas, degrading to trace-only analysis when no image is provided) with suspicious-path canvas/fishbone highlighting, and SHALL audit AI graph update traces to report whether graph quality is improving or degrading.

#### Scenario: Trace defect image and traceability record back to root-cause chain
- **WHEN** a quality engineer imports a defect image and failure record for reverse traceability
- **THEN** the system SHALL extract structured defect attributes via Zod schema, trace upstream suspect nodes along typed graph edges, highlight the suspect chain on canvas or Fishbone view, and persist an audit receipt

#### Scenario: Audit AI graph update traces for graph drift
- **WHEN** an auditor inspects the graph update quality audit after multiple AI-driven graph mutations
- **THEN** the system SHALL analyze tool-call traces, Canonical Diffs, duplicate nodes, erroneous relations, and update frequency to output a concrete verdict on whether the graph is becoming cleaner or noisier

#### Scenario: Exclude TagSpaces Pro modules in visual Zod schema reuse
- **WHEN** compliance scans inspect the Zod visual extraction utilities ported from TagSpaces Core
- **THEN** zero references to `tagspacespro/`, `@tagspacespro/*`, or `Pro.UI.AiGenerationDialog` SHALL exist

### Requirement: Dual-View Reasoning Chain Visibility
The system SHALL provide both a primary Trajectory view (virtualized per-turn event table with `thinkingDetail`, token/latency metrics, nested subtool lineage, and timeline brushing) and an alternative Causal Decision Chain view (`CAUSED`, `INFLUENCED`, `PRECEDENT_FOR` causal edges tied directly to accessed Ontology Objects), switchable in the traceability panel alongside canvas path replay.

#### Scenario: Switch between Trajectory and Causal Decision Chain views
- **WHEN** a user inspects a root-cause conclusion in the traceability panel and toggles between Trajectory and Decision Chain views
- **THEN** Trajectory SHALL display the exact reasoning blocks, accessed ontology tool calls, and timestamps, while Decision Chain SHALL render causal links between decisions and accessed Ontology Objects with verified live citations

### Requirement: Unified Declarative LLM-as-Judge Engine for T1, T2, and T3
The system SHALL implement a hot-reloadable JSON `DecisionSchema` registry supporting `Choice`, `Score`, and `Noul` primitives across T1 single-object scoring, T2 multi-object ranking, and T3 A/B comparison (C2), with rule-embedding-LLM escalation, `[0, 1]` finite probability validation, mandatory `evidence_refs[]`, and default gate thresholds (`aggregate >= 75`, no dimension `< 40`).

#### Scenario: Execute T3 pairwise comparison with mandatory evidence and strict probability checks
- **WHEN** an evaluator runs a T3 A/B comparison schema across two design proposals or intelligence sources
- **THEN** the engine SHALL validate all returned probabilities are finite within `[0.0, 1.0]`, require non-empty `evidence_refs[]`, compute the comparative ranking verdict (`passed`, `passed_with_warnings`, or `failed`), and resume interrupted batch jobs via `DecisionJob` cursors

#### Scenario: Skip corrupt user decision schema without crashing registry
- **WHEN** a malformed JSON file is placed in `<data_dir>/decisions/*.json` alongside valid user overrides
- **THEN** the schema loader SHALL log a warning, skip only the corrupt file, and load all remaining builtin and valid user schemas normally
