# ADR-0001: AGPL-3.0 开源许可架构与 `tagspacespro/` 零污染门禁

- **Status**: Accepted
- **Date**: 2026-12-23
- **EvoSim Feature IDs**: 横切全量需求（`F2-F10`, `A1-A5`, `B3`, `B8-B12`, `C1-C4`, `C13-C19`, `RBAC`, `LLM-as-Judge`）
- **OpenSpec Change IDs**: `01-foundation-ontology-vdfs-and-tags`, `02-multimodal-canvas-layout-and-search`, `03-security-mcp-agent-write-and-checkpoints`, `04-orchestration-simulation-and-llm-judge`, `05-evolution-roles-bridge-plugins-and-memory`
- **Upstream Feature Source**: `/root/codespace/docs/feature/evosim-feature-analysis.md`
- **Upstream Provenance**: `knovum` ([https://github.com/madebyzan/knovum](https://github.com/madebyzan/knovum), MIT · `main` · `d9e0bf1`), `spacedrive` ([https://github.com/spacedriveapp/spacedrive](https://github.com/spacedriveapp/spacedrive), Apache-2.0 · `main` · `c3523cc`), `mind-map` ([https://github.com/wanglin2/mind-map](https://github.com/wanglin2/mind-map), MIT · `main` · `5ee941d`), `tagspaces` ([https://github.com/tagspaces/tagspaces](https://github.com/tagspaces/tagspaces), AGPL-3.0 Core / `@tagspaces/*` MIT · `develop` · `c5c3aac`, excluding `tagspacespro/`)

---

## Context

EvoSim 定位为 100% 开源的演化推演中台，需要同时合法复用四个本地核验上游仓库的高质量生产代码：

1. `knovum`（MIT）：Rust 权限 Grant、静默期快照与 FTS5 校验、Action 执行引擎、MCP 网关与 JSON Canvas 1.0。
2. `spacedrive`（Apache-2.0）：Rust VDFS 内容身份、Agent 写并发控制与受保护路径黑名单、声明式决策引擎与多策略检索。
3. `mind-map`（SimpleMindMap，MIT）：前端命令历史与 Diff 引擎、多布局树/时间轴/鱼骨图算法、Markdown/XMind 双向解析与导出。
4. `tagspaces`（混合许可结构）：经一手核验 `LICENSING.md`、`package.json` 与 `src/renderer/third-party.txt`，其包含三个截然不同的许可层——10 个 `@tagspaces/*` MIT 公共 npm 库、AGPL-3.0 开源 Core 源码（`src/renderer/services/*`、`perspectives/{grid,list}` 等），以及采用专有闭源 EULA 的 `tagspacespro/` 与 `@tagspacespro/*` 商业模块。

如果在架构层没有清晰、可自动校验的许可组合与隔离边界，项目将面临三大合规风险：（1）误将 `tagspacespro/` 闭源符号或依赖带入仓库引发侵权；（2）遗漏 Apache-2.0 §4(b)/(d) 的修改声明与 `NOTICE` 传播义务；（3）遗漏 AGPL-3.0 §13 对 Web/MCP 远程网络交互用户的对应源码提供义务。

---

## Decision

EvoSim 整体采用 **GNU Affero General Public License v3.0 (AGPL-3.0)** 作为组合发布许可证，并建立三层许可隔离与自动化零污染门禁：

```
+-----------------------------------------------------------------------------+
|                    EvoSim Combined Release (AGPL-3.0)                       |
|  - Root LICENSE (AGPL-3.0) + Root NOTICE + THIRD_PARTY_LICENSES/            |
|  - AGPL-3.0 §13 Corresponding Source Link in Web UI & MCP Server Metadata   |
+-----------------------------------------------------------------------------+
      |                           |                              |
      v                           v                              v
+------------------+   +---------------------+   +----------------------------+
| MIT Layer        |   | Apache-2.0 Layer    |   | AGPL-3.0 Core Layer        |
| - knovum         |   | - spacedrive        |   | - tagspaces Core ONLY      |
| - mind-map       |   |   (Preserve LICENSE |   |   Isolated in:             |
| - @tagspaces/*   |   |    & NOTICE + §4(b) |   |   vendor-agpl/tagspaces-   |
|   (10 npm pkgs)  |   |    file headers)    |   |   core/ (Strip all Pro.*)  |
+------------------+   +---------------------+   +----------------------------+
                                                                 |
                                                    [HARD CI GATE: FORBIDDEN]
                                                                 X
                                                 +----------------------------+
                                                 | EXCLUDED (Proprietary EULA)|
                                                 | - tagspacespro/            |
                                                 | - @tagspacespro/*          |
                                                 | - src/renderer/pro/        |
                                                 | - src/renderer/services/   |
                                                 |   iap.ts                   |
                                                 | - Pro.Perspectives.* (6)   |
                                                 | - Pro.contextProviders (9) |
                                                 | - Pro.UI.* (10)            |
                                                 +----------------------------+
```

1. **许可兼容性确立**：依据 FSF/GNU 与 Apache 官方兼容性口径，`MIT` 与 `Apache-2.0` 均单向兼容 `AGPL-3.0`。组合作品统一以 `AGPL-3.0` 发布。
2. **目录级 AGPL 隔离**：所有直接移植自 `tagspaces` Core（非 MIT npm 包）的源码 **MUST** 集中放置于独立隔离目录（如 `packages/web/src/vendor-agpl/tagspaces-core/`），文件头保留原 `TagSpaces GmbH` 版权与 AGPL-3.0 声明并追加 EvoSim 修改记录（AGPL-3.0 §5(a)）。此隔离同时保留未来若需切换纯 MIT/Apache-2.0 栈时的清晰替换边界。
3. **`tagspacespro/` 零污染硬红线**：严禁任何文件导入、拷贝、声明依赖或脚本引用以下黑名单项：
   - 目录与包：`tagspacespro/`、`@tagspacespro/tagspacespro`、`@tagspacespro/extensions`、`public/modules/@tagspacespro/`、`web/modules/@tagspacespro/`。
   - 源码与加载器：`src/renderer/pro/index.ts`、`src/renderer/services/iap.ts`。
   - 运行时符号：6 个 Pro 视角（Gallery/Stream/Mapique/KanBan/FolderViz/Calendar）、9 个 `Pro.contextProviders.*`、10 个 `Pro.UI.*` 与 `Pro.exportAsCsv`。
4. **Apache-2.0 与 MIT 归属义务**：
   - 在 EvoSim 根目录维护 `NOTICE` 文件，原样传播 `spacedrive/NOTICE` 全文（含 `Copyright 2026 Spacedrive Technology Inc.` 及历史版本说明）。
   - 每个修改自 `spacedrive` 的 Rust 文件头部 **MUST** 标注显式修改说明（Apache-2.0 §4(b)）。
   - 在 `THIRD_PARTY_LICENSES/` 原样保存 `knovum`（MIT）、`mind-map`（MIT）、`spacedrive`（Apache-2.0）与 `@tagspaces/*`（MIT）许可文本。
5. **商标彻底清理**：移植代码时 **MUST** 剥离所有上游商标与品牌标识——包括 HTTP 头 `x-spacedrive-*` → `x-evosim-*`、MCP `Implementation::new("knovum", ...)` → `"evosim"`、`tsTagLibrary` → `evosimTagLibrary`、`tagspaces-settings-export` → `evosim-settings-export`。
6. **AGPL-3.0 §13 网络服务源码义务**：Web IDE About/设置页、编排服务 API 健康/元数据端点与 MCP Server `get_info()` 指令文本中 **MUST** 暴露对应版本的完整源码获取 URL。

---

## Alternatives Considered

1. **采用纯 MIT/Apache-2.0 宽松许可，完全放弃 `tagspaces` Core 源码移植**
   - 优点：保留未来闭源商业化弹性，无 AGPL-3.0 §13 义务。
   - 缺点：需要从零重写全格式客户端缩略图管线（8 类格式 + 并发池）、无锁边车标签管理与版本化加密信封（`.tsec`），显著增加 Wave 1–2 研发工期；且与 EvoSim「100% 开源」的产品定位不符。若未来有商业双协议需求，因本 ADR 已将 Core 源码隔离在 `vendor-agpl/` 目录，仍具备低成本替换能力。
2. **仅做 Clean-Room 架构借鉴，不直接移植四仓源码**
   - 缺点：在已有完全开源前提下重复造轮子，容易丢失 `knovum` 13 项静默期 blocker、`spacedrive` HFS+/NTFS 路径折叠防绕过等经过长期打磨的边界细节。

---

## Consequences

- **Positive**：
  - 合法、最大化复用四个仓库的高价值生产源码，直接缩短核心引擎与工作台交付周期。
  - 许可归属、目录边界与黑名单规则完全显式化，支持自动化 CI 零误报拦截。
- **Negative**：
  - 组合发布受 AGPL-3.0 传染约束，所有对外提供网络交互的 EvoSim 实例均须履行 §13 Corresponding Source 披露义务。
  - 每次从上游合入补丁时，须人工与 CI 双重复核修改头注释、商标清理与 `Pro.*` 分支剥离。
- **Mitigations**：
  - 在 CI 中引入 `cargo-deny`（参考 `knovum/deny.toml`）与静态字符串/依赖黑名单扫描，确保任何违规 PR 无法合入。

---

## Source-Verified Anchors

| 上游仓库 | 核验文件路径 | 核验结论与行号 |
|---|---|---|
| `knovum` | `LICENSE` | `L1-L21`: MIT License, `Copyright (c) 2026 Zan` |
| `knovum` | `src-tauri/src/spaces/agent_mcp_server/mod.rs` | `L206-L209`: `Implementation::new("knovum", ...)`（移植须换标） |
| `spacedrive` | `LICENSE`, `NOTICE` | `LICENSE:L1-L40` (Apache-2.0); `NOTICE:L1-L11` (`Copyright 2026 Spacedrive Technology Inc.`) |
| `spacedrive` | `core/src/service/agent_mcp/rest.rs` | `L81-L85`: `x-spacedrive-mount`, `x-spacedrive-epoch`（移植须换标） |
| `mind-map` | `LICENSE`, `package.json` | MIT License (`Copyright (c) 2021-2023 The MindMap Team`), `simple-mind-map@0.14.0-fix.3` |
| `tagspaces` | `LICENSING.md`, `package.json`, `release/app/package.json`, `src/renderer/third-party.txt` | `LICENSING.md:L19-L26,L45-L51,L85-L91`; `third-party.txt:L11149-L11181` (10 MIT pkgs), `L2408-L2412` (`@tagspacespro/*` EULA); `src/renderer/pro/index.ts:L25`; `src/renderer/perspectives/index.tsx:L59-L112` |

---

## Compliance & Verification

1. **静态零污染门禁（CI 必跑）**：
   ```bash
   # 源码与依赖树禁止出现任何 tagspacespro 引用（排除合规文档自身）
   ! grep -rnE "tagspacespro|@tagspacespro|Pro\.Perspectives|Pro\.contextProviders|Pro\.UI\.|Pro\.exportAsCsv" \
     crates/ packages/ Cargo.toml package.json pnpm-lock.yaml
   ```
2. **Rust 依赖许可门禁**：配置 `cargo deny check licenses`，允许列表仅包含 `AGPL-3.0`, `MIT`, `Apache-2.0`, `BSD-2-Clause`, `BSD-3-Clause`, `ISC`, `Unicode-3.0`, `Zlib`。
3. **文件存在性与内容断言**：发布流水线校验根 `LICENSE`（AGPL-3.0）、根 `NOTICE`（含 `Spacedrive Technology Inc.`）、`THIRD_PARTY_LICENSES/{knovum-MIT.txt,spacedrive-Apache-2.0.txt,mind-map-MIT.txt}` 完整存在，且前端构建产物包含 Corresponding Source 展示入口。
