# EvoSim 前端画布与标签工作台源码复用矩阵（SimpleMindMap + TagSpaces Core）

> **文档角色**：`miner-web` 一手源码核验产物 · **目标系统**：EvoSim（完全开源，AGPL-3.0）
> **基线仓库**：
> 1. `mind-map`（SimpleMindMap）：https://github.com/wanglin2/mind-map · 本地路径 `/root/codespace/source-code/editors-charts/mind-map`（`main` · `5ee941d` · `simple-mind-map@0.14.0-fix.3` · **MIT**）
> 2. `tagspaces`（TagSpaces Core）：https://github.com/tagspaces/tagspaces · 本地路径 `/root/codespace/source-code/dev-tools-verticals/tagspaces`（`develop` · `c5c3aac` · `v6.15.3` · **AGPL-3.0 Core** + `@tagspaces/*` **MIT** 共享库；**严格排除 `tagspacespro/` 与 `@tagspacespro/*` 商业闭源模块**）
> **需求基准**：`/root/codespace/docs/feature/evosim-feature-analysis.md`（全量覆盖 F2–F10、A1–A5、B3/B8–B12、C1–C4、C13–C19 与验收用例 TC-02–TC-27）

---

## 1. 全量需求到源码复用矩阵（EvoSim Feature-to-Source Matrix）

> **复用策略定义**：
> - `NPM Dependency`：直接通过 npm 引入上游开源包（保留上游版权），通过薄封装层接入 React/ReactFlow。
> - `Direct Port`：直接拷贝/移植核心纯逻辑 TS/JS 文件到 EvoSim 源码树（几乎零业务逻辑重写，仅替换存储/上下文依赖）。
> - `Adapt`：基于一手源码提取核心算法、状态机或 React 组件结构，改造以适配 EvoSim 的 ReactFlow 画布 / OAG 本体模型 / 无 Redux 架构。
> - `Design Reference`：借鉴架构模式或数据结构契约，在 EvoSim 目标栈中自研实现。

### 1.1 核心功能映射表（F / A / B / C 全覆盖）

