# EvoSim 产品需求文档总览（PRD Hub · `docs/prd/README.md`）

本目录沉淀 EvoSim（**演化推演 — Project Evolution & Sandbox Simulation System**）的终态产品需求规格与四仓开源复用工程蓝图。所有文档严格遵循 [AGENTS.md](../../AGENTS.md) 规范（终态本体零漂移、中文正文 + 英文技术标识符、AGPL-3.0 合规与 `tagspacespro/` 零污染红线），并与 [GLOSSARY.md](../../GLOSSARY.md) 保持术语唯一口径。

---

## 1. 目录清单

| 文档 | 定位与职责 | 核心受众 |
|---|---|---|
| [PRD-evosim-master.md](PRD-evosim-master.md) | **EvoSim 全量主 PRD**：产品愿景、三层用户体系、2.x→5.x 版本架构、全量功能需求（`F2-F10`、`A1-A5`、`B3`/`B8-B12`、`RBAC`、`C1-C4`/`C13-C19`、统一 `LLM-as-Judge T1-T3`、`Memory Hub`）、非功能性性能预算、安全/许可不变量及全量 `TC-*` 验收矩阵。 | 产品负责人、架构师、研发与 QA 团队 |
| [PRD-4repo-reuse-blueprint.md](PRD-4repo-reuse-blueprint.md) | **四仓开源复用工程蓝图**：按子系统将 PRD 需求精确映射到 `knovum`（MIT）、`spacedrive`（Apache-2.0）、`mind-map`（MIT）与 `tagspaces` Core（AGPL-3.0 + `@tagspaces/*` MIT）的一手核验路径与符号，界定 `Direct Port` / `Adapt` / `Headless Bridge` / `Build-From-Scratch` 边界、Rust↔React/ReactFlow 集成契约及 AGPL-3.0 / `tagspacespro/` 排除门禁。 | Rust 后端工程师、前端画布工程师、法务/开源合规审查员 |

---

## 2. 全链路可追溯映射表（PRD ↔ OpenSpec Changes ↔ ADRs ↔ Reuse ↔ TODO）

下表建立从产品能力域到 OpenSpec 变更包、架构决策记录（ADR）、四仓复用真源与交付波次（[TODO.md](../../TODO.md) / [docs/roadmap/WAVES.md](../roadmap/WAVES.md)）的双向追踪索引：

| OpenSpec Change ID (`openspec/changes/`) | 覆盖 Capability ID (`openspec/specs/`) | 覆盖 EvoSim 功能 ID | 关联 ADR (`docs/adr/`) | 复用矩阵真源 (`docs/reuse/`) | 目标交付 Wave |
|---|---|---|---|---|---|
| `01-foundation-ontology-vdfs-and-tags` | `ontology-vdfs-data-layer` | `C17`, `C18`（基础层含 `F9` 数据底座与 `A2` 词表） | `ADR-0001`, `ADR-0002`, `ADR-0003` | `rust-core-reuse-matrix.md` (§3.3)<br>`web-canvas-tag-reuse-matrix.md` (§2.4, §2.5) | Wave 1 |
| `02-multimodal-canvas-layout-and-search` | `graph-engine-multi-layout`<br>`semantic-hybrid-search`<br>`multi-window-workspace-ui` | `F9`, `F3`, `C19`, `F10`, `B12` | `ADR-0002`, `ADR-0008` | `rust-core-reuse-matrix.md` (§3.5, §3.6)<br>`web-canvas-tag-reuse-matrix.md` (§2.2, §2.3, §2.5) | Wave 1 / Wave 2 |
| `03-security-mcp-agent-write-and-checkpoints` | `security-rbac-mcp-guardrails`<br>`multi-agent-parallel-collab`<br>`draft-commit-checkpoint` | `RBAC`, `C16`, `B11`, `F5`, `B8`, `B9` | `ADR-0001`, `ADR-0004`, `ADR-0005`, `ADR-0006` | `rust-core-reuse-matrix.md` (§3.1, §3.2, §3.3)<br>`web-canvas-tag-reuse-matrix.md` (§2.1, §2.4) | Wave 2 / Wave 3 |
| `04-orchestration-simulation-and-llm-judge` | `workflow-dag-orchestration`<br>`gap-detection-action-loop`<br>`sandbox-simulation-engine`<br>`quality-traceability-judge` | `F4`, `F6`, `C14`, `F2`, `C13`, `B3`, `C15`, `C2`, `LLM-as-Judge (T1-T3)` | `ADR-0004`, `ADR-0007` | `rust-core-reuse-matrix.md` (§3.1, §3.4)<br>`web-canvas-tag-reuse-matrix.md` (§2.2, §2.4) | Wave 3 / Wave 4 |
| `05-evolution-roles-bridge-plugins-and-memory` | `evolution-mode-role-library`<br>`cross-app-bridge-export`<br>`editor-creation-plugin-system`<br>`memory-hub-and-canvas-ai` | `A1`, `A2`, `F8`, `A4`, `A5`, `B10`, `C1`, `C3`, `C4`, `Memory Hub` | `ADR-0001`, `ADR-0003`, `ADR-0007`, `ADR-0008` | `rust-core-reuse-matrix.md` (§3.1, §3.4, §3.6)<br>`web-canvas-tag-reuse-matrix.md` (§2.2–§2.5) | Wave 4 / Wave 5 |

