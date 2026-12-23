# Spec Delta

## Purpose

定义 EvoSim 的三维安全授权模型（六角色 RBAC × 数据可见范围 × 五档操作授权）、Space Grant 与 Dual-Mode MCP 零缓存实时鉴权、Fail-Closed 审计与传输层纵深防御、检索期权限护栏（C16）以及企业级多模型管理与加密 BYOK（B11）。

## ADDED Requirements

### Requirement: Three-Dimensional Authorization and Space Grant Enforcement
The system SHALL enforce a three-dimensional authorization model combining six RBAC roles (`guest`, `member`, `auditor`, `designer`, `developer`, `admin`), data visibility (`governance.accessLevel`), and five operation approval tiers (including per-action HITL confirmation), evaluating `Space Grant` permissions in real time without revocation caching and rejecting stale `authority_epoch` tokens.

#### Scenario: Enforce immediate revocation and authority epoch fencing
- **WHEN** an administrator revokes a Space Grant or increments `authority_epoch` during a privilege change and a client presents the superseded token
- **THEN** the authorization layer MUST immediately reject the request with `Superseded` or `StaleEpoch` without serving cached grant state

#### Scenario: Block cross-principal run control
- **WHEN** an agent or user attempts to pause, resume, or cancel a workflow run owned by a different principal or scope
- **THEN** `require_run_control` MUST deny the control command and record an authorization denial event

### Requirement: Retrieval-Time Fail-Closed Security Guardrail
The system MUST enforce "invisible to human implies invisible to AI" by pushing `governance.accessLevel` and `Space Grant` filters into lexical, vector, and graph retrieval queries before candidate scoring, rather than redacting LLM output post-generation.

#### Scenario: Prevent unauthorized ontology leakage in guest search and QA
- **WHEN** a user with the `guest` role executes an F3/C19 search or LLM question-answering query in a workspace containing restricted `designer` or `admin` Ontology Objects
- **THEN** the retrieval layer MUST exclude all unauthorized objects prior to ranking and prompt assembly so zero restricted content enters the LLM context or response

### Requirement: Dual-Mode MCP Gateway, Fail-Closed Audit, and Transport Hardening
The system SHALL expose a Dual-Mode MCP gateway distinguishing `AgentTurn` and `ExternalClient` sessions with metadata-driven `ExternalMcpPolicy` tool projection, refuse wildcard bind addresses, mandate TLS 1.2/1.3 for non-loopback endpoints, enforce per-grant concurrency/token-bucket/byte-window limits, and fail closed if audit logging fails.

#### Scenario: Refuse insecure non-loopback or wildcard MCP listener
- **WHEN** an operator configures the MCP gateway to bind `0.0.0.0` / `::` or binds a non-loopback interface without TLS certificates
- **THEN** gateway startup MUST fail fast with a configuration security error and refuse to accept connections

#### Scenario: Fail closed when audit persistence errors
- **WHEN** an authorized grant request arrives but writing the audit entry to `grant_audit` fails
- **THEN** the system MUST deny the request with an internal audit error instead of executing an unaudited mutation

### Requirement: Multi-Model Admin Panel and Encrypted BYOK Management
The system SHALL provide an RBAC-protected `/admin` control plane managing tenant-isolated multi-model registries, access codes, quotas, and usage telemetry, while allowing all tiers to configure BYOK credentials encrypted at rest via PBKDF2-SHA256 (600,000 iterations) and AES-256-GCM without importing any TagSpaces Pro modules.

#### Scenario: Encrypt BYOK API keys and enforce password strength
- **WHEN** a user stores or exports a BYOK provider API key via the model settings interface
- **THEN** the system SHALL validate passphrase strength, encrypt the credential using AES-256-GCM (falling back to AES-256-CBC + HMAC-SHA256 only when `crypto.subtle` is absent), and isolate tenant model registries

#### Scenario: Enforce zero TagSpaces Pro contamination in crypto reuse
- **WHEN** static compliance scans inspect the crypto and credential modules derived from TagSpaces Core
- **THEN** zero references to `tagspacespro/`, `@tagspacespro/*`, or `Pro.UI.SetupTOTPDialog` SHALL exist