| EvoSim 需求 ID | 版本 / 所属模块 | 复用源 | 核验源码路径（仓库根相对） | 精确导出类 / 函数 / Schema 符号 | 核验行号 | 复用策略 | React / ReactFlow 集成工作量与要点 |
|---|---|---|---|---|---|---|---|
| **F2** | 2.x 沙盘推演模式 | `mind-map` | `simple-mind-map/src/plugins/Demonstrate.js` | `Demonstrate`（`getStepList`, `jump`, `updateHighlightEl`, `enter`, `exit`） | `L21-L444` | `Design Reference` | **低（1-2d）**：复用 DFS 步骤序列生成与视口聚焦+遮罩高亮状态机，对接 ReactFlow `fitBounds` 实现推演节拍回放（配合 archify #7 Story Trail）。 |
| **F3** | 2.x 语义搜索引擎（图谱内搜索） | `mind-map` | `simple-mind-map/src/plugins/Search.js` | `Search`（`search`, `doSearch`, `searchNext`, `jump`, `replace`, `replaceAll`, `clearHighlightOnReadonly`） | `L12-L325` | `Adapt` | **低（1-2d）**：复用只读/编辑双态搜索游标（`currentIndex`/`matchNodeList`）与隐藏节点展开定位模式；将 `bfsWalk` 替换为 EvoSim `SearchOrchestrator`（Fuse.js + MiniSearch + Embedding）。 |
| **F3** | 2.x 语义搜索引擎（本地多条件过滤） | `tagspaces` | `src/renderer/services/search.ts`<br>`src/renderer/tagspaces.namespace.d.ts` | `Search.searchLocationIndex`, `haveSearchFilters`, `defaultTitle`, `TS.SearchQuery`（`tagsAND`/`tagsOR`/`tagsNOT`/`fileTypes`/`searchType`） | `search.ts:L29-L58`<br>`namespace:L99-L125` | `NPM Dependency` + `Direct Port` | **低（1d）**：直接依赖 MIT 包 `@tagspaces/tagspaces-search@4.9.3`（内置 `fuse.js@7.5.0`），复用 `haveSearchFilters` 的“全类型拷贝误判修复”与 `tagsAND/OR/NOT` 布尔过滤模型。 |
| **F4** | 2.x workflow 编排引擎（画布交互层） | `mind-map` | `simple-mind-map/src/plugins/AssociativeLine.js`<br>`simple-mind-map/src/plugins/OuterFrame.js` | `AssociativeLine`（`createLine`, `completeCreateLine`, `addLine`, `updateAllLinesPos`）<br>`OuterFrame`（`addOuterFrame`, `renderOuterFrames`, `getStyle`） | `AssociativeLine.js:L30-L765`<br>`OuterFrame.js:L50-L413` | `Design Reference` | **中（3-4d）**：F4 引擎执行层复用 n8n；画布层在 ReactFlow `Free Workflow Canvas` 中参考 `AssociativeLine` 的相对控制点偏移（`associativeLineTargetControlOffsets`）与 `OuterFrame` 组框（Subflow/Group Node）序列化。 |
| **F5** | 2.x 多 Agent 并行与协同（前端协同感知） | `mind-map` | `simple-mind-map/src/plugins/Cooperate.js` | `Cooperate`（`ydoc`, `ymap`, `initData`, `updateChanges`, `onObserve`, `onNodeActive`, `onAwareness`, `setUserInfo`） | `L13-L284` | `Adapt` | **中（3-5d）**：借鉴「树↔平级 UID Map」无损转换（`transformTreeDataToObject` / `transformObjectToTreeData`）+ `Y.Doc`/`Y.Map` 事务差量同步 + `awareness` 节点锁定/协作者头像指示，用于多 Agent/多终端子树锁定可视化。 |
| **F6** | 2.x Gap Detection 与主动建议 | `mind-map` | `simple-mind-map/src/plugins/Search.js`<br>`simple-mind-map/src/plugins/OuterFrame.js` | `Search.jump`（聚焦定位）、`OuterFrame.addOuterFrame`（缺口分组高亮） | `Search.js:L231-L233`<br>`OuterFrame.js:L129-L163` | `Design Reference` | **低（1d）**：建议面板点击跳转复用 `jump` 游标联动；风险簇高亮参考 `OuterFrame` 包围盒计算（`getNodeListBoundingRect`）。 |
| **F8** | 2.x RAG 知识库检索（本地资产展示） | `tagspaces` | `src/renderer/perspectives/list/components/RowCell.tsx`<br>`src/renderer/services/thumbsgenerator.ts` | `RowCell`, `extractPDFcontent`, `generateThumbnailPromise` | `RowCell.tsx:L88-L250`<br>`thumbsgenerator.ts:L122-L216` | `Adapt` | **低（1-2d）**：RAG 检索引擎归 spec2agent，EvoSim 端复用 `RowCell` 紧凑结果行与 `extractPDFcontent`/`thumbsgenerator` 展示引用源缩略图。 |
| **F9** | 2.x 知识图谱引擎与多布局渲染（15 种布局） | `mind-map` | `simple-mind-map/src/layouts/Base.js`<br>`MindMap.js`, `LogicalStructure.js`, `OrganizationStructure.js`, `CatalogOrganization.js`, `Timeline.js`, `VerticalTimeline.js`, `Fishbone.js`, `fishboneUtils.js`<br>`simple-mind-map/src/plugins/MindMapLayoutPro.js`<br>`simple-mind-map/src/plugins/MiniMap.js` | `Base`（`createNode`, `getNodeBoundaries`, `createFoldLine`, `cubicBezierPath`, `quadraticCurvePath`）<br>7 大布局类（覆盖 14 种 `CONSTANTS.LAYOUT` 变体）<br>`MindMapLayoutPro`, `MiniMap` | `Base.js:L7-L682`<br>`MindMap.js:L6-L417`<br>`Timeline.js:L6-L363`<br>`VerticalTimeline.js:L6-L437`<br>`Fishbone.js:L9-L567`<br>`fishboneUtils.js:L3-L248` | `NPM Dependency`（脑图/鱼骨/时间轴桥接面板）或 `Adapt`（纯坐标算法移植至 ReactFlow） | **高（5-8d）**：详见 §3.2 边界架构。**核心收益**：直接补齐 EvoSim 15 布局中最缺的 **Mindmap / Timeline / VerticalTimeline / Fishbone / OrgChart / Catalog** 算法，无需从零手写树形防重叠与鱼骨斜线三角几何。 |
| **F9** | 2.x 辅助视角（网格/列表资产视图 + 缩略图） | `tagspaces` | `src/renderer/perspectives/grid/`<br>`src/renderer/perspectives/list/`<br>`src/renderer/perspectives/common/CellView.tsx`<br>`src/renderer/perspectives/grid/hooks/CellVisibilityContext.tsx`<br>`src/renderer/services/thumbsgenerator.ts`<br>`src/renderer/hooks/ThumbGenerationContextProvider.tsx` | `CellVisibilityProvider`（共享单一 `IntersectionObserver`）、`SortedDirContextProvider`、`CellView`（O(1) `Set` 选中隔离 + Shift/Ctrl 多选）、`GridCell`、`RowCell`、`generateThumbnailPromise`、`runInPool`（并发池 `limit=6` + `AbortSignal`） | `CellVisibilityContext.tsx:L56-L133`<br>`SortedDirContextProvider.tsx:L55-L142`<br>`CellView.tsx:L76-L354`<br>`thumbsgenerator.ts:L122-L1187`<br>`ThumbGenerationContextProvider.tsx:L68-L116` | `Adapt`（UI 去掉 MUI/Redux 改用 EvoSim UI 栈）+ `Direct Port`（`thumbsgenerator.ts`、`runInPool`、`CellVisibilityProvider`） | **中（3-4d）**：为 EvoSim 图谱节点附件库、设计资产目录提供开箱即用的 Grid/List 双视图与 PDF/Office/ZIP/音视频/代码文本全格式本地缩略图管线。 |
| **F10** | 2.x 浏览器式多任务窗口 | `tagspaces` | `src/renderer/perspectives/common/useReloadOnFocus.ts`<br>`src/renderer/services/utils-io.ts` | `createNewInstance`, `TS.BroadcastMessage`（跨标签页/跨窗口状态广播） | `utils-io.ts:L1128`<br>`namespace:L274-L278` | `Design Reference` | **低（0.5d）**：仅参考跨窗口广播与聚焦刷新契约（主体复用 cherry-studio/gloomberb）。 |
| **A1** | 3.x 演化模式（0→1，Markdown 纲要 ↔ 图谱） | `mind-map` | `simple-mind-map/src/parse/markdownTo.js`<br>`simple-mind-map/src/parse/toMarkdown.js` | `transformMarkdownTo`（基于 `mdast-util-from-markdown`）、`transformToMarkdown` | `markdownTo.js:L46-L113`<br>`toMarkdown.js:L16-L49` | `Direct Port` | **极低（0.5d）**：纯函数零 DOM 依赖，直接把 A1 阶段生成的 `gdd/*.md` 大纲解析为初始图谱树，或将图谱反写为 Markdown。 |
| **A2** | 3.x 预设 Agent 角色库 / 行业标签包 | `tagspaces` | `src/renderer/services/taglibrary-utils.ts`<br>`src/renderer/reducers/taglibrary-default.ts`<br>`src/renderer/reducers/smart-tags.ts` | `getTagLibrary`, `setTagLibrary`, `getAllTags`（`workSpaceId` 隔离 + 只读外部库 `ExtTagLibrary` + `fallbackToLibrary`）、`prepareTagGroupsForExport`, `exportTagGroups`, `getTagColors` | `taglibrary-utils.ts:L14-L145`<br>`taglibrary-default.ts:L22-L205`<br>`smart-tags.ts:L1-L84` | `Direct Port` | **低（1d）**：直接移植为 EvoSim 行业预设标签包/角色能力标签库（支持只读官方行业包 + 可编辑用户工作区包隔离与版本化 JSON 导出）。 |
| **A4** | 3.x spec2agent 调度器 | — | *无直接源码重叠* | — | — | `N/A` | 属于后端进程/容器任务调度（由后端 miner 负责）。 |
| **A5** | 3.x 导出代码库与图谱/配置资产 | `mind-map` | `simple-mind-map/src/plugins/Export.js`<br>`ExportPDF.js`, `ExportXMind.js`<br>`simple-mind-map/src/parse/xmind.js`<br>`simple-mind-map/src/parse/toMarkdown.js`, `toTxt.js` | `Export`（`png`, `jpg`, `svg`, `pdf`, `xmind`, `json`, `smm`, `md`, `txt`, `svgToPng` 超大画布 DPR 限幅与裁剪）、`ExportPDF`（`pdf-lib`）、`ExportXMind`、`parseXmindFile`、`transformToXmind` | `Export.js:L17-L460`<br>`ExportPDF.js:L6-L71`<br>`ExportXMind.js:L4-L24`<br>`xmind.js:L18-L337` | `Direct Port`（`xmind.js`/`toMarkdown.js`/`toTxt.js`/`ExportPDF.js`）+ `Adapt`（`svgToPng` 适配 ReactFlow SVG 导出） | **低-中（2-3d）**：直接补齐 EvoSim 图谱多格式互通（XMind 2023/XMind8 双向、Markdown/TXT、PNG/JPG/SVG、PDF），与 archify 自包含 HTML 分享包互补。 |
| **A5** | 3.x 导出配置/资产安全加密信封 | `tagspaces` | `src/renderer/services/export-import-utils.ts`<br>`src/renderer/services/export-import-validators.ts`<br>`src/renderer/services/secure-crypto.ts`<br>`src/renderer/services/locations-transfer.ts` | `buildEnvelope`, `serializeEnvelope`, `readImportFile`, `decryptEnvelope`, `parseEnvelope`, `EXPORT_VERSION`, `NON_IMPORTABLE_SETTINGS_KEYS`, `validateTagGroups`, `validateSearches`, `validateSettings`, `mergeImportedSettings`, `evaluatePasswordStrength`, `encryptString`, `decryptString`（PBKDF2 600k + AES-256-GCM） | `export-import-utils.ts:L49-L168`<br>`export-import-validators.ts:L29-L368`<br>`secure-crypto.ts:L157-L250`<br>`locations-transfer.ts:L25-L98` | `Direct Port` | **低（1-2d）**：纯 TS 零 React 依赖，直接复用为 EvoSim 项目配置/标签库/保存检索/密钥凭据（BYOK/S3）加密导出导入信封（`.json` / `.tsec`）。 |
| **B3** | 4.x 质量追溯（图片不良输入结构化解析 + 鱼骨根因视图） | `tagspaces` + `mind-map` | `src/renderer/services/zodObjects.ts`<br>`simple-mind-map/src/layouts/Fishbone.js` | `getZodTags`, `ObjectSchema`, `imageDescriptionObj`, `getZodDescription`<br>`Fishbone`（`FISHBONE` / `FISHBONE2` 因果鱼骨图） | `zodObjects.ts:L19-L104`<br>`Fishbone.js:L9-L567` | `Direct Port`（`zodObjects.ts`）+ `Adapt`（`Fishbone` 因果视图） | **低（1-2d）**：`getZodDescription` + `getZodTags` 直接用于 B3 多模态图片不良特征的 Zod 强约束抽取；`Fishbone` 承载制造质量根因（人机料法环测）因果呈现。 |
| **B8** | 4.x 用户自定义节点操作（增删改/多选复制粘贴/重挂父节点） | `mind-map` | `simple-mind-map/src/core/render/Render.js`<br>`simple-mind-map/src/plugins/Drag.js`<br>`simple-mind-map/src/plugins/Select.js`<br>`simple-mind-map/src/plugins/RichText.js` | `Render.registerCommands`（40+ 原子节点命令：`INSERT_NODE`, `INSERT_MULTI_CHILD_NODE`, `MOVE_NODE_TO`, `PASTE_NODE`, `CUT_NODE`, `SET_NODE_DATA` 等）、`Select`（框选 + 自动滚屏）、`Drag`（跨层重挂）、`RichText`（Quill 内联富文本 + IME 组合态保护） | `Render.js:L243-L378`<br>`Select.js:L5-L239`<br>`Drag.js:L12-L1285`<br>`RichText.js:L46-L884` | `Design Reference` / `Adapt` | **中（3-4d）**：ReactFlow 原生已覆盖画布拖拽与多选，重点借鉴 `Render.js` 的命令词汇表与 `RichText.js` 的 `compositionstart/end` 中文输入法防误触发处理及 `copyNodeTree` 子图深拷贝。 |
| **B9** | 4.x 提交修改与回退工作流（前端草稿撤销/重做 + 节点级 Diff） | `mind-map` | `simple-mind-map/src/core/command/Command.js`<br>`simple-mind-map/src/core/command/KeyCommand.js` | `Command`（`exec`, `add`, `remove`, `addHistory`, `back(step)`, `forward(step)`, `pause`, `recovery`, `clearHistory`, `emitDataUpdatesEvent` → `data_change_detail` `create`/`update`/`delete` 明细）<br>`KeyCommand`（`addShortcut`, `save`, `restore`, `defaultEnableCheck`） | `Command.js:L12-L259`<br>`KeyCommand.js:L4-L248` | `Direct Port` + `Adapt`（解耦 `this.mindMap` 改为 ReactFlow Draft Store） | **低（1-2d）**：直接移植 `Command` 历史栈（含节流、JSON 去重、n 步回退 `back(step)`、`pause/recovery` 批处理事务与 `emitDataUpdatesEvent` 差量明细）作为 B8/B9 前端草稿态撤销/重做与步骤溯源引擎。 |
| **B10** | 4.x 编辑器创造模式（可扩展插件与视图注册） | `mind-map` + `tagspaces` | `simple-mind-map/index.js`<br>`src/renderer/perspectives/index.tsx`<br>`src/renderer/components/RenderPerspective.tsx` | `MindMap.addPlugin` / `removePlugin` / `nodeInnerPrefixList` / `nodeInnerPostfixList` / `extendShapeList`<br>`AvailablePerspectives`, `loadExternalPerspectiveComponent`, `PerspectiveBoundary`（`ErrorBoundary` 沙箱隔离） | `index.js:L68-L100, L731-L767`<br>`perspectives/index.tsx:L126-L234`<br>`RenderPerspective.tsx:L186-L250` | `Design Reference` | **中（2-3d）**：参考 `MindMap` 节点前后置插槽与 `RenderPerspective` 的 `React.lazy` 动态加载 + `ErrorBoundary` 单组件故障隔离契约，落地 B10 YAML/JSON 组件沙箱运行。 |
| **B11** | 4.x 多模型管理 Admin Panel（BYOK 密钥静态加密） | `tagspaces` | `src/renderer/services/secure-crypto.ts`<br>`src/renderer/services/export-import-validators.ts` | `encryptString`, `decryptString`（AES-256-GCM + PBKDF2 600k + CBC-HMAC 降级）、`locationsHaveCredentials`, `evaluatePasswordStrength` | `secure-crypto.ts:L157-L250`<br>`export-import-validators.ts:L129-L144, L303-L368` | `Direct Port` | **极低（0.5d）**：直接用于 B11 BYOK 客户端/本地凭据加密存储与口令强度门禁。 |
| **B12** | 4.x 全局命令面板（快捷键冲突治理） | `mind-map` | `simple-mind-map/src/core/command/KeyCommand.js` | `KeyCommand`（`editNodeClassList` 输入焦点白名单防劫持、`beforeShortcutRun` 钩子、`save`/`restore` 临时快捷键栈） | `KeyCommand.js:L44-L162` | `Adapt` | **低（1d）**：解决 `⌘K` 命令面板与画布编辑框、终端、富文本编辑器之间的快捷键冲突。 |
| **C1** | 5.x 插件化与策略扩展 | `mind-map` + `tagspaces` | `simple-mind-map/index.js`<br>`simple-mind-map/src/core/render/Render.js`<br>`src/renderer/perspectives/index.tsx` | `MindMap.usePlugin` / `addPlugin` / `removePlugin`（`preload` 生命周期 + `beforePluginDestroy`）<br>`Render.setLayout`（动态查找 `layouts[layout] \|\| this.mindMap[layout]`）<br>`ExternalPerspectiveMetas` 动态扩展清单 | `index.js:L113-L147, L731-L767`<br>`Render.js:L117-L129`<br>`perspectives/index.tsx:L129-L141` | `Design Reference` | **低（1-2d）**：为 2.x 预留的 `LayoutStrategy` 与 5.x 布局/视角插件注册提供现成的双阶段（`preload` / `post-init`）生命周期模型。 |
| **C2–C4** | 5.x T3 对比评分 / 记忆中枢 / 画布 AI 生图 | `tagspaces` | `src/renderer/services/zodObjects.ts`（C4 风格/视觉属性约束）<br>`src/renderer/services/thumbsgenerator.ts`（C4 生成图缩略图管线） | `getZodTags`, `getZodDescription`, `resizeImg`（`createImageBitmap` + `OffscreenCanvas` 离屏缩放） | `zodObjects.ts:L32-L104`<br>`thumbsgenerator.ts:L330-L386` | `Direct Port` | **极低（0.5d）**：C2/C3 无直接重叠；C4 画布生图复用 `resizeImg` 生成节点附件缩略图、`getZodTags` 做风格指南 tag 枚举约束。 |
| **C13–C16** | 5.x 确定性逻辑 / 动作闭环 / 推演链 / 权限护栏 | `mind-map` | `simple-mind-map/src/plugins/Demonstrate.js`（C15 路径回放参考）<br>`simple-mind-map/src/plugins/AssociativeLine.js`（C15 因果跨链连线参考） | `Demonstrate.jump`, `AssociativeLine.drawLine` | `Demonstrate.js:L282-L387`<br>`AssociativeLine.js:L254-L320` | `Design Reference` | **低（1d）**：C13/C14/C16 主体归后端（Knovum/Spacedrive/semantica）；前端仅借鉴因果连线与步骤回放可视化。 |
| **C17** | 5.x OAG 本体对象模型 + 标签/无锁文件元数据 | `tagspaces` | `src/renderer/services/taglibrary-utils.ts`<br>`src/renderer/hooks/TaggingActionsContextProvider.tsx`<br>`src/renderer/utils/CommonLocation.ts`<br>`src/main/macUserTags.ts`<br>`src/renderer/services/zodObjects.ts` | `TS.Tag`, `TS.TagGroup`, `TS.FileSystemEntryMeta`, `addTagsToFsEntry`（文件名编码 vs `.ts/` 边车 JSON 双模式）, `loadFileMetaDataPromise`, `loadDirMetaDataPromise`, `readMacOSTags`, `parseMacUserTags`, `getZodTags` | `taglibrary-utils.ts:L14-L145`<br>`TaggingActionsContextProvider.tsx:L249-L985`<br>`CommonLocation.ts:L1246-L1308`<br>`macUserTags.ts:L26-L94` | `Direct Port`（`taglibrary-utils.ts`, `macUserTags.ts`, `zodObjects.ts`）+ `Adapt`（双模标签读写封装，依赖 MIT 包 `@tagspaces/tagspaces-common/paths`） | **中（2-3d）**：将 TagSpaces 无锁边车（`.ts/*.json`）+ 文件名标签 + macOS Finder `xattr` 桥接映射到 C17 本体 `sources` 外部文件互索引，且不锁死本地文件。 |
| **C18–C19** | 5.x 图谱关联检索 / 三合一全文检索 + 结构化字段过滤 | `tagspaces` + `mind-map` | `src/renderer/services/search.ts`<br>`src/renderer/tagspaces.namespace.d.ts`<br>`simple-mind-map/src/plugins/Search.js` | `TS.SearchQuery`（结构化多维过滤字段：`tagsAND/OR/NOT`, `fileTypes`, `lastModified`, `fileSize`, `tagTimePeriodFrom/To`）、`Search.searchLocationIndex`、`Search.doSearch` | `search.ts:L29-L58`<br>`namespace:L99-L125`<br>`Search.js:L109-L157` | `NPM Dependency` + `Adapt` | **低-中（2d）**：与 C19 `type:/tag:/status:` 结构化字段检索对齐，前端多条件过滤 Chips 与画布定位高亮直接复用。 |