---

## 3. 关联架构决策索引（`docs/adr/`）

| ADR ID | 决策主题 | 对应 PRD 章节 |
|---|---|---|
| `ADR-0001` | `ADR-0001-agplv3-open-source-licensing-and-pro-exclusion.md`（AGPL-3.0 开源许可、MIT/Apache-2.0 兼容与 `tagspacespro/` 零污染门禁） | 主 PRD §7；复用蓝图 §6 |
| `ADR-0002` | `ADR-0002-rust-workspace-zero-tauri-core-and-version-unification.md`（10 个零 Tauri `evosim-*` Crate 边界与工具链统一） | 复用蓝图 §2、§5 |
| `ADR-0003` | `ADR-0003-vdfs-content-identity-and-ontology-binding.md`（VDFS 双层内容指纹、本体绑定与工作区双模无锁标签） | 主 PRD §4.4 (`C17`)；复用蓝图 §3.1 |
| `ADR-0004` | `ADR-0004-dual-mode-mcp-space-grant-and-path-protection.md`（双模式 MCP、Space Grant、零缓存验权与受保护路径黑名单） | 主 PRD §4.3 (`RBAC`)、§4.4 (`C16`)；复用蓝图 §3.3 |
| `ADR-0005` | `ADR-0005-multi-agent-optimistic-locking-conflict-and-undo.md`（乐观锁 `expect.content_hash`、冲突安全命名与预检回退） | 主 PRD §4.1 (`F5`)、§4.3 (`B9`)；复用蓝图 §3.4 |
| `ADR-0006` | `ADR-0006-quiescent-backup-checkpoint-and-fts5-alignment.md`（13 项静默期门禁、`VACUUM INTO` + FTS5 对齐与 `Command.js` 草稿栈） | 主 PRD §4.3 (`B8`/`B9`)；复用蓝图 §3.4 |
| `ADR-0007` | `ADR-0007-declarative-llm-as-judge-and-action-execution-loop.md`（声明式 `DecisionSchema`、T1–T3 裁判与幂等 Action 闭环） | 主 PRD §4.4 (`C14`)、§5.1；复用蓝图 §3.5 |
| `ADR-0008` | `ADR-0008-hybrid-search-rrf-and-multimodal-canvas-bridge.md`（FTS5+LanceDB RRF 混合检索、JSON Canvas 1.0 与 ReactFlow↔SimpleMindMap 桥接） | 主 PRD §4.1 (`F3`/`F9`)、§4.4 (`C19`)；复用蓝图 §3.2、§4 |

---

## 4. 上游单一真源与治理联动

- **上游原始特性需求基线**：`/root/codespace/docs/feature/evosim-feature-analysis.md`
- **四仓上游开源代码库（核验基线）**：
  - `knovum`（MIT · `main` · `d9e0bf1`）：https://github.com/madebyzan/knovum
  - `spacedrive`（Apache-2.0 · `main` · `c3523cc`）：https://github.com/spacedriveapp/spacedrive
  - `mind-map`（MIT · `main` · `5ee941d`）：https://github.com/wanglin2/mind-map
  - `tagspaces`（AGPL-3.0 Core / `@tagspaces/*` MIT · `develop` · `c5c3aac`，严格排除 `tagspacespro/`）：https://github.com/tagspaces/tagspaces
- **Rust 核心一手复用矩阵**：[docs/reuse/rust-core-reuse-matrix.md](../reuse/rust-core-reuse-matrix.md)
- **前端画布与标签一手复用矩阵**：[docs/reuse/web-canvas-tag-reuse-matrix.md](../reuse/web-canvas-tag-reuse-matrix.md)
- **研发总控 TODO 与检查清单**：[TODO.md](../../TODO.md)、[docs/roadmap/WAVES.md](../roadmap/WAVES.md)、[docs/checklists/README.md](../checklists/README.md)
