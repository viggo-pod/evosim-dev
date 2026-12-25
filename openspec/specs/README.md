# OpenSpec Baseline Capabilities Registry (`openspec/specs/README.md`)

本文件是 EvoSim 的**基线能力注册表**，将 EvoSim 全量功能域（`F2-F10`、`A1-A5`、`B3`/`B8-B12`、`C1-C4`/`C13-C19`、`RBAC`、`LLM-as-Judge`、`Memory Hub`）映射为规范的 OpenSpec Capability ID（`openspec/specs/<capability>/spec.md`）及对应的 5 个核心 OpenSpec Change 演进路径。

> **状态说明**：本目录初始仅包含本注册表。随着以下 5 个 OpenSpec Change 在 `openspec/changes/<change-id>/` 完成提案、评审、实现与归档，对应的 Delta Specs 将同步合并为 `openspec/specs/<capability>/spec.md`。
>
> **上游需求与四仓源码基线**：
> - 上游需求基线文档：`/root/codespace/docs/feature/evosim-feature-analysis.md`
> - `knovum`（MIT · `main` · `d9e0bf1`）：[https://github.com/madebyzan/knovum](https://github.com/madebyzan/knovum)
> - `spacedrive`（Apache-2.0 · `main` · `c3523cc`）：[https://github.com/spacedriveapp/spacedrive](https://github.com/spacedriveapp/spacedrive)
> - `mind-map`（MIT · `main` · `5ee941d`）：[https://github.com/wanglin2/mind-map](https://github.com/wanglin2/mind-map)
> - `tagspaces`（AGPL-3.0 Core / `@tagspaces/*` MIT · `develop` · `c5c3aac`，严禁 `tagspacespro/`）：[https://github.com/tagspaces/tagspaces](https://github.com/tagspaces/tagspaces)

---

## 能力域与计划 Change 映射表

| Capability ID (`openspec/specs/<id>/`) | 中文能力域 | 覆盖功能编号 | 版本层 | 四仓复用主锚点 | 计划 OpenSpec Change ID | 建议 Wave |
|---|---|---|---|---|---|---|
| `ontology-vdfs-data-layer` | 本体对象模型、Schema 注册表、VDFS 内容身份、KAG 互索引与图谱关联检索 | `C17`, `C18` | 5.x | `spacedrive` (`content_identity.rs`), `knovum` (`object_types.rs`, `citations/mod.rs`), `tagspaces` Core (`taglibrary-utils.ts`, `zodObjects.ts`, `thumbsgenerator.ts`, `macUserTags.ts`) | `01-foundation-ontology-vdfs-and-tags` | Wave 1 |
| `graph-engine-multi-layout` | 知识图谱引擎与 15 种多布局渲染 | `F9` | 2.x | `mind-map` (`layouts/`, `plugins/`), `knovum` (`canvas_exchange/`), `tagspaces` Core (`perspectives/{grid,list}`, `thumbsgenerator.ts`) | `02-multimodal-canvas-layout-and-search` | Wave 2 |
| `semantic-hybrid-search` | 图谱四合一搜索与三合一/对象检索 | `F3`, `C19`, `B12` | 2.x / 4.x / 5.x | `knovum` (`search_knowledge_hybrid`, `search_fusion.rs`, `vector-index`), `spacedrive` (`ops/search/pipeline.rs`, `tag_scope.rs`, `grep/`), `tagspaces` Core (`search.ts`), `mind-map` (`Search.js`) | `02-multimodal-canvas-layout-and-search` | Wave 2 |
| `multi-window-workspace-ui` | 浏览器式多任务窗口与全局命令面板交互 | `F10`, `B12` | 2.x / 4.x | `mind-map` (`KeyCommand.js`), `knovum` (`structure/search.rs`), `tagspaces` Core (`useReloadOnFocus.ts`), `cherry-studio` #4 / `gloomberb` #11 | `02-multimodal-canvas-layout-and-search` | Wave 2 |
| `security-rbac-mcp-guardrails` | Space Grant、Dual-Mode MCP、六角色 RBAC、检索权限护栏与多模型管理 | `RBAC`, `C16`, `B11` | 4.x / 5.x | `knovum` (`authorization.rs`, `agent_mcp_server/access.rs`, `local_gateway/`), `spacedrive` (`grants/authorize.rs`, `grants/protect.rs`, `service/agent_mcp/limits.rs`), `tagspaces` Core (`secure-crypto.ts`) | `03-security-mcp-agent-write-and-checkpoints` | Wave 3 |
| `multi-agent-parallel-collab` | 多 Agent 并行、多 CLI 协同与并发写保护 | `F5` | 2.x | `spacedrive` (`ops/agent_write/{mod.rs,ops.rs,conflict.rs,state.rs}`, `grants/protect.rs`), `mind-map` (`Cooperate.js`) | `03-security-mcp-agent-write-and-checkpoints` | Wave 3 |
| `draft-commit-checkpoint` | 草稿态节点编辑、提交工作流、静默快照与 Checkpoint 回退 | `B8`, `B9` | 4.x | `knovum` (`spaces/backup.rs` 13 blocker + `backup/database.rs` FTS5 对齐), `mind-map` (`Command.js`), `spacedrive` (`Effect` + `undo/preflight.rs`) | `03-security-mcp-agent-write-and-checkpoints` | Wave 3 |
| `workflow-dag-orchestration` | DAG→DSL→LLM 编排引擎与对外服务 API | `F4` | 2.x | `knovum` (`action_execution/invocation/`, `run_tools.rs`, `local_gateway/`), `n8n` 移植引擎, `mind-map` (`AssociativeLine.js`, `OuterFrame.js`) | `04-orchestration-simulation-and-llm-judge` | Wave 4 |
| `gap-detection-action-loop` | Gap Detection、主动建议与动作闭环 | `F6`, `C14` | 2.x / 5.x | `knovum` (`spaces-knowledge/src/health.rs`, `actions/`, `action_execution/`, `contract_codegen/action_schemas.rs`) | `04-orchestration-simulation-and-llm-judge` | Wave 4 |
| `sandbox-simulation-engine` | 沙盘推演与确定性影响传播引擎 | `F2`, `C13` | 2.x / 5.x | `knovum` (`projection/relations.rs`), `mind-map` (`Demonstrate.js`), `ImpactPropagationEngine` + `archify` #6/#7 | `04-orchestration-simulation-and-llm-judge` | Wave 4 |
| `quality-traceability-judge` | 质量追溯、推演链双视图与统一 LLM-as-Judge 体系 | `B3`, `C15`, `C2` | 4.x / 5.x | `spacedrive` (`ops/decisions/{schema.rs,decide.rs,backend.rs,job.rs}`, `grants/audit.rs`), `knovum` (`citations/mod.rs`, `health.rs`), `tagspaces` Core (`zodObjects.ts`), `mind-map` (`Fishbone.js`) | `04-orchestration-simulation-and-llm-judge` | Wave 4 |
| `evolution-mode-role-library` | 0→1 演化模式与行业预设 Agent 角色库 | `A1`, `A2` | 3.x | `mind-map` (`parse/{markdownTo.js,toMarkdown.js}`), `tagspaces` Core (`taglibrary-utils.ts`, `taglibrary-default.ts`), `spacedrive` (`decisions/schema.rs` 热加载), `GDDWeaver` 模板引擎 | `05-evolution-roles-bridge-plugins-and-memory` | Wave 5 |
| `cross-app-bridge-export` | 外部 RAG 消费、spec2agent 调度与代码/接口/快照导出 | `F8`, `A4`, `A5` | 2.x / 3.x | `knovum` (`canvas_exchange/export/`, `agent_mcp_server/`), `mind-map` (`Export*.js`, `parse/xmind.js`), `tagspaces` Core (`export-import-utils.ts`, `secure-crypto.ts`) | `05-evolution-roles-bridge-plugins-and-memory` | Wave 5 |
| `editor-creation-plugin-system` | 编辑器创造模式（YAML/JSON 组件沙箱）与插件/策略扩展 | `B10`, `C1` | 4.x / 5.x | `knovum` (`contract_codegen/action_schemas.rs`, `compiled_validator`), `mind-map` (`index.js` 插件注册), `tagspaces` Core (`RenderPerspective.tsx` `ErrorBoundary`) | `05-evolution-roles-bridge-plugins-and-memory` | Wave 5 |
| `memory-hub-and-canvas-ai` | 双层记忆中枢深度集成与画布 AI 生图扩展 | `C3`, `C4` | 5.x | `spacedrive` (`ContentKind::Memory/ModelEntry`), `tagspaces` Core (`zodObjects.ts`, `thumbsgenerator.ts`), `TencentDB-Agent-Memory` + `Graphiti` + `openpencil` | `05-evolution-roles-bridge-plugins-and-memory` | Wave 5 |

---

## 能力同步与命名规范

1. **Capability ID 命名**：统一采用小写 `kebab-case`，每个目录仅包含一个主规格文件 `openspec/specs/<capability-id>/spec.md`。
2. **Delta Sync 纪律**：严禁绕过 `openspec/changes/` 直接向 `openspec/specs/` 写入未经评审的需求；新增或修改能力须先创建 Change，经 `openspec validate --all --strict` 校验并完成同步/归档。
3. **跨能力引用**：若某 Capability 依赖其他 Capability 的不变量（例如 `semantic-hybrid-search` 依赖 `security-rbac-mcp-guardrails` 的检索期权限过滤，`draft-commit-checkpoint` 依赖 `ontology-vdfs-data-layer` 的 Schema 校验），须在对应 `spec.md` 中显式引用 Capability ID 与 Requirement 名称。
4. **合规映射**：凡涉及 `tagspaces` Core 复用的 Capability，其 `spec.md` 与 `tasks.md` 必须包含显式的「禁止 `tagspacespro/` 依赖」验收场景与扫描命令。