### 1.2 验收标准（Acceptance Criteria / TC）源码复用支撑映射

| 验收用例 | 关键可测试判据 | `mind-map` / `tagspaces` 支撑模块与贡献 |
|---|---|---|
| **TC-03 / TC-04 (F3)** | 模糊匹配容忍拼写错误；`type:/tag:/status:` 过滤准确；点击结果画布平移高亮且不干扰缩放拖拽 | `@tagspaces/tagspaces-search`（Fuse.js + AND/OR/NOT 标签过滤）+ `mind-map`: `simple-mind-map/src/plugins/Search.js`（只读态独立高亮与游标步进） |
| **TC-10 (F9)** | 15 种布局自动/手动切换；ReactFlow 渲染 + 1k+ 节点切换引擎 | `mind-map`: `simple-mind-map/src/layouts/*` 补齐 Mindmap / Timeline / VerticalTimeline / Fishbone / Org / Catalog；`tagspaces`: `src/renderer/perspectives/{grid,list}` 补充辅助资产视图 |
| **TC-11 / TC-12 (A1/A2)** | 行业模板加载、Markdown 大纲 ↔ 图谱转换、行业标签/校验规则生效 | `mind-map`: `simple-mind-map/src/parse/markdownTo.js` + `simple-mind-map/src/parse/toMarkdown.js`；`tagspaces`: `src/renderer/services/taglibrary-utils.ts`（工作区只读外部库）+ `src/renderer/services/zodObjects.ts` |
| **TC-13 (B3)** | 图片输入反推根因 + 可疑链路/因果呈现 | `tagspaces`: `src/renderer/services/zodObjects.ts`（`getZodDescription` / `getZodTags` 图片结构化抽取）+ `mind-map`: `simple-mind-map/src/layouts/Fishbone.js`（鱼骨因果图） |
| **TC-15 (A5)** | 导出代码库/图谱资产包（多格式图谱快照 + 加密配置导入导出） | `mind-map`: `simple-mind-map/src/plugins/Export*.js` + `simple-mind-map/src/parse/xmind.js`（PNG/SVG/PDF/XMind/MD/JSON）；`tagspaces`: `src/renderer/services/export-import-utils.ts` + `src/renderer/services/secure-crypto.ts`（PBKDF2+AES-GCM `.tsec`） |
| **TC-18 (C17)** | 本体 Schema 校验拦截非法 + 对象↔本地文件互索引无锁不丢 | `tagspaces`: `src/renderer/services/zodObjects.ts` + `src/renderer/services/export-import-validators.ts`；`src/renderer/hooks/TaggingActionsContextProvider.tsx` 边车 `.ts/` 元数据 + `src/main/macUserTags.ts` |
| **TC-20 (B8–B10)** | 草稿态编辑不落盘、n 步前端回退、步骤 Diff 溯源、组件沙箱隔离 | `mind-map`: `simple-mind-map/src/core/command/Command.js`（`back(step)`/`forward(step)`/`data_change_detail` 节点级 Diff）；`tagspaces`: `src/renderer/components/RenderPerspective.tsx`（`ErrorBoundary` 组件隔离） |
| **TC-22 (B11/B12)** | ⌘K 命令面板快捷键无冲突 + BYOK 密钥安全存储 | `mind-map`: `simple-mind-map/src/core/command/KeyCommand.js`（焦点白名单 + 临时快捷键栈）；`tagspaces`: `src/renderer/services/secure-crypto.ts` + `evaluatePasswordStrength` |
| **TC-23 (C1)** | 替换 2.x 策略接口并加载外部布局/视角插件 | `mind-map`: `simple-mind-map/index.js` 插件注册表 + `tagspaces`: `src/renderer/perspectives/index.tsx` 外部视角动态加载器 |
| **TC-26 (C4)** | 画布生图风格 tag 约束 + 产物缩略图附件化 | `tagspaces`: `src/renderer/services/zodObjects.ts`（`getZodTags` 风格枚举）+ `src/renderer/services/thumbsgenerator.ts`（`OffscreenCanvas` 缩略图） |

