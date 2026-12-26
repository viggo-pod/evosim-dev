# EvoSim — Project Evolution & Sandbox Simulation System (`evosim-dev`)

> **100% 开源一体化 Monorepo（AGPL-3.0）** · 统一承载 EvoSim 的 OpenSpec `spec-driven` 全生命周期规格体系（PRD / ADR / 四仓复用矩阵 / 检查清单 / Wave 路线图）与全栈源码实现（Rust 10-Crate 内核 + React / TypeScript / ReactFlow 工作台）。
>
> - **公开仓库地址**：[https://github.com/viggo-pod/evosim-dev](https://github.com/viggo-pod/evosim-dev)
> - **上游需求基线文档**：`/root/codespace/docs/feature/evosim-feature-analysis.md`

---

## 开发与验收状态

[启动工作台与加载本地项目](packages/web/README.md) · [Spec2Agent 配置](docs/spec2agent.md) · [运行 E2E](scripts/e2e/README.md) · [逐项实测与待验收范围](docs/checklists/workbench-grok-review.md)。以下版本能力表描述目标范围。

## 项目定位

**EvoSim（演化推演）** 是三 App 协同体系（spec2agent / EvoSim / OmniWatch）的**中台核心**，以知识图谱引擎、多 Agent 并行协同、DAG→DSL→LLM 工作流编排与本体增强生成（OAG）为底座，双模式覆盖两大核心场景：

- **Evolution（0→1 系统设计演化）**：从空白或行业模板起步，通过多 Agent 协同、Gap Detection 与质量门禁（`aggregate >= 75` 且无单维度 `< 40`）逐模块生成设计与可部署代码。
- **Simulation（沙盘推演与质量追溯）**：正向执行变更影响范围仿真（确定性 `ImpactPropagationEngine` + 图谱回放），反向从不良结果/图片追溯根因链路并输出推理轨迹。

跨 App 边界约定：

- **消费 [spec2agent](https://github.com/cycliclab/spec2agent)**：经 F8 查询接口消费外部 RAG 知识库（EvoSim 不自建外部 RAG 引擎）；A4 通过本地适配器调度任务与 A5 接口资产导出。见[协议与配置](docs/spec2agent.md)和[Wave 验收脚本](scripts/e2e/README.md)。
- **服务 OmniWatch**：经 F4 编排服务 API 与推演模板接口（`POST /reasoning/run`）输出带强制公开引用链与 LLM-as-Judge 公信力评分的推演报告。

---

## 能力分层总览

虽然 EvoSim 以 **AGPL-3.0 完全开源**发布，规格体系仍保留清晰的版本能力分层以指导渐进交付：

| 版本层 | 定位 | 核心功能编号 |
|---|---|---|
| **2.x 稳定基座** | RAG 模式完整管线与策略接口预留 | `F9` 图谱与 15 种多布局、`F3` 四合一图内搜索、`F4` DAG→DSL→LLM 编排引擎、`F5` 多 Agent 并行与多 CLI 协同、`F6` Gap Detection 与主动建议、`F2` 沙盘推演、`F8` 外部 RAG 检索消费、`F10` 浏览器式多任务窗口 + 4 项预留策略接口 |
| **3.x 演化与生态** | 0→1 演化闭环与跨 App 导出生态 | `A1` 演化模式（0→1）、`A2` 预设行业 Agent 角色库、`A4` spec2agent 调度器、`A5` 代码库/图谱快照与产出项目接口资产导出 |
| **4.x 治理与交互** | 精细编辑回退、质量追溯与企业级治理 | `B3` 质量追溯与图谱更新审计、`B8` 草稿态节点编辑、`B9` 提交修改 5 步 AI 工作流与 Checkpoint 回退、`B10` 编辑器创造模式（YAML/JSON 组件沙箱）、`B11` 多模型 Admin Panel & BYOK、`B12` 全局命令面板、`RBAC` 六角色权限 |
| **5.x OAG 与扩展** | 本体增强生成、确定性推理与插件生态 | `C17` 本体对象模型 + Schema 注册表 + KAG 互索引、`C13` 确定性逻辑工具、`C14` 动作闭环、`C15` 推演链双视图可见性、`C16` 检索权限护栏、`C18` 图谱关联检索、`C19` 三合一全文/语义/对象检索、`C1` 插件化与策略落地、`C2` LLM-as-Judge T3、`C3` 双层记忆中枢、`C4` 画布 AI 生图 |

---

## 四仓开源复用与许可合规基座

EvoSim 整体采用 **AGPL-3.0** 发布，依法兼容并直接复用以下四个上游开源仓库（详见 [docs/reuse/](docs/reuse/) 源码核验矩阵；需求映射基线见 `/root/codespace/docs/feature/evosim-feature-analysis.md`）：

| 上游仓库 | GitHub 上游地址 | 本地归档路径 | 核验版本 | 许可证 | 主要复用模块 | 合规红线与义务 |
|---|---|---|---|---|---|---|
| **knovum** | [https://github.com/madebyzan/knovum](https://github.com/madebyzan/knovum) | `/root/codespace/source-code/knowledge-graphs/knovum` | `main` · `d9e0bf1` (2026-12-22) | **MIT** | Space Grant 双模式鉴权（`authorization.rs` / `agent_mcp_server/access.rs`）、13 类 blocker 静默期快照与 FTS5 对齐（`backup.rs`）、JSON Canvas 1.0（`canvas_exchange/`）、Action 注册执行与契约生成、本地 MCP 网关与审计 | 保留原 `LICENSE` 与版权声明 |
| **spacedrive** | [https://github.com/spacedriveapp/spacedrive](https://github.com/spacedriveapp/spacedrive) | `/root/codespace/source-code/dev-tools-verticals/spacedrive` | `main` · `c3523cc` (2026-12-23) | **Apache-2.0** | `ContentIdentity` 双层哈希与 27 类 `ContentKind`（`content_identity.rs`）、乐观锁 `expect.content_hash` + `conflict_name()` + 受保护路径黑名单 + `undo id`（`ops/agent_write/`）、声明式 `DecisionSchema`（`ops/decisions/`）、混合检索流水线（`ops/search/`） | 保留原 `LICENSE`、`NOTICE` 及文件修改说明（Apache-2.0 §4） |
| **mind-map** (`SimpleMindMap`) | [https://github.com/wanglin2/mind-map](https://github.com/wanglin2/mind-map) | `/root/codespace/source-code/editors-charts/mind-map` | `main` · `5ee941d` (2026-11-25) | **MIT** | `Command.js` 命令注册与历史快照栈、7+1 布局（时间轴/鱼骨图/组织架构等）、关联线/外框/导出插件、Markdown ↔ 脑图 ↔ XMind 双向解析 | 保留原 `LICENSE` 与版权声明 |
| **tagspaces** (Core Only) | [https://github.com/tagspaces/tagspaces](https://github.com/tagspaces/tagspaces) | `/root/codespace/source-code/dev-tools-verticals/tagspaces` | `develop` · `c5c3aac` (2026-12-22) | **AGPL-3.0**（Core）+ `@tagspaces/*` **MIT** | 工作区作用域 `TagLibrary`（`src/renderer/services/taglibrary-utils.ts`）、`zodObjects.ts`、缩略图缓存与本地搜索、`export-import-utils.ts`、OS 标签桥接、开源 `grid`/`list` 视角 | **严禁引用 `tagspacespro/` 与 `@tagspacespro/*`**；组合发布遵守 AGPL-3.0 §13 网络服务源码提供义务；不得混用 TagSpaces 商标 |

> 其他跨模块参考蓝本（如 `n8n` DAG 编排、`ReactFlow`、`archify`、`deepseek-harness`、`semantica`、`trustgraph`、`TencentDB-Agent-Memory`、`Graphiti`、`openpencil` 等）在各具体 ADR 与 OpenSpec `design.md` 中按需注明。

---

## 目录导航与一体化代码架构

- **Rust 零 Tauri 10-Crate Workspace（MSRV `1.95`）**：统一基线为 `sqlx 0.9`、`axum 0.8`、`rmcp 3.9`、`lancedb 0.42` + `arrow 59`、`ts-rs 12` + `schemars 1.2`、`blake3`、`globset`、`jsonschema`，包含 `evosim-content-id`、`evosim-fs-guard`、`evosim-auth`、`evosim-storage-sqlite`、`evosim-vector-index`、`evosim-search`、`evosim-canvas-exchange`、`evosim-actions`、`evosim-judge`、`evosim-mcp-gateway`。
- **React / TypeScript / ReactFlow 前端工作台**：ReactFlow（`@xyflow/react`）统一主画布 + 15 种多布局（≥1,000 节点切换 Cytoscape.js；仅 `Free Workflow Canvas` 可编辑拓扑），许可隔离目录为 `packages/web/src/vendor-agpl/tagspaces-core/`（AGPL-3.0）与 `packages/web/src/vendor-mit/mind-map/`（MIT）。

```text
evosim-dev/
├── README.md                 # 项目总览、一体化架构、四仓复用基座与 OpenSpec 工作流入口
├── AGENTS.md                 # 规格与源码工程治理规则（语言、AGPL-3.0 零污染、零 Tauri 架构红线与门禁）
├── GLOSSARY.md               # EvoSim 领域术语表（Ontology / VDFS / Grant / Quiescent Backup 等）
├── TODO.md                   # 全局工程 TODO（Wave 0–5 交付追踪看板）
├── docs/
│   ├── README.md             # 文档中心总索引
│   ├── prd/                  # 产品需求文档（PRD-evosim-master.md、PRD-4repo-reuse-blueprint.md）
│   ├── adr/                  # 架构决策记录（ADR-0001 至 ADR-0008）
│   ├── reuse/                # 四仓一手源码核验复用矩阵（rust-core / web-canvas-tag）
│   ├── checklists/           # 移植、AGPL-3.0 合规与规格验收检查清单
│   └── roadmap/              # 分 Wave 研发路线图（WAVES.md）
├── openspec/
│   ├── config.yaml           # OpenSpec spec-driven 全局上下文与产物规则（无外部 store 绑定）
│   ├── specs/README.md       # 基线 15 个能力域注册表
│   └── changes/              # 5 个规范 OpenSpec 变更（01-.. 至 05-..）
├── crates/                   # [Wave 1–5 源码目录] 10 个零 Tauri Rust 核心 crate（evosim-*）
└── packages/web/             # [Wave 1–5 源码目录] React / TypeScript / ReactFlow 前端工作台
```

### 规范 OpenSpec Change 导航（全覆盖 15 个能力域）

| Change ID | 覆盖能力域（`specs/<id>/`） | 关联 ADR |
|---|---|---|
| [`01-foundation-ontology-vdfs-and-tags`](openspec/changes/01-foundation-ontology-vdfs-and-tags/proposal.md) | `ontology-vdfs-data-layer` | `ADR-0001`, `ADR-0002`, `ADR-0003` |
| [`02-multimodal-canvas-layout-and-search`](openspec/changes/02-multimodal-canvas-layout-and-search/proposal.md) | `graph-engine-multi-layout`, `semantic-hybrid-search`, `multi-window-workspace-ui` | `ADR-0008` |
| [`03-security-mcp-agent-write-and-checkpoints`](openspec/changes/03-security-mcp-agent-write-and-checkpoints/proposal.md) | `security-rbac-mcp-guardrails`, `multi-agent-parallel-collab`, `draft-commit-checkpoint` | `ADR-0004`, `ADR-0005`, `ADR-0006` |
| [`04-orchestration-simulation-and-llm-judge`](openspec/changes/04-orchestration-simulation-and-llm-judge/proposal.md) | `workflow-dag-orchestration`, `gap-detection-action-loop`, `sandbox-simulation-engine`, `quality-traceability-judge` | `ADR-0007` |
| [`05-evolution-roles-bridge-plugins-and-memory`](openspec/changes/05-evolution-roles-bridge-plugins-and-memory/proposal.md) | `evolution-mode-role-library`, `cross-app-bridge-export`, `editor-creation-plugin-system`, `memory-hub-and-canvas-ai` | `ADR-0001`, `ADR-0003`, `ADR-0008` |

---

## OpenSpec 工作流指南

本仓库采用 OpenSpec (`schema: spec-driven`) 管理需求变更与规格演进。常用 CLI 操作如下：

```bash
# 1. 查看当前活跃变更（供脚本或 Agent 校验的 JSON 输出）
openspec list --json

# 2. 查看某变更的产物状态与下一步动作
openspec status --change "<change-id>"

# 3. 严格校验全部规格与变更格式（CI / 提交前必跑）
openspec validate --all --strict

# 4. 校验单个变更
openspec validate "<change-id>" --strict
```

### 标准变更生命周期

1. **提议（Proposal）**：在 `openspec/changes/<change-id>/proposal.md` 明确 `In Scope` / `Out of Scope`、EvoSim 功能编号（`F*`/`A*`/`B*`/`C*`）、四仓复用清单与零 `tagspacespro/` 声明。
2. **规格（Delta Specs）**：在 `openspec/changes/<change-id>/specs/<capability>/spec.md` 使用 `ADDED`/`MODIFIED`/`REMOVED Requirements` 与 `SHALL`/`MUST` 编写可测试 `Scenario`。
3. **设计（Design）**：在 `openspec/changes/<change-id>/design.md` 用纯 ASCII 框图明确模块边界、直接移植 vs 适配点、失败降级与静默期/权限门禁。
4. **任务（Tasks）**：在 `openspec/changes/<change-id>/tasks.md` 按依赖层级拆解可执行任务与 `TC-*` / 许可扫描验证项。
5. **实施与归档（Apply & Archive）**：完成实现并全部门禁通过后，将 Delta Specs 合并同步至 `openspec/specs/<capability>/spec.md` 并归档变更。

更多治理细则见 [AGENTS.md](AGENTS.md)，领域术语统一口径见 [GLOSSARY.md](GLOSSARY.md)，文档中心导航见 [docs/README.md](docs/README.md)。
