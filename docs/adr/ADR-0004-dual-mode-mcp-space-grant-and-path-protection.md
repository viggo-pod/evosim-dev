# ADR-0004: 双模式 MCP、Space Grant、纪元围栏与受保护路径黑名单

- **Status**: Accepted
- **Date**: 2026-12-23
- **EvoSim Feature IDs**: `RBAC`, `C16`, `A5`, `F4`, `B3`, `B11`
- **OpenSpec Change IDs**: `03-security-mcp-agent-write-and-checkpoints`, `05-evolution-roles-bridge-plugins-and-memory`
- **Upstream Feature Source**: `/root/codespace/docs/feature/evosim-feature-analysis.md`
- **Upstream Provenance**: `knovum` ([https://github.com/madebyzan/knovum](https://github.com/madebyzan/knovum), MIT · `main` · `d9e0bf1`, `src-tauri/crates/spaces-db/src/authorization/`, `src-tauri/src/spaces/agent_mcp_server/`, `src-tauri/src/local_gateway/`), `spacedrive` ([https://github.com/spacedriveapp/spacedrive](https://github.com/spacedriveapp/spacedrive), Apache-2.0 · `main` · `c3523cc`, `core/src/ops/grants/`, `core/src/service/agent_mcp/`)

---

## Context

EvoSim 同时面临三类高敏感安全边界：
1. **数据层权限护栏（C16 + 六角色 RBAC）**：必须严格落实 Palantir OAG「人类不可见 → AI 不可见」原则，确保访客或低权角色的问答与检索在数据入口层即过滤无权本体对象，而非生成后再清洗；并叠加五档操作授权（逐次确认/仅规划/自动接受编辑/智能批准/完全访问）。
2. **内外双面 MCP 暴露（A5 / F4）**：既要为内部受控 Agent 回合提供工具面，又要向外部 IDE/Agent 客户端提供受限 Streamable HTTP MCP 接入，防止越权跨项目读取、未授权删除、Token 撤销延迟生效或洪泛刷爆配额。
3. **本地代码与配置防毁坏（F5 / C16）**：允许 Agent 写项目工作区时，必须杜绝符号链接路径逃逸、TOCTOU 替换与覆盖 `.git`、`AGENTS.md`、`CLAUDE.md`、`.env*`、`.github/workflows/**` 等高危文件。

---

## Decision

融合 **`knovum` 逻辑空间授权与 `rmcp 3.9` 双模式 MCP 服务** 与 **`spacedrive` 零缓存验权、纪元围栏、Fail-Closed 审计、路径防逃逸黑名单及传输层纵深防御**，构建统一 `evosim-auth` + `evosim-mcp-gateway` 安全底座：

```
  Incoming Request (Internal AgentTurn OR External MCP / Orchestration API)
        |
        v
  [1. Transport & Host/Origin Gate (spacedrive + knovum)]
        - Reject wildcard bind (0.0.0.0 / ::); Non-loopback REQUIRES TLS 1.2/1.3
        - DenyAll Origin + Host match; Non-loopback network requests -> ReadOnly
        - Unauthenticated MCP probe -> RFC 9728 WWW-Authenticate (no lockout pollution)
        |
        v
  [2. Zero-Cache Grant Auth & Epoch Fence (knovum + spacedrive)]
        - Load AuthorizationContext fresh per request (no revocation cache!)
        - Check valid_until, revoked_at, RunScope (Space vs Application), RBAC role
        - Check authority_epoch: retire old signed token / fence stale write epoch
        - ExternalMcpPolicy::allows_action(metadata) -- NO hardcoded action allowlists
        |
        v
  [3. Per-Grant Limits & Fail-Closed Audit (spacedrive)]
        - Token Bucket (10 rps / burst 30) + Concurrency (4/grant, 32 total) + ByteWindow (256 MiB/h)
        - Write grant_audit row BEFORE serving; if audit write fails -> REFUSE (Fail-Closed)
        - High-frequency floods (UnknownToken / LockedOut / RateLimited) -> per-minute tally table
        |
        v
  [4. Domain / Path Containment & Retrieval Pushdown]
        - Graph/Search: pushdown space_id + governance.accessLevel + not_under/except_under
        - Filesystem:   scope::resolve (reject .. & dangling symlinks, inode check)
                        + contain::reach_beneath + Protection blacklist (fold HFS+/NTFS/8.3)
```

1. **统一 Space Grant 与三维授权模型（Adapt `knovum` `src-tauri/crates/spaces-db/src/authorization/` + `src-tauri/src/spaces/actions/discovery/policy.rs`）**：
   - 移植 `Principal { kind: PrincipalKind::{User, BuiltinAgent, ExternalAgent}, id }`、`RunScope::{Space { space_id }, Application}` 与 `AuthorizationContext`（含 `read_space_ids`、`write_space_ids`、`action_ids`、`valid_until`、`revoked_at`），扩展绑定 EvoSim **六角色 RBAC**（访客/成员/审计员/设计师/开发者/管理员）、**`governance.accessLevel`** 与 **五档操作授权**（`ConfirmEach` / `PlanOnly` / `AutoAcceptEdit` / `SmartApprove` / `FullAccess`）。
   - 强制所有入口经过四道显式门禁：`require_read`、`require_action`、`require_write_target`（跨项目双边授权）与 `require_run_control`（严格校验 Run 归属同一主体）。
   - 外部 MCP 客户端采用 `McpSessionMode::{AgentTurn, ExternalClient(ExternalMcpPolicy)}`：依据 Action 元数据（`category`/`impact`/`execution_mode`/`scope`）及显式 `allow_delete: bool` 投影可见工具；`McpServicePool` 按 `policy_digest` 缓存 `StreamableHttpService`，策略变更立即通过 `CancellationToken` 取消并驱逐旧会话。
2. **零缓存实时验权与 `authority_epoch` 纪元围栏（Adapt `spacedrive` `ops/grants/authorize.rs`）**：
   - 每次请求均实时查询 Grant 撤销与过期状态，确保撤销在下一请求毫秒级生效。
   - 引入 `authority_epoch`：每当项目权限移交或角色降权时递增空间纪元，历史签名令牌立即触发 `GrantError::Superseded`，过期纪元写请求触发 `GrantError::StaleEpoch`。
3. **Fail-Closed 审计与抗洪泛计数（Adapt `spacedrive` `ops/grants/audit.rs` 替代 `knovum` 500 行上限日志）**：
   - 所有命中已知 Grant 的允许/拒绝决策必须在响应发送前完成审计表落盘；**审计落盘失败则强制拒绝服务（Fail-Closed）**，不返回任何受保护数据。
   - 保留 1,000,000 行或 30 天滚动裁剪，针对未知令牌、IP 锁定与触发限流的高频探测改写入分钟级 `grant_audit_tally` 聚合表防日志表写爆。
4. **受保护路径黑名单与多文件系统防绕过折叠（Direct Port `spacedrive` `scope.rs` + `protect.rs`）**：
   - 全局硬保护名 `PROTECTED_NAMES`：`[".git", "AGENTS.md", "CLAUDE.md", "SKILL.md"]`（含 Windows 8.3 短名 `git~1`/`agents~N.md`/`claude~N.md`）。
   - 默认保护 Glob `DEFAULT_PATTERNS`：`["GEMINI.md", "AGENT.md", ".cursor/rules/**", ".github/workflows/**", ".env*"]`。
   - 支持每个 EvoSim 项目追加最多 `MAX_PATTERNS = 100` 条自定义保护规则，且嵌套目录保护单调继承（内层只能加强、不可削弱），`dir/**` 同时锁死 `dir` 防重命名绕过。
   - 通过 `scope::fold()` 剥离 NTFS ADS（`:`）、HFS+ 不可见 Unicode 码点与 Windows 尾部点/空格；通过 `scope::resolve()` + `same_file::is_same_file` + 句柄打开复验彻底阻断符号链接逃逸与目录交换攻击。
5. **MCP 传输层安全与资源预算（Direct Port `spacedrive` `agent_mcp/{mod.rs, limits.rs}`）**：
   - 禁止通配符绑定（`0.0.0.0` / `::`）；非 loopback 地址必须配置 TLS 1.2/1.3（`rustls` + `ring`）；远程非直连默认强制只读。
   - 强制实施 `Limits`（每 Grant 4 会话、4 并发、全局 32 并发、10 req/s 突发 30 令牌桶、256 MiB/h 出站字节预算、30s 单调用超时、20 次/分认证失败锁定 5 分钟、重型 `grep` 互斥独占）。

---

## Alternatives Considered

1. **仅移植 `knovum` 授权与 `local_gateway/audit.rs`，不引入 `spacedrive` 路径保护与审计**
   - 缺点：`knovum` 审计日志硬上限 500 行（`MAX_AUDIT_ROWS = 500`）且写入失败仅 `log::warn!`（Fail-Open），不满足企业级合规审计要求；且 `knovum` 缺乏面向代码工作区的 `.git`/`AGENTS.md`/`.env*` 折叠防护与 `authority_epoch`。
2. **仅使用 JWT 无状态验权 + LLM 输出后置脱敏过滤**
   - 缺点：无法立即撤销泄露凭证；后置脱敏违反 C16「人类不可见 → AI 不可见」架构红线，存在 Prompt 注入侧信道泄露风险。

---

## Consequences

- **Positive**：
  - 逻辑图谱域权限与物理代码工作区防护合二为一，彻底消除检索越权、凭证撤销延迟、日志静默丢失与 Agent 改毁仓库关键文件的四大高危隐患。
- **Negative**：
  - Fail-Closed 审计与零缓存验权为每次请求增加 1–2 次 SQLite 读写往返，需要合理配置 WAL 模式与索引。
- **Mitigations**：
  - 在 `spaces_authorization_grants` 与 `grant_audit` 上建立覆盖索引，采用 `TRIM_EVERY = 1000` 采样裁剪而非每次写入扫描裁剪；对无状态高频探测走 `grant_audit_tally` 聚合更新。

---

## Source-Verified Anchors

| 上游仓库 | 核验文件路径与行号 | 核心符号 |
|---|---|---|
| `knovum` | `src-tauri/crates/spaces-db/src/authorization/{mod.rs:1-74, grant.rs:1-130, scope.rs:1-239}` | `AuthorizationContext`, `Principal`, `PrincipalKind`, `RunScope`, `require_read`, `require_run_control`, `ensure_external_agent_grant`, `load_grant` |
| `knovum` | `src-tauri/src/spaces/agent_mcp_server/{mod.rs:1-223, access.rs:1-79, session_mode.rs:1-50}` | `SpaceMcpServer`, `McpSessionMode`, `authorize_read`, `authorize_write`, `authorize_run_control`, `require_space` |
| `knovum` | `src-tauri/src/spaces/actions/discovery/policy.rs:1-82`, `src-tauri/src/local_gateway/mcp_routes.rs:36-297` | `ExternalMcpAccessLevel`, `ExternalMcpPolicy::allows_action`, `McpServicePool`, `handle_mcp_request`, `unauthorized_with_challenge` |
| `spacedrive` | `core/src/ops/grants/{authorize.rs:1-450, audit.rs:1-160, protect.rs:1-313, scope.rs:1-250}` | `authorize`, `Access`, `retire`, `fence`, `Decision`, `AuditResult`, `TallyKind`, `RETENTION_ROWS`, `Protection`, `PROTECTED_NAMES`, `DEFAULT_PATTERNS`, `scope::resolve`, `scope::fold`, `protected_component` |
| `spacedrive` | `core/src/service/agent_mcp/{mod.rs:107-243, limits.rs:15-160}` | `listen_addr`, `transport`, `tls_config`, `Limits`, `Bucket`, `ByteWindow` |

---

## Compliance & Verification

1. **对应验收用例**：`TC-17`（C16 无权对象绝不进入检索结果）、`TC-15`（A5 导出与 MCP 安全暴露）、`TC-22`（B11 按角色开放管理面板）。
2. **核心安全测试矩阵**：
   - 访客角色发起 F3/C19 检索或 `search_nodes` MCP 调用时，断言 `governance.accessLevel` 高于访客的对象在 SQL/向量查询阶段即被过滤，零条命中返回。
   - 撤销 Grant 或递增 `authority_epoch` 后，下一次请求立即返回 `401` / `GrantError::Revoked` / `Superseded`。
   - 模拟审计表只读/写入失败，验证受保护读/写请求均被 Fail-Closed 拒绝而非静默放行。
   - 针对 `.git/config`、`.g\u{200c}it`、`AGENTS.md`、`agents~1.md`、`.ENV.local`、`sub/.github/workflows/ci.yml` 及指向工作区外的符号链接执行写/移/删测试，全部必须返回 `Protected` 或 `Escape` 错误。
3. **合规门禁**：遵循 ADR-0001 保留 `knovum` MIT 与 `spacedrive` Apache-2.0 声明并替换 `x-spacedrive-*` / `"knovum"` 标识。