---

## 2. 深度模块源码拆解（Deep Module Breakdown）

### 2.1 命令历史与撤销/重做引擎（`mind-map` `Command.js` + `KeyCommand.js`）

**核心文件**：
- `/root/codespace/source-code/editors-charts/mind-map/simple-mind-map/src/core/command/Command.js`（259 行）
- `/root/codespace/source-code/editors-charts/mind-map/simple-mind-map/src/core/command/KeyCommand.js`（248 行）
- `/root/codespace/source-code/editors-charts/mind-map/simple-mind-map/src/core/render/Render.js`（`registerCommands` `L243-L378`）

**关键机制核验**：
1. **快照栈与指针模型（`Command.js:L17-L169`）**：
   - `this.history: string[]` 以 JSON 字符串形式存全量树快照（避免对象引用污染），`this.activeHistoryIndex` 维护当前指针。
   - **写入节流与去重（`L21-L26, L104-L129`）**：构造函数将 `addHistory` 包装为 `throttle(this.addHistory, opt.addHistoryTime)`（保留 `originAddHistory` 供初始化/退出编辑态同步强制入栈）；入栈前严格比对 `lastDataStr === dataStr`，完全相同则跳过；若当前指针不在栈顶，先 `this.history.slice(0, this.activeHistoryIndex + 1)` 截断 redo 分支；超 `maxHistoryCount` 时 `shift()` 淘汰最老快照。
   - **多步回退/前进（`L132-L169`）**：`back(step = 1)` 与 `forward(step = 1)` 直接支持 **n 步原子跳转**，带越界保护（`activeHistoryIndex - step >= 0` / `+ step <= len - 1`），完美对应 EvoSim **B9「前端单步骤或 n 步骤回退 + 越界拦截」**。
   - **事务暂停/恢复（`L31-L39`）**：`pause()` / `recovery()` 用于批量命令或演示模式临时关闭快照采集；且 `exec()` 对 `['BACK', 'FORWARD', 'SET_NODE_ACTIVE', 'CLEAR_ACTIVE_NODE']`（`L66-L70`）自动免入栈。
2. **惰性节点级 Diff 引擎（`Command.js:L194-L256`）**：
   - `emitDataUpdatesEvent(lastDataStr, dataStr)` 先检查 `listenerCount('data_change_detail') > 0`（零监听零开销！），随后调用 `transformTreeDataToObject()`（`utils/index.js:L1289`）将新旧树压平为 `{ [uid]: node }` 映射，通过 `isSameObject()`（`utils/index.js:L1083`）输出精确操作数组：
     ```ts
     type DataChangeDetailItem =
       | { action: 'create'; data: NodeData }
       | { action: 'update'; oldData: NodeData; data: NodeData }
       | { action: 'delete'; data: NodeData };
     ```
   - **EvoSim B9 改造价值**：只需将该纯函数从 `MindMap` 树模型扩展为 `{ nodes: Record<uid, RFNode>, edges: Record<id, RFEdge> }`，即可同时驱动 B9 侧边栏「步骤细分溯源（何时/何节点/何变更/触发者）」与后端 cache 指针同步，无需额外引入重型 diff 库。
3. **快捷键作用域隔离（`KeyCommand.js:L44-L162`）**：
   - `defaultEnableCheck(e)` 仅在 `e.target === document.body` 或目标元素包含 `editNodeClassList` 白名单类名时响应快捷键，杜绝在右侧属性表单/终端/搜索框输入时误触发画布 `Del`/`Ctrl+Z`；
   - `save()` / `restore()` 栈式切换整套快捷键表，适合 B12 `⌘K` 命令面板或模态弹窗打开时一键接管键盘事件。

---

### 2.2 多布局渲染引擎、插件生态与 ReactFlow 集成边界（`mind-map` `layouts/` & `plugins/`）

#### A. 布局类继承体系与算法实测（`simple-mind-map/src/layouts/`）

基类 `Base`（`Base.js:L7-L682`）封装了**节点 LRU 缓存复用**（`this.lru = new Lru(maxNodeCacheCount)`，`L19`）、**三段式路径生成器**（`quadraticCurvePath` `L421`、`cubicBezierPath` `L435`、带圆角折线 `createFoldLine` `L474`）以及**子树边界盒递归计算**（`getNodeBoundaries` `L539`、`getChildrenBoundaries` `L604`）。

全部 7 个具体布局类均采用 **3-Pass 异步分段管线**（`asyncRun([computedBaseValue, computedTop/LeftValue, adjustTop/LeftValue, callback])`），覆盖 `CONSTANTS.LAYOUT` 中 **14 种布局枚举**（`constant.js:L9-L24`）：

| 布局源码文件 | 导出类 | 覆盖布局枚举（`CONSTANTS.LAYOUT`） | 核心坐标计算机制（核验方法） | 对应 EvoSim F9 布局 |
|---|---|---|---|---|
| `LogicalStructure.js`（363 行） | `LogicalStructure` | `LOGICAL_STRUCTURE`, `LOGICAL_STRUCTURE_LEFT` | 左右单向树；后序汇总 `childrenAreaHeight` → 前序居中排布 `top` → `updateBrothers` 向上挤压防重叠 | **Tree**（水平树） |
| `MindMap.js`（417 行） | `MindMap` | `MIND_MAP`（配合 `MindMapLayoutPro.js` 均衡左右分布） | 双向生长树；维护 `leftChildrenAreaHeight` / `rightChildrenAreaHeight` 双侧独立防重叠 | **Mindmap**（思维导图） |
| `OrganizationStructure.js`（323 行） | `OrganizationStructure` | `ORGANIZATION_STRUCTURE` | 自顶向下组织树；先定 `top`，后序汇总 `childrenAreaWidth`，`updateBrothers` 沿 X 轴对称推挤 | **Tree / Flowchart**（垂直组织树） |
| `CatalogOrganization.js`（368 行） | `CatalogOrganization` | `CATALOG_ORGANIZATION` | 混合目录树：一级子节点横向排列（同 Org），二级以下缩进垂直排列（`left = parent.left + width * 0.5`） | **Tree / Concept Map**（目录型大纲图） |
| `Timeline.js`（363 行） | `Timeline` | `TIMELINE`, `TIMELINE2`（上下交替 `TOP`/`BOTTOM`） | 主干横向串联，`TIMELINE2` 通过 `adjustLeftTopValue` 后序回调将 `TOP` 方向子树沿主干镜像翻转 | **Timeline**（横向时间轴） |
| `VerticalTimeline.js`（437 行） | `VerticalTimeline` | `VERTICAL_TIMELINE`（左右交替）, `VERTICAL_TIMELINE2`（全左）, `VERTICAL_TIMELINE3`（全右） | 主干纵向串联，二级以下分支按 `dir` 左右展开并联动下移后续主干节点 | **Timeline**（竖向时间轴） |
| `Fishbone.js`（567 行）+ `fishboneUtils.js`（248 行） | `Fishbone` + `utils.{top,bottom}` | `FISHBONE`, `FISHBONE2`（含 SVG 鱼头/鱼尾形状扩展）, `RIGHT_FISHBONE`, `RIGHT_FISHBONE2` | 主骨水平 + 次骨按 `fishboneDeg` 倾角（`Math.tan(degToRad(fishboneDeg))`）计算斜率偏移，上下骨由 `fishboneUtils.{top,bottom}` 分治处理防碰撞 | **Fishbone**（因果鱼骨图，F9 & B3） |

> **关键发现**：`constant.js:L17-L20` 定义了 `RIGHT_FISHBONE` / `RIGHT_FISHBONE2`，但在 `Render.js:L45-L70` 的 `layouts` 映射表中仅注册了 12 项（不含 `RIGHT_FISHBONE*`，需通过额外插件或扩展注册）。移植时以实测 7 个类为准。

