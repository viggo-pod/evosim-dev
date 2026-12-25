# Design: 01-foundation-ontology-vdfs-and-tags

## Context

EvoSim 需要在单一开源 AGPL-3.0 底座上打通 Rust 内容身份内核（`spacedrive` Apache-2.0）、SQLite 本体/引用持久化（`knovum` MIT）与 TypeScript 无锁标签/Zod 校验层（`tagspaces` AGPL-3.0 Core + `@tagspaces/*` MIT）。上游 `knovum` 与 `spacedrive` 存在工具链代差（`sqlx 0.9` vs `0.8+sea-orm`、`ts-rs 12` vs `specta`），必须在 Change 01 即确立统一的 Rust Workspace 与 TS 契约基线。

## Goals / Non-Goals

**Goals:**
- 确立 MSRV `1.95`、`sqlx 0.9`、`ts-rs 12`、`schemars 1.2` 的零 Tauri 耦合 Rust Workspace 基线。
- 直接移植 `spacedrive` 双层 BLAKE3 `ContentIdentity` 与 27 类 `ContentKind`，保证本地文件移动/重命名后 KAG 双向互索引不丢链。
- 适配 `knovum` 本体对象类型（`spaces_object_types`）、10 类强类型关系与实时引用校验（`validate_live_refs`），支持 C17 Schema 实时校验与 OWL/RDF 往返序列化。
- 移植 `tagspaces` Core 纯逻辑标签库、Zod 受控枚举工厂、双模无锁边车存储与 macOS `xattr` 桥接，并隔离存放于独立目录以满足 AGPL-3.0 审计与零 `tagspacespro/` 污染。
- 落地 C18 外部 RAG 文档回溯本体对象聚合与回链缓存。

**Non-Goals:**
- 不在本变更中实现 FTS5/LanceDB 全量搜索引擎（由 `02-multimodal-canvas-layout-and-search` 实现）。
- 不在本变更中实现 Space Grant 鉴权与静默期快照（由 `03-security-mcp-agent-write-and-checkpoints` 实现）。
- 不引入任何 `sea-orm`、`specta`、`tauri::AppHandle` 或 `tagspacespro/` 依赖。

## Architecture

```text
+-----------------------------------------------------------------------------+
|                        EvoSim Web / TypeScript Layer                        |
|  +---------------------------+    +--------------------------------------+  |
|  | Ontology Schema Workbench |    | vendor-agpl/tagspaces-core/          |  |
|  | (node-types.yaml + Zod)   |    | - taglibrary-utils.ts (workSpaceId)  |  |
|  | - Real-time SHACL/Schema  |    | - zodObjects.ts (getZodTags enum)    |  |
|  | - OWL/RDF Roundtrip Codec |    | - sidecar (.ts/*.json) / filename    |  |
|  +-------------+-------------+    | - macUserTags.ts (xattr + plutil)    |  |
|                |                  +-------------------+------------------+  |
+----------------|--------------------------------------|---------------------+
                 | ts-rs 12 / JSON Schema (Draft 2020-12)
                 v                                      v
+-----------------------------------------------------------------------------+
|                      EvoSim Rust Core (Zero-Tauri)                          |
|  +-------------------------------+    +----------------------------------+  |
|  | crates/evosim-content-id/     |    | Ontology & KAG Store (sqlx 0.9)  |  |
|  | [Direct Port: spacedrive]     |    | [Adapt: knovum spaces-knowledge] |  |
|  | - ContentIdentity             |--->| - spaces_object_types (fields)   |  |
|  | - ContentKind (27 variants)   |    | - spaces_relations (10 kinds)    |  |
|  | - ContentHashGenerator        |    | - KAG chunks <-> object_id index |  |
|  |   * sampled_hash (<=58 KiB)   |    | - validate_live_refs()           |  |
|  |   * integrity_hash (BLAKE3)   |    | - C18 enrich_rag_to_objects()    |  |
|  +-------------------------------+    +----------------------------------+  |
+-----------------------------------------------------------------------------+
                                  ^
                                  | F8 External RAG Hits (spec2agent Query API)
                                  +--- (citation ref + concept alignment)
```

