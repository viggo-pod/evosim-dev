# Proposal: 05-evolution-roles-bridge-plugins-and-memory

外部集成目标为 [spec2agent](https://github.com/cycliclab/spec2agent)。复用策略为 NPM/Cargo Dependency，以独立 CLI 方式调用 MIT 许可的 0.1.0 快照，不复制源码。上游 Git Commit 为 TBD，上传包未提供提交信息，快照 SHA-256 和命令映射见接入说明。任务标识与套接字消息遵循 [EvoSim 侧协议](../../../docs/spec2agent.md)。

## Why

在具备本体数据底座、多布局检索、安全治理与编排推演引擎后，EvoSim 需要闭合面向业务交付的完整生态闭环：从 0→1 行业演化生成（A1/A2）、消费 spec2agent 外部 RAG 与 CLI 调度导出代码/接口/多格式快照资产（F8/A4/A5），到支持编辑器自我演化的 YAML/JSON 创造模式与插件策略落地（B10/C1），以及双层记忆中枢与画布 AI 生图扩展（C3/C4）。

## What Changes

### In Scope
- **关联 EvoSim 功能编号与版本层**：
  - `A1`（3.x 演化模式 0→1：Phase 0→3 管线、三层质量门禁 `aggregate >= 75` 且无维度 `< 40`、`pre-goal.sh` 7 步校验、`result/` 代码生成与 spec2agent 测试补齐、Markdown 纲要 ↔ 图谱转换）
  - `A2`（3.x 预设行业 Agent 角色库：游戏/制造/物联网/电商/合规模板、Skill 链、校验规则、只读官方行业标签包与用户目录热覆盖）
  - `F8`（2.x 外部 RAG 知识库检索消费：经 spec2agent 查询接口执行，EvoSim 不承载外部 RAG 引擎，无 Embedding 额度保留接口侧 BM25 兜底）
  - `A4`（3.x spec2agent 调度器：图形化提交 7 种 EvoSim 任务、单容器单任务排队、Unix Socket / gRPC 零公网暴露）
  - `A5`（3.x 导出代码库与接口资产：产物一 `result/` 打包下载（≤2GB、1h 签发 URL）+ 自包含 HTML/PNG/SVG/PDF/XMind/JSON Canvas 图谱快照与 SHA-256 收据 + 加密配置信封 `.tsec`；产物二经 A4 调 spec2agent 封装已部署产出项目的 SDK/OpenAPI/SKILL.md/MCP JSON）
  - `B10`（4.x 编辑器创造模式：底/顶/侧/右键/样式栏全量 YAML/JSON 列表型可扩展组件、内部 API CRUD、沙箱运行与 `ErrorBoundary` 故障隔离）
  - `C1`（5.x 插件化与策略扩展：布局/Agent CLI/编辑器组件三类插件清单注册与沙箱加载，落地验证 2.x 预留的四项策略接口 `LayoutStrategy`/`SearchStrategy`/`AgentStrategy`/`WorkflowStepStrategy`）
  - `C3`（5.x 记忆中枢深度集成：消费者模式接入 `TencentDB Agent Memory` + `Graphiti` 双时态事实图，支持跨项目经验迁移、事实失效回溯与团队记忆资产导出）
  - `C4`（5.x 画布 AI 生图：Prompt 流式生图、节点上下文注入/图生图、Vision 参考生图、风格指南 Zod tag 约束、空图槽回填、矢量化与节点附件 B8/B9 落盘）

### Out of Scope
- 底座内容寻址、多布局渲染核心、安全鉴权/静默快照、DAG 编排与 Judge 引擎（分别归属 Change `01`–`04`，本变更直接复用其契约与接口）。
- 自建外部 RAG 存储引擎或重复实现代码端点扫描（严格遵循职责边界，由 spec2agent 承载）。
- 任何 `tagspacespro/` 或 `@tagspacespro/*` 商业模块（永久禁止）。

## Capabilities

### New Capabilities
- `evolution-mode-role-library`: 定义 0→1 演化模式管线（Phase 0→3、质量门与 7 步 pre-goal 校验、Markdown ↔ 图谱转换）与行业预设 Agent 角色库及只读行业标签包（A1/A2）。
- `cross-app-bridge-export`: 定义 F8 外部 RAG 接口消费、A4 spec2agent 调度器与 A5 双类导出（`result/` + 多格式图谱快照/XMind/PDF/JSON Canvas + 加密配置信封 `.tsec` + 产出项目 SDK/OpenAPI/SKILL/MCP 资产）。
- `editor-creation-plugin-system`: 定义 B10 编辑器创造模式（全量 YAML/JSON 可扩展组件、内部 API CRUD、Schema 校验与沙箱隔离）及 C1 三类插件生态与 2.x 四项策略接口扩展落地。
- `memory-hub-and-canvas-ai`: 定义 C3 双层记忆中枢消费者深度集成（跨项目经验迁移、双时态回溯、记忆资产导出）与 C4 画布 AI 生图全链路（流式落图、Vision 参考、风格约束、图槽回填、矢量化与附件落盘）。

### Modified Capabilities
- 无。

## 4-Repo Reuse & License Compliance

> **上游需求基线**：`/root/codespace/docs/feature/evosim-feature-analysis.md`（`A1`、`A2`、`F8`、`A4`、`A5`、`B10`、`C1`、`C3`、`C4`、`TC-09`/`11`/`12`/`14`/`15`/`20`/`23`/`25`/`26`）

| 上游仓库 | GitHub 上游地址 | 许可证 | 复用策略 | 核验源码锚点 | 合规义务 |
|---|---|---|---|---|---|
| `knovum` (`main` · `d9e0bf1`) | [https://github.com/madebyzan/knovum](https://github.com/madebyzan/knovum) | **MIT** | `Direct Port` + `Adapt` | `src-tauri/src/spaces/canvas_exchange/export/mod.rs:1-161`、`src-tauri/src/spaces/agent_mcp_server/`、`src-tauri/src/contract_codegen/action_schemas.rs:1-48`、`src-tauri/src/spaces/actions/mod.rs:220-258`（`compiled_validator`） | 保留原 MIT `LICENSE` 与版权声明 |
| `spacedrive` (`main` · `c3523cc`) | [https://github.com/spacedriveapp/spacedrive](https://github.com/spacedriveapp/spacedrive) | **Apache-2.0** | `Design Reference` + `Adapt` | `core/src/domain/content_identity.rs:64-100`（`ContentKind::Memory/ModelEntry`）、`core/src/ops/decisions/schema.rs:176-256`（内置+用户目录热加载隔离模式）、`core/src/service/agent_mcp/SKILL.md` | 保留 `LICENSE`、`NOTICE` 及 §4(b) 修改说明 |
| `mind-map` (`main` · `5ee941d`) | [https://github.com/wanglin2/mind-map](https://github.com/wanglin2/mind-map) | **MIT** | `Direct Port` + `Adapt` | `simple-mind-map/src/parse/{markdownTo.js:46-113,toMarkdown.js:16-49,toTxt.js:1-35,xmind.js:18-337}`、`simple-mind-map/src/plugins/{Export.js:17-460,ExportPDF.js:6-71,ExportXMind.js:4-24}`、`simple-mind-map/index.js:68-147,731-767` | 保留原 MIT `LICENSE` 与版权声明 |
| `tagspaces` Core (`develop` · `c5c3aac`) | [https://github.com/tagspaces/tagspaces](https://github.com/tagspaces/tagspaces) | **AGPL-3.0 Core** | `Direct Port` + `Design Reference` | `src/renderer/services/taglibrary-utils.ts:14-145`、`src/renderer/services/export-import-utils.ts:49-168`、`src/renderer/services/export-import-validators.ts:29-368`、`src/renderer/services/secure-crypto.ts:157-250`、`src/renderer/services/zodObjects.ts:19-104`、`src/renderer/services/thumbsgenerator.ts:330-386`、`src/renderer/components/RenderPerspective.tsx:186-250`（`PerspectiveBoundary`） | **零 `tagspacespro/` 污染**：严禁引入 `tagspacespro/`、`@tagspacespro/*`、`Pro.UI.AiGenerationDialog`、`Pro.exportAsCsv`、`Pro.contextProviders.AiTemplatesContext`、`Pro.contextProviders.FileTemplatesContext`；替换默认导出文件名前缀为 `evosim-*`；遵守 AGPL-3.0 §13 |

## Acceptance Criteria & Test Coverage

- **TC-09（F8）**：经 spec2agent 查询接口跨库检索命中；停用 Embedding 额度后接口侧 BM25 兜底仍可用；接口不可用时明确报错不伪造本地结果。
- **TC-11 / TC-12（A1/A2）**：从空白起步经行业模板加载 Agent 角色 + Skill 链 + 校验规则 → 产出 `result/` 代码；质量门（`aggregate >= 75`, 单维 `>= 40`）与 `pre-goal.sh` 7 步门禁拦截未就绪状态；生成代码测试经 spec2agent 补齐。
- **TC-14（A4）**：前端图形化调度 spec2agent 适配任务；单容器单任务排队与结果回调生效。
- **TC-15（A5）**：产物一产出 `result/` ZIP/tar.gz（≤2GB、1h 签发 URL、空目录拦截）+ 自包含 HTML/PNG/SVG/PDF/XMind/JSON Canvas 快照（独立降级 + SHA-256 收据）+ `.tsec` 加密配置信封；产物二前置校验（非文档类 + Docker 已就绪）并经 A4 产出 SDK/OpenAPI/SKILL.md/MCP JSON。
- **TC-20（B10 部分）与 TC-23（C1）**：各栏 YAML/JSON 组件外接、内部 API CRUD 走 B8/B9 提交落盘且在沙箱与 `ErrorBoundary` 中运行；四项 2.x 预留策略接口至少各有 1 个扩展实现可替换默认策略且不破坏主线；三类插件可注册沙箱运行。
- **TC-25（C3）**：跨项目经验迁移生效；Graphiti 双时态事实失效/版本回溯可用；团队记忆资产可导出。
- **TC-26（C4）**：Prompt 流式落图、节点上下文注入与 Vision 参考生图生效；风格指南 tag 枚举约束生效；空图槽自动回填；生成图矢量化与节点附件缩略图经 B9 落盘且可回退。

## Impact

- 闭合 EvoSim 2.x→3.x→4.x→5.x 全部 15 个能力域与 TC-02..TC-27 完整验收矩阵。
- 落地全仓 AGPL-3.0 §13「Corresponding Source」入口与 `THIRD_PARTY_NOTICES.md` 发布包审计。