#### B. 核心插件核验（`simple-mind-map/src/plugins/`）

| 插件文件 | `instanceName` | 外部依赖 | 核心能力与核验符号 | EvoSim 复用价值 |
|---|---|---|---|---|
| `AssociativeLine.js`（765 行）+ `associativeLine/*` | `associativeLine` | `uuid`, `@svgdotjs/svg.js` | 跨树分支自由关联线：`associativeLineTargets` / `associativeLineTargetControlOffsets`（相对端点偏移量，节点移动时贝塞尔控制点自适应不畸变）+ 双击线内编辑文字 | **高**：解决纯树布局中表达非层级依赖边（如 `DEPENDS_ON` / `PROVIDES_API`）的几何路由难题 |
| `OuterFrame.js`（413 行）+ `outerFrame/*` | `outerFrame` | — | 同父连续子节点区间 `[range[0], range[1]]` 共享 `groupId` 绘制圆角虚线外框与标题标签 | **中**：用于图谱域分组（Domain Grouping）与子流程框选 |
| `Cooperate.js`（284 行） | `cooperate` | `yjs`, `y-webrtc` | 树转平级 `Y.Map`（`transformTreeDataToObject`）+ 事务 diff 同步（`updateChanges`）+ `awareness` 实时显示协作者选中节点 | **高**：F5 多 Agent / 企业协同在线感知蓝本 |
| `Search.js`（325 行） | `search` | — | 支持折叠节点穿透检索（遍历 `renderTree`）、只读态高亮隔离（`clearHighlightOnReadonly`）、批量替换（`replace`/`replaceAll`） | **中**：F3 图内定位游标参考 |
| `Export.js`（460 行）+ `ExportPDF.js`（71 行）+ `ExportXMind.js`（24 行） | `doExport`, `doExportPDF`, `doExportXMind` | `pdf-lib`, `jszip`, `xml-js` | `svgToPng` 内置跨域图片转 DataURL、Canvas 最大像素上限（`maxCanvasSize`）等比降采样、局部节点裁剪（`clipData`）、PNG/JPG/SVG/PDF/XMind/JSON/MD/TXT 全链路导出 | **极高**：直接补齐 A5 导出管线 |
| `RichText.js`（884 行） | `richText` | `quill@2.0.3`, `quill-delta` | 节点原地缩放对齐的 Quill 浮层编辑器、`compositionstart/update/end` 中文输入法状态保护、普通文本↔富文本无损互转 | **中**：B8 富内容节点内联编辑参考 |
| `MiniMap.js`（223 行） | `miniMap` | — | 剥离节点内容仅留轮廓色块（`removeNodeContent`）生成轻量 SVG 小地图与双向视口拖拽 | **低**：ReactFlow 已内置 `<MiniMap />`，仅在嵌入 SimpleMindMap 实例时使用 |
| `Demonstrate.js`（444 行） | `demonstrate` | — | 全屏逐步演示：自动暂停历史与快捷键、DFS 展开步骤、单节点/子树聚焦+遮罩高亮、下划线填空模式 | **中**：F2/C15 推演叙事回放参考 |
| `Select.js`（239 行）+ `Drag.js`（1285 行） | `select`, `drag` | — | 边缘自动滚屏（`AutoMove`）、矩形框选（`checkTwoRectIsOverlap`）、跨父级节点拖拽重挂与同级插入占位符 | **中**：B8 移入移出父节点交互参考 |

#### C. ReactFlow vs SimpleMindMap 集成边界架构（EvoSim 必选决策）

EvoSim 明确规定 **ReactFlow（`@xyflow/react`）为统一图谱渲染底座**（F9：12 种 RF 原生 + 3 种桥接；1,000 节点切换 Cytoscape.js；仅第 15 种 `Free Workflow Canvas` 开放拓扑可视化编辑，其余 14 种保持只读语义展示）。SimpleMindMap 底层基于 `@svgdotjs/svg.js` 强绑定树形结构（非一般 DAG），因此**严禁**用 SimpleMindMap 替换 ReactFlow 主画布，必须采用 **“双层边界集成”**：

```
EvoSim Graph State (node-index.json + edges.json / C17 Ontology Store)
  │
  ├── [模式 A：ReactFlow 主画布 — 100% 统一交互契约 data-node-* / NodePopup / F3 高亮]
  │     ├── Free Workflow Canvas (可编辑 DAG + B8/B9 草稿态 + Command.js 移植历史栈)
  │     ├── Flowchart / Graph / ER / Concept / State / Matrix / Cycle (dagre / d3 / 自研)
  │     └── Tree / Mindmap / Timeline / Fishbone (✅ 推荐方案：将 mind-map layouts/ 的
  │           纯几何计算剥离 SVG 渲染，抽取为 Headless Layout Adapter 输出 {id, x, y, dir}
  │           坐标喂给 ReactFlow Nodes，保留统一 NodePopup/搜索高亮/C15 路径回放)
  │
  └── [模式 B：SimpleMindMap 独立桥接面板 — 零改造极速交付可选通道]
        ├── 当图谱投影为严格单根树且用户需完整 XMind/脑图/鱼骨图鱼头鱼尾美学导出时
        └── 通过 `simple-mind-map` npm 包（MIT）+ `setMode('readonly')` + `ExportXMind`/`ExportPDF` 挂载
```

**边界权衡结论**：
- **短期（2.x MVP）**：对 `Fishbone`（带鱼头鱼尾）和 `Mindmap` 可先用 `simple-mind-map` npm 包作只读桥接面板（同 Mermaid Sequence / Frappe Gantt 桥接模式，工作量 1–2 天），同时立即复用 `parse/markdownTo.js`、`parse/toMarkdown.js`、`parse/xmind.js`。
- **中期（2.x 稳定 / 4.x）**：将 `MindMap.js`、`Timeline.js`、`VerticalTimeline.js`、`Fishbone.js`、`OrganizationStructure.js` 中的 `computedBaseValue` / `computedTopValue` / `adjustTopValue` 剥离 `@svgdotjs/svg.js` 依赖，封装为实现 2.x `LayoutStrategy` 接口的纯 TS 布局器，直接驱动 ReactFlow 节点坐标，彻底消除双画布状态同步割裂（满足 archify #2 统一 `data-*` 交互契约）。

---

### 2.3 双向格式解析器（`mind-map` `simple-mind-map/src/parse/`）

| 源码文件 | 导出函数 | 依赖 | 输入 → 输出 | 核验特性与边界限制 |
|---|---|---|---|---|
| `simple-mind-map/src/parse/markdown.js`（7 行） | `{ transformToMarkdown, transformMarkdownTo }` | — | 聚合入口 | 统一暴露 Markdown 双向转换接口 |
| `simple-mind-map/src/parse/markdownTo.js`（113 行） | `transformMarkdownTo(md: string)` | `mdast-util-from-markdown@1.3.0` | Markdown 文本 → `{ data: { text }, children[] }` 树 | 用栈（`childrenQueue`/`depthQueue`）正确处理跳级 Heading（如 H1 直接到 H3）及嵌套无序/有序 `list`；**限制**：不解析正文段落、代码块与 frontmatter，移植 EvoSim A1 时需扩展保留段落至 `data.note` 或 `node-contents/{id}.json` |
| `simple-mind-map/src/parse/toMarkdown.js`（49 行） | `transformToMarkdown(root)` | `utils/walk` | 节点树 → Markdown 字符串 | 1–6 级转 `#`–`######`，≥7 级自动降级为缩进 `*` 列表；保留 `generalization`（`[概要]`）与 `note` 备注 |
| `simple-mind-map/src/parse/toTxt.js`（35 行） | `transformToTxt(root)` | `utils/walk` | 节点树 → 缩进纯文本 | 每层 3 空格缩进，保留 `generalization`，适合作为 LLM Prompt 的极简树形上下文序列化器 |
| `simple-mind-map/src/parse/xmind.js`（337 行） | `parseXmindFile`, `transformXmind`, `transformOldXmind`, `transformToXmind` | `jszip@3.10.1`, `xml-js@1.6.11` | `.xmind` Zip Blob ↔ 节点树 | **双代兼容**：自动识别新版 XMind Zen/2023（`content.json` + 多画布回调 `handleMultiCanvas`）与旧版 XMind 8（`content.xml` 经 `xml2json`）；保留 `notes`、`hyperlink`、`labels`（`tag`）、`summaries`（概要）与内嵌图片（`resources/`）；导出产物符合 XMind `2023.09.11172`（`manifest.json` + `metadata.json` + `content.json` + `content.xml`） |
| `simple-mind-map/src/plugins/Export.js`（`L422-L441`） | `json(name, withConfig)`, `smm(name, withConfig)` | — | 画布全量状态（`layout` + `root` + `theme` + `view`）→ JSON Blob | 与 EvoSim `node-index.json` + `layoutState` 对齐 |

---

