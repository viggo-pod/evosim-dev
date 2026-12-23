# ADR-0002: 零 Tauri 耦合 Rust Workspace 分层与依赖版本统一

- **Status**: Accepted
- **Date**: 2026-12-23
- **EvoSim Feature IDs**: `F2-F6`, `F9`, `A1`, `A5`, `B3`, `B8-B9`, `C13-C19`, `RBAC`
- **OpenSpec Change IDs**: `01-foundation-ontology-vdfs-and-tags`, `02-multimodal-canvas-layout-and-search`, `03-security-mcp-agent-write-and-checkpoints`, `04-orchestration-simulation-and-llm-judge`
- **Upstream Feature Source**: `/root/codespace/docs/feature/evosim-feature-analysis.md`
- **Upstream Provenance**: `knovum` ([https://github.com/madebyzan/knovum](https://github.com/madebyzan/knovum), MIT · `main` · `d9e0bf1`, `src-tauri/Cargo.toml`), `spacedrive` ([https://github.com/spacedriveapp/spacedrive](https://github.com/spacedriveapp/spacedrive), Apache-2.0 · `main` · `c3523cc`, `Cargo.toml`)

---

## Context

EvoSim 需要同时以 **Docker 服务端容器（企业/SaaS 部署）** 与 **本地 CLI / 桌面后端（个人/Plus 模式）** 两种形态运行，且要将来自 `knovum` 与 `spacedrive` 的核心 Rust 模块整合进同一个 Cargo Workspace。

一手核验两仓根 `Cargo.toml` 揭示了两大关键工程障碍：

1. **宿主框架强耦合**：
   - `knovum` 的 `src-tauri/src/*` 直接依赖 `tauri::AppHandle` / `tauri::Emitter`（而其 `src-tauri/crates/*` 如 `knovum-spaces-db`、`knovum-spaces-knowledge`、`knovum-vector-index` 已高度解耦）。
   - `spacedrive` 的 `core/src/ops/*` 直接依赖 `CoreContext`、`Library`、`VolumeManager` 与 `sea-orm` 数据库实体。
2. **核心传递依赖存在严重版本代差**：
   - `sqlx`: `knovum` 使用 `0.9.1`，`spacedrive` 使用 `0.8` + `sea-orm`。
   - `axum`: `knovum` 使用 `0.8.9`，`spacedrive` 使用 `0.7.9`。
   - `lancedb` / `arrow`: `knovum` 使用 `lancedb 0.42.1` + `arrow 59.3.3`，`spacedrive` 使用 `lancedb 0.15` + `arrow 53.3`。
   - TS 绑定生成：`knovum` 使用 `ts-rs 12.0.1` + `schemars 1.2.2`，`spacedrive` 使用 `specta`（git main）。
   - MSRV：`knovum` 为 `1.94`，`spacedrive` 为 `1.95`。

若不做顶层依赖统一与零 Tauri 分层约束，直接混编将导致 `arrow` / `sqlx` / `axum` 多版本冲突、二进制体积膨胀及服务端容器无法编译。

---

## Decision

建立独立的 **零 Tauri / 零 SeaORM 耦合** `evosim-rust` Cargo Workspace，统一依赖代际，并以 10 个边界清晰的内聚 crate 承接全部核心能力：

```
+-----------------------------------------------------------------------------+
|  Runtime Shells (Thin Adapters Only — NO business logic)                    |
|  [evosim-server (Axum 0.8 Docker)]   [evosim-cli]   [optional desktop shell]|
+-----------------------------------------------------------------------------+
          |                                   |
          v                                   v
+-----------------------------------------------------------------------------+
|  Layer 3: Protocol & Execution Services                                     |
|  +--------------------+  +------------------+  +-------------------------+  |
|  | evosim-mcp-gateway |  | evosim-actions   |  | evosim-judge            |  |
|  | (rmcp 3.9 + TLS +  |  | (Action Catalog +|  | (DecisionSchema T1-T3 + |  |
|  |  Limits/Bucket)    |  |  Durable Runs)   |  |  DecisionBackend Trait) |  |
|  +--------------------+  +------------------+  +-------------------------+  |
+-----------------------------------------------------------------------------+
          |                                   |
          v                                   v
+-----------------------------------------------------------------------------+
|  Layer 2: Domain Engines                                                    |
|  +--------------------+  +------------------+  +-------------------------+  |
|  | evosim-search      |  | evosim-canvas-   |  | evosim-storage-sqlite   |  |
|  | (FTS5 + LanceDB +  |  |  exchange        |  | (sqlx 0.9 + Quiescent   |  |
|  |  RRF + Grep + BFS) |  | (JSON Canvas 1.0)|  |  13 Blockers + FTS5)    |  |
|  +--------------------+  +------------------+  +-------------------------+  |
|  +--------------------+                                                     |
|  | evosim-vector-index|  (lancedb 0.42 + arrow 59)                          |
|  +--------------------+                                                     |
+-----------------------------------------------------------------------------+
          |                                   |
          v                                   v
+-----------------------------------------------------------------------------+
|  Layer 1: Pure Foundation & Guardrails (Zero HTTP / Zero UI)                |
|  +--------------------+  +------------------+  +-------------------------+  |
|  | evosim-content-id  |  | evosim-fs-guard  |  | evosim-auth             |  |
|  | (BLAKE3 sampled +  |  | (scope/protect/  |  | (Grant + RBAC + Epoch + |  |
|  |  integrity + Kind) |  |  conflict/undo)  |  |  Fail-Closed Audit)     |  |
|  +--------------------+  +------------------+  +-------------------------+  |
+-----------------------------------------------------------------------------+
```

1. **统一工具链与依赖矩阵（Workspace Single Version Policy）**：
   - **MSRV**：统一锁定 `rust-version = "1.95"`（edition `2021`）。
   - **数据库层**：统一采用 `sqlx 0.9`（SQLite + 异步迁移），**彻底剥离 `sea-orm`**；移植 `spacedrive` 需落库的模块（如审计表、决策状态表）时，改用纯 trait（如 `AuditStore` / `DecisionStore`）由 `evosim-storage-sqlite` 以 `sqlx 0.9` 实现。
   - **Web / MCP 层**：统一采用 `axum 0.8` + `rmcp 3.9`；将 `spacedrive` 的 TLS 配置、Host/Origin 校验、令牌桶 `Bucket` 与 `ByteWindow` 适配为 `axum 0.8` tower middleware。
   - **向量检索层**：统一采用 `lancedb 0.42` + `arrow 59`（直接继承 `knovum-vector-index` 架构），不引入 `spacedrive` 的旧版 `lancedb 0.15`。
   - **契约代码生成**：统一采用 `ts-rs 12` + `schemars 1.2` + `jsonschema 0.58`，移植 `spacedrive` 结构体时将 `#[derive(specta::Type)]` 替换为 `#[derive(ts_rs::TS)]`。
   - **纯算法共享依赖**：引入 `blake3 1.5`、`globset 0.4`、`same-file`、`sha2 0.11`、`tokio-util 0.7`。
2. **零 Tauri / 零 CoreContext 硬边界**：
   - 上述 10 个核心 crate 的 `Cargo.toml` **MUST NOT** 包含 `tauri`、`tauri-plugin-*`、`sea-orm` 或 `sd-core`。
   - 对 `knovum` 源码中原本依赖 `tauri::AppHandle` 的事件发射（如 `app.emit(...)`）与路径解析，统一抽象为 `EventSink` 与 `WorkspacePaths` trait（对齐 `knovum-foundation::app_paths::AppPaths` 与 `MaintenanceGate` 模式）。
3. **分阶段 crate 落地次序**：
   - P0：`evosim-content-id` → `evosim-fs-guard` → `evosim-auth` → `evosim-storage-sqlite`。
   - P1：`evosim-vector-index` → `evosim-search` → `evosim-canvas-exchange` → `evosim-mcp-gateway`。
   - P2：`evosim-actions` → `evosim-judge`。

---

## Alternatives Considered

1. **直接以 Cargo path/git 依赖整体引入 `knovum` 或 `sd-core`**
   - 缺点：`sd-core` 拉入 `sea-orm`、`iroh`、`quic-rpc`、`gpui` 相关重型依赖树，`knovum` 拉入 `tauri` 及 macOS/Windows 平台原生框架（`objc2`/`windows`），导致 Linux Docker 镜像构建极其缓慢且无法编译无头服务端。
2. **保留 `sea-orm` 与 `sqlx 0.9` 双 ORM/驱动共存**
   - 缺点：破坏单事务原子性（无法将 `knovum` 的 `spaces_runs`、`spaces_authorization_grants` 与 `spacedrive` 的审计记录放入同一 SQLite 事务），并引发双版本 `libsqlite3-sys` 链接冲突。

---

## Consequences

- **Positive**：
  - 单一 `sqlx 0.9` + `lancedb 0.42` + `axum 0.8` 栈彻底消除多版本依赖冲突，支持全平台 Linux Docker 与本地 CLI 无头编译。
  - `evosim-content-id`、`evosim-fs-guard` 等底层 crate 可脱离数据库与网络高速运行纯单元测试。
- **Negative**：
  - 移植 `spacedrive` 模块（`grants/authorize.rs`、`grants/audit.rs`、`agent_write/ops.rs`、`decisions/run.rs`）时需一次性完成 `CoreContext`/`sea-orm`/`specta` 解耦重构。
- **Mitigations**：
  - 优先复用 `knovum/src-tauri/crates/*` 已经解耦的 crate 结构，为每个 `spacedrive` 移植模块先移植其原有单元测试（`conflict.rs`、`protect.rs`、`schema.rs`、`pipeline.rs` 等纯逻辑单测可几乎零改动运行）。

---

## Source-Verified Anchors

| 上游仓库 | 核验文件路径 | 关键符号 / 配置与行号 |
|---|---|---|
| `knovum` | `src-tauri/Cargo.toml` | `L1-L29` (19 workspace members, `rust-version = "1.94"`), `L50-L120` (`axum = "=0.8.9"`, `lancedb = "=0.42.1"`, `arrow-array = "59.3.3"`, `rmcp = "=3.9.0"`, `sqlx = "0.9.1"`, `ts-rs = "=12.0.1"`, `schemars = "=1.2.2"`) |
| `knovum` | `src-tauri/crates/vector-index/src/store.rs` | `L7,L42-L46`: `AppPaths`, `MaintenanceGate`（零 Tauri 抽象范本） |
| `spacedrive` | `Cargo.toml` | `L37-L44` (`rust-version = "1.95"`), `L62-L120` (`axum = "0.7.9"`, `blake3 = "1.5.5"`, `globset = "0.4.15"`, `sqlx = "0.8"`, `lancedb = "0.15"`, `arrow-array = "53.3"`, `specta`) |

---

## Compliance & Verification

1. **零 Tauri / 零 SeaORM / 零重复驱动检查**：
   ```bash
   cargo tree -p evosim-content-id -p evosim-fs-guard -p evosim-auth -p evosim-storage-sqlite \
     | grep -E "tauri|sea-orm|specta" && exit 1 || true
   cargo tree --duplicates | grep -E "libsqlite3-sys|arrow-array|axum"
   ```
2. **无头容器编译验证**：在纯 Linux 无桌面环境执行 `cargo test --workspace --all-targets`，确保全部 10 个核心 crate 零平台 UI 依赖通过编译与单测。
