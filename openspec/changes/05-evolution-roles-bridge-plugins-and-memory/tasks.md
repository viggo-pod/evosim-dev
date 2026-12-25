# Tasks: 05-evolution-roles-bridge-plugins-and-memory

## 1. Evolution Mode & Industry Role Library (A1 / A2)

- [ ] 1.1 实现 A1 0→1 演化管线（Phase 0→3）、三层质量门禁（UI 按钮 + 弹窗 + `pre-goal.sh` 7 步校验，联动 `evosim-judge` `aggregate >= 75` 且单维 `>= 40`）及经 spec2agent 自动补齐生成代码测试的闭环。
- [ ] 1.2 移植 `mind-map` `parse/{markdownTo.js,toMarkdown.js,toTxt.js}`，扩展保留正文段落/代码块/frontmatter 写入 `node-contents/{id}.json`，支持 Markdown 纲要 ↔ 图谱双向转换。
- [ ] 1.3 实现 A2 行业预设 Agent 角色库（游戏/制造/物联/电商/合规模板 + Skill 链 + 校验规则），参考 `spacedrive` `load_registry` 热覆盖与损坏文件隔离模式，并集成 Change 01 的只读官方行业标签包（`readOnly: true`）。

## 2. Cross-App Bridge & Multi-Format Export (F8 / A4 / A5)

- [ ] 2.1 实现 F8 外部 RAG 检索消费入口（个人/Plus 本地 spec2agent CLI，订阅/企业经 A4 Scheduler），严格不内嵌外部 RAG 引擎，保留接口侧 BM25 兜底与不可达明确报错。
- [ ] 2.2 实现 A4 spec2agent 调度器（Unix Socket / gRPC、零公网暴露、单容器单任务排队与异步进度/完成回调），核验 7 种 EvoSim 任务与上游入口的映射。
- [ ] 2.3 实现 A5 产物一导出：异步打包 `result/`（空目录拦截、2 GB 上限、1h 临时签 URL 与缓存清单重签）、多格式图谱快照（自包含 HTML + `knovum` 原子 `.canvas` + 移植 `mind-map` `Export.js`/`ExportPDF.js`/`ExportXMind.js`/`xmind.js` + spec SHA-256 收据，快照失败不影响代码包），以及移植 `tagspaces` Core `export-import-utils.ts` + `export-import-validators.ts` + `secure-crypto.ts`（品牌改名 `evosim-settings-export`）的 `.tsec` 加密配置信封。
- [ ] 2.4 实现 A5 产物二导出：前置校验（软件/系统类 + Docker 运行就绪）→ 经 A4 调度 spec2agent 产出 SDK/OpenAPI/SKILL.md/MCP JSON 到 `/data/output/`（失败重试 1 次、保留部分产出、无接口正常完成态）。

- [x] 2.5 实现 EvoSim 侧本地适配器协议、引用校验、单实例串行调度、分格式导出回执与部分失败报告，测试覆盖未配置、异常响应和重试。
- [ ] 2.6 核验 spec2agent 上游版本、命令和返回值，使用真实容器及实际文件完成 2.1、2.2 和 2.4 的联调验收。

## 3. Editor Creation Mode & Plugin Strategy Ecosystem (B10 / C1)

- [ ] 3.1 实现 B10 全量 YAML/JSON 列表型可扩展组件（顶/底/侧/右键/样式栏）与纯内部 CRUD API 层，复用 `knovum` `LazyLock` 编译 JSON Schema 校验，修改走 B8/B9 草稿-提交-回退，组件运行在独立 `ErrorBoundary` 沙箱（参考 `tagspaces` Core `PerspectiveBoundary`）。
- [ ] 3.2 实现 C1 本地插件清单注册、双阶段生命周期（参考 `mind-map` `preload`/`beforePluginDestroy`）与沙箱运行时，覆盖布局插件（自证 `data-node-*`/`data-edge-*` 契约）、Agent CLI 插件与组件插件。
- [ ] 3.3 为 2.x 预留的四项策略接口（`LayoutStrategy`、`SearchStrategy`、`AgentStrategy`、`WorkflowStepStrategy`）各实现至少 1 个可热切换的插件扩展并验证管线不变。

## 4. Memory Hub & Canvas AI Image Generation (C3 / C4)

- [ ] 4.1 实现 C3 双层记忆中枢消费者适配层：对接 `TencentDB Agent Memory`（团队 Chat Memory / Skill / RBAC ACL 共享）与 `Graphiti`（双时态事实失效/版本回溯），支持跨项目经验迁移至 F6/Phase 1.5 与 `ContentKind::Memory` 团队记忆资产导出。
- [ ] 4.2 改写移植 `openpencil` 能力块实现 C4 画布 AI 生图：Prompt→画布 SSE 流式生图、节点上下文注入/图生图、Vision 参考生图、B11 多模型凭据接入、风格指南 `getZodTags` 枚举约束、空图槽增强回填、位图矢量化进 B10 组件及 `resizeImg` 缩略图附件经 B8/B9 落盘回退。

## 5. Final AGPL-3.0 §13 Compliance & End-to-End Verification Gates

- [ ] 5.1 在 Web UI「关于/设置」页与 MCP/HTTP 网关元数据中挂接 AGPL-3.0 §13 Corresponding Source 入口与 `THIRD_PARTY_NOTICES.md`，并运行全仓零 `tagspacespro/` 与商标清理终审扫描：
  ```bash
  ! grep -rnE "tagspacespro|@tagspacespro|Pro\.contextProviders|Pro\.Perspectives|Pro\.UI|Pro\.exportAsCsv|tagspaces-settings-export|x-spacedrive-" packages/ crates/ package.json Cargo.toml
  ```
- [ ] 5.2 执行 **TC-09 / TC-11 / TC-12 / TC-14 / TC-15** 端到端测试：验证 F8 外部检索与 BM25 兜底、A1/A2 行业演化与质量门/7 步 pre-goal 拦截、A4 排队调度及 A5 双类产物导出与异常边界。
- [ ] 5.3 执行 **TC-20（B10） / TC-23（C1） / TC-25（C3） / TC-26（C4）** 端到端测试：验证组件 CRUD 与沙箱故障隔离、四项策略替换、跨项目记忆迁移/双时态回溯/资产导出及画布流式生图/图槽回填/B9 落盘回退。

## 6. 评审回填（未闭合，本 Change 不可归档）

- [ ] 6.1 阶段三门禁、外部检索、组件草稿和品牌词检查已有内核入口。外部检索已接入 EvoSim 侧 Unix Socket 协议，真实 spec2agent 映射待核验。下载地址没有签名，生图不产生像素。不能据此归档。
- [x] 6.2 四个策略各有一个替换实现。`POST /strategy/resolve` 换成后返回新 id，未知 id 不回退。
- [ ] 6.3 `TC-02` 到 `TC-27` 分项脚本见 [waves.py](../../../scripts/e2e/waves.py)，完整场景仍需按 [CHECKLIST-spec-and-acceptance-gates.md](../../../docs/checklists/CHECKLIST-spec-and-acceptance-gates.md) 整表执行。单项单测不能代替这张表。