## Decisions

1. **Rust Workspace 依赖统一（`sqlx 0.9` + `ts-rs 12` + `blake3 1.5.5`）**：
   - 核验 `knovum/src-tauri/Cargo.toml` 使用 `sqlx 0.9.1` / `ts-rs 12.0.1` / `schemars 1.2.2`，而 `spacedrive/Cargo.toml` 使用 `sqlx 0.8` + `sea-orm` + `specta`。移植 `spacedrive/core/src/domain/content_identity.rs:1-402` 时剥离 `CoreContext`/`VolumeBackend` 强耦合，抽象为轻量 `RangeReader` Trait 并替换 `#[derive(Type)]` 为 `#[derive(TS)]`。
2. **双层哈希与边车标签互补不冲突**：
   - 选用 `tagspaces` Core 的 `.ts/*.json` 边车模式作为 EvoSim 本地源码/文档的默认标签持久化方式（`CommonLocation.ts:L1246-L1308`），确保打标行为不改动原文件字节，从而避免触发 `ContentIdentity::sampled_hash` / `integrity_hash` 误变；同时保留文件名编码模式（经 MIT 包 `@tagspaces/tagspaces-common/paths`）作可选互操作格式。
3. **KAG 互索引与引用防篡改**：
   - 复用 `knovum/src-tauri/crates/spaces-knowledge/src/projection/object_types.rs:1-66`（`list_object_types`、`VALID_RELATION_KINDS`、`VALID_RELATION_STATUSES`）与 `grounding/citations/mod.rs:1-74`（`validate_live_refs`、`CurrentCitationRef`），将 `sources[]` 绑定到 `(content_identity_uuid, source_revision, chunk_id, locator)`，实现文件搬家不断链与内容篡改可检测。
4. **C18 外部 RAG 回溯聚合**：
   - 参考 `knovum/src-tauri/src/spaces/agent_mcp_server/query/search.rs:116-144`（`enrich_search_response(include_objects)`），对 EvoSim F8 经 spec2agent 取得的文档命中按「直接 KAG 互索引 → 概念同义词归一化二次匹配」两级回溯本体对象并写入对象回链缓存；未命中时返回显式空态标识。
5. **AGPL-3.0 物理隔离目录**：
   - 所有移植自 `tagspaces` Core（AGPL-3.0）的 TS 文件集中置于 `packages/web/src/vendor-agpl/tagspaces-core/`，保留原始 TagSpaces GmbH 版权头并追加 EvoSim 修改声明，同步清洗所有 `tagspaces` 品牌字样（如 `tsTagLibrary` → `evosimTagLibrary`）与全部 `Pro.*` 引用。

## Risks / Trade-offs

- **风险 1（空文件与云占位符哈希异常）**：`ContentHashGenerator` 拒绝 0 字节空文件；在索引管线中需将 `ContentHashError::EmptyFile` 映射为“待填充占位文件”状态而非阻断全项目扫描。
- **风险 2（OWL/RDF 扩展字段保真）**：EvoSim 特有 `governance` 与 `computedProperties` 在标准 OWL/RDF 中无内置一等属性，需使用专用 EvoSim OWL 命名空间注解属性（`evosim:*`）确保往返无损。
- **风险 3（TagSpaces Core 升级或残留 Pro 引用）**：通过 CI 正则门禁与 `package.json` 依赖黑名单自动拦截任何 `@tagspacespro/*` / `tagspacespro/` / `Pro.` 符号回归。

## Migration / Compatibility

- 兼容 2.x 遗留 `node-index.json` / `edges.json`：提供幂等导入转换器将旧节点字段映射至 `OntologyObject`（默认 `governance.schemaVersion = "1.0"`、`governance.accessLevel = "member"`），未配置自定义 Schema 时加载 `design`/`code`/`document` 三域默认 `node-types.yaml`。
