# Spec Delta

## Purpose

定义 EvoSim 草稿态自定义节点编辑（B8）与提交修改/Checkpoint 回退工作流（B9），涵盖草稿隔离、5 步 AI 提交管线、13 类活跃 blocker 静默期快照门禁、`VACUUM INTO` 后 FTS5 重建双向断言、Canonical Diff 溯源及前后端双通道可逆回退。

## ADDED Requirements

### Requirement: Client Draft-State Node Operations and Conflict Detection
The system SHALL support user CRUD, single/multi-select subgraph copy-paste (preserving edges), and reparenting operations strictly in client `draft` state without persisting to disk or invoking AI workflows until explicitly committed, while detecting concurrent revision conflicts on submit and recovering unsaved drafts locally after page reload.

#### Scenario: Edit graph in draft state without triggering persistence or AI
- **WHEN** a user adds nodes, pastes a subgraph, or reparents nodes in the editor without clicking "Commit Changes"
- **THEN** all changes SHALL remain in local draft storage, committed `node-index.json` / SQLite state MUST remain unchanged, and zero AI workflow steps SHALL be triggered

#### Scenario: Reject commit on base revision mismatch
- **WHEN** two clients edit the same node concurrently and the second client clicks "Commit Changes" with an outdated `base_revision`
- **THEN** the backend MUST reject the commit with a revision conflict error and present a merge diff rather than silently overwriting the first commit

### Requirement: Five-Step Commit Workflow and Canonical Diff Provenance
The system SHALL execute a deterministic five-step AI workflow upon "Commit Changes" (1. impact scope check, 2. schema-validated JSON/ontology update, 3. gap analysis, 4. numeric/percentage change summary, 5. RAG/OAG index sync report), recording Canonical Diff step provenance (timestamp, node, delta, actor) in a worktree-isolated checkpoint.

#### Scenario: Produce canonical diff without formatting noise
- **WHEN** a user commits node edits that reorder serialized keys without changing semantic node/edge content alongside one property update
- **THEN** the checkpoint diff engine SHALL normalize collections by stable IDs and report only the single semantic property change in the step provenance sidebar and summary metrics

### Requirement: Quiescent Snapshot Gate and FTS5 Alignment Verification
The system MUST acquire maintenance admission reservations (`reserve_maintenance`) and verify workspace quiescence (`assert_quiescent`) across all 13 prioritized active runtime blockers before creating a SQLite `VACUUM INTO` checkpoint snapshot, and MUST rebuild and bidirectionally validate all FTS5 indices (`reindex_search` + `assert_search_aligned`) plus migration baseline SHA-256 fingerprints on the snapshot.

#### Scenario: Block checkpoint snapshot when active runtime blocker exists
- **WHEN** a user or system requests a checkpoint backup while a non-terminal workflow run, in-flight LLM call, unsettled tool operation, pending HITL approval, or staged external agent output is active
- **THEN** `assert_quiescent` MUST abort the snapshot and report the highest-priority blocking reason without producing a dirty backup

#### Scenario: Rebuild and verify FTS5 rowid alignment after VACUUM INTO
- **WHEN** a quiescent SQLite snapshot completes `VACUUM INTO`
- **THEN** the system SHALL run `reindex_search` for both `unicode61` title and `trigram` content FTS5 tables and execute `assert_search_aligned` plus `PRAGMA integrity_check`, failing the snapshot if any `rowid` or ID mismatch is detected

### Requirement: Dual-Channel Checkpoint Rollback with Preflight Validation
The system SHALL support single-step and n-step rollback via the frontend draft command stack (pre-commit, without backend calls) and backend cache pointer + `FileUndoAction` preflight validation (post-commit), strictly rejecting out-of-bounds rollback depths, post-commit schema violations, or externally altered target files.

#### Scenario: Roll back n draft steps in frontend and reject out-of-bounds depth
- **WHEN** a user requests rolling back `n` steps within draft history or requests a rollback depth exceeding available history/cache pointer bounds
- **THEN** in-bounds rollback SHALL restore exact prior draft state and emit node-level `data_change_detail` diffs, while out-of-bounds requests MUST be rejected with the maximum allowed step count

#### Scenario: Block unsafe file undo on external drift via preflight
- **WHEN** a user triggers backend checkpoint rollback for a file that has been modified externally since commit or whose restore path is now occupied
- **THEN** preflight validation MUST flag `CHANGED` or `OCCUPIED` and refuse destructive rollback until resolved