### 2.4 工作区级标签库、行业标签包与 Zod Schema（`tagspaces` Core）

**核心文件与数据契约（`src/renderer/tagspaces.namespace.d.ts`）**：
- `TS.Tag`（`L157-L176`）：`{ title, type?: 'plain' | 'sidecar' | 'smart', id?, icon?, description?, style?, color?, textcolor?, functionality?, keyBinding?, position? }`
- `TS.TagGroup`（`L178-L192`）：`{ uuid, title, locationId?, workSpaceId?, expanded?, description?, categoryId?, readOnly?, color?, textcolor?, children?: Tag[], created_date?, modified_date? }`
- `TS.WorkSpace`（`L24-L28`）：`{ uuid, shortName, fullName }`

**四大高复用纯 TS 模块**：
1. **工作区隔离与只读外部标签库（`src/renderer/services/taglibrary-utils.ts:L1-L145`）**：
   - `getTagLibrary()`（`L16-L27`）：优先级为 **外部只读预设库 `AppConfig.ExtTagLibrary`（强制标 `readOnly: true`）→ `localStorage['tsTagLibrary']` → 内置 `defaultTagLibrary`**。
   - `setTagLibrary()`（`L29-L38`）：持久化时**自动过滤**掉 `locationId !== undefined`（目录级私有标签组）与 `readOnly === true`（官方只读标签包），避免污染全局配置。
   - `getAllTags(tagGroups, currentWorkSpace, fallbackToLibrary = true)`（`L45-L79`）：按 `workSpaceId === currentWorkSpace.uuid` 筛选当前工作区标签组；若工作区为空则按标志回退全局库；用 `Set` 去重并以 `localeCompare(..., { sensitivity: 'base' })` 大小写不敏感排序。
   - `prepareTagGroupsForExport()` & `exportTagGroups()`（`L86-L124`）：经 `@tagspaces/tagspaces-common/misc`（MIT）清洗后导出带 `appName` / `appVersion` / `settingsVersion` / `tagGroups` 的标准 JSON。
   - **EvoSim 映射**：直接承载 **A2 行业预设标签包**（官方行业包作为 `readOnly: true` 外部库加载，项目工作区通过 `workSpaceId` 隔离自定义标签）与 **C17 受控词表（SKOS 轻量实现）**。
2. **默认模板与智能动态标签（`taglibrary-default.ts:L22-L205`、`smart-tags.ts:L1-L84`）**：
   - `taglibrary-default.ts` 预置 5 组基础词表（`ToDo Workflow`, `Common Tags`, `Priorities`, `Emojis`, `Ratings`）；
   - `smart-tags.ts` 定义只读动态标签（`now`/`today`/`tomorrow`/`yesterday`/`currentMonth`/`currentYear` 属于 Core；注意其中 `geoTagging` 与 `dateTagging` 在 `TaggingActionsContextProvider.tsx:L299-L321` 被门控为 Pro 功能，EvoSim 应仅保留日期时间计算逻辑，不引入 Pro 对话框）。
3. **LLM 结构化输出 Zod Schema 工厂（`src/renderer/services/zodObjects.ts:L19-L104`）**：
   - `getZodTags(max = 4, tagsArray: string[] = [])`（`L32-L50`）：当传入预定义受控标签数组时，动态构造 `z.object({ topics: z.array(z.enum([firstTag, ...restTags])).min(1).max(max) })`，从 Schema 层强制约束 LLM 仅能从受控词表打标（杜绝幻觉标签！）；无预设时回退 `z.array(z.string())`。
   - `ObjectSchema` / `imageDescriptionObj` / `getZodDescription(options: StructuredDataProps)`（`L55-L104`）：按需拼接 `name`、`summary`、`objects`（含 `confidence: 0..1` + `attributes`）、`scene`、`colors`、`time_of_day`、`setting`、`text_content` 字段，配套 `zod@3.25.67` + `zod-to-json-schema@3.25.1`。
   - **EvoSim 映射**：直接用于 **B3 质量追溯图片缺陷结构化解析**、**C17 本体受控打标**、**C4 画布 AI 生图风格 tag 枚举约束**。
4. **版本化加密导入导出与防损坏校验器（`export-import-utils.ts` + `export-import-validators.ts` + `secure-crypto.ts` + `locations-transfer.ts`）**：
   - `TransferEnvelope`（`EXPORT_VERSION = 1`，`export-import-validators.ts:L29-L46`）：统一打包 `settings` / `locations` / `tagGroups` / `searches`，通过 `normalizeEnvelope()` 向下兼容 `exportVersion: 0` 旧格式。
   - **安全脱敏与防覆盖**：`NON_IMPORTABLE_SETTINGS_KEYS`（`L63-L84`）自动剥离运行时态与设备绑定加密开关；`validateTagGroups` / `validateLocations` / `validateSearches` / `validateSettings` 纯函数永不抛异常，无效项丢弃、全无效返回 `undefined` 阻止清空已有状态；`mergeImportedSettings` 合并到当前受信状态而非覆盖为默认值。
   - **强加密信封（`secure-crypto.ts:L157-L250`）**：优先使用 Web Crypto `PBKDF2-SHA256 (600,000 iter) + AES-256-GCM` 生成 `{ tsenc: 2, cipher, kdf, iter, salt, iv, ct }`（`.tsec`）；无 `crypto.subtle` 环境自动降级为 `PBKDF2 (120,000 iter) + AES-256-CBC + HMAC-SHA256`（Encrypt-then-MAC + 常量时间比较 `constantTimeEqual`）；配套无依赖口令强度评分器 `evaluatePasswordStrength()`（`export-import-validators.ts:L303-L368`）。

---

### 2.5 缩略图管线、本地搜索、双视角（Grid/List）、边车标签存储与 OS 标签桥接（`tagspaces` Core）

#### A. 全格式客户端缩略图管线（`thumbsgenerator.ts` + `ThumbGenerationContextProvider.tsx`）
- **统一路由入口** `generateThumbnailPromise()`（`thumbsgenerator.ts:L122-L192`），支持 8 大类格式且设置 30MB 安全阈值（`maxFileSize`）：
  1. **常规图像 + SVG**（`generateImageThumbnail` `L415-L491`）：SVG 走 DataURL 规避 Blob 跨域安全限制；常规图像经 `URL.createObjectURL` + `finally { URL.revokeObjectURL }` 防内存泄漏，配合 `resizeImg`（`L330-L386`）利用 `createImageBitmap` + `OffscreenCanvas` 离屏解码缩放。
  2. **TIFF / RAW（DNG/NEF/CR2）& TGA**：`generateUTIFThumbnail`（`utif.ts`，零拷贝 `Uint8ClampedArray` 构造 `ImageData`，`L802-L872`）与 `generateTGAThumbnail`（`tga-js`，`L874-L931`）。
  3. **PDF 渲染与文本抽取**：`generatePDFThumbnail`（`pdfjs-dist` + `pdfWasmUrl` 支持扫描件 JPEG2000/JBIG2/CCITT + `isBlankCanvas` 白页检测防脏缓存 + `finally { loadingTask.destroy() }` 防 Worker 泄漏，`L234-L309`）及 `extractPDFcontent`（`L194-L216`）。
  4. **ZIP / Office / EPUB 容器封面提取**：`generateZipContainerImageThumbnail`（`L710-L798`）用 `JSZip` 扫描 `docx`/`pptx`/`xlsx`/`epub`/`odt` 等容器，优先匹配文件名含 `cover`/`thumbnail`/`preview` 的内嵌图，其次取最大未压缩图片。
  5. **代码与纯文本预览渲染**：`generateTextThumbnail`（`L933-L1005`）仅截取前 2,500 字符、15 行绘制到 `OffscreenCanvas`，避免大文本 OOM。
  6. **音频封面 & 视频抽帧**：`generateAudioThumbnail`（`music-metadata` `selectCover` 支持 MP3/FLAC/M4A/WAV/OGG，`L1026-L1072`）与 `generateVideoThumbnail`（`<video preload="metadata">` 定位 `min(1s, duration/2)` 避开黑帧 + `cleanup()` 强制释放硬解解码器，`L1074-L1187`）。
- **并发与取消控制（`ThumbGenerationContextProvider.tsx:L68-L116, L175-L270`）**：
  - `runInPool(items, worker, { limit: 6, signal })`：限制最大 6 并发匹配浏览器连接池上限；
  - 目录切换或组件卸载时触发 `AbortController.abort()` + `isStale()` 守卫，防止旧目录缩略图回写污染新目录；桌面端支持按扩展名分流至后台 Worker（`createThumbnailsInWorker` 经 `wasm-vips` 处理常规图片）。

