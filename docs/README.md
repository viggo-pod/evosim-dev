# EvoSim 文档中心索引 (`docs/README.md`)

本目录集中存放 EvoSim 一体化仓库（`evosim-dev`，[https://github.com/viggo-pod/evosim-dev](https://github.com/viggo-pod/evosim-dev)）的产品需求文档、架构决策记录、四仓源码复用核验矩阵、合规与验收检查清单以及分 Wave 演进路线图。所有文档均受 [AGENTS.md](../AGENTS.md) 约束，并统一对齐 [GLOSSARY.md](../GLOSSARY.md) 术语口径。

---

## 目录结构与已落盘文档

| 目录 / 入口 | 职责定位 | 已落盘核心文档 |
|---|---|---|
| [prd/README.md](prd/README.md) | **产品需求文档（PRD）** | - [PRD-evosim-master.md](prd/PRD-evosim-master.md)（全量主 PRD：2.x–5.x 能力与 23 条验收用例）<br>- [PRD-4repo-reuse-blueprint.md](prd/PRD-4repo-reuse-blueprint.md)（四仓复用工程蓝图与 Rust↔React 边界） |
| [adr/README.md](adr/README.md) | **架构决策记录（ADR）** | - [ADR-0001](adr/ADR-0001-agplv3-open-source-licensing-and-pro-exclusion.md)（AGPL-3.0 许可与 `tagspacespro/` 排除）<br>- [ADR-0002](adr/ADR-0002-rust-workspace-zero-tauri-core-and-version-unification.md)（10-Crate 零 Tauri Rust Workspace 与版本统一）<br>- [ADR-0003](adr/ADR-0003-vdfs-content-identity-and-ontology-binding.md)（VDFS `ContentIdentity` 与本体/边车标签绑定）<br>- [ADR-0004](adr/ADR-0004-dual-mode-mcp-space-grant-and-path-protection.md)（Dual-Mode MCP、Space Grant 与路径防逃逸）<br>- [ADR-0005](adr/ADR-0005-multi-agent-optimistic-locking-conflict-and-undo.md)（多 Agent 乐观锁、冲突命名与 Undo 预检）<br>- [ADR-0006](adr/ADR-0006-quiescent-backup-checkpoint-and-fts5-alignment.md)（13 Blocker 静默快照、FTS5 对齐与草稿撤销栈）<br>- [ADR-0007](adr/ADR-0007-declarative-llm-as-judge-and-action-execution-loop.md)（声明式 LLM-as-Judge T1–T3 与动作执行闭环）<br>- [ADR-0008](adr/ADR-0008-hybrid-search-rrf-and-multimodal-canvas-bridge.md)（RRF 混合检索、JSON Canvas 1.0 与多布局画布桥接） |
| `reuse/` | **四仓源码复用核验矩阵** | - [rust-core-reuse-matrix.md](reuse/rust-core-reuse-matrix.md)（`knovum` MIT + `spacedrive` Apache-2.0 一手核验）<br>- [web-canvas-tag-reuse-matrix.md](reuse/web-canvas-tag-reuse-matrix.md)（`mind-map` MIT + `tagspaces` AGPL-3.0 Core 及 Pro 排除审计） |
| [checklists/README.md](checklists/README.md) | **治理与验收检查清单** | - [CHECKLIST-4repo-reuse-porting.md](checklists/CHECKLIST-4repo-reuse-porting.md)（四仓模块移植与版本对齐清单）<br>- [CHECKLIST-agpl-license-compliance.md](checklists/CHECKLIST-agpl-license-compliance.md)（AGPL-3.0 §13 / MIT / Apache-2.0 `NOTICE` 与零 `tagspacespro/` CI 门禁）<br>- [CHECKLIST-spec-and-acceptance-gates.md](checklists/CHECKLIST-spec-and-acceptance-gates.md)（`openspec validate --all --strict` 与 23 项 `TC-*` 验收门禁） |
| [roadmap/README.md](roadmap/README.md) | **分 Wave 研发路线图** | - [WAVES.md](roadmap/WAVES.md)（Wave 0–5 依赖拓扑、10-Crate + 前端双轨排期、里程碑退出准则与风险矩阵） |
| [../TODO.md](../TODO.md) | **全局工程 TODO 看板** | 按 Wave 0–5 追踪 5 个 OpenSpec Change、15 个能力域与 8 份 ADR 交付任务 |

---

## 关联核心入口

- **仓库总览与工作流**：[../README.md](../README.md)
- **工程与规格治理规则**：[../AGENTS.md](../AGENTS.md)
- **领域术语表**：[../GLOSSARY.md](../GLOSSARY.md)
- **OpenSpec 配置**：[../openspec/config.yaml](../openspec/config.yaml)
- **OpenSpec 基线能力注册表**：[../openspec/specs/README.md](../openspec/specs/README.md)

---

## 上游需求与四仓开源基线

本仓库的规格与设计以以下上游文档及四个开源仓库为初始输入与核验真源，终态口径以本仓库内的 `openspec/changes/`、`docs/prd/`、`docs/adr/` 与 `docs/reuse/` 为准：

| 类型 / 仓库 | 权威路径 / GitHub 上游地址 | 本地归档 / 核验基线 | 许可证与边界 |
|---|---|---|---|
| **EvoSim 上游需求文档** | `/root/codespace/docs/feature/evosim-feature-analysis.md` | 1,386 行全量功能与 23 条验收用例基线 | 需求来源真源 |
| **四仓初步复用分析** | `/root/codespace/docs/analysis/knovum-spacedrive-mindmap-tagspaces-borrow-analysis.md` | 初步选型参考 | 分析基线 |
| **knovum** | [https://github.com/madebyzan/knovum](https://github.com/madebyzan/knovum) | `/root/codespace/source-code/knowledge-graphs/knovum` (`main` · `d9e0bf1`) | **MIT** |
| **spacedrive** | [https://github.com/spacedriveapp/spacedrive](https://github.com/spacedriveapp/spacedrive) | `/root/codespace/source-code/dev-tools-verticals/spacedrive` (`main` · `c3523cc`) | **Apache-2.0** |
| **mind-map** | [https://github.com/wanglin2/mind-map](https://github.com/wanglin2/mind-map) | `/root/codespace/source-code/editors-charts/mind-map` (`main` · `5ee941d`) | **MIT** |
| **tagspaces** | [https://github.com/tagspaces/tagspaces](https://github.com/tagspaces/tagspaces) | `/root/codespace/source-code/dev-tools-verticals/tagspaces` (`develop` · `c5c3aac`) | **AGPL-3.0 Core** / `@tagspaces/*` **MIT**（严禁 `tagspacespro/`） |

---

## 文档维护约定

1. **禁止跨区重复**：术语定义统一归口 `GLOSSARY.md`，源码路径/符号核验统一归口 `docs/reuse/`，规范性 `SHALL`/`MUST` 条款统一归口 `openspec/changes/` 与归档后的 `openspec/specs/`，其他文档通过相对路径引用。
2. **终态写作**：`prd/`、`adr/`、`reuse/`、`checklists/`、`roadmap/` 仅呈现当前已确认的系统设计与约束，不混杂过程性对话叙述。
3. **合规优先**：任何引用 `tagspaces` 能力的文档必须显式注明「仅限 AGPL-3.0 Core，严禁引入 `tagspacespro/` 与 `@tagspacespro/*`」。
