# Spec Delta

## Purpose

定义 EvoSim 图谱内四合一语义搜索引擎（F3）与 5.x 三合一/对象/结构化字段检索升级（C19），涵盖 FTS5 与 LanceDB RRF 混合融合、确定性分页、Domain Mapping 聚类、KAG 概念对齐、NL2Ontology、强制引用溯源及增量索引性能约束。

## ADDED Requirements

### Requirement: Four-in-One In-Graph Search Orchestration
The system SHALL orchestrate fuzzy matching, full-text indexing (covering node metadata plus `gdd/*.md` and `implementation/*.md`), vector semantic retrieval, and graph path queries (BFS/DFS) strictly scoped to the current project workspace, exposing a reserved `SearchStrategy` extension interface and supporting `type:`, `tag:`, and `status:` filter syntax.

#### Scenario: Tolerate typos and filter with structured syntax
- **WHEN** a user searches `"战头系统"` combined with `type:system` or `tag:`/`status:` filters
- **THEN** the system SHALL match the `"战斗系统"` node via fuzzy/trigram retrieval, apply the structured filters accurately, and pan/highlight the target node on click without blocking canvas pan or zoom

#### Scenario: Automatically route query intent across four strategies
- **WHEN** a user enters a path expression (`A→B`), a short node name, a structured prefix (`type:system`), or a natural-language question
- **THEN** the `SearchOrchestrator` SHALL route the query to graph BFS, fuzzy, structured filter, or semantic search respectively while merging hybrid hits via Reciprocal Rank Fusion (`RRF_K = 61.0`)

### Requirement: Deterministic Pagination, Caching, and Incremental Reindexing
The system SHALL maintain deterministic tie-broken pagination across search partitions, cache query embeddings in an LRU cache (max 500 entries, 1-hour TTL), incrementally reindex on `file-change` events, and complete full reindexing of 500 nodes within 30 seconds while meeting 100-node latency budgets (fuzzy `<10ms`, full-text `<20ms`, semantic `<200ms`, graph `<5ms`).

#### Scenario: Incrementally update index on document change
- **WHEN** a workspace file under `gdd/*.md` is modified and emits a `file-change` event
- **THEN** the system SHALL incrementally update both lexical (FTS5) and vector (LanceDB) indices for the changed document without triggering a full workspace rebuild

#### Scenario: Degrade gracefully when vector backend is unavailable
- **WHEN** the embedding provider or vector index is unavailable or has no API key configured
- **THEN** hybrid search SHALL automatically fall back to lexical FTS5 + substring retrieval and clearly indicate degraded semantic status without failing the query

### Requirement: Three-in-One Concept-Aligned and Ontology Object Search
The system SHALL extend search with KAG synonym concept expansion, Domain Mapping business-domain result clustering, schema-aware structured field filtering, typed object query syntax (`type:<Type>` and bidirectional/directional `rel:<Relation>(<id>)`, `→`, `←`), and NL2Ontology natural-language translation.

#### Scenario: Match conceptual synonyms via KAG alignment and Domain Mapping
- **WHEN** a user queries `"支付"` in a workspace whose nodes use the term `"结算"`
- **THEN** KAG concept expansion SHALL normalize synonyms to retrieve the `"结算"` objects and group results by business domain via Domain Mapping

#### Scenario: Translate natural language to directional ontology relation query
- **WHEN** a user asks `"哪些系统依赖战斗系统？"` via NL2Ontology
- **THEN** the system SHALL map the question to an incoming-edge relation query `rel:depends-on←(sys-battle)` and return structured Ontology Objects rather than raw text snippets only

### Requirement: Mandatory Citation Provenance and Impact Factor Output
The system SHALL attach verified source citation chains (`chunkId`, `nodeId`, `sourceRevision`, `locator`) and `chunkType` routing metadata to every search result, expose an `IndexScope` pre-filter hook for retrieval-time security enforcement, and compute numeric structured impact factors for downstream commit summaries.

#### Scenario: Return verified citation chain with every hit
- **WHEN** a text or ontology search hit is returned to the UI or an agent
- **THEN** the result MUST include a live-validated source citation reference linking back to the owning Ontology Object and exact document/code location

#### Scenario: Respect IndexScope pre-filter exclusions
- **WHEN** a search request includes `IndexScope` exclusions (`not_under` or unauthorized access levels supplied by the authorization layer)
- **THEN** excluded nodes and chunks MUST be filtered prior to candidate scoring and pagination rather than stripped post-generation