#### B. 无锁边车 + 文件名双模标签存储 & macOS 原生标签桥接
- **双模无锁标签架构（`TaggingActionsContextProvider.tsx:L249-L985` + `CommonLocation.ts:L1246-L1308`）**：
  - **模式 1 · 文件名编码标签**（`!persistTagsInSidecarFile && entry.isFile`）：调用 MIT 库 `@tagspaces/tagspaces-common/paths` 的 `extractTags` / `extractTagsAsObjects` / `generateFileName` 将标签直接编入文件名（如 `doc[tag1 tag2].md`），支持自定义 `tagDelimiter`、前置/后置位置配置；完全零数据库依赖。
  - **模式 2 · 边车 JSON 元数据**（目录或 `persistTagsInSidecarFile === true`）：调用 `getMetaFileLocationForFile` / `getMetaFileLocationForDir` 将 `TS.FileSystemEntryMeta`（含 `id`, `tags`, `description`, `thumbPath`, `color`, `customOrder`）写入同级 `.ts/` 隐藏目录的 JSON 文件（`CommonLocation.ts:L1260-L1308`），**不修改原文件内容与哈希**（与 Spacedrive `ContentIdentity` 内容指纹完美契合！）。
  - **自动标签归集防污染（`collectTagsToLibrary` `L771-L817`）**：自动剥离复合日期后缀（如 `viewer-20260312` → `viewer`），跳过纯数字与地理坐标标签，归入 `collected_tag_group_id`。
- **macOS Finder 原生标签桥接（`src/main/macUserTags.ts:L26-L94`）**：
  - 纯函数 `parseMacUserTags(parsed)` 剥离 Finder 颜色索引（`"Important\n4"` → `{ title: "Important" }`），可在普通 Node 环境单测；
  - `readMacOSTags(filename)` 直接通过 `/usr/bin/xattr -px com.apple.metadata:_kMDItemUserTags` 读取二进制 plist 经 `/usr/bin/plutil -convert json` 解码，**刻意绕开 `mdls`**，解决外接磁盘/关闭 Spotlight/新写文件无法读取 Finder 标签的真实痛点。

#### C. 本地搜索与 Grid/List 视角（`src/renderer/perspectives/grid/`, `src/renderer/perspectives/list/`, `src/renderer/perspectives/common/`）
- **视角注册表（`src/renderer/perspectives/index.tsx:L31-L234`）**：开源 Core 完整包含 **`grid`（`GridPerspectiveMeta`, `pro: false`）** 与 **`list`（`ListPerspectiveMeta`, `pro: false`）** 两套视角；外加外部扩展视角动态注册机制（`externalPerspectiveLoaders` + `React.lazy` 缓存 + `PerspectiveBoundary` 错误边界隔离，`src/renderer/components/RenderPerspective.tsx:L186-L250`）。
- **高性能渲染模式（可直接移植到 EvoSim 资产列表/节点库）**：
  1. **共享单实例 `IntersectionObserver`（`src/renderer/perspectives/grid/hooks/CellVisibilityContext.tsx:L56-L133`）**：整个列表/网格共用 1 个 `IntersectionObserver`（`rootMargin: '200px'` 提前预加载缩略图），避免 100+ 卡片各建 Observer 导致掉帧。
  2. **O(1) 选中态隔离（`src/renderer/perspectives/grid/components/GridPagination.tsx:L119-L127` + `src/renderer/perspectives/common/CellView.tsx:L52-L105`）**：父级把 `selectedEntries` 转为 `Set<uuid>`，只向 `React.memo(CellView)` 传 `selected: boolean`，点击处理函数通过 `useSelectedEntriesRef()` 读取最新选中态，单次点击仅重绘失活与新激活的 2 个单元格；完整内置 Shift 区间多选、Ctrl/Meta 反选、拖拽与原生 OS 拖出（Electron `startDrag`）。
  3. **标签芯片截断上限（`src/renderer/perspectives/grid/index.tsx:L29-L34`）**：`maxVisibleTags = 4`，超出折叠为 `+M more` 气泡，控制重标签卡片渲染开销。
  4. **排序与实时过滤（`src/renderer/perspectives/grid/hooks/SortedDirContextProvider.tsx:L102-L125`）**：封装 `foldersFirst(sortByCriteria(...))` 与 `byRelevance` 搜索相关度保序。

---

## 3. 严格 AGPL-3.0 合规与 Pro 模块排除审计表（Pro-Exclusion Audit）

### 3.1 TagSpaces 三层许可边界（已逐文件核验 `LICENSING.md`、`package.json`、`release/app/package.json`、`third-party.txt`）

| 层级 | 路径 / 包名 | 许可证 | EvoSim（AGPL-3.0）处置规则 | 核验证据 |
|---|---|---|---|---|
| **Layer 1 · 上游 MIT 公共库** | `@tagspaces/tagspaces-common@4.8.9`<br>`@tagspaces/tagspaces-common-node@4.8.9`<br>`@tagspaces/tagspaces-common-aws3@4.8.9`<br>`@tagspaces/tagspaces-indexer@4.8.9`<br>`@tagspaces/tagspaces-search@4.9.3`<br>`@tagspaces/tagspaces-pdf-extraction@4.9.2`<br>`@tagspaces/tagspaces-thumbgen-image@4.8.9`<br>`@tagspaces/tagspaces-workers@4.9.2`<br>`@tagspaces/tagspaces-ws@4.9.2`<br>`@tagspaces/extensions@1.0.260` | **MIT** | ✅ **安全引入**：可作为常规 npm 依赖直接安装（不触发 AGPL 传染，仅需保留 MIT 版权声明） | `src/renderer/third-party.txt:L11149-L11181`；`package.json:L155-L158`；`release/app/package.json:L20-L24` |
| **Layer 2 · TagSpaces Core 源码** | `src/renderer/services/*`（除 `iap.ts`）、`src/renderer/perspectives/{grid,list,common}/*`、`src/renderer/hooks/*`（剥离 `Pro.*` 分支后）、`src/main/macUserTags.ts` 等 | **AGPL-3.0**（© TagSpaces GmbH） | ✅ **可合法移植（须剥离所有 `Pro.*` 引用）**：组合后的 EvoSim 整体须以 **AGPL-3.0** 发布并遵守 §13 网络服务源码公开义务 | `LICENSING.md:L19-L26`；各文件头部 GPL/AGPL-3.0 License Header |
| **Layer 3 · TagSpaces Pro 商业闭源模块** | `tagspacespro/`、`@tagspacespro/tagspacespro`、`@tagspacespro/extensions` 及一切 `Pro.*` 运行时挂载点 | **Proprietary — All Rights Reserved (EULA)** | ❌ **严禁安装、严禁引入、严禁拷贝、严禁逆向** | `LICENSING.md:L24, L45-L51`；`package.json:L207-L209`；`release/app/package.json:L25-L27`；`third-party.txt:L2408-L2412, L3250-L3255` |

### 3.2 严禁引入/拷贝的 Pro 路径、npm 包、运行时符号与构建脚本黑名单

以下清单经全仓 grep 核验，在 EvoSim 移植 TagSpaces Core 代码或配置 CI 检查规则时，**必须设置静态 lint / 依赖黑名单拦截以下每一项**：

