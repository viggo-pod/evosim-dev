# EvoSim 治理与验收检查清单中心 (`docs/checklists/README.md`)

本目录集中维护 EvoSim（100% 开源 · **AGPL-3.0**）在四仓源码移植、开源许可合规与 OpenSpec / `TC-*` 验收门禁三个维度上的**可执行检查清单**。任何 Wave 里程碑退出或正式版本发布，均须按以下三份清单逐项核验并留存命令执行证据。

---

## 检查清单索引

| 清单文件 | 治理维度 | 覆盖核心内容 | 强制执行时机 | 关联 ADR / Change |
|---|---|---|---|---|
| [CHECKLIST-4repo-reuse-porting.md](CHECKLIST-4repo-reuse-porting.md) | **四仓源码移植与工程解耦** | `knovum` / `spacedrive` / `mind-map` / `tagspaces` Core 逐模块核验移植项；`sqlx`/`axum`/`lancedb`/`ts-rs` 版本统一；零 Tauri 10-crate 抽离；ReactFlow ↔ SimpleMindMap 双层桥接边界；单元与集成回归门禁 | Wave 0–5 每次移植 PR 与 Crate 验收 | `ADR-0002`, `ADR-0003`, `ADR-0005`, `ADR-0006`, `ADR-0007`, `ADR-0008`；`01-..` 至 `05-..` |
| [CHECKLIST-agpl-license-compliance.md](CHECKLIST-agpl-license-compliance.md) | **AGPL-3.0 / MIT / Apache-2.0 合规与零 Pro 污染** | AGPL-3.0 §13 网络服务源码义务；`spacedrive/NOTICE` & §4(b) 修改声明；MIT 版权归属（`knovum`/`mind-map`/`@tagspaces/*`）；商标清理；**可执行 CI 阻断脚本**（检出任意 `tagspacespro/` 或 `@tagspacespro/*` 即刻失败构建） | 每次 PR（CI 自动阻断）+ 每次发版人工复审 | `ADR-0001`；全局强制 |
| [CHECKLIST-spec-and-acceptance-gates.md](CHECKLIST-spec-and-acceptance-gates.md) | **规格一致性与端到端验收门禁** | `openspec validate --all --strict`；5 大 Change 与 15 个 Capability 校验；全量 `TC-02..TC-27` 验收测试矩阵；LLM-as-Judge T1–T3 门禁；静默期快照/FTS5 对齐；乐观锁/冲突/Undo；Fail-Closed MCP/RBAC 渗透测试 | Wave 0 规格冻结 + Wave 1–5 里程碑退出 + GA 发版总检 | `ADR-0001..0008`；`01-..` 至 `05-..` |

---

## 执行顺序建议

```text
  PR / Wave Gate Entry
         |
         +--> [1] CHECKLIST-agpl-license-compliance.md  (CI Hard Gate: fail-fast on tagspacespro/ & license drift)
         |
         +--> [2] CHECKLIST-4repo-reuse-porting.md      (Crate decoupling, toolchain alignment & bridge checks)
         |
         +--> [3] CHECKLIST-spec-and-acceptance-gates.md (openspec validate + TC-02..TC-27 + security/backup regressions)
         |
         v
  Milestone / Release Sign-Off
```

---

## 关联真源导航

- **上游需求基线文档**：`/root/codespace/docs/feature/evosim-feature-analysis.md`
- **上游四仓 GitHub 地址**：
  - `knovum`（MIT · `main` · `d9e0bf1`）：[https://github.com/madebyzan/knovum](https://github.com/madebyzan/knovum)
  - `spacedrive`（Apache-2.0 · `main` · `c3523cc`）：[https://github.com/spacedriveapp/spacedrive](https://github.com/spacedriveapp/spacedrive)
  - `mind-map`（MIT · `main` · `5ee941d`）：[https://github.com/wanglin2/mind-map](https://github.com/wanglin2/mind-map)
  - `tagspaces`（AGPL-3.0 Core / `@tagspaces/*` MIT · `develop` · `c5c3aac`，严格排除 `tagspacespro/`）：[https://github.com/tagspaces/tagspaces](https://github.com/tagspaces/tagspaces)
- **总任务清单**：[../../TODO.md](../../TODO.md)
- **分 Wave 交付路线图**：[../roadmap/WAVES.md](../roadmap/WAVES.md)
- **四仓一手源码核验矩阵**：[../reuse/rust-core-reuse-matrix.md](../reuse/rust-core-reuse-matrix.md) & [../reuse/web-canvas-tag-reuse-matrix.md](../reuse/web-canvas-tag-reuse-matrix.md)
- **治理总则与核心红线**：[../../AGENTS.md](../../AGENTS.md)
- **OpenSpec 能力注册表**：[../../openspec/specs/README.md](../../openspec/specs/README.md)
- **架构决策索引**：[../adr/README.md](../adr/README.md)
