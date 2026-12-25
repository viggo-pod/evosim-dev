# EvoSim Unified Monorepo — Engineering & Specification Governance Rules (`AGENTS.md`)

本文件定义 `evosim-dev` 一体化仓库（[https://github.com/viggo-pod/evosim-dev](https://github.com/viggo-pod/evosim-dev)，统一承载 OpenSpec 规格与 Rust 10-Crate + React/TS 源码实现）的强制工程规范、开源许可边界、源码核验标准与质量门禁。所有人工贡献者与 AI Agent 在读写本仓库任何文档、规格或源码前，**MUST** 遵守以下规则。

---

## 1. 语言与书写规范

- **文档正文与代码注释**：统一使用**中文**撰写。
- **标识符与结构化关键字**：保留**英文**，包括但不限于：
  - OpenSpec 结构标题（`ADDED Requirements`、`MODIFIED Requirements`、`REMOVED Requirements`、`Scenario`）与规范性关键字（`SHALL`、`MUST`、`SHOULD`、`MAY`）。
  - 代码符号、文件名、路径、YAML/JSON 字段名、API 路由、Rust/TS 类型名与 EvoSim 功能编号（如 `F9`、`B9`、`C17`、`TC-18`）。
- **终态本体原则（Zero Delta Bleed）**：持久化文档（`README.md`、`GLOSSARY.md`、`docs/prd/`、`docs/adr/`、`openspec/specs/`）仅描述系统的终态规格与设计本体，严禁写入对话式修改叙述（如“本次新增了……”“移除了旧方案……”）；变更演进仅记录在 `openspec/changes/` 或 Git 历史中。
- **ASCII 架构图**：`design.md` 与 `docs/adr/` 中的框图/时序图优先使用纯 ASCII 字符（`+ - | -->`）或受支持的 Mermaid 类型（`flowchart`/`sequenceDiagram`/`stateDiagram-v2`/`erDiagram`），确保终端与渲染器均不产生对齐漂移。

---

## 2. AGPL-3.0 开源许可与 `tagspacespro/` 零污染铁律

EvoSim 为 **100% 开源项目**，组合发布许可证为 **AGPL-3.0**。任何规格、设计、复用清单或代码实现 **MUST** 严格遵守以下许可边界：

1. **严禁 `tagspacespro/` 污染（HARD GATE）**：
   - `tagspaces` 仅允许复用其开源 Core 部分（AGPL-3.0）。
   - **禁止**复制、导入、参考实现细节、声明依赖或间接引入 `tagspacespro/` 目录下的任何文件，以及任何 `@tagspacespro/*`（如 `@tagspacespro/tagspacespro`、`@tagspacespro/extensions`）商业扩展包、`src/renderer/pro/index.ts`、`src/renderer/services/iap.ts` 或任何 `Pro.Perspectives.*` / `Pro.contextProviders.*` / `Pro.UI.*` / `Pro.exportAsCsv` 符号。CI 必须运行零污染扫描脚本并在命中时阻断构建。
   - **禁止**使用 TagSpaces / Spacedrive / Knovum 官方商标名称冒充 EvoSim 品牌；移植时必须清理品牌字样（如 `x-spacedrive-*` → `x-evosim-*`、`tsTagLibrary` → `evosimTagLibrary`、`tagspaces-settings-export` → `evosim-settings-export`）。
2. **MIT 源码复用义务（`knovum`、`mind-map`、`@tagspaces/*`）**：
   - 移植或改编源码时，须在 `THIRD_PARTY_LICENSES/`、`THIRD_PARTY_NOTICES.md` 及对应模块头注释保留原版权声明与 `MIT LICENSE` 文本。
3. **Apache-2.0 源码复用义务（`spacedrive` 等）**：
   - 移植或改编源码时，须在根目录 `NOTICE` 完整传播 `spacedrive/NOTICE` 归属文本，保留 Apache-2.0 全文至 `THIRD_PARTY_LICENSES/spacedrive-Apache-2.0.txt`，并在修改过的文件头部注明变更说明（满足 Apache-2.0 §4(b)）。
4. **AGPL-3.0 §5(a) 与 §13 网络服务源码义务**：
   - 源自 `tagspaces` Core（AGPL-3.0）的移植代码统一隔离至 `packages/web/src/vendor-agpl/tagspaces-core/` 并标注修改日期与说明；EvoSim 任何通过网络提供交互的服务形态（含 Web UI 关于/底部栏、编排服务 API、远程 MCP 网关）均须提供完整的 Corresponding Source 获取入口。
5. **可追溯归属清单**：
   - 每个涉及上游复用的 OpenSpec `proposal.md` 与 `design.md` 必须显式标注复用策略（`Direct Port` / `Adapt` / `NPM/Cargo Dependency` / `Design Reference`）、上游仓库 Commit 与许可证。

---

## 3. 一手源码核验与引用规范

- **先核验再引用**：所有在 `docs/reuse/`、`docs/adr/`、`openspec/changes/` 中引用的上游文件路径、结构体、枚举、Trait、函数签名、Schema 字段及行号，**MUST** 经本地克隆仓库一手读取核验，严禁凭记忆编造符号或行号。
- **单一真源原则（Single Source of Truth）**：
  - EvoSim 上游需求基线文档：`/root/codespace/docs/feature/evosim-feature-analysis.md`（功能编号 `F2-F10`、`A1-A5`、`B3`/`B8-B12`、`C1-C4`/`C13-C19`，验收用例 `TC-02..TC-27`）。
  - 四仓权威上游 GitHub 仓库与本地归档基线：
    - `knovum`（MIT · `main` · `d9e0bf1`）：[https://github.com/madebyzan/knovum](https://github.com/madebyzan/knovum) · `/root/codespace/source-code/knowledge-graphs/knovum`
    - `spacedrive`（Apache-2.0 · `main` · `c3523cc`）：[https://github.com/spacedriveapp/spacedrive](https://github.com/spacedriveapp/spacedrive) · `/root/codespace/source-code/dev-tools-verticals/spacedrive`
    - `mind-map`（MIT · `main` · `5ee941d`）：[https://github.com/wanglin2/mind-map](https://github.com/wanglin2/mind-map) · `/root/codespace/source-code/editors-charts/mind-map`
    - `tagspaces`（AGPL-3.0 Core / `@tagspaces/*` MIT · `develop` · `c5c3aac`，严禁 `tagspacespro/`）：[https://github.com/tagspaces/tagspaces](https://github.com/tagspaces/tagspaces) · `/root/codespace/source-code/dev-tools-verticals/tagspaces`
  - 四仓一手复用核验真源：`docs/reuse/rust-core-reuse-matrix.md`（`knovum` + `spacedrive`）与 `docs/reuse/web-canvas-tag-reuse-matrix.md`（`mind-map` + `tagspaces` Core）。
  - 术语唯一口径：[GLOSSARY.md](GLOSSARY.md)。若发现术语或编号漂移，必须先修正真源再同步下游文档。
- **明确标注未核验项**：当某项外部能力仅处于概念设计或待调研状态时，必须显式标注 `TBD` 或 `Design Reference`，不得伪装为已核验源码映射。

---

## 4. 核心架构红线（不可在局部变更中破坏）

所有 OpenSpec 变更与代码提交在编写 `proposal` / `specs` / `design` 或实现源码时，**MUST** 校验是否触碰以下不变量；若确需变更，必须先立项 ADR 经评审批准：

1. **零 Tauri 与 Rust 工具链统一（`ADR-0002`）**：10 个核心 crate（`evosim-content-id`、`evosim-fs-guard`、`evosim-auth`、`evosim-storage-sqlite`、`evosim-vector-index`、`evosim-search`、`evosim-canvas-exchange`、`evosim-actions`、`evosim-judge`、`evosim-mcp-gateway`）严禁引入 `tauri`、`sea-orm` 或 `specta`；统一基线为 MSRV `1.95`、`sqlx 0.9`、`axum 0.8`、`rmcp 3.9`、`lancedb 0.42` + `arrow 59`、`ts-rs 12` + `schemars 1.2`。
2. **草稿-提交隔离与静默快照（B8/B9，`ADR-0006`）**：用户对图谱或工作流的直接编辑在客户端保持 `draft` 态，点击「提交修改」前不得落盘、不得触发 5 步 AI 工作流；SQLite 备份与 Checkpoint 落盘前必须通过 `reserve_maintenance()` 与 13 类 blocker 静默期门禁（`assert_quiescent`），并在 `VACUUM INTO` 后强制执行 `reindex_search()` 与 `assert_search_aligned()`。
3. **检索层 Fail-Closed 权限护栏（C16，`ADR-0004`）**：`governance.accessLevel` 与 `Space Grant` 必须在检索/MCP 入口层零缓存实时验权并下推过滤（配套 Fail-Closed 审计写入），禁止将无权访问的对象送入 LLM Prompt 后再做输出裁剪。
4. **多 Agent 并发写保护（F5/B9，`ADR-0005`）**：所有本地文件写入强制经 `evosim-fs-guard` 收敛，受子树锁、worktree 隔离、合并队列（`merge-queue.json`）、`WriteTurn` + 乐观锁（`expect.content_hash`）+ `conflict_name` + `trash::trash` + Undo 预检与受保护路径黑名单（`.git`、`AGENTS.md`、`CLAUDE.md`、`SKILL.md`、`GEMINI.md`、`.env*`、`.cursor/rules/**`、`.github/workflows/**`）约束。
5. **确定性计算与证据引用（C13/F4/Judge，`ADR-0007`）**：影响传播计算与数值因子由确定性引擎（`ImpactPropagationEngine`）完成，LLM 仅做解释与报告生成；推演结论与 LLM-as-Judge（T1/T2/T3）输出必须附带证据引用链。
6. **跨 App 职责与 ReactFlow 画布边界（F8/A4/A5/F9，`ADR-0008`）**：EvoSim 不承载外部 RAG 检索存储引擎（消费 spec2agent 接口）；A5 产物二不重复实现代码扫描（通过 A4 调度 spec2agent）；ReactFlow 为唯一主画布，Free Workflow Canvas 之外的 14 种图谱布局保持只读语义切换展示，超过 `1,000` 节点自动切换 Cytoscape.js。
7. **本仓独立 OpenSpec 配置**：`openspec/config.yaml` 采用 `schema: spec-driven` 且不配置外部 `store:` 键，`openspec list --json` 必须解析至本仓库根目录（`source: "nearest"`）。

---

## 5. OpenSpec 变更与验证门禁

任何 OpenSpec 变更在声明完成或归档前，**MUST** 通过以下门禁并如实附带当轮验证输出：

1. **结构校验**：
   ```bash
   openspec list --json
   openspec validate --all --strict
   ```
2. **四件套完整性**：
   - `proposal.md`：包含 `In Scope`/`Out of Scope`、功能编号、许可核查、验收映射。
   - `specs/<capability>/spec.md`：每条 Requirement 均含 `SHALL`/`MUST` 及至少 1 个可测试 `WHEN`/`THEN` `Scenario`（含异常或安全门禁场景）。
   - `design.md`：包含 ASCII 架构图、四仓复用边界、失败降级与数据迁移说明。
   - `tasks.md`：按依赖层级拆分，末尾包含许可扫描与 `TC-*` 验收项。
3. **零 `tagspacespro/` 静态扫描门禁**：
   - 在规格与未来实现仓库中，除合规禁令说明外，不允许出现指向 `tagspacespro/` 或 `@tagspacespro/*` 的代码导入、路径依赖或复制指令。
4. **术语与编号一致性**：
   - 新引入的领域概念必须同步登记至 [GLOSSARY.md](GLOSSARY.md)；新增能力域必须同步登记至 [openspec/specs/README.md](openspec/specs/README.md)。

---

## 6. 协同与写入边界约定

- **单点所有权**：多 Agent 或多人并行协作时，严禁同时编辑同一文件；各角色仅修改已分配的文件或目录切片。
- **诚实验证**：未在本轮实际运行命令并观察到退出码与输出前，禁止宣称校验或测试已通过；若仅完成静态文档撰写，须明确说明。
