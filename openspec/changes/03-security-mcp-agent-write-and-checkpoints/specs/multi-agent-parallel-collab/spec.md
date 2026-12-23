# Spec Delta

## Purpose

定义 EvoSim 多 Agent 并行执行与多 CLI 协同（F5）机制，涵盖子树锁定、worktree 隔离、合并队列、能力画像推荐与降级、AgentStrategy 策略预留，以及基于乐观锁、冲突安全命名与受保护路径黑名单的并发写保护。

## ADDED Requirements

### Requirement: Subtree Locking, Worktree Isolation, and Merge Queue
The system SHALL coordinate parallel sub-agents by acquiring exclusive node subtree locks (`lock/*.lock`), isolating document/code generation inside dedicated git worktrees with baseline snapshots, and routing cross-terminal conflicts into `merge-queue.json`, which MUST be empty before code generation proceeds.

#### Scenario: Prevent concurrent write collisions across parallel sub-agents
- **WHEN** two sub-agents execute concurrently on disjoint subtrees and subsequently touch an overlapping dependency file
- **THEN** each sub-agent SHALL operate in its own isolated worktree without corrupting the other, record the overlapping conflict in `merge-queue.json`, and block code generation until the merge queue is cleared

### Requirement: Multi-CLI Collaboration with Advisory Capability Tags and Retry Fallback
The system SHALL support coordinating multiple real Agent CLIs with official capability tags, expose an `AgentStrategy` extension interface, display scene recommendations without forcing hard lock-in, retry failed CLI invocations up to 2 times, and fall back to single-agent execution on persistent failure while supporting three-tier model routing (main / planner / fast).

#### Scenario: Allow user override of recommended CLI for a scene
- **WHEN** the UI recommends `claude-code-cli` for code generation based on capability tags and the user selects an alternative registered CLI
- **THEN** the orchestrator SHALL honor the user's choice without blocking and allow manual capability-tag corrections to update the profile

#### Scenario: Retry twice then degrade to single-agent mode on CLI failure
- **WHEN** a coordinated sub-agent CLI exits non-zero or times out repeatedly across 2 retries
- **THEN** the system SHALL mark the CLI attempt failed, degrade gracefully to single-agent execution, and surface a clear diagnostic notification

### Requirement: Optimistic Locking, Conflict-Safe Naming, and Protected Path Blacklist
The system MUST require `expect.content_hash` (or `revision`) preconditions on all agent modifications/deletions, reject stale writes with `Stale` state, rename colliding new creations using `conflict_name` (`name (agent conflict N).ext`), route deletions/overwrites through trash with a returned `undo id`, and block writes or symlink escapes touching protected repository paths.

#### Scenario: Reject stale concurrent file modification
- **WHEN** an agent attempts to overwrite or move an existing file whose on-disk BLAKE3 hash no longer matches `expect.content_hash`
- **THEN** the write engine MUST reject the write with a `Stale` error containing the latest `PathState` and SHALL NOT overwrite the file

#### Scenario: Create conflict-safe copy without silent clobbering
- **WHEN** an agent creates a new file without a precondition at a path that already exists and `exclusive` is false
- **THEN** the system SHALL write to `name (agent conflict N).ext` preserving the file extension (or appending the marker for dotfiles/directories) and return the resolved path and `undo id`

#### Scenario: Block protected paths and Unicode/symlink bypasses
- **WHEN** an agent attempts to modify, rename, or delete `.git`, `AGENTS.md`, `CLAUDE.md`, `SKILL.md`, `GEMINI.md`, `.env*`, `.cursor/rules/**`, `.github/workflows/**`, a directory containing them, or an obfuscated Unicode/8.3/symlink alias
- **THEN** the filesystem guard MUST deny the operation before touching disk
