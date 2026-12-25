# Design: 03-security-mcp-agent-write-and-checkpoints

## Context

Change 03 是 EvoSim 安全与可靠性核心，需要同时整合 `knovum` 的逻辑域授权/静默快照/MCP 服务与 `spacedrive` 的文件系统防逃逸/受保护路径黑名单/乐观锁并发写/Fail-Closed 审计，并在前端融合 `mind-map` `Command.js` 草稿历史栈与 `tagspaces` Core `secure-crypto.ts` BYOK 加密。

## Goals / Non-Goals

**Goals:**
- 将全部安全边界单点收敛到 `evosim-auth`、`evosim-fs-guard`、`evosim-storage-sqlite` 与 `evosim-mcp-gateway` 四个零 Tauri 耦合 Rust crate。
- 严格落实 C16「人类不可见 → AI 不可见」，通过 `IndexScope` 与 `Space Grant` 在 `evosim-search` 查询前下推过滤。
- 通过 `reserve_maintenance()` + 13 项 `assert_quiescent` + `VACUUM INTO` + `reindex_search` + `assert_search_aligned` 根治 SQLite/FTS5 脏快照与行号漂移。
- 落地前后端双通道 Checkpoint 回退（前端 `Command.js` 节流去重快照栈 + 后端 cache 指针 & `Effect`/`FileUndoAction` 预检）。

**Non-Goals:**
- 不实现 n8n DAG 拓扑执行逻辑本身（由 Change 04 实现，本变更仅定义 `assert_quiescent` 对其运行态表的只读检查接口）。
- 不实现外部 RAG 存储或 spec2agent 容器管理（由 Change 05 实现）。

## Architecture

```text
+-------------------------------------------------------------------------------+
|                    Client / External MCP / Multi-Agent CLI                    |
|  +---------------------------+      +--------------------------------------+  |
|  | Web Draft Store (B8/B9)   |      | External MCP / Multi-CLI Agents (F5) |  |
|  | - Command.js Undo Stack   |      | - Subtree Lock + git worktree        |  |
|  | - data_change_detail Diff |      | - AgentStrategy + 2x Retry Fallback  |  |
|  | - secure-crypto BYOK (B11)|      | - Bearer / OAuth RFC 9728 + TLS      |  |
|  +-------------+-------------+      +------------------+-------------------+  |
+----------------|---------------------------------------|----------------------+
                 | base_revision + mutation_id           | Bearer/OAuth + expect.content_hash
                 v                                       v
+-------------------------------------------------------------------------------+
|            evosim-mcp-gateway (axum 0.8 + rmcp 3.9 + TLS + Limits)            |
|  OriginPolicy::DenyAll -> validate_host -> Auth -> Bucket/ByteWindow Limits   |
+---------------------------------------+---------------------------------------+
                                        |
                                        v
+-------------------------------------------------------------------------------+
|               evosim-auth (Zero-Cache Real-Time Authorization)                |
|  - knovum AuthorizationContext + ExternalMcpPolicy (AgentTurn / External)     |
|  - 6-Role RBAC x accessLevel x 5-Tier Approval (HITL) + authority_epoch       |
|  - spacedrive Fail-Closed grant_audit + grant_audit_tally (1M rows / 30d)     |
+---------------------+-----------------------------------+---------------------+
                      | IndexScope pushdown               | Authorized write
                      v                                   v
+---------------------------------------+   +-----------------------------------+
| evosim-storage-sqlite (B9 Checkpoint) |   | evosim-fs-guard (F5 Write Guard)  |
| - reserve_maintenance()               |   | - WriteTurn + Precondition (Stale)|
| - assert_quiescent() [13 blockers]    |   | - scope::resolve + fold + symlink |
| - VACUUM INTO -> reindex_search()     |   | - Protection blacklist (.git etc) |
| - assert_search_aligned() (FTS5)      |   | - conflict_name() + StagedReceive |
| - migration SHA-256 fingerprint       |   | - trash::trash + Effect + Preflight|
+---------------------------------------+   +-----------------------------------+
```

## Decisions

