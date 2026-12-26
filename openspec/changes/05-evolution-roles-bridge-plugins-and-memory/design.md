# Design: 05-evolution-roles-bridge-plugins-and-memory

外部集成目标为 [spec2agent](https://github.com/cycliclab/spec2agent)。复用策略为 NPM/Cargo Dependency，以独立 CLI 方式调用 MIT 许可的 0.1.0 快照，不复制源码。上游 Git Commit 为 TBD，上传包未提供提交信息，快照 SHA-256 和命令映射见接入说明。任务标识与套接字消息遵循 [EvoSim 侧协议](../../../docs/spec2agent.md)。

## Context

Change 05 在前 4 个变更的底座之上补齐 EvoSim 3.x 演化/桥接导出生态、4.x 编辑器创造模式与 5.x 插件/记忆/画布生图扩展。本设计严格遵守两大边界：（1）跨 App 职责不越界（EvoSim 不承载外部 RAG 引擎，不重复实现 spec2agent 代码端点扫描）；（2）AGPL-3.0 合规与零 `tagspacespro/` 污染（包括对外网络服务的 AGPL-3.0 §13 Corresponding Source 披露机制）。

## Goals / Non-Goals

**Goals:**
- 复用 `mind-map` `parse/{markdownTo,toMarkdown,toTxt,xmind}.js` 与 `Export*.js` 实现零 DOM 依赖的文档纲要 ↔ 图谱转换及多格式快照导出。
- 复用 `tagspaces` Core `export-import-utils.ts` + `export-import-validators.ts` + `secure-crypto.ts` 实现 `.tsec` 加密配置信封，替换全部 `tagspaces` 商标前缀为 `evosim-*`。
- 落地 A4 spec2agent 调度器（Unix Socket / gRPC 单容器单任务排队）与 A5 双类导出（产物一代码+快照独立降级；产物二经 A4 编排产出项目接口资产）。
- 落地 B10 编辑器创造模式与 C1 三类插件 + 2.x 四项策略接口扩展验证，结合 `knovum` 编译期 JSON Schema 校验与 `tagspaces` Core `PerspectiveBoundary`（`ErrorBoundary`）沙箱隔离。
- 落地 C3 双层记忆中枢消费者接入（TencentDB Agent Memory + Graphiti）与 C4 画布 AI 生图（OpenPencil 改写移植，接入 B11 多模型凭据与 B8/B9 草稿落盘）。

**Non-Goals:**
- 不在 EvoSim 内自建向量外部知识库或替代 spec2agent CLI。
- 不实现任何商业闭源插件或 `tagspacespro/` 视角/对话框。

## Architecture

```text
+-------------------------------------------------------------------------------+
|                     EvoSim 3.x - 5.x Ecosystem & Extensions                   |
|  +-------------------------+    +------------------------------------------+  |
|  | A1/A2 Evolution & Roles |    | B10/C1 Creation Mode & Plugin Sandbox    |  |
|  | - Phase 0->3 + pre-goal |    | - editor-components.yaml CRUD API        |  |
|  | - Quality Gate (>=75/40)|    | - compiled_validator [knovum]            |  |
|  | - MD <-> Graph [mindmap]|    | - ErrorBoundary Sandbox [tagspaces Core] |  |
|  | - Industry TagPacks     |    | - 4 Strategy Ext (Layout/Search/Agent/WF)|  |
|  +------------+------------+    +---------------------+--------------------+  |
|               |                                       |                       |
|               v                                       v                       |
|  +-------------------------+    +------------------------------------------+  |
|  | A4/A5/F8 Bridge & Export|    | C3 Memory Hub & C4 Canvas AI Image       |  |
|  | - F8 -> spec2agent Query  |    | - Consumer -> TencentDB Agent Memory     |  |
|  | - A4 -> UnixSock / gRPC |    | - Consumer -> Graphiti Bi-Temporal Graph |  |
|  |   Single-Container Queue|    | - C4 OpenPencil Port -> SSE Canvas Stream|  |
|  | - A5-1: result/ + HTML/ |    |   + Style Guide Zod + Slot Enrich + Vec  |  |
|  |   PDF/XMind/.canvas/tsec|    |   + resizeImg Thumb -> B8/B9 Attachment  |  |
|  | - A5-2: A4 -> SDK/MCP   |    +------------------------------------------+  |
|  +------------+------------+                                                  |
+---------------|---------------------------------------------------------------+
                | Unix Socket (local) / gRPC + mTLS (cluster)
                v
+-------------------------------------------------------------------------------+
|     External Peer Services: spec2agent Container | TencentDB Memory | Graphiti  |
+-------------------------------------------------------------------------------+
```

## Decisions

1. **多格式导出与加密信封四仓协同（A5）**：
   - 产物一拆分为三条互相独立不牵连的导出管线：① `result/` 代码包（异步压缩 + 2 GB 上限 + 缓存清单 + 1h 签发 URL）；② 图谱可视化与互通快照（自包含 HTML + `knovum` `canvas_exchange/export::publish` 原子 `.canvas` + `mind-map` `Export.js`/`ExportPDF.js`/`ExportXMind.js`/`xmind.js`/`toMarkdown.js` + spec SHA-256 交付收据）；③ 工作区加密配置信封（`tagspaces` Core `export-import-utils.ts` + `export-import-validators.ts` + `secure-crypto.ts` `.tsec`，清洗 `NON_IMPORTABLE_SETTINGS_KEYS` 并改名为 `evosim-settings-export`）。
   - 产物二严格前置校验（软件/系统项目 + Docker 容器运行中），经 A4 调度 spec2agent 写入共享数据卷 `/data/output/`，失败重试 1 次并保留已生成格式的部分产出。
2. **B10 组件沙箱与 C1 策略自证**：
   - 参考 `knovum/src-tauri/src/spaces/actions/mod.rs:220-258` 的 `LazyLock` 编译 `jsonschema::Validator` 校验 `editor-components.yaml`；参考 `mind-map/simple-mind-map/index.js:68-147` 双阶段插件生命周期（`preload` / `beforePluginDestroy`）与 `tagspaces` Core `src/renderer/components/RenderPerspective.tsx:186-250` 的 `React.lazy` + `ErrorBoundary` 隔离单组件崩溃；所有布局插件产出须遵守 `archify #2` 统一 `data-node-*`/`data-edge-*` 契约，保证 NodePopup/F3 高亮不耦合布局实现。
3. **C3 记忆中枢消费者边界**：
   - EvoSim 不自持记忆数据库，经统一消费者适配层对接 `TencentDB Agent Memory`（团队 Chat Memory / Skill / ACL）与 `Graphiti`（双时态对象历史与版本回退），导出的团队记忆资产统一标注 `ContentKind::Memory`（`spacedrive/core/src/domain/content_identity.rs:64-100`）纳入内容寻址体系。
4. **C4 画布 AI 生图管线耦合**：
   - 改写移植 `openpencil` 的 `op-chat-agent`/`op-orchestrator`/`style_guide`/`op-image-enrich` 能力块，provider 凭据统一走 Change 03 的 B11 注册表/BYOK，风格 tag 约束复用 `tagspaces` Core `zodObjects.ts::getZodTags`，缩略图生成复用 `thumbsgenerator.ts::resizeImg`（`createImageBitmap` + `OffscreenCanvas`），所有生成产物作为节点附件进入 B8 草稿态与 B9 提交/回退闭环。
5. **AGPL-3.0 §13 网络服务源码披露**：
   - 在 Web UI「关于 / 设置」页与底部栏、以及 MCP/HTTP 网关元数据中固定暴露 Corresponding Source 仓库地址与当前版本 Commit，并附带 `THIRD_PARTY_NOTICES.md` 展示 MIT（`knovum`/`mind-map`/`@tagspaces/*`）与 Apache-2.0（`spacedrive` `NOTICE`）完整归属。

## Risks / Trade-offs

- **风险 1（A1 Markdown 解析丢失正文段落）**：核验发现 `mind-map/simple-mind-map/src/parse/markdownTo.js` 仅解析 Heading 与 List，不含正文段落/代码块/frontmatter。移植 EvoSim A1 时必须在 AST 遍历中扩展捕获段落与代码块并写入 `data.note` / `node-contents/{id}.json`。
- **风险 2（A4 跨节点调度与数据卷写入异常）**：Docker 共享数据卷权限或网络中断可能导致 `/data/output/` 写失败；须先探活数据卷可写性再下发任务，并在失败时保留部分成功产出。
- **风险 3（C4 小模型生图提示词失控）**：遵循需求规格按模型能力分档下发全量/简化 Prompt，并对风格指南 tag 强制执行 Zod 枚举校验。

## Migration / Compatibility

- `TransferEnvelope` 保留 `normalizeEnvelope()` 向下兼容 `exportVersion: 0` 至 `EXPORT_VERSION = 1`；2.x 预留的四项策略接口在 C1 落地后保持零破坏性签名兼容。
