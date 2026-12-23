# Spec Delta

## Purpose

定义 EvoSim 5.x 双层记忆中枢深度集成（C3）与画布 AI 生图扩展（C4），实现多 Agent 团队记忆消费、Graphiti 双时态事实时序回溯与跨项目经验迁移，以及受风格约束的画布流式生图、图槽回填、矢量化与节点附件化落盘。

## ADDED Requirements

### Requirement: Dual-Layer Memory Hub Consumer Integration and Cross-Project Transfer
The system SHALL integrate with the dual-layer Memory Hub strictly as a consumer—connecting multi-Agent teams to `TencentDB Agent Memory` for Chat Memory, role-equipped Skills, and RBAC-aligned ACL sharing, and to `Graphiti` bi-temporal fact graphs for Ontology Object temporal versioning, fact invalidation, and historical rollback—supporting cross-project experience transfer into F6 proactive suggestions and portable export of team memory assets indexed under `ContentKind::Memory`.

#### Scenario: Transfer historical low-score patterns across projects into proactive suggestions
- **WHEN** Project B is initialized with cross-project memory transfer enabled from Project A's memory hub records
- **THEN** F6 proactive suggestions and Phase 1.5 quality gates in Project B SHALL surface Project A's validated risk patterns and successful Skill assets subject to RBAC ACL rules

#### Scenario: Query bi-temporal fact history and export portable team memory assets
- **WHEN** an auditor inspects an invalidated fact during B3/C15 traceability or exports a team's Skill/Wiki memory pack
- **THEN** Graphiti bi-temporal queries SHALL return the exact historical validity window of the ontology fact, and exported memory packs SHALL be serialized in a portable format tracked by `ContentIdentity` (`ContentKind::Memory`)

### Requirement: Streaming Canvas AI Image Generation, Style Guides, and Slot Enrichment
The system SHALL support SSE streaming canvas image generation with node-context/vision reference injection, Zod-validated style-guide tag constraints, empty-slot enrichment, bitmap vectorization into B10 components, and reversible node-attachment persistence via B8/B9 with offscreen thumbnails.

#### Scenario: Stream context-aware styled image onto canvas and commit as reversible attachment
- **WHEN** a user triggers "AI Image Generate" on a selected Ontology Object with a matched style-guide tag and reference mockup
- **THEN** the system SHALL resolve provider credentials via B11, constrain prompt tags via controlled Zod schema, stream visual progress to the canvas via SSE, generate an offscreen thumbnail, attach the asset in draft state, and allow B9 commit and Checkpoint rollback

#### Scenario: Auto-enrich empty image placeholder slot
- **WHEN** slot enrichment scans a canvas or document and detects an empty image placeholder
- **THEN** the system SHALL classify the slot request mode (AI generation vs asset library lookup), populate the slot with the resulting image attachment, and record the edit in draft history

#### Scenario: Exclude TagSpaces Pro AI dialogs in style-tag and thumbnail reuse
- **WHEN** compliance scans inspect the Zod tag constraint and offscreen thumbnail utilities derived from TagSpaces Core for C4
- **THEN** zero references to `tagspacespro/`, `@tagspacespro/*`, or `Pro.UI.AiGenerationDialog` SHALL exist
