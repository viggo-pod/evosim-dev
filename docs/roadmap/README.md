# EvoSim 研发路线图中心 (`docs/roadmap/README.md`)

本目录定义 EvoSim（100% 开源 · **AGPL-3.0**）从规格基线（Wave 0）到 5.x 完整 OAG 与扩展生态（Wave 5）的渐进式工程交付路线、Rust/Web 双轨并行计划与里程碑退出准则。

---

## 文档索引

| 文件 | 用途 | 适用读者 |
|---|---|---|
| [WAVES.md](WAVES.md) | Wave 0–5 全量交付路线图、纯 ASCII 依赖拓扑图、10-Crate Rust Workspace 与 React/TS 双轨并行排期、里程碑退出准则与核心风险缓解矩阵 | 架构师、研发负责人、Spec/Code Agent |

---

## Wave 到 OpenSpec Change / Capability / ADR 映射总览

| Wave | 阶段主题 | 关联 OpenSpec Change ID | 覆盖 Capability ID | 核心关联 ADR | 覆盖 EvoSim 功能编号 |
|---|---|---|---|---|---|
| **Wave 0** | 规格基线、AGPL-3.0 合规与工程骨架 | *跨全部 5 个 Change 初始化与校验* | 全部 15 个 Capability 注册与基线冻结 | `ADR-0001`, `ADR-0002` | 合规门禁、零 Tauri 10-crate 骨架、2.x 策略接口冻结 |
| **Wave 1** | 数据底座：本体对象、VDFS 内容身份与无锁标签 | `01-foundation-ontology-vdfs-and-tags` | `ontology-vdfs-data-layer` | `ADR-0002`, `ADR-0003` | `C17`, `C18`（底座先行） |
| **Wave 2** | 多模态画布、15 种布局、混合检索与多窗口 | `02-multimodal-canvas-layout-and-search` | `graph-engine-multi-layout`, `semantic-hybrid-search`, `multi-window-workspace-ui` | `ADR-0008` | `F9`, `F3`, `C19`, `F10`, `B12` |
| **Wave 3** | 安全护栏、MCP、多 Agent 写保护与草稿-静默快照 | `03-security-mcp-agent-write-and-checkpoints` | `security-rbac-mcp-guardrails`, `multi-agent-parallel-collab`, `draft-commit-checkpoint` | `ADR-0004`, `ADR-0005`, `ADR-0006` | `RBAC`, `C16`, `B11`, `F5`, `B8`, `B9` |
| **Wave 4** | DAG 编排、确定性沙盘推演、动作闭环、追溯与 Judge | `04-orchestration-simulation-and-llm-judge` | `workflow-dag-orchestration`, `gap-detection-action-loop`, `sandbox-simulation-engine`, `quality-traceability-judge` | `ADR-0007`, `ADR-0008` | `F4`, `F6`, `C14`, `F2`, `C13`, `B3`, `C15`, `C2`, `LLM-as-Judge T1-T3` |
| **Wave 5** | 0→1 演化、角色库、跨 App 桥接导出、创造模式与记忆/生图 | `05-evolution-roles-bridge-plugins-and-memory` | `evolution-mode-role-library`, `cross-app-bridge-export`, `editor-creation-plugin-system`, `memory-hub-and-canvas-ai` | `ADR-0001`, `ADR-0003`, `ADR-0007`, `ADR-0008` | `A1`, `A2`, `F8`, `A4`, `A5`, `B10`, `C1`, `C3`, `C4` |

---

## 关联治理与上游真源

- **上游需求基线文档**：`/root/codespace/docs/feature/evosim-feature-analysis.md`
- **上游四仓 GitHub 地址**：
  - `knovum`（MIT · `main` · `d9e0bf1`）：[https://github.com/madebyzan/knovum](https://github.com/madebyzan/knovum)
  - `spacedrive`（Apache-2.0 · `main` · `c3523cc`）：[https://github.com/spacedriveapp/spacedrive](https://github.com/spacedriveapp/spacedrive)
  - `mind-map`（MIT · `main` · `5ee941d`）：[https://github.com/wanglin2/mind-map](https://github.com/wanglin2/mind-map)
  - `tagspaces`（AGPL-3.0 Core / `@tagspaces/*` MIT · `develop` · `c5c3aac`，严格排除 `tagspacespro/`）：[https://github.com/tagspaces/tagspaces](https://github.com/tagspaces/tagspaces)
- **总任务看板**：[../../TODO.md](../../TODO.md)
- **四仓源码复用核验矩阵**：[../reuse/rust-core-reuse-matrix.md](../reuse/rust-core-reuse-matrix.md) & [../reuse/web-canvas-tag-reuse-matrix.md](../reuse/web-canvas-tag-reuse-matrix.md)
- **检查清单中心**：[../checklists/README.md](../checklists/README.md)（四仓移植 / AGPL-3.0 合规 / OpenSpec 与 `TC-*` 验收门禁）
- **架构决策记录**：[../adr/README.md](../adr/README.md)（`ADR-0001` 至 `ADR-0008`）
- **产品需求文档**：[../prd/README.md](../prd/README.md)（`PRD-evosim-master.md` & `PRD-4repo-reuse-blueprint.md`）
- **OpenSpec 基线注册表**：[../../openspec/specs/README.md](../../openspec/specs/README.md)
