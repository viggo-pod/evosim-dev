# EvoSim Architecture Decision Records (`docs/adr/`)

本目录承载 EvoSim 规范与工程底座的全部架构决策记录（ADR）。所有 ADR 遵循终态本体原则（Zero Delta Bleed），记录经一手源码核验后确立的不可违背架构边界、选型权衡与验证门禁。任何 OpenSpec 变更若需突破下列决策，**MUST** 先立项新的 Superseding ADR 并经评审批准。

---

## 上游需求基线与四仓权威源码源

- **上游需求基线文档**：`/root/codespace/docs/feature/evosim-feature-analysis.md`

| 仓库标识 | 上游 GitHub 仓库 | 分支 / Commit | 许可证 | 本地核验路径 |
|---|---|---|---|---|
| `knovum` | [https://github.com/madebyzan/knovum](https://github.com/madebyzan/knovum) | `main` · `d9e0bf1` | MIT | `/root/codespace/source-code/knowledge-graphs/knovum` |
| `spacedrive` | [https://github.com/spacedriveapp/spacedrive](https://github.com/spacedriveapp/spacedrive) | `main` · `c3523cc` | Apache-2.0 | `/root/codespace/source-code/dev-tools-verticals/spacedrive` |
| `mind-map` | [https://github.com/wanglin2/mind-map](https://github.com/wanglin2/mind-map) | `main` · `5ee941d` | MIT | `/root/codespace/source-code/editors-charts/mind-map` |
| `tagspaces` | [https://github.com/tagspaces/tagspaces](https://github.com/tagspaces/tagspaces) | `develop` · `c5c3aac` | AGPL-3.0 Core / `@tagspaces/*` MIT（**排除 `tagspacespro/`**） | `/root/codespace/source-code/dev-tools-verticals/tagspaces` |

---

## ADR 总索引

| ADR ID | 标题 | Status | Date | 覆盖 EvoSim 功能 ID | 关联 OpenSpec Change ID | 四仓源码溯源 |
|---|---|---|---|---|---|---|
| [ADR-0001](ADR-0001-agplv3-open-source-licensing-and-pro-exclusion.md) | AGPL-3.0 开源许可架构与 `tagspacespro/` 零污染门禁 | Accepted | 2026-12-23 | 横切全功能（`F2-F10`, `A1-A5`, `B3`, `B8-B12`, `C1-C4`, `C13-C19`） | `01-..` 至 `05-..`（全量） | `knovum` (MIT), `spacedrive` (Apache-2.0), `mind-map` (MIT), `tagspaces` Core (AGPL-3.0) + `@tagspaces/*` (MIT) |
| [ADR-0002](ADR-0002-rust-workspace-zero-tauri-core-and-version-unification.md) | 零 Tauri 耦合 Rust Workspace 分层与依赖版本统一 | Accepted | 2026-12-23 | `F2-F6`, `F9`, `A1`, `A5`, `B3`, `B8-B9`, `C13-C19`, `RBAC` | `01-..`, `02-..`, `03-..`, `04-..` | `knovum` (`src-tauri/Cargo.toml`), `spacedrive` (`Cargo.toml`) |
| [ADR-0003](ADR-0003-vdfs-content-identity-and-ontology-binding.md) | VDFS 双层内容寻址、无锁边车标签与本体对象互索引 | Accepted | 2026-12-23 | `C17`, `C18`, `A2`, `F3`, `F9` | `01-foundation-ontology-vdfs-and-tags`, `05-evolution-roles-bridge-plugins-and-memory` | `spacedrive` (`content_identity.rs`), `knovum` (`object_types.rs`, `citations/`), `tagspaces` Core (`taglibrary-utils.ts`, `zodObjects.ts`, `TaggingActionsContextProvider.tsx`, `macUserTags.ts`) |
| [ADR-0004](ADR-0004-dual-mode-mcp-space-grant-and-path-protection.md) | 双模式 MCP、Space Grant、纪元围栏与受保护路径黑名单 | Accepted | 2026-12-23 | `RBAC`, `C16`, `A5`, `F4`, `B3`, `B11` | `03-security-mcp-agent-write-and-checkpoints`, `05-evolution-roles-bridge-plugins-and-memory` | `knovum` (`src-tauri/crates/spaces-db/src/authorization/`, `src-tauri/src/spaces/agent_mcp_server/`, `src-tauri/src/local_gateway/`), `spacedrive` (`core/src/ops/grants/`, `core/src/service/agent_mcp/`) |
| [ADR-0005](ADR-0005-multi-agent-optimistic-locking-conflict-and-undo.md) | 多 Agent 乐观锁、冲突安全命名与可逆写日志回退 | Accepted | 2026-12-23 | `F5`, `B8`, `B9` | `03-security-mcp-agent-write-and-checkpoints` | `spacedrive` (`ops/agent_write/`, `ops/files/undo/preflight.rs`) |
| [ADR-0006](ADR-0006-quiescent-backup-checkpoint-and-fts5-alignment.md) | 静默期快照门禁、FTS5 索引对齐与双通道草稿回退 | Accepted | 2026-12-23 | `B8`, `B9`, `F3`, `A5` | `03-security-mcp-agent-write-and-checkpoints`, `02-multimodal-canvas-layout-and-search` | `knovum` (`spaces/backup.rs`, `backup/database.rs`, `0001_spaces.sql`), `mind-map` (`Command.js`, `KeyCommand.js`) |
| [ADR-0007](ADR-0007-declarative-llm-as-judge-and-action-execution-loop.md) | 声明式 LLM-as-Judge 决策引擎与幂等动作闭环 | Accepted | 2026-12-23 | `C14`, `C15`, `C2`, `F4`, `F6`, `A1`, `B3`, `LLM-as-Judge T1-T3` | `04-orchestration-simulation-and-llm-judge` | `spacedrive` (`ops/decisions/`), `knovum` (`spaces/actions/`, `action_execution/`, `contract_codegen/`, `health.rs`) |
| [ADR-0008](ADR-0008-hybrid-search-rrf-and-multimodal-canvas-bridge.md) | 混合检索 RRF 流水线、JSON Canvas 1.0 与 ReactFlow/SimpleMindMap 桥接 | Accepted | 2026-12-23 | `F3`, `F9`, `C19`, `C18`, `A5`, `B12`, `C1` | `02-multimodal-canvas-layout-and-search`, `05-evolution-roles-bridge-plugins-and-memory` | `knovum` (`spaces-knowledge/`, `vector-index/`, `canvas_exchange/`, `structure/search.rs`), `spacedrive` (`ops/search/`, `crates/store/src/vectors.rs`), `mind-map` (`layouts/`, `parse/`, `plugins/`) |

---

## OpenSpec Change ID 对齐表

| Change ID | 关联 ADR | 所属能力域（`openspec/specs/`） |
|---|---|---|
| `01-foundation-ontology-vdfs-and-tags` | `ADR-0001`, `ADR-0002`, `ADR-0003` | `ontology-vdfs-data-layer` |
| `02-multimodal-canvas-layout-and-search` | `ADR-0001`, `ADR-0002`, `ADR-0006`, `ADR-0008` | `graph-engine-multi-layout`, `semantic-hybrid-search`, `multi-window-workspace-ui` |
| `03-security-mcp-agent-write-and-checkpoints` | `ADR-0001`, `ADR-0002`, `ADR-0004`, `ADR-0005`, `ADR-0006` | `security-rbac-mcp-guardrails`, `multi-agent-parallel-collab`, `draft-commit-checkpoint` |
| `04-orchestration-simulation-and-llm-judge` | `ADR-0001`, `ADR-0002`, `ADR-0007` | `workflow-dag-orchestration`, `gap-detection-action-loop`, `sandbox-simulation-engine`, `quality-traceability-judge` |
| `05-evolution-roles-bridge-plugins-and-memory` | `ADR-0001`, `ADR-0003`, `ADR-0004`, `ADR-0008` | `evolution-mode-role-library`, `cross-app-bridge-export`, `editor-creation-plugin-system`, `memory-hub-and-canvas-ai` |

---

## 维护与变更规则

1. **编号单调递增**：新增 ADR 统一采用 `ADR-NNNN-<kebab-case>.md` 命名并同步更新本索引表。
2. **源码核验强约束**：ADR 中引用的任何上游文件路径、符号名与行号 **MUST** 与 `docs/reuse/rust-core-reuse-matrix.md` 及 `docs/reuse/web-canvas-tag-reuse-matrix.md` 一致。
3. **术语口径一致**：ADR 中的领域术语与编号 **MUST** 对齐 `GLOSSARY.md` 与 `openspec/specs/README.md`。
