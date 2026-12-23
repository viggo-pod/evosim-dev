# Proposal: 03-security-mcp-agent-write-and-checkpoints

## Why

在多 Agent 并行协同与企业协作场景下，若缺乏检索期权限下推、文件写并发乐观锁、受保护路径防逃逸黑名单与静默期快照门禁，将导致三大高危失效：无权数据泄漏至 LLM 上下文、多 Agent 并发静默覆写仓库敏感文件、热快照捕获脏状态或 `VACUUM INTO` 导致 FTS5 索引错位。本变更一次性封堵安全授权、并发写保护与草稿-提交-回退闭环。

## What Changes

### In Scope
- **关联 EvoSim 功能编号与版本层**：
  - `RBAC`（4.x 六角色权限体系：访客/成员/审计员/设计师/开发者/管理员）
  - `C16`（5.x 检索权限护栏：检索层按 `governance.accessLevel` 强制过滤 + 五档操作授权 + HITL 逐次确认审批门）
  - `B11`（4.x 多模型管理 Admin Panel、租户多模型注册表、配额/访问码与加密 BYOK）
  - `F5`（2.x 多 Agent 并行与多 CLI 协同：子树锁定 + worktree 隔离 + 合并队列 + 能力标签/推荐不强制 + 失败重试 2 次降级单 Agent + 三模型分层 + `AgentStrategy` 预留 + 乐观锁/冲突安全命名/保护路径黑名单）
  - `B8`（4.x 用户自定义节点草稿态编辑与冲突检测）
  - `B9`（4.x 提交修改 5 步 AI 工作流、Quiescent Backup 13 类 blocker 静默门禁、FTS5 重建对齐、Canonical Diff 与前后端双通道 Checkpoint 回退）
- 建立零 Tauri 耦合的 `evosim-auth`、`evosim-fs-guard`、`evosim-storage-sqlite` 与 `evosim-mcp-gateway` 核心安全组件。

### Out of Scope
- 工作流 DAG 编排执行与推演引擎（归属 `04-orchestration-simulation-and-llm-judge`）。
- 编辑器创造模式组件 CRUD 与插件生态（归属 `05-evolution-roles-bridge-plugins-and-memory`）。
- 任何 `tagspacespro/` 或 `@tagspacespro/*` 商业模块（永久禁止）。

## Capabilities

### New Capabilities
- `security-rbac-mcp-guardrails`: 定义六角色 RBAC × 数据可见范围 × 五档操作授权三维模型、Space Grant 与 Dual-Mode MCP 鉴权、`authority_epoch` 纪元围栏、Fail-Closed 审计、非 loopback 强制 TLS 与限流预算、检索期权限下推（C16）及 B11 多模型 Admin Panel 与加密 BYOK。
- `multi-agent-parallel-collab`: 定义主/子 Agent 子树锁定、worktree 隔离、合并队列、多 CLI 协同与能力标签（推荐不强制、失败重试 2 次降级）、`AgentStrategy` 预留，以及 `expect.content_hash` 乐观锁、`conflict_name()`、受保护路径黑名单与 `undo id` 并发写防御。
- `draft-commit-checkpoint`: 定义客户端草稿态节点编辑（B8）、提交修改 5 步 AI 工作流、13 类 blocker 静默期快照门禁、`VACUUM INTO` 后 FTS5 重建双向断言、Canonical Diff 步骤溯源、前端命令栈回退与后端 cache 指针 n 步回退及预检验证（B9）。

### Modified Capabilities
- 无。

## 4-Repo Reuse & License Compliance

> **上游需求基线**：`/root/codespace/docs/feature/evosim-feature-analysis.md`（`RBAC`、`C16`、`B11`、`F5`、`B8`、`B9`、`TC-06`/`17`/`20`/`22`）

