# Spec Delta

## Purpose

定义 EvoSim 与 spec2agent 的跨应用桥接与多格式资产导出能力，涵盖 F8 外部 RAG 查询消费、A4 spec2agent 图形任务调度器、A5 代码库/多格式图谱快照/加密配置信封打包，以及产出项目接口资产（SDK/OpenAPI/SKILL/MCP）编排导出。

## ADDED Requirements

### Requirement: External RAG Consumption via spec2agent Query Interface
The system SHALL consume external enterprise knowledge-base retrieval exclusively through the spec2agent query interface (local CLI for individual/Plus tiers, A4 Scheduler for subscription/enterprise tiers) without embedding an external RAG storage engine inside EvoSim, returning mandatory source citation chains and honoring spec2agent-side BM25 fallback when embedding quota is exhausted.

#### Scenario: Retrieve external knowledge with BM25 fallback and explicit outage error
- **WHEN** an EvoSim user searches the external knowledge-base domain with zero embedding quota, or when the spec2agent query interface is unreachable
- **THEN** exhausted embedding quota SHALL succeed via spec2agent-side BM25 full-text fallback with citations, whereas an unreachable interface MUST return an explicit error waiting for recovery without fabricating local RAG results

### Requirement: spec2agent CLI Scheduler with Container Task Queueing
The system SHALL provide a graphical scheduler (A4) that invokes the following EvoSim task identifiers through a spec2agent adapter (`parse`, `read-code`, `preview`, `gen-eval --with-mock`, `export-rag`, `package`, `export-project`) over Unix Socket (single host) or gRPC (multi-node) with zero public network exposure, enforcing single-container single-task queueing and delivering asynchronous callbacks to the UI.

#### Scenario: Queue concurrent spec2agent CLI jobs and return callback status
- **WHEN** multiple spec2agent CLI jobs are triggered from the EvoSim frontend against a single spec2agent container
- **THEN** the scheduler SHALL execute them serially in queue order with process-level isolation and push completion or failure callbacks back to the frontend

### Requirement: Artifact-1 Codebase, Multi-Format Graph Snapshot, and Encrypted Envelope Export
The system SHALL export project `result/` archives (ZIP/tar.gz, 2 GB limit, cached 1-hour signed URLs), independently export multi-format graph snapshots (HTML, PNG, SVG, PDF, XMind, Markdown, TXT, JSON Canvas 1.0) bound to spec SHA-256 receipts, and support PBKDF2-600k/AES-256-GCM `.tsec` encrypted config envelopes without TagSpaces Pro dependencies or trademarks.

#### Scenario: Keep codebase export independent from snapshot failures and reuse manifest on URL expiry
- **WHEN** a project's graph snapshot fails composition validation during export, or a 1-hour signed download URL expires
- **THEN** the `result/` archive download SHALL still succeed independently, and expired URLs SHALL be re-signed from the cached manifest without re-archiving the directory

#### Scenario: Export encrypted EvoSim workspace envelope without TagSpaces Pro or trademarks
- **WHEN** a user exports workspace settings, tag groups, and saved searches as an encrypted `.tsec` envelope
- **THEN** the exported filename and metadata SHALL use EvoSim branding (`evosim-settings-export`), strip `NON_IMPORTABLE_SETTINGS_KEYS`, encrypt using AES-256-GCM, and contain zero `tagspacespro/` or `Pro.exportAsCsv` references

### Requirement: Artifact-2 Deployed Project Interface Asset Orchestration
The system SHALL orchestrate spec2agent (code scanning and packaging) via A4 Scheduler to export SDK packages, OpenAPI JSON, `SKILL.md`, and MCP Server JSON for EvoSim-generated projects that are software/system types and already running in Docker, preserving partial outputs on retry failure and handling zero-endpoint projects cleanly.

#### Scenario: Validate preconditions and preserve partial outputs on CLI failure
- **WHEN** a user requests interface asset export for a document-only project or stopped container, or when spec2agent CLI fails after 1 retry midway through multi-format generation
- **THEN** invalid preconditions MUST be blocked prior to A4 scheduling with explicit reasons, while mid-export CLI failures SHALL preserve already written assets in `/data/output/` and report the failed step
