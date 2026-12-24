# Tasks: 03-security-mcp-agent-write-and-checkpoints

## 1. Contracts & Authorization Schemas

- [ ] 1.1 定义六角色 RBAC、五档操作授权、`SpaceGrant`、`ExternalMcpPolicy`、`Precondition`、`WriteOutcome`、`Effect`、`QuiescentBlocker` 与 `CheckpointDiffStep` 的 Rust/TS 双向契约（`ts-rs 12`）。
- [ ] 1.2 定义 B11 多模型注册表（按 `(tenant_id, provider_name, provider_type)` 隔离）、配额与加密 BYOK 凭据 Schema。

## 2. Rust Core: Auth, FS Guard, Quiescent Storage & MCP Gateway

- [ ] 2.1 创建 `crates/evosim-auth/`：适配 `knovum` `spaces-db/src/authorization/{mod.rs,grant.rs,scope.rs}` 与 `ExternalMcpPolicy::allows_action`，融合 `spacedrive` `grants/{authorize.rs,audit.rs}` 实现零缓存实时验权、`authority_epoch` 围栏、Fail-Closed `grant_audit` + `grant_audit_tally` 及 C16 检索期 `IndexScope` 权限下推。
- [ ] 2.2 创建 `crates/evosim-fs-guard/`：直接移植 `spacedrive` `grants/{scope.rs,protect.rs}` 与 `agent_write/{conflict.rs,state.rs}`，适配 `ops.rs` 与 `undo/preflight.rs`（`WriteTurn`、`expect.content_hash` 乐观锁、`conflict_name`、`StagedReceive`、`trash::trash`、`Effect` 日志、`CHANGED`/`OCCUPIED`/`IRREVERSIBLE` 撤销预检），文件头注明 Apache-2.0 §4(b) 修改说明。
- [ ] 2.3 创建 `crates/evosim-storage-sqlite/`：移植 `knovum` `spaces/backup.rs:1-125` 与 `backup/database.rs:1-155`，实现 `reserve_maintenance()`、13 类 blocker 优先队列 `assert_quiescent`、`VACUUM INTO` 后 `reindex_search` + `assert_search_aligned` 双向校验及迁移基线 SHA-256 指纹 `restorable()`/`upgrade()`。
- [ ] 2.4 创建 `crates/evosim-mcp-gateway/`：基于 `axum 0.8` + `rmcp 3.9` 移植 `knovum` `SpaceMcpServer` + `McpServicePool` + RFC 9728 OAuth，融合 `spacedrive` `service/agent_mcp/{mod.rs,limits.rs}` 实现禁 wildcard、非 loopback 强制 TLS、令牌桶 `Bucket` 与每小时 `ByteWindow` 字节预算，清理所有上游品牌与 `x-spacedrive-*` 头名。

## 3. Multi-Agent Collaboration, Draft Store & B11 Admin Panel

- [ ] 3.1 实现 F5 子树锁定（`lock/*.lock`）、worktree 隔离、基线快照、`merge-queue.json` 合并队列、多 CLI 能力标签（`AgentStrategy` 预留，推荐不强制）、2 次失败重试降级单 Agent 及三模型（主/规划/快）分层路由。
- [ ] 3.2 移植 `mind-map` `Command.js:12-259` 打造 B8/B9 ReactFlow 草稿态编辑器与撤销/重做栈（`back(step)`/`forward(step)`/`pause`/`recovery`/`data_change_detail`），对接 `base_revision` 冲突检测、5 步提交 AI 工作流、Canonical Diff 步骤溯源侧边栏及后端 cache 指针 n 步回退。
- [ ] 3.3 在 `packages/web/src/vendor-agpl/tagspaces-core/` 移植 `secure-crypto.ts:157-250` 与 `evaluatePasswordStrength`，实现 B11 `/admin` 多模型/配额/访问码管理与加密 BYOK（按 RBAC 角色控制面板访问）。

## 4. Compliance & Verification Gates

- [ ] 4.1 运行零 `tagspacespro/` 污染与商标清理门禁：
  ```bash
  ! grep -rnE "tagspacespro|@tagspacespro|SetupTOTPDialog|x-spacedrive-" packages/ crates/ package.json Cargo.toml
  ```
- [ ] 4.2 执行 **TC-06** 与 `evosim-fs-guard` 单测：验证 `conflict_name` 扩展名/点文件/目录处理、`Precondition` 过期返回 `Stale`、Unicode 不可见字符/8.3 短名/符号链接绕过保护路径被全部拒绝、多 CLI 子树锁与 2 次失败降级。
- [ ] 4.3 执行 **TC-17（C16）** 与 `evosim-auth`/`evosim-mcp-gateway` 单测：验证访客检索零泄漏、`authority_epoch` 围栏、审计写入失败 Fail-Closed、wildcard/无 TLS 非 loopback 启动拒服。
- [ ] 4.4 执行 **TC-20（B8-B9）** 与 **TC-22（B11）** 测试：验证 13 类 blocker 阻断快照、`VACUUM INTO` 后 FTS5 对齐断言、前端/后端 n 步回退与越界/漂移拦截、`/admin` 多模型与加密 BYOK。

## 5. 评审回填（未闭合，本 Change 不可归档）

- [x] 5.1 冲突副本落盘并追加 `merge-queue.json`。`open_worktree` 建立 `worktrees/<agent>/`。不调用 git。
- [x] 5.2 审计表写入失败时，已认证请求拒绝。
- [ ] 5.3 会话池、内存双工和 Bearer 挑战已有。没有发牌服务器，也没有监听套接字。不得据此勾掉 Dual-Mode MCP。
- [x] 5.4 五步提交在结构合法时逐步执行。结构校验失败时停住。
- [x] 5.5 快照受四把维护锁保护，并拒绝符号链接数据库。