1. **双源权限与审计互补融合（`evosim-auth`）**：
   - 采用 `knovum/src-tauri/crates/spaces-db/src/authorization/{mod.rs,grant.rs,scope.rs}` 的 `AuthorizationContext`、`PrincipalKind`、`RunScope`、`require_run_control` 与 `ExternalMcpPolicy::allows_action` 承担逻辑域授权与 MCP 工具元数据投影；
   - 叠加 `spacedrive/core/src/ops/grants/{authorize.rs,audit.rs}` 的零缓存实时验权、`authority_epoch` 纪元围栏及 **Fail-Closed 审计写入**（审计落盘失败即拒服 + 分钟级聚合计数表 `grant_audit_tally` 防日志洪泛）。
2. **MCP 传输层安全（`evosim-mcp-gateway`）**：
   - 主体采用 `knovum` 的 `rmcp 3.9` + `axum 0.8` + `McpServicePool`（按 `policy_digest` 变更立即 `CancellationToken::cancel()` 热驱逐），移植 `spacedrive/core/src/service/agent_mcp/{mod.rs,limits.rs}` 的硬安全检查（禁止 `0.0.0.0`/`::`、非 loopback 强制 TLS 1.2/1.3、仅 loopback 允许写、`Bucket` 令牌桶 + `ByteWindow` 每小时字节预算 + 失败 IP 锁定）并统一将 `x-spacedrive-*` 替换为 `x-evosim-*`。
3. **文件系统并发写隔离（`evosim-fs-guard`）**：
   - 直接移植 `spacedrive/core/src/ops/grants/{scope.rs,protect.rs}` 与 `ops/agent_write/{conflict.rs,state.rs}`，适配 `ops.rs` 与 `undo/preflight.rs`：强制 `expect.content_hash`、拒绝符号链接逃逸与 NTFS/HFS+ 不可见字符/8.3 短名绕过、先 `trash::trash` 再原子 rename、`Effect` 日志记录并返回 `undo id`。
4. **13 类静默期门禁与 FTS5 双向校验（`evosim-storage-sqlite`）**：
   - 直接移植 `knovum/src-tauri/src/spaces/backup.rs:1-125` 与 `backup/database.rs:1-155`，将 13 类 blocker 映射到 EvoSim 的 F4 Run/Step、LLM 调用、未决工具、C16 HITL 待审批、F5 活跃外部 CLI、`merge-queue.json` 暂存产出、C4 生图附件与后台索引任务；快照后强制重建 `unicode61`/`trigram` FTS5 并执行 `assert_search_aligned` 与迁移基线 SHA-256 指纹校验。
5. **前端草稿撤销栈与 BYOK 加密**：
   - 移植 `mind-map/simple-mind-map/src/core/command/Command.js:12-259` 解耦为 ReactFlow Draft Store（节流去重、`back(step)`/`forward(step)`、`pause()`/`recovery()`、惰性 `data_change_detail`），与后端 cache 指针 n 步回退及 Canonical Diff 严格对齐；
   - 移植 `tagspaces` Core `secure-crypto.ts:157-250`（PBKDF2 600k + AES-256-GCM，降级 CBC+HMAC）与 `evaluatePasswordStrength` 保护 B11 BYOK 密钥。

## Risks / Trade-offs

- **风险 1（静默期频繁阻断）**：若后台富化或长时 Agent 会话常驻，用户点击快照可能被 blocker 12/13 拦截。缓解：按优先级清晰提示具体 blocker 类型与关联任务 ID，并允许用户一键暂停后台作业后重试，同时保留“未提交前端草稿不阻断快照”语义。
- **风险 2（单进程 `WriteTurn` 串行瓶颈）**：`spacedrive` 的进程级写互斥锁在高并发大文件哈希时可能阻塞其他写请求。缓解：在获取 `WriteTurn` 前于 `spawn_blocking` 中完成可取消哈希计算，持锁窗口严格限制在 `still_holds` 复验与原子 rename 毫秒级区间。
- **风险 3（Windows 句柄隔离差异）**：遵循 `spacedrive` 策略，在缺乏句柄隔离的 Windows 宿主上默认禁止非 loopback 写监听，需跨机访问时统一走容器/Linux 控制面 mTLS 网关。

## Migration / Compatibility

- `evosim-storage-sqlite` 的迁移基线指纹 `restorable()` / `upgrade()` 保证历史备份只能前向升级、拒绝降级或篡改分支，支持本地 / WebDAV / S3 多端备份恢复且迁移器幂等可重跑。