| 类别 | 严禁路径 / 包名 / 符号 | 所在位置（核验） | Pro 专属功能说明 | EvoSim 移植处置 |
|---|---|---|---|---|
| **私有目录** | `tagspacespro/`（含 `tagspacespro/EULA.txt`、`tagspacespro/resources/*`） | `LICENSING.md:L24`、`package.json:L49`、`scripts/build-licenses.js:L24` | 商业闭源源码与资源根路径 | **彻底排除**，禁止任何引用或 submodule 拉取 |
| **商业 npm 包** | `@tagspacespro/tagspacespro@5.0.259` | `package.json:L208`（`optionalDependencies`）、`third-party.txt:L2408` | TagSpaces Pro 主模块（GitHub Packages 私有源） | **严禁出现在 EvoSim `package.json` / lockfile** |
| **商业扩展包** | `@tagspacespro/extensions@2.0.24`（如 `@tagspacespro/extensions/font-viewer`） | `release/app/package.json:L26`、`scripts/generateExtensionsConfig.ts:L22,L35,L44` | Pro 专属文件查看器/扩展 | **严禁引入**；清理 `extension-utils.ts:L8` 中的包名引用 |
| **Pro 扩展挂载目录** | `public/modules/@tagspacespro/`、`web/modules/@tagspacespro/` | `scripts/link-ext.ts:L25-L29`、`package.json:L97` | 运行时 Pro 扩展软链与拷贝目标 | **彻底排除** |
| **Pro 加载器与内购门控** | `src/renderer/pro/index.ts`<br>`src/renderer/services/iap.ts` | `src/renderer/pro/index.ts:L25`（`require('node_modules/@tagspacespro/tagspacespro')`） | 运行时动态加载 Pro 模块及移动端 IAP 商业解锁校验 | **严禁拷贝**；所有引用 `import { Pro } from '-/pro'` 的文件在移植时必须删除该 import 及对应分支 |
| **6 个 Pro 专属视角** | `Pro.Perspectives.GalleryPerspective` / `GalleryDefaultSettings`<br>`Pro.Perspectives.StreamPerspective` / `StreamDefaultSettings`<br>`Pro.Perspectives.MapiquePerspective` / `MapiqueDefaultSettings`<br>`Pro.Perspectives.KanBanPerspective` / `KanBanPerspectiveSettings` / `KanBanSortedDirContextProvider`<br>`Pro.Perspectives.FolderVizPerspective` / `FolderVizDefaultSettings`<br>`Pro.Perspectives.CalendarPerspective` / `CalendarDefaultSettings` | `src/renderer/perspectives/index.tsx:L59-L112`（`pro: true`）<br>`src/renderer/components/RenderPerspective.tsx:L88-L181`<br>`src/renderer/hooks/DirectoryContentContextProvider.tsx:L683-L693` | 画廊、时间流、地理地图、看板、文件夹可视化、日历视角 | **全部排除**（仅复用 `grid/` 与 `list/` Core 视角） |
| **9 个 Pro Context Providers** | `Pro.contextProviders.BookmarksContext(Provider)`<br>`Pro.contextProviders.KanBanImportDialogContextProvider`<br>`Pro.contextProviders.ThumbDialogContext(Provider)`<br>`Pro.contextProviders.BgndDialogContext(Provider)`<br>`Pro.contextProviders.AiTemplatesContext(Provider)`<br>`Pro.contextProviders.FileTemplatesContext(Provider)`<br>`Pro.contextProviders.WorkSpacesContext(Provider)`<br>`Pro.contextProviders.ExifExtractionContextProvider`<br>`Pro.contextProviders.ExtractTagsDialogContext(Provider)` | `src/renderer/containers/Root.tsx:L186-L201`<br>`src/renderer/perspectives/grid/components/GridPagination.tsx:L112`<br>`src/renderer/components/TagLibrary.tsx:L119` | 书签、看板导入、自定义缩略图/背景、AI/文件模板、工作区管理、EXIF 提取、批量标签抽取 | **全部排除**；EvoSim 若需 WorkSpace 上下文，直接基于 `TS.WorkSpace` 接口（Core 类型定义）自研轻量 Context 替换，不依赖 `Pro.contextProviders` |
| **10 个 Pro UI 组件与工具** | `Pro.UI.AiGenerationDialog`, `Pro.UI.CreateAudio`, `Pro.UI.CustomBackgroundDialog`, `Pro.UI.DateTagEditor`, `Pro.UI.DownloadUrlDialog`, `Pro.UI.GeoTagEditor`, `Pro.UI.IgnorePatternDialog`, `Pro.UI.LinksGraph`, `Pro.UI.SetupTOTPDialog`, `Pro.UI.ShareFilesDialog`<br>`Pro.exportAsCsv.ExportAsCsv`<br>`Pro.EULAContent`, `Pro.keys.bookmarksKey`, `Pro.keys.generationSettingsKey` | `src/renderer/perspectives/{grid,list}/components/MainContainer.tsx`（`ExportAsCsv`）<br>`src/renderer/components/LinksTab.tsx:L47`<br>`src/renderer/components/dialogs/*` | CSV 导出、链接关系图、地理/日期标签编辑器、TOTP 2FA、忽略规则、文件分享、AI 生成弹窗 | **全部排除**；移植 `Grid`/`List` `MainContainer.tsx` 时移除 `handleExportCsvMenu` 中的 `Pro.exportAsCsv` 调用 |
| **Pro 构建与 CI 脚本** | `package.json` 中所有 `*-pro*` / `scope-login` 脚本；`.erb/configs/webpack.config.base.ts:L28`（`@tagspacespro` babel 白名单）；`.github/workflows/*_pro.yml` | `package.json:L33,L48,L67-L106`<br>`.erb/configs/webpack.config.base.ts:L28` | Pro 打包与私有 registry 登录 | **全部排除** |

### 3.3 许可证合规、归属声明与商标红线（AGPL-3.0 §13 & MIT）

| 合规维度 | 适用源 | 必须履行的强制义务 | 建议落地清单 |
|---|---|---|---|
| **AGPL-3.0 整体传播与 §13 网络服务义务** | `tagspaces` Core 移植源码 | 1. 任何直接拷贝/修改自 `tagspaces` Core（非 MIT npm 包）的文件须保留原始 AGPL-3.0 头部版权声明（`Copyright (C) 2017-present TagSpaces GmbH`），并标明 EvoSim 的修改日期与说明（AGPL-3.0 §5(a)）。<br>2. 组合作品整体必须以 **AGPL-3.0** 对外许可（AGPL-3.0 §5(c)）。<br>3. **§13 远程网络交互义务**：只要 EvoSim 以 Web/SaaS/企业内网浏览器形态向用户提供修改版服务，界面必须提供显著入口（如「关于 → 获取对应源码 / Corresponding Source」）让网络交互用户免费获取完整对应的开源源码。 | 1. 仓库根目录放置完整 `LICENSE`（AGPL-3.0 原文）。<br>2. 前端「About / 设置」页与底部栏挂接 Corresponding Source 链接。<br>3. 移植文件头部保留原 TagSpaces GmbH 版权与 AGPL-3.0 声明并追加 `Modified by EvoSim Contributors (YYYY)`。 |
| **MIT 宽松归属义务** | `mind-map`（SimpleMindMap）+ `@tagspaces/*` 10 个 MIT npm 包 | 保留原 `LICENSE` 全文与版权声明：`Copyright (c) 2021-2023 The MindMap Team`（`mind-map/LICENSE`）及 `Copyright (c) 2021-present TagSpaces Authors` / `Ilian Sapundshiev`（`@tagspaces/*`）。MIT 与 AGPL-3.0 完全单向兼容。 | 在 `THIRD_PARTY_NOTICES.md` 及前端「开源致谢」页面汇总完整 MIT 许可证文本。 |
| **商标隔离红线** | `tagspaces`（`LICENSING.md:L85-L91`） | 开源许可仅覆盖代码，**不授予商标权**：EvoSim 代码、UI 文案、导出文件名（如 `tagspaces-settings-export` → 改为 `evosim-settings-export`）、`localStorage` 键名（`tsTagLibrary` → `evosimTagLibrary`）与 `appName` 不得使用 "TagSpaces" 名称或 Logo。 | 移植 `taglibrary-utils.ts`、`export-import-utils.ts` 时，同步替换所有 `tagspaces` 品牌字样与默认导出文件名前缀。 |
| **可选“纯 MIT 降级路线”提示** | 若未来需要移除 AGPL-3.0 传染 | 核验发现 `@tagspaces/tagspaces-common`、`@tagspaces/tagspaces-search`、`@tagspaces/tagspaces-indexer`、`@tagspaces/tagspaces-pdf-extraction`、`@tagspaces/tagspaces-thumbgen-image` 均为 **MIT**。若仅通过 npm 引入这些 MIT 包 + `simple-mind-map`（MIT），而不拷贝 `tagspaces` 仓库自身的 `src/renderer/*` / `src/main/*`（AGPL-3.0），则前端画布与标签层可保持 **100% MIT**。当前 EvoSim 定位为 100% 开源 AGPL-3.0，故可直接移植 Core 源码以换取最高开发效率。 | 在 EvoSim 仓库目录中将源自 TagSpaces Core（AGPL-3.0）的移植文件集中放置于独立子目录（如 `packages/web/src/vendor-agpl/tagspaces-core/`），边界清晰可审计。 |

---

## 4. 推荐分阶段集成顺序（前端画布与标签工作台）

1. **Wave 1 · 零风险纯逻辑移植（2–3 人日）**：
   - 从 `mind-map` 移植 `Command.js`（改造为 ReactFlow Draft Store 撤销/重做 + 节点级 Diff 引擎，支撑 **B8/B9**）、`KeyCommand.js`（支撑 **B12**）、`parse/{markdownTo,toMarkdown,toTxt,xmind}.js`（支撑 **A1/A5**）。
   - 从 `tagspaces` Core 移植 `taglibrary-utils.ts`、`zodObjects.ts`、`export-import-utils.ts`、`export-import-validators.ts`、`secure-crypto.ts`、`macUserTags.ts`（剥离全部 `Pro` 与品牌字样，支撑 **A2/A5/B3/B11/C17**），并安装 MIT 依赖 `@tagspaces/tagspaces-common` + `@tagspaces/tagspaces-search`。
2. **Wave 2 · 多布局与多格式导出接入（4–6 人日）**：
   - 接入 `mind-map` 布局家族（短期桥接 + 中期剥离 SVG 抽取 Headless Layout Adapter 喂给 ReactFlow），补齐 **F9** 的 `Mindmap` / `Timeline` / `VerticalTimeline` / `Fishbone` / `Org` / `Catalog` 布局，并复用 `Export.js` / `ExportPDF.js` / `ExportXMind.js` 能力补齐 **A5**。
3. **Wave 3 · 本地资产双视角与缩略图管线（3–4 人日）**：
   - 从 `tagspaces` Core 移植 `thumbsgenerator.ts` + `runInPool` 并发控制 + `CellVisibilityContext.tsx` 共享 `IntersectionObserver` 模式，结合 EvoSim UI 组件库重写 `Grid` / `List` 资产工作台与 `.ts/` 边车无锁标签读写封装（支撑 **F9/C17/C4**）。
