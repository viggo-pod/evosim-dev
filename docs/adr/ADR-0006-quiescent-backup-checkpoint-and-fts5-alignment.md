# ADR-0006: 静默期快照门禁、FTS5 索引对齐与双通道草稿回退

- **Status**: Accepted
- **Date**: 2026-12-23
- **EvoSim Feature IDs**: `B8`, `B9`, `F3`, `A5`
- **OpenSpec Change IDs**: `03-security-mcp-agent-write-and-checkpoints`, `02-multimodal-canvas-layout-and-search`
- **Upstream Feature Source**: `/root/codespace/docs/feature/evosim-feature-analysis.md`
- **Upstream Provenance**: `knovum` ([https://github.com/madebyzan/knovum](https://github.com/madebyzan/knovum), MIT · `main` · `d9e0bf1`, `src-tauri/src/spaces/backup.rs`, `src-tauri/src/backup/database.rs`, `src-tauri/crates/spaces-db/migrations/0001_spaces.sql`), `mind-map` ([https://github.com/wanglin2/mind-map](https://github.com/wanglin2/mind-map), MIT · `main` · `5ee941d`, `simple-mind-map/src/core/command/Command.js`, `simple-mind-map/src/core/command/KeyCommand.js`)

---

## Context

EvoSim 4.x（B8/B9）要求建立严格的「草稿态（draft）→ 提交修改（触发 5 步 AI 工作流）→ Checkpoint 固化与回退」两态生命周期，并支持前端未提交 n 步即时回退与后端已提交 Checkpoint / cache 指针回退双通道。

在本地 SQLite + FTS5 知识图谱与前端画布双侧协同中，存在三类极易引发静默数据损坏的经典缺陷：
1. **脏快照问题**：当后台仍有活跃 Workflow Run、在途 LLM 调用、待审批工具交互或未合并外部 Agent 暂存产出时直接打 Checkpoint 快照，恢复后会触发半提交副作用重放或孤儿状态。
2. **SQLite `VACUUM INTO` 致 FTS5 静默错位**：SQLite 对非 `INTEGER PRIMARY KEY` 表执行 `VACUUM INTO` 时会重排隐式 `rowid`，导致按 `rowid` 同步的 FTS5 虚拟表在快照恢复后出现幽灵结果、无法删除或报错。
3. **前端草稿态频繁操作引发历史栈爆炸与 Diff 噪声**：拖拽/属性编辑高频触发时若无节流去重与结构化节点级 Diff，将导致内存膨胀且无法向 B9 侧边栏提供精确步骤溯源。

---

## Decision

建立 **「前端 `Command.js` 草稿历史栈 + 后端 `knovum` 静默期门禁 / `VACUUM INTO` FTS5 对齐快照 / 迁移基线指纹」** 双通道一致性与回退体系：

```
  [Channel 1: Client Draft Undo/Redo (mind-map Command.js, MIT)]
   User Edits (Add/Delete/Update/Copy/Reparent) --> ReactFlow Draft Store (NOT persisted)
      |-- addHistory (throttled + JSON dedup + truncate redo branch on fork)
      |-- back(step) / forward(step) with bounds check (1-step or N-step instant undo)
      |-- pause() / recovery() for atomic batch operations
      |-- emitDataUpdatesEvent() -> lazy data_change_detail (create/update/delete per UID)
      |
      v  [User clicks "Submit Changes" (B9)]
  [Channel 2: Backend Quiescent Commit, Checkpoint & Cache Pointer (knovum, MIT)]
   1. reserve_maintenance() -> acquire admission reservations (block new background jobs)
   2. assert_quiescent(conn) -> 13-priority SQL blocker gate (abort if any active run/tool/staging)
   3. Run 5-step AI Commit Workflow (Impact -> Schema-Validated Update -> Gap -> Summary -> Index)
   4. Snapshot Checkpoint via database::snapshot():
        a) Reject symlink DB + PRAGMA integrity_check + verify _sqlx_migrations checksums
        b) VACUUM INTO <checkpoint.db>
        c) reindex_search(copy) -> rebuild FTS5 (unicode61 titles + trigram knowledge chunks)
        d) validate(copy) -> integrity_check + assert_quiescent + assert_search_aligned (rowid==id)
   5. Update backend checkpoint/cache pointer; N-step rollback validates bounds & restores cleanly
```

1. **后端静默期门禁与 13 类活跃 Blocker（Direct Port + Adapt `knovum` `spaces/backup.rs:3-125`）**：
   - 在执行 B9 Checkpoint 固化或 A5 数据库备份前，必须先通过 `reserve_maintenance()` 获取维护准入预留（阻塞新导入/打包/派生作业），并在 SQLite 连接上执行按优先级排序的 `assert_quiescent` 门禁检查，覆盖全部 13 类运行态阻塞项（映射到 EvoSim：`#1` 非终态 Workflow Run、`#2` 非终态 Step、`#3` 活跃重试租约、`#4` 在途 LLM 调用、`#5` 未决工具操作、`#6` 待 HITL 审批交互、`#7` 活跃多 CLI 会话、`#8` 待提交外部 Agent 产出、`#9` 未清空暂存/`merge-queue`、`#10–#11` 未发布/暂存媒体与生图附件、`#12` 排队/运行中富化任务、`#13` 运行中派生任务）。
   - 明确约定：**未提交的草稿态数据属于持久本地草稿，不阻断快照**。
2. **`VACUUM INTO` 后强制 FTS5 重建与零容忍对齐断言（Direct Port `knovum` `backup/database.rs:73-155` + `spaces/backup.rs:23-62`）**：
   - 全文检索采用双 FTS5 虚拟表（核验自 `0001_spaces.sql:79-85,342-350`）：
     - 结构标题表：`tokenize='unicode61'`（节点/分组标题精确与词元匹配）；
     - 知识正文表：`tokenize='trigram'`（天然支持中文 GDD 文档与代码片段零分词子串检索）。
   - 每次 `VACUUM INTO` 产出副本后，立即在副本连接上执行 `reindex_search`（清空并按副本新 `rowid` 重填两张 FTS5 表），再执行 `assert_search_aligned`（对两张主表与 FTS5 表按 `f.rowid = owner.rowid` 做 `LEFT JOIN`，验证无缺失且 `chunk_id`/`structure_node_id` 完全一致），任何不对齐立即返回 `spaces-search-index-misaligned` 拒绝发布该快照。
3. **版本化迁移基线指纹与安全前向恢复（Direct Port `knovum` `backup/database.rs:25-71`）**：
   - `fingerprint(migrations)` 对 `(version, checksum)` 计算 SHA-256 基线指纹；恢复历史 Checkpoint 时经 `restorable()` 校验其必须为当前二进制迁移链的前缀，禁止跨分支篡改库恢复，并在暂存副本执行 `upgrade()` 迁移通过后再切换，失败零污染主库。
   - 打开任何 SQLite 文件前均经 `symlink_metadata` 校验其为普通文件，拒绝符号链接数据库。
4. **前端草稿态命令历史栈与步骤溯源 Diff（Direct Port + Adapt `mind-map` `Command.js:12-259` + `KeyCommand.js:44-162`）**：
   - 剥离 `this.mindMap` 耦合，移植 `Command` 到 ReactFlow Draft Store：保留节流写入（`addHistory`）、全量 JSON 去重、分叉截断 redo 栈、`maxHistoryCount` 上限、`pause()`/`recovery()` 批量事务开关，以及带越界检查的 `back(step)`/`forward(step)` n 步回退。
   - 复用惰性 `emitDataUpdatesEvent`（无监听零开销），扩展为对 `{ nodes, edges }` 扁平映射输出 `create`/`update`/`delete` 节点级 Diff 明细，直接供给 B9 侧边栏步骤溯源与后端 cache 指针同步。
   - 移植 `KeyCommand` 焦点白名单（`editNodeClassList`）与 `save()`/`restore()` 临时快捷键栈，防止表单/终端/命令面板输入劫持 `Ctrl+Z/Y`。

---

## Alternatives Considered

1. **采用 SQLite 在线文件拷贝（`cp`）或直接恢复 WAL 文件，不做 `VACUUM INTO` 与 FTS5 校验**
   - 缺点：热拷贝容易产生损坏页面或遗漏 `-wal`/`-shm` 帧；即使改用 SQLite Online Backup API，若不执行 `assert_quiescent` 仍会捕获未终态异步 Run 导致恢复后状态撕裂。
2. **仅在后端维护每一步草稿操作历史，前端不设本地命令栈**
   - 缺点：拖拽与属性编辑每次按键都往返后端，延迟高且违反 B8「未点击提交修改不落盘、不触发后端工作流」的约束。

---

## Consequences

- **Positive**：
  - 前后端双通道回退职责清晰：未提交编辑在前端毫秒级 n 步撤销，已提交 Checkpoint 经后端静默期门禁与 FTS5 对齐保障 100% 一致可恢复。
  - 彻底根除 `VACUUM INTO` 重排 `rowid` 引起的 FTS5 隐性索引损坏。
- **Negative**：
  - 快照阶段 `reindex_search` 需全表扫描重填 FTS5，超大规模项目（数万文本块）快照耗时线性增长。
- **Mitigations**：
  - `reindex_search` 仅在离线副本连接上运行，不阻塞主库读流量；对 500 节点标准项目实测重建远低于 EvoSim `search.rebuild_budget_500 < 30s` 预算。

---

## Source-Verified Anchors

| 上游仓库 | 核验文件路径与行号 | 核心符号 |
|---|---|---|
| `knovum` | `src-tauri/src/spaces/backup.rs:1-125` | `reserve_maintenance`, `prepare_package_staging`, `reindex_search`, `assert_search_aligned`, `assert_quiescent` (13 prioritized blockers) |
| `knovum` | `src-tauri/src/backup/database.rs:1-155` | `baselines`, `fingerprint`, `restorable`, `upgrade`, `snapshot`, `validate`, `options` (no-symlink check), `validate_connection` |
| `knovum` | `src-tauri/crates/spaces-db/migrations/0001_spaces.sql:79-85,342-350,791-873` | `spaces_structure_title_fts` (`unicode61`), `spaces_knowledge_fts` (`trigram`), FTS5 sync triggers |
| `mind-map` | `simple-mind-map/src/core/command/Command.js:12-259` | `Command`, `exec`, `addHistory`, `back(step)`, `forward(step)`, `pause`, `recovery`, `emitDataUpdatesEvent` (`data_change_detail`) |
| `mind-map` | `simple-mind-map/src/core/command/KeyCommand.js:4-248` | `KeyCommand`, `defaultEnableCheck`, `editNodeClassList`, `save`, `restore` |

---

## Compliance & Verification

1. **对应验收用例**：`TC-04`（F3 索引增量更新与 500 节点重建 <30s）、`TC-20`（B8 草稿不落盘 + B9 Diff 记录/步骤溯源/前端与后端 cache 指针回退/越界拦截）。
2. **必过自动化测试**：
   - 分别注入 13 类活跃 blocker 中的每一类，断言 `assert_quiescent` 按优先级顺序返回对应 `spaces-backup-not-quiescent` 错误；而写入未提交草稿时不阻断快照。
   - 构造删改后存在空洞 rowid 的 SQLite 库，执行 `VACUUM INTO`：验证不调用 `reindex_search` 时 `assert_search_aligned` 必然捕获错位，调用 `reindex_search` 后 `assert_search_aligned` 通过且全文检索命中完整。
   - 前端草稿栈执行 5 步编辑后调用 `back(3)` / `forward(2)` / `back(99)`，断言越界拦截生效且 `data_change_detail` 准确列出增删改节点 UID。
3. **合规门禁**：`knovum` 与 `mind-map` 均为 MIT 许可，按 ADR-0001 保留版权声明即可。
