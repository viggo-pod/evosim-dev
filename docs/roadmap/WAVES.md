# EvoSim Wave 0–5 工程交付路线图 (`docs/roadmap/WAVES.md`)

先写[分项 E2E 脚本](../../scripts/e2e/README.md)，再运行集成测试。按[实测矩阵](../checklists/workbench-grok-review.md)区分本地回归与完整验收。

> **定位**：将 EvoSim 的 2.x / 3.x / 4.x / 5.x 产品能力与四仓一手源码复用重组为按技术依赖顺序推进的 **6 个交付 Wave（Wave 0–5）**，最大化 **10-Crate Rust 内核** 与 **React/TS 前端画布工作台** 的并行吞吐。
> **上游需求真源**：`/root/codespace/docs/feature/evosim-feature-analysis.md`
> **上游四仓参考地址**：
> - `knovum`（MIT · `main` · `d9e0bf1`）：[https://github.com/madebyzan/knovum](https://github.com/madebyzan/knovum)
> - `spacedrive`（Apache-2.0 · `main` · `c3523cc`）：[https://github.com/spacedriveapp/spacedrive](https://github.com/spacedriveapp/spacedrive)
> - `mind-map`（MIT · `main` · `5ee941d`）：[https://github.com/wanglin2/mind-map](https://github.com/wanglin2/mind-map)
> - `tagspaces`（AGPL-3.0 Core / `@tagspaces/*` MIT · `develop` · `c5c3aac`，严格排除 `tagspacespro/`）：[https://github.com/tagspaces/tagspaces](https://github.com/tagspaces/tagspaces)

---

## 1. Wave 0–5 依赖拓扑图（Pure ASCII）

```text
+-----------------------------------------------------------------------------+
| Wave 0: Spec, AGPL-3.0 Compliance & Toolchain Baseline                      |
|  - OpenSpec 01..05 --strict | ADR-0001..0008 | tagspacespro/ CI hard gate   |
|  - Rust Workspace (MSRV 1.95, sqlx 0.9, axum 0.8, lancedb 0.42, ts-rs 12)   |
|  - React/TS Shell + vendor-agpl/ isolation + 2.x 4 Strategy Interfaces      |
+--------------------------------------+--------------------------------------+
                                       |
                                       v
+-----------------------------------------------------------------------------+
| Wave 1 [01-foundation-ontology-vdfs-and-tags]                               |
|  Capability: ontology-vdfs-data-layer (C17, C18 base)                       |
|  - Rust: evosim-content-id (spacedrive) + Ontology Schema + KAG Citations   |
|  - Web : taglibrary-utils + zodObjects + sidecar/filename tags + macOS xattr|
+------------------+---------------------------------------+------------------+
                   |                                       |
                   v                                       v
+--------------------------------------+  +-----------------------------------+
| Wave 2 [02-multimodal-canvas-layout  |  | Wave 3 [03-security-mcp-agent-    |
|         -and-search]                 |  |         write-and-checkpoints]    |
|  Caps: graph-engine-multi-layout     |  |  Caps: security-rbac-mcp-guardrails
|        semantic-hybrid-search        |  |        multi-agent-parallel-collab|
|        multi-window-workspace-ui     |  |        draft-commit-checkpoint    |
|  (F9, F3, C19, F10, B12)             |  |  (RBAC, C16, B11, F5, B8, B9)     |
|  - Rust: evosim-vector-index         |  |  - Rust: evosim-auth              |
|          evosim-search               |  |          evosim-mcp-gateway       |
|          evosim-canvas-exchange      |  |          evosim-fs-guard          |
|  - Web : ReactFlow 15 layouts +      |  |          evosim-storage-sqlite    |
|          mind-map bridge/headless +  |  |  - Web : Command.js Draft Store + |
|          Grid/List + thumbs + ⌘K/F10 |  |          Cooperate Yjs + B11 BYOK |
+------------------+-------------------+  +----------------+------------------+
                   |                                       |
                   +-------------------+-------------------+
                                       |
                                       v
+-----------------------------------------------------------------------------+
| Wave 4 [04-orchestration-simulation-and-llm-judge]                          |
|  Caps: workflow-dag-orchestration | gap-detection-action-loop               |
|        sandbox-simulation-engine  | quality-traceability-judge              |
|  (F4, F6, C14, F2, C13, B3, C15, C2, LLM-as-Judge T1-T3)                    |
|  - Rust: evosim-actions + evosim-judge + ImpactPropagationEngine + n8n DAG  |
|  - Web : Free Workflow Canvas DSL + Trajectory/Causal Chain + Fishbone B3   |
+--------------------------------------+--------------------------------------+
                                       |
                                       v
+-----------------------------------------------------------------------------+
| Wave 5 [05-evolution-roles-bridge-plugins-and-memory]                       |
|  Caps: evolution-mode-role-library | cross-app-bridge-export                |
|        editor-creation-plugin-system | memory-hub-and-canvas-ai             |
|  (A1, A2, F8, A4, A5, B10, C1, C3, C4)                                      |
|  - Rust/Backend: A4 spec2agent Scheduler + A5 Package/MCP + Graphiti/Memory   |
|  - Web : A1/A2 MD<->Graph + XMind/PDF/HTML/.tsec Export + B10/C1 + C4 GenAI |
+-----------------------------------------------------------------------------+
```

> **并行加速说明**：Wave 1 冻结 `ContentIdentity` 与 `Ontology Object` 契约后，**Wave 2（画布/检索/多窗口）** 与 **Wave 3（权限/MCP/并发写/静默快照）** 仅在两处存在轻耦合接口——`evosim-search` 的 `IndexScope` 权限下推参数（依赖 `W3-01` 签名）与 `B8/B9` 草稿编辑器挂载（依赖 `W2-01` 画布 store）。提前在 Wave 0 冻结接口 Trait 后，Wave 2 与 Wave 3 可 **70% 并行推进**。

---

## 2. 10-Crate Rust Workspace 与 React/TS 前端双轨并行矩阵

```text
Wave | Rust Core Track (10 Zero-Tauri Crates)                | Web / Frontend Track (React + ReactFlow + TS)
-----+-------------------------------------------------------+------------------------------------------------------
 W0  | Workspace root (MSRV 1.95, sqlx 0.9, axum 0.8,        | packages/web/ shell, vendor-agpl/ & vendor-mit/ dirs,
     | rmcp 3.9, lancedb 0.42, arrow 59, ts-rs 12, schemars) | MIT @tagspaces/* deps, AGPL §13 Source UI entry,
     | + cargo-deny + tagspacespro/ CI gate                  | 4 Strategy interfaces (Layout/Search/Agent/Step)
-----+-------------------------------------------------------+------------------------------------------------------
 W1  | [1] evosim-content-id (spacedrive BLAKE3 dual-hash)   | taglibrary-utils.ts (workSpaceId + ExtTagLibrary),
     | + Ontology Schema Registry (knovum object_types)      | zodObjects.ts (getZodTags/getZodDescription),
     | + KAG live citation refs (knovum citations)           | sidecar .ts/ + filename dual-mode tags, macUserTags
-----+-------------------------------------------------------+------------------------------------------------------
 W2  | [2] evosim-vector-index (knovum LanceDB 0.42)         | ReactFlow 15-layout engine + 1k+ Cytoscape switch,
     | [3] evosim-search (FTS5 trigram + RRF + Grep +        | mind-map layouts bridge -> headless adapter,
     |     TagScope + IndexScope + pipeline paging)          | Grid/List perspectives + thumbsgenerator (pool=6),
     | [4] evosim-canvas-exchange (knovum JSON Canvas 1.0)   | F10 multi-window + B12 ⌘K + KeyCommand.js + Search.js
-----+-------------------------------------------------------+------------------------------------------------------
 W3  | [5] evosim-auth (knovum Grant + spacedrive zero-cache | B8/B9 Command.js Draft Store (n-step undo + diff),
     |     + authority_epoch + fail-closed audit/tally)      | B8 conflict dialog + B9 sidebar step traceability,
     | [6] evosim-mcp-gateway (rmcp 3.9 + OAuth + TLS/Limits)| F5 Cooperate.js Yjs awareness & subtree lock UI,
     | [7] evosim-fs-guard (Protection + conflict_name +     | B11 /admin model panel + secure-crypto.ts BYOK
     |     Precondition + StagedReceive + Undo preflight)    |
     | [8] evosim-storage-sqlite (13 blockers + VACUUM INTO  |
     |     + reindex_search + assert_search_aligned)         |
-----+-------------------------------------------------------+------------------------------------------------------
 W4  | [9] evosim-actions (Action catalog + jsonschema +     | Free Workflow Canvas DAG editor + DSL serializer,
     |     idempotency + Durable Run/Step + n8n DAG core)    | F2/C13 Reach highlight + Demonstrate.js replay,
     | [10] evosim-judge (spacedrive DecisionSchema T1-T3 +  | B3 Fishbone causal view + C15 Trajectory / Causal
     |      check_answers + resumable DecisionJob)           | dual-view switcher + F6/C14 Gap/Action panel
     | + ImpactPropagationEngine (knovum relations.rs)       |
-----+-------------------------------------------------------+------------------------------------------------------
 W5  | A4 spec2agent Unix Socket/gRPC Scheduler,               | A1/A2 markdownTo/toMarkdown + industry role packs,
     | A5 ZIP/tar.gz/HTML receipt & spec2agent bridge,   | A5 Export.js/ExportPDF/ExportXMind + .tsec envelope,
     | C3 TencentDB Agent Memory + Graphiti dual-layer client| B10 YAML component sandbox (ErrorBoundary) + C1,
     |                                                       | C4 OpenPencil streaming canvas image generation UI
-----+-------------------------------------------------------+------------------------------------------------------
```

---

## 3. 分 Wave 详细交付目标与里程碑退出准则（Exit Criteria）

### Wave 0：规格与合规基线（Milestone M0）
- **核心交付**：`evosim-dev` 一体化仓库全量规格文档齐备（`TODO.md`、8 份 `ADR`、2 份 `PRD`、5 个 OpenSpec `Change`、3 份治理 `Checklist`、路线图 `WAVES.md`）；同仓 `crates/` 10-crate 空壳与 `packages/web/` 初始化完成。
- **退出准则（Exit Criteria）**：
  1. `openspec validate --all --strict` 退出码为 `0` 且 15 个 Capability 全部覆盖。
  2. AGPL-3.0 / `tagspacespro/` 静态扫描脚本与 `cargo-deny` 在 CI 首跑通过（模拟注入 `@tagspacespro/tagspacespro` 必触发红灯阻断）。
  3. `cargo check --workspace` 在 MSRV `1.95` 下零 Tauri 依赖通过编译；`ts-rs 12` 成功导出基础共享类型至 `packages/web/`。

### Wave 1：数据底座——本体、VDFS 与无锁标签（Milestone M1）
- **OpenSpec Change**：`01-foundation-ontology-vdfs-and-tags`（`ontology-vdfs-data-layer`）
- **核心交付**：`evosim-content-id` 双层 BLAKE3 哈希、本体对象模型与三域 Schema 注册表、KAG 双向互索引、工作区标签库与双模无锁标签（`.ts/` 边车 + 文件名）+ Zod 受控打标。
- **退出准则（Exit Criteria）**：
  1. `TC-18`（C17）全部通过：节点升级为本体对象；非法字段/枚举/关系基数被实时校验拦截；本地代码文件移动或重命名后基于 `ContentIdentity` 仍可回溯至本体对象且零断链。
  2. 边车模式写入标签后，原文件全量 `integrity_hash` 保持完全一致。
  3. 移植自 `tagspaces` Core 的文件全部归位至 `vendor-agpl/tagspaces-core/`，品牌字样与 `Pro.*` 引用清零。

### Wave 2：多模态画布、多布局、混合检索与多窗口（Milestone M2）
- **OpenSpec Change**：`02-multimodal-canvas-layout-and-search`（`graph-engine-multi-layout`, `semantic-hybrid-search`, `multi-window-workspace-ui`）
- **核心交付**：ReactFlow 15 种布局与 `1000` 节点 Cytoscape 切换、JSON Canvas 1.0 原子导入导出、`mind-map` 树/时间轴/鱼骨布局集成、`evosim-vector-index` + `evosim-search`（FTS5 trigram + LanceDB RRF + 确定性分页 + Grep + TagScope）、Grid/List 缩略图工作台、`F10` 多窗口与 `B12` `⌘K` 命令面板。
- **退出准则（Exit Criteria）**：
  1. `TC-03`、`TC-04`、`TC-10`、`TC-19`（无权过滤部分随 W3 联调复验）、`TC-27` 全部通过。
  2. 性能达标：100 节点下模糊 `<10ms`、全文 `<20ms`、语义 `<200ms`、图路径 `<5ms`；500 节点全量重建 `<30s`；1,000+ 节点自动切换 Cytoscape 无掉帧。
  3. 其余 14 种布局严格只读，仅 `Free Workflow Canvas` 允许拓扑编辑；JSON Canvas 1.0 往返保留全部 `extensions` 自定义字段。

### Wave 3：安全护栏、MCP 网关、多 Agent 写保护与草稿-静默快照（Milestone M3）
- **OpenSpec Change**：`03-security-mcp-agent-write-and-checkpoints`（`security-rbac-mcp-guardrails`, `multi-agent-parallel-collab`, `draft-commit-checkpoint`）
- **核心交付**：`evosim-auth`（六角色 RBAC × `accessLevel` 检索下推 × 五档操作授权 × Fail-Closed 审计）、`evosim-mcp-gateway`（Dual-Mode `rmcp 3.9` + OAuth + 非 loopback 强制 TLS + `Limits`）、`evosim-fs-guard`（乐观锁 + `conflict_name` + 受保护路径黑名单 + `Undo` 预检）、`evosim-storage-sqlite`（13 项静默期门禁 + `VACUUM INTO` + FTS5 重建对齐）、B8/B9 草稿-提交-双通道回退、B11 Admin Panel & BYOK。
- **退出准则（Exit Criteria）**：
  1. `TC-06`、`TC-17`（C16 权限护栏子项）、`TC-20`（B8/B9 子项）、`TC-22` 全部通过。
  2. 安全红线全绿：访客查询绝不泄露无权对象（SQL/向量前过滤）；审计落盘失败强制拒绝请求；写入 `.git`/`AGENTS.md`/`CLAUDE.md`/`SKILL.md`/`.env*`（含大小写/零宽字符/8.3 短名变体）全部拦截；`0.0.0.0` 绑定与无 TLS 非 loopback 监听启动即拒。
  3. 13 项活跃运行态 blocker 逐项可阻断快照；`VACUUM INTO` 快照后 `assert_search_aligned()` 零错位；B9 前端 n 步与后端 cache 指针 n 步回退均通过越界拦截测试。

### Wave 4：编排、确定性推演、动作闭环、质量追溯与 LLM-as-Judge（Milestone M4）
- **OpenSpec Change**：`04-orchestration-simulation-and-llm-judge`（`workflow-dag-orchestration`, `gap-detection-action-loop`, `sandbox-simulation-engine`, `quality-traceability-judge`）
- **核心交付**：n8n DAG→DSL→LLM 引擎与 `evosim-actions` 持久化 Run/Step/幂等收据 + 分层编排 API（`/workflow/{id}/*` 与 `/reasoning/*`）、`ImpactPropagationEngine` 确定性传播、`F6`/`C14` 缺口→待办动作闭环、`evosim-judge`（T1/T2/T3）、`B3` 质量追溯与 `C15` Trajectory/因果双视图。
- **退出准则（Exit Criteria）**：
  1. `TC-02`、`TC-05`、`TC-07`、`TC-13`、`TC-17`（C13–C16 全量）、`TC-24`（C2 T3）全部通过。
  2. 同一拓扑变更在 `ImpactPropagationEngine` 重复执行 100 次产出完全一致的影响集与数值因子；LLM 仅参与报告解释。
  3. T1/T2/T3 Judge 输出全部通过 `check_answers()` 概率合法性与 `evidence_refs[]` 非空校验，默认门限 `aggregate >= 75` 且无维度 `< 40` 生效。

### Wave 5：演化生态、跨 App 桥接、创造模式与记忆/生图（Milestone M5 · GA Release）
- **OpenSpec Change**：`05-evolution-roles-bridge-plugins-and-memory`（`evolution-mode-role-library`, `cross-app-bridge-export`, `editor-creation-plugin-system`, `memory-hub-and-canvas-ai`）
- **核心交付**：`A1` 0→1 演化模式 + `A2` 行业角色库、`F8` 外部 RAG 消费 + `A4` spec2agent 调度器 + `A5` 双类资产导出（代码包 + PNG/SVG/PDF/XMind/HTML 收据 + `.tsec` 加密配置 + 产出项目 SDK/OpenAPI/SKILL/MCP）、`B10` 编辑器创造模式 + `C1` 2.x 策略接口扩展落地、`C3` 双层记忆中枢 + `C4` 画布 AI 生图。
- **退出准则（Exit Criteria）**：
  1. `TC-09`、`TC-11`、`TC-12`、`TC-14`、`TC-15`、`TC-20`（B10 子项）、`TC-23`、`TC-25`、`TC-26` 全部通过；叠加 W1–W4 形成全部 23 项 `TC-02..TC-27` 全绿回归报告。
  2. AGPL-3.0 全量发布合规审查（含 §13 网络源码入口、`NOTICE`、`THIRD_PARTY_LICENSES/`、零 `tagspacespro/`、零第三方商标混用）签字放行。

---

## 4. 关键工程风险与缓解矩阵（Risk Mitigations）

| 风险 ID | 风险描述 | 影响 Wave | 严重度 | 缓解策略与验证锚点 |
|---|---|---|---|---|
| **R-01** | **Rust 依赖代差编译冲突**：`knovum`（`sqlx 0.9`/`axum 0.8`/`lancedb 0.42`/`ts-rs 12`）与 `spacedrive`（`sqlx 0.8`+`sea-orm`/`axum 0.7`/`lancedb 0.15`/`specta`）直接混编导致依赖地狱 | Wave 0–3 | **高** | 强制按 `ADR-0002` 以 `knovum` 新栈为统一基线；`spacedrive` 仅移植纯算法与解耦模块，彻底剥离 `sea-orm`/`CoreContext`/`specta` 并以 Trait 注入存储（见 [CHECKLIST-4repo-reuse-porting.md](../checklists/CHECKLIST-4repo-reuse-porting.md)）。 |
| **R-02** | **`tagspacespro/` 商业闭源污染或 AGPL-3.0 §13 疏漏**：拷贝 `tagspaces` 文件时误带 `Pro.*` 导入或漏配网络源码入口 | Wave 0–5 | **高（阻断发布）** | 将所有移植自 `tagspaces` Core 的代码集中至 `vendor-agpl/tagspaces-core/`；Wave 0 即上线 CI 静态 grep/lockfile 阻断脚本（见 [CHECKLIST-agpl-license-compliance.md](../checklists/CHECKLIST-agpl-license-compliance.md)）；UI 底座内置 §13 源码下载链接。 |
| **R-03** | **ReactFlow 与 SimpleMindMap 双画布状态割裂**：SimpleMindMap 强绑定 `@svgdotjs/svg.js` 树模型，直接替换主画布会破坏 DAG 与统一 `data-*` 契约 | Wave 2 | **中** | 严格执行 `ADR-0008` 双层边界：MVP 阶段仅对 `Mindmap`/`Fishbone` 启用只读桥接面板（同 Mermaid/Frappe Gantt），稳定版将 7 个布局类的 3-Pass 纯几何计算抽离为 Headless Layout Adapter 喂给 ReactFlow。 |
| **R-04** | **热快照脏状态与 `VACUUM INTO` 导致 FTS5 `rowid` 错位**：备份捕获活跃 Agent 副作用或恢复后中文检索静默返回错误节点 | Wave 3 | **高** | 在 `evosim-storage-sqlite` 中完整移植 `knovum` `reserve_maintenance()` + `assert_quiescent()` 13 类 blocker + `VACUUM INTO` 后强制 `reindex_search()` + `assert_search_aligned()`，纳入 CI 必跑回归（`ADR-0006`）。 |
| **R-05** | **多 Agent 并发覆写、符号链接逃逸与受保护配置篡改**：多 CLI 并发写同文件或绕过路径校验修改 `.git`/`AGENTS.md`/`.env*` | Wave 3 | **高** | 所有写操作强制收敛至 `evosim-fs-guard`（`WriteTurn` + `Precondition` + `conflict_name` + `Protection` + `scope::fold` + `still_inside()` TOCTOU 复验 + `trash::trash`），禁止业务层直调 `std::fs`（`ADR-0004`/`ADR-0005`）。 |
| **R-06** | **检索后清洗导致的数据越权泄露（C16）**：无权本体对象进入 LLM Prompt 后再过滤存在提示词注入泄露风险 | Wave 2–3 | **高** | 强制 `governance.accessLevel` 与 `Space Grant` 下推至 `evosim-search` 的 SQL `WHERE` 与 LanceDB `IndexScope` 过滤条件；`grants::authorize` 零缓存 + 审计 Fail-Closed（`ADR-0004`）。 |
| **R-07** | **n8n DAG 引擎与 Rust `evosim-actions` 状态机跨语言同步漂移** | Wave 4 | **中** | 提前在 Wave 0 用 `schemars 1.2` + `ts-rs 12` 冻结 Workflow DSL 与 `ActionInvocationRequest`/`Outcome` 契约，以 `evosim-actions` 为持久化 Run/Step 单一真相源，n8n 执行层仅作为无状态/受控 Worker 执行 step。 |
| **R-08** | **跨 App 依赖可用性（spec2agent / OmniWatch / Memory Hub）拖慢核心交付** | Wave 4–5 | **中** | 针对 spec2agent（F8/A4/A5）与 Memory Hub（C3）在 Wave 4 提供契约级 Mock Adapter；保持清晰降级语义（F8/F4 远程不可用明确报错不扣额，C19 无 Key 降级纯词法）。 |