| 上游仓库 | GitHub 上游地址 | 许可证 | 复用策略 | 核验源码锚点 | 合规义务 |
|---|---|---|---|---|---|
| `knovum` (`main` · `d9e0bf1`) | [https://github.com/madebyzan/knovum](https://github.com/madebyzan/knovum) | **MIT** | `Direct Port` + `Adapt` | `src-tauri/crates/spaces-db/src/authorization/{mod.rs,grant.rs,scope.rs}`、`src-tauri/src/spaces/agent_mcp_server/{session_mode.rs,access.rs}`、`src-tauri/src/spaces/actions/discovery/policy.rs`、`src-tauri/src/local_gateway/{mcp_routes.rs,audit.rs}`、`src-tauri/src/spaces/backup.rs:1-125`、`src-tauri/src/backup/database.rs:1-155` | 保留原 MIT `LICENSE` 与版权声明；替换 `Knovum` 产品标识 |
| `spacedrive` (`main` · `c3523cc`) | [https://github.com/spacedriveapp/spacedrive](https://github.com/spacedriveapp/spacedrive) | **Apache-2.0** | `Direct Port` + `Adapt` | `core/src/ops/grants/{authorize.rs:1-450,protect.rs:1-313,scope.rs:1-250,audit.rs:1-160}`、`core/src/ops/agent_write/{mod.rs,ops.rs,conflict.rs,state.rs}`、`core/src/ops/files/undo/preflight.rs:1-120`、`core/src/service/agent_mcp/{mod.rs:107-243,limits.rs:15-160}` | 保留 `LICENSE`、`NOTICE` 及 §4(b) 修改说明；替换 `x-spacedrive-*` 头为 `x-evosim-*`；迁移到 `axum 0.8` + `sqlx 0.9` |
| `mind-map` (`main` · `5ee941d`) | [https://github.com/wanglin2/mind-map](https://github.com/wanglin2/mind-map) | **MIT** | `Direct Port` + `Adapt` | `simple-mind-map/src/core/command/Command.js:12-259`（`back(step)`/`forward(step)`/`pause`/`recovery`/`data_change_detail`）、`simple-mind-map/src/plugins/Cooperate.js:13-284`、`simple-mind-map/src/plugins/RichText.js:46-884` | 保留原 MIT `LICENSE` 与版权声明 |
| `tagspaces` Core (`develop` · `c5c3aac`) | [https://github.com/tagspaces/tagspaces](https://github.com/tagspaces/tagspaces) | **AGPL-3.0 Core** | `Direct Port` | `src/renderer/services/secure-crypto.ts:157-250`（PBKDF2 600k + AES-256-GCM）、`src/renderer/services/export-import-validators.ts:303-368`（`evaluatePasswordStrength`） | **零 `tagspacespro/` 污染**：严禁引入 `tagspacespro/`、`@tagspacespro/*`、`Pro.UI.SetupTOTPDialog` 等；遵守 AGPL-3.0 §13 |

## Acceptance Criteria & Test Coverage

- **TC-06（F5）**：多终端并行生成无写冲突（子树锁 + worktree 隔离生效）；`merge-queue.json` 清空后方进入代码生成；多 CLI 能力标签推荐不强制；CLI 失败重试 2 次后降级单 Agent；乐观锁失配返回 `Stale`；受保护路径与符号链接逃逸全部拦截。
- **TC-17（C16 部分）**：访客角色检索/LLM 问答零泄漏无权本体对象；检索期即按 `governance.accessLevel` 过滤；五档操作授权与逐次确认审批门生效。
- **TC-20（B8-B9 部分）**：草稿态编辑不落盘且检测并发版本冲突；提交触发 5 步 AI 工作流；存在活跃 Run/工具/审批等 13 类 blocker 时拒绝快照；`VACUUM INTO` 后 FTS5 双向校验通过；前端 `Command` 栈与后端 cache 指针支持单步/n 步回退并拦截越界与文件漂移。
- **TC-22（B11 部分）**：`/admin` 多模型注册表按租户隔离、配额/访问码与加密 BYOK 生效。

## Impact

- 新增 Rust crates：`crates/evosim-auth/`、`crates/evosim-fs-guard/`、`crates/evosim-storage-sqlite/`、`crates/evosim-mcp-gateway/`。
- 所有写入路径强制收敛经 `evosim-fs-guard`，所有检索与 MCP 调用强制收敛经 `evosim-auth`。
