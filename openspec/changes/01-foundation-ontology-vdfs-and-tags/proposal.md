# Proposal: 01-foundation-ontology-vdfs-and-tags

## Why

EvoSim 的图谱节点当前基于路径引用本地文档与源码，一旦文件移动或重命名即发生引用断链；同时缺少强类型本体 Schema 注册表、无锁边车标签词表与外部 RAG 命中回溯图谱的结构化数据层。本变更确立 EvoSim 的底层内容寻址与本体数据底座，为后续多布局画布、混合检索、权限护栏与 Checkpoint 回退提供稳定的数据契约。

## What Changes

### In Scope
- **关联 EvoSim 功能编号与版本层**：`C17`（5.x OAG 结构化数据层：本体对象模型 + Schema 注册表 + KAG 双向互索引 + 实时校验 + OWL/RDF 往返）、`C18`（5.x 图谱关联检索：外部 RAG 检索结果回溯本体对象并高亮）。
- 建立 Rust Workspace 基础底座（MSRV 1.95、`sqlx 0.9`、`ts-rs 12`、`schemars 1.2`），落地零 Tauri 耦合的 `evosim-content-id` 与本体/引用存储契约。
- 落地双层 BLAKE3 `ContentIdentity`（58 KiB 采样哈希 + 全量校验哈希 + 27 类 `ContentKind`），实现本地代码/文档搬家不丢引用的 KAG 互索引。
- 落地工作区隔离 `TagLibrary`（只读官方行业标签包 + 工作区自定义词表）、双模无锁标签存储（`.ts/` 边车 JSON 与文件名编码，不篡改原文件内容哈希）、Zod 受控打标 Schema 及 macOS Finder `xattr` 原生标签桥接。
- 落地外部 RAG 命中文档到本体对象的自动关联匹配、概念对齐二次回溯与对象回链缓存（C18）。

### Out of Scope
- 15 种多布局图谱渲染、四合一/三合一全文向量检索引擎与命令面板（归属 `02-multimodal-canvas-layout-and-search`）。
- Space Grant / Dual-Mode MCP / C16 检索期权限过滤、多 Agent 乐观锁写入与 Quiescent Backup 快照（归属 `03-security-mcp-agent-write-and-checkpoints`）。
- DAG 工作流引擎、沙盘推演、动作闭环与 LLM-as-Judge（归属 `04-orchestration-simulation-and-llm-judge`）。
- 任何 `tagspacespro/` 或 `@tagspacespro/*` 商业模块（永久禁止）。

## Capabilities

### New Capabilities
- `ontology-vdfs-data-layer`: 定义本体对象模型、Schema 注册表与实时校验、OWL/RDF 往返保真、VDFS 双层内容身份哈希、KAG 双向互索引、工作区无锁边车标签库及外部 RAG 文档回溯本体对象关联。

### Modified Capabilities
- 无（基线首期能力定义）。

## 4-Repo Reuse & License Compliance

> **上游需求基线**：`/root/codespace/docs/feature/evosim-feature-analysis.md`（`C17`、`C18`、`TC-18`、`TC-19`）

| 上游仓库 | GitHub 上游地址 | 许可证 | 复用策略 | 核验源码锚点 | 合规义务 |
|---|---|---|---|---|---|
| `spacedrive` (`main` · `c3523cc`) | [https://github.com/spacedriveapp/spacedrive](https://github.com/spacedriveapp/spacedrive) | **Apache-2.0** | `Direct Port` | `core/src/domain/content_identity.rs:1-402`（`ContentIdentity`, `ContentKind`, `ContentHashGenerator`） | 保留 `LICENSE`、`NOTICE` 及 §4(b) 修改说明；替换 `specta` 为 `ts-rs 12` |
| `knovum` (`main` · `d9e0bf1`) | [https://github.com/madebyzan/knovum](https://github.com/madebyzan/knovum) | **MIT** | `Adapt` | `src-tauri/crates/spaces-knowledge/src/projection/object_types.rs:1-66`、`src-tauri/crates/spaces-knowledge/src/grounding/citations/mod.rs:1-74`、`src-tauri/src/spaces/agent_mcp_server/query/search.rs:116-144`、`src-tauri/crates/spaces-db/migrations/0001_spaces.sql:79-85,342-350` | 保留原 MIT `LICENSE` 与版权声明 |
| `tagspaces` Core (`develop` · `c5c3aac`) | [https://github.com/tagspaces/tagspaces](https://github.com/tagspaces/tagspaces) | **AGPL-3.0 Core** + `@tagspaces/*` **MIT** | `Direct Port` + `Adapt` + `NPM Dependency` | `src/renderer/services/taglibrary-utils.ts:14-145`、`src/renderer/services/zodObjects.ts:19-104`、`src/renderer/hooks/TaggingActionsContextProvider.tsx:249-985`、`src/renderer/utils/CommonLocation.ts:1246-1308`、`src/main/macUserTags.ts:26-94`；MIT 包 `@tagspaces/tagspaces-common@4.8.9` | **零 `tagspacespro/` 污染**：严禁引入 `tagspacespro/`、`@tagspacespro/*`、`src/renderer/pro/index.ts`、`Pro.*`；EvoSim 整体遵循 AGPL-3.0 §13；替换 `tagspaces` 商标与存储键名前缀 |

## Acceptance Criteria & Test Coverage

- **TC-18（C17）**：节点升级为六字段组本体对象；Schema 校验拦截缺失必填字段、非法枚举与违反关系基数操作；文件重命名/移动后基于 `ContentIdentity` 仍能完成对象↔文本/代码双向回溯；OWL/RDF 往返导入导出保真度校验通过。
- **TC-19 部分（C18）**：F8 外部 RAG 命中文档自动回溯关联本体对象并返回高亮目标清单；无交集文档显式返回“未发现图谱关联”且不做空高亮。
- **合规门禁**：仓库静态扫描 `tagspacespro` / `@tagspacespro` / `Pro.contextProviders` 零命中；`NOTICE` 与 `THIRD_PARTY_LICENSES/` 完整存在。

## Impact

- 新增 Rust crate：`crates/evosim-content-id/`、本体与引用 Schema 模块（供 `evosim-storage-sqlite` 与 `evosim-search` 消费）。
- 新增前端模块：`packages/web/src/vendor-agpl/tagspaces-core/`（隔离 AGPL-3.0 Core 移植文件）与 `packages/web/src/ontology/`。
- 为后续 Change `02`–`05` 提供统一的 `OntologyObject`、`ContentIdentity`、`TagLibrary` 与 `CitationRef` 数据契约。
