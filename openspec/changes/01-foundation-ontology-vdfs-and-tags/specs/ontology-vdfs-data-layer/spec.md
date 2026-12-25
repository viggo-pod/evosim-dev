# Spec Delta

## Purpose

建立 EvoSim 的本体对象模型、Schema 注册表、VDFS 双层内容寻址身份、KAG 双向互索引、工作区无锁边车标签库以及外部 RAG 文档回溯本体对象关联能力，保证本地文件演进与跨库检索场景下的结构化语义一致与零断链。

## ADDED Requirements

### Requirement: Typed Ontology Object Model and Schema Validation
The system SHALL represent graph nodes as typed Ontology Objects containing `objectType`, `objectId`, `properties`, `relations`, `sources`, and `governance`, and MUST validate all mutations against the Ontology Schema Registry (`node-types.yaml`) including required fields, enum constraints, relation target types, relation cardinalities (`1:1`, `1:N`, `0:N`), and declarative `computedProperties`.

#### Scenario: Reject schema-violating ontology mutation
- **WHEN** a user or agent submits an Ontology Object mutation missing a required property or violating a relation cardinality constraint
- **THEN** the system MUST reject persistence, highlight the offending fields, and return structured validation diagnostics without mutating committed storage

#### Scenario: Compute derived property from child states
- **WHEN** child Ontology Objects under a parent `System` object transition their `status` property
- **THEN** the system SHALL recompute the parent's declarative `computedProperties` (such as `completion`) deterministically from the child set

### Requirement: OWL and RDF Roundtrip Serialization
The system SHALL support exporting Ontology Objects and Schema Registry definitions to W3C OWL/RDF serialization formats and importing them back without semantic loss, while detecting cyclic schema inheritance before commit.

#### Scenario: Lossless OWL roundtrip export and re-import
- **WHEN** an operator exports a valid project ontology to RDF/XML (OWL) and re-imports it into a clean workspace
- **THEN** all object types, typed properties, relation cardinalities, and governance schema versions SHALL match the original ontology graph

#### Scenario: Reject cyclic ontology type hierarchy
- **WHEN** an imported OWL/Schema definition contains a circular inheritance chain between object types
- **THEN** the system MUST abort the import and report the exact cycle path

### Requirement: VDFS Dual-Hash ContentIdentity and KAG Mutual Indexing
The system SHALL assign every referenced local file a content-addressed `ContentIdentity` combining a fast sampled BLAKE3 hash (`sampled_hash`, reading up to 58 KiB for files > 100 KiB), an on-demand full streaming `integrity_hash`, and a typed `ContentKind` (27 kinds), and SHALL maintain bidirectional KAG mutual indices between Ontology Objects and source document/code chunks with live citation validation.

#### Scenario: Preserve ontology-to-file link after file rename or move
- **WHEN** a referenced source file (`gdd/*.md` or code file) is renamed or moved within the workspace without changing its content
- **THEN** the system SHALL rebind the Ontology Object `sources` reference via `ContentIdentity` without breaking KAG mutual indexing or citation lookup

#### Scenario: Reject empty file from content identity deduplication
- **WHEN** the indexer encounters a zero-byte file during `ContentIdentity` hashing
- **THEN** the system MUST return an `EmptyFile` error classification and SHALL NOT coalesce empty files under a shared content hash

#### Scenario: Detect stale citation reference
- **WHEN** a linked source file is modified so its `sourceRevision` or chunk anchor no longer matches recorded `sources`
- **THEN** live citation validation SHALL flag the citation as stale instead of silently returning mismatched text

### Requirement: Workspace-Scoped Lock-Free TagLibrary and Zod Controlled Tagging
The system SHALL provide a workspace-scoped `TagLibrary` separating read-only external industry tag packs from workspace-editable tag groups (`workSpaceId`), support dual-mode lock-free tag persistence (`.ts/` sidecar JSON without modifying original file content hashes, or filename-encoded tags) plus macOS `xattr` native tag reading, and MUST enforce controlled-vocabulary Zod enum schemas when AI generates tags.

#### Scenario: Isolate workspace tags and protect read-only industry packs
- **WHEN** a user edits tags in a project workspace and triggers persistence
- **THEN** the system SHALL return deduplicated case-insensitive tags scoped to `workSpaceId` (falling back to global library only when empty) and MUST exclude `readOnly` external packs and location-private groups from global preference writes

#### Scenario: Sidecar tagging preserves VDFS content hash
- **WHEN** tags are attached to a local file in sidecar mode (`.ts/*.json`)
- **THEN** the original file bytes and its `ContentIdentity` (`sampled_hash` / `integrity_hash`) SHALL remain unchanged

#### Scenario: Enforce controlled tag vocabulary on AI output
- **WHEN** an AI tagging request is executed with a predefined industry tag list
- **THEN** the system SHALL constrain the structured output schema to an enum of that list so hallucinated tags are rejected before write

### Requirement: External RAG to Ontology Graph Association
The system SHALL automatically associate external knowledge-base hits returned by F8 (spec2agent query interface) back to relevant Ontology Objects via KAG mutual indices and synonym concept alignment, returning highlight targets and caching the document-to-object links.

#### Scenario: Associate external RAG document hit to ontology objects
- **WHEN** an F8 external RAG search returns documents with source citation chains matching KAG mutual indices or aligned concepts
- **THEN** the system SHALL return the associated Ontology Object IDs for canvas highlighting and cache the document-to-object mapping

#### Scenario: Handle external document with no graph overlap
- **WHEN** an external RAG hit has no matching KAG index entry or aligned ontology concept
- **THEN** the system SHALL display an explicit "no graph association found" status and MUST NOT apply empty or arbitrary canvas highlights

### Requirement: Strict AGPL-3.0 Core Boundary and TagSpaces Pro Exclusion
The system MUST strictly exclude all proprietary TagSpaces Pro directories, packages, runtime loaders, and trademarks whenever TagSpaces Core tag-library or metadata logic is reused.

#### Scenario: Automated gate rejects TagSpaces Pro contamination
- **WHEN** static compliance checks scan repository manifests, lockfiles, and source trees
- **THEN** any reference to `tagspacespro/`, `@tagspacespro/tagspacespro`, `@tagspacespro/extensions`, `src/renderer/pro/index.ts`, or `Pro.contextProviders` MUST fail validation, and all persisted storage keys and export filenames SHALL use EvoSim branding rather than TagSpaces trademarks
