# ADR-0005: 多 Agent 乐观锁、冲突安全命名与可逆写日志回退

- **Status**: Accepted
- **Date**: 2026-12-23
- **EvoSim Feature IDs**: `F5`, `B8`, `B9`
- **OpenSpec Change IDs**: `03-security-mcp-agent-write-and-checkpoints`
- **Upstream Feature Source**: `/root/codespace/docs/feature/evosim-feature-analysis.md`
- **Upstream Provenance**: `spacedrive` ([https://github.com/spacedriveapp/spacedrive](https://github.com/spacedriveapp/spacedrive), Apache-2.0 · `main` · `c3523cc`, `core/src/ops/agent_write/`, `core/src/ops/files/undo/preflight.rs`)

---

## Context

EvoSim 的多 Agent 并行协同（F5）与草稿-提交工作流（B8/B9）允许多个真实 Agent CLI（如 `claude-code-cli`、Codex 等）及前端用户并发推进不同子树的文档与代码生成。尽管 GDDWeaver 已具备子树锁（`lock/*.lock`）、集中式 git worktree 隔离与合并队列（`merge-queue.json`），但在单个工作区或共享文件（如 `node-index.json`、`edges.json`、共享配置文件与生成代码目录）上仍存在四类破坏性故障模式：

1. **盲目覆写（Lost Update）**：Agent B 基于过时上下文覆盖 Agent A 或人工刚提交的修改。
2. **创建竞态静默替换**：两个并行子 Agent 尝试创建同名文档或代码文件时，后写者直接覆盖前者成果。
3. **半写入损坏与不可逆删除**：写入中途进程崩溃导致半截 JSON/源码文件落盘，或 Agent 误删关键文件无法恢复。
4. **盲目撤销覆盖新工作**：回退某次历史写操作时，若该文件已被后续人工修改或原路径已有新文件占用，直接覆盖将导致二次数据丢失。

---

## Decision

直接移植并适配 `spacedrive` 的 `agent_write` 并发写协议与 `files.undo` 预检回退引擎进入 `evosim-fs-guard`，确立「**永不静默合并、永不静默覆写、永不物理删除、每写必留可逆日志**」四大工程铁律：

```
  Agent / Commit Workflow Write Request
  (write_file / make_dir / move_path / delete / set_mode)
         |
         v
  [1. Acquire WriteTurn (process-wide Mutex<()> + AtomicBool cancel)]
         |
         v
  [2. Precondition Check (state::read_until -> BLAKE3 content_hash / listing_hash)]
         |--- Existing path + no expect (modify/move/delete) --> Err(PreconditionRequired)
         |--- expect mismatch (hash or revision changed) ------> Err(Stale { current })
         |--- Create (no expect) + name taken:
         |      * exclusive=true  -----------------------------> Err(Exists)
         |      * exclusive=false -----------------------------> conflict_name()
         |                                                       "name (agent conflict N).ext"
         v
  [3. Protected Descendant & Symlink Escape Re-check]
         - no_protected_descendant (for dir move/delete)
         - still_inside() + Subject::still_holds() (anti-TOCTOU)
         |
         v
  [4. Atomic Staged Commit + Trash Backup (Zero Permanent Delete)]
         - Stage bytes to hidden sibling (StagedReceive::create, <= 64 MiB)
         - Replace / Delete: move old bytes to Trash FIRST (trash::trash)
         - Atomic commit_new rename; if rename fails -> trash::restore rollback!
         |
         v
  [5. Journal Effects & Return WriteOutcome { requested, state, conflict, undo: Some(Uuid) }]
         - Persist Vec<Effect> (Created / Replaced / Moved / Trashed / Attributes)
         - Undo calls FileUndoAction::validate -> detects CHANGED / OCCUPIED / IRREVERSIBLE
```

1. **进程级串行写令牌与可取消哈希（Direct Port `ops.rs:47-89`）**：
   - 采用 `WriteTurn` 封装全局 `WRITES: Mutex<()>`，保证单实例内多 Agent 的「前置校验 → 暂存 → 原子重命名 → 日志落盘」严格串行化；哈希阶段每 256 KiB 轮询 `AtomicBool` 取消标志（超时/撤销返回 `WriteError::Cancelled`），一旦进入实质变更阶段即原子跑完提交或回滚。
2. **双字段乐观锁 `Precondition`（Direct Port `mod.rs:94-110` + `state.rs:23-217`）**：
   - 任何修改、移动、删除或改权限操作 **MUST** 传递 `expect: Precondition { revision: Option<String>, content_hash: Option<String> }`（两者皆空返回 `WriteError::PreconditionRequired`）。
   - `state::disk` 计算文件全量 BLAKE3 哈希（拒绝云占位符返回 `WriteError::Placeholder`）、目录按排序子项计算 `listing_hash`、符号链接对目标路径计算哈希。
   - 若校验失败，拒绝写入并返回 `WriteError::Stale { path, current: Box<PathState> }`，携带当前真实哈希与修订号，强制调用方重新读取后再决策（并在 Agent Prompt/SKILL 约束中禁止盲目复制错误中的哈希重试）。
3. **无损冲突安全命名 `conflict_name`（Direct Port `conflict.rs:1-44`）**：
   - 创建操作（`write_file` 且无 `expect`）绝不覆盖已有文件：当 `exclusive: true` 时返回 `WriteError::Exists`；默认生成 `name (agent conflict N).ext`（`N` 从 1 递增）。
   - 正确保留文件最后一个扩展名（`notes.md` → `notes (agent conflict 1).md`，`archive.tar.gz` → `archive.tar (agent conflict 1).gz`），对目录、点文件（`.env`）和无扩展名文件（`Makefile`）后置冲突标记；并同步通知 EvoSim `merge-queue.json` 记录待人工/主 Agent 裁决冲突项。
4. **原子暂存写入与软删除回滚（Adapt `ops.rs:287-412,670-715,960-1035`）**：
   - 单次写载荷硬上限 `MAX_WRITE_BYTES = 64 MiB`，支持 `Utf8`/`Base64` 编码与带 `expect` 的字节偏移局部写（`offset`）。
   - 新字节写入同级隐藏临时文件 `StagedReceive`，提交前执行 `Subject::still_holds` + `still_inside()` 二次防竞态校验；替换与删除一律先将旧文件移入项目受控回收站（`trash::trash`），原子 rename 失败则立即 `trash::restore` 还原原文件，确保磁盘上永远不会出现半截文件或数据蒸发。
5. **Effect 操作日志与 Undo 预检（Adapt `ops.rs:1045-1089` + `undo/preflight.rs:1-120`）**：
   - 每次写入落盘后将 `Vec<Effect>`（`Created`/`Replaced`/`Moved`/`Trashed`/`Attributes`）关联 `JobId(uuid_v7)` 与 `grant_id` 写入日志表，并在 `WriteOutcome.undo` 中返回该撤销 ID。
   - 撤销操作先执行 `FileUndoAction::validate` 预检，明确拦截或告警 6 类状态码：`undo.running`、`undo.no_journal`、`undo.changed`（文件事后被改动）、`undo.occupied`（原路径已被新文件占用）、`undo.irreversible`、`undo.nothing`，仅安全反转未漂移项。

---

## Alternatives Considered

1. **在后端尝试三方文本自动合并（3-way merge）解决多 Agent 并发写冲突**
   - 缺点：对 JSON 图谱、YAML Schema 或结构化代码做无语义自动文本合并极易产生语法合法但逻辑破坏的静默错误。采用 `spacedrive` 的「乐观锁拒绝 + 冲突副本 + `merge-queue.json` 显式合并」策略更加安全可审计。
2. **仅依赖 Git worktree 隔离，不对工作区文件系统操作增加乐观锁与软删除**
   - 缺点：单个子 Agent 在自身 worktree 内仍可能误删/覆盖文件或遭遇外部进程并发修改；且未提交到 Git 的暂存资产与节点 JSON 缺乏细粒度 `undo id` 逆向能力。

---

## Consequences

- **Positive**：
  - 彻底杜绝多 CLI 并行写入时的静默覆盖、半写入损坏与不可逆删除，与 GDDWeaver 子树锁 + worktree + `merge-queue.json` 形成多层纵深防御。
  - 每个写操作均产生标准 `undo id` 与 `Effect` 序列，直接对接 B9 步骤溯源与可逆回退。
- **Negative**：
  - Agent 每次修改已有文件前须额外执行一次 `stat` 或沿用上一次 `WriteOutcome.state.content_hash`。
  - 软删除回收站目录需要配套定期清理策略防止长期占用磁盘。
- **Mitigations**：
  - 在 EvoSim MCP 工具说明（对齐 `spacedrive/core/src/service/agent_mcp/SKILL.md`）中明确告知 Agent 复用上次 `WriteOutcome.state.content_hash`，免除冗余 `stat` 调用；回收站保留策略对接 B9 Checkpoint 归档生命周期。

---

## Source-Verified Anchors

| 上游仓库 | 核验文件路径与行号 | 核心符号 |
|---|---|---|
| `spacedrive` | `core/src/ops/agent_write/mod.rs:1-313` | `MAX_WRITE_BYTES` (64 MiB), `Precondition`, `ContentEncoding`, `PathKind`, `PathState`, `WriteOutcome`, `WriteError::{Grant, Stale, PreconditionRequired, Exists, NotFound, Invalid, Placeholder, Io, Cancelled, Partial}`, `WriteFileInput`, `MoveInput`, `DeleteInput`, `SetModeInput`, `StatInput` |
| `spacedrive` | `core/src/ops/agent_write/conflict.rs:1-83` | `conflict_name`, `conflict_names`, `split` |
| `spacedrive` | `core/src/ops/agent_write/state.rs:1-296` | `Disk`, `disk`, `file_hash`, `listing_hash`, `read_until`, `check`, `stale` |
| `spacedrive` | `core/src/ops/agent_write/ops.rs:47-1089` | `WRITES`, `WriteTurn`, `write_file_in`, `move_path_in`, `delete_in`, `set_mode_in`, `restore_in`, `no_protected_descendant`, `still_inside`, `stage`, `commit`, `finish`, `journal` |
| `spacedrive` | `core/src/ops/files/undo/preflight.rs:1-120` | `FileUndoAction`, `ValidatedAction::validate`, `NO_JOURNAL`, `RUNNING`, `CHANGED`, `OCCUPIED`, `IRREVERSIBLE`, `NOTHING`, `reversals` |

---

## Compliance & Verification

1. **对应验收用例**：`TC-06`（F5 多终端并行无写冲突 + `merge-queue.json` 生效）、`TC-20`（B8/B9 冲突检测与回退）。
2. **必过单元测试（直接移植上游用例并扩展）**：
   - `conflict_name`：验证 `notes.md` → `notes (agent conflict 1).md` / `2`、`.env`、`Makefile`、目录 `v1.2`、`archive.tar.gz`。
   - `Precondition`：验证空 `expect` 触发 `PreconditionRequired`、过时 `content_hash` 或 `revision` 触发 `Stale` 并返回最新 `PathState`、目录增删子文件导致 `listing_hash` 变化。
   - `Undo Preflight`：验证写入后立即回退完全还原；若写入后外部再次篡改文件，回退预检必须上报 `undo.changed` 且不盲目覆盖外部修改。
3. **合规门禁**：遵循 Apache-2.0 §4(b)/(d)，在移植的 `evosim-fs-guard` 文件头注明去 `CoreContext` / `VolumeManager` 修改记录，并在根 `NOTICE` 保留 Spacedrive 归属（见 ADR-0001）。
