# Spec Delta

## Purpose

定义 EvoSim 的 0→1 演化模式（A1）与行业预设 Agent 角色库（A2），涵盖行业模板骨架生成、Markdown 纲要与图谱双向转换、三层质量门与 7 步 pre-goal 校验门禁、生成代码测试补齐以及只读行业标签包隔离机制。

## ADDED Requirements

### Requirement: Zero-to-One Evolution Pipeline and Three-Layer Quality Gate
The system SHALL execute the 0→1 evolution pipeline from Phase 0 (industry template) through Phase 1 (GDD/implementation docs with Markdown-graph conversion), Phase 1.5 (quality gate `aggregate >= 75`, no dimension `< 40`), Phase 2 (7-step `pre-goal.sh` gate), and Phase 3 (`result/` generation with ApiForge F5 test completion).

#### Scenario: Block code generation when quality gate or pre-goal check fails
- **WHEN** a user triggers Phase 3 code generation while any dimension score is below 40, `aggregate` is below 75, or `merge-queue.json` has pending merges
- **THEN** the three-layer defense (UI button guard, confirmation modal, and 7-step `pre-goal.sh` hook) MUST block execution and report the exact failing gate items

#### Scenario: Convert generated Markdown GDD outline into graph tree and back
- **WHEN** an operator imports a Markdown outline with skipped heading levels (such as H1 to H3) and nested lists into Phase 1 or exports a graph back to Markdown
- **THEN** the parser SHALL build a coherent node hierarchy preserving notes/generalizations without DOM dependency and serialize levels 1–6 as headings and levels >= 7 as indented lists

### Requirement: Industry Agent Role Registry and Read-Only Tag Packs
The system SHALL maintain an extensible industry Agent role registry (game, manufacturing, IoT, e-commerce, compliance) bundling role definitions, Skill chains, validation rules, and read-only industry tag packs loaded alongside hot-overridable user templates with corrupt-file isolation and zero TagSpaces Pro dependencies.

#### Scenario: Load industry role template with read-only tag pack
- **WHEN** a user initializes an evolution project by selecting the manufacturing or IoT industry template
- **THEN** the system SHALL load the role's Agent configuration, Skill chain, validation rules, and `readOnly: true` industry tag pack scoped to the project workspace without overwriting global user preferences

#### Scenario: Exclude TagSpaces Pro template providers
- **WHEN** static compliance scans inspect the role/tag-pack utilities derived from TagSpaces Core
- **THEN** zero references to `tagspacespro/`, `@tagspacespro/*`, `Pro.contextProviders.AiTemplatesContext`, or `Pro.contextProviders.FileTemplatesContext` SHALL exist
