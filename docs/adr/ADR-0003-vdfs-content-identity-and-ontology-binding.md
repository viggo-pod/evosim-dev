# ADR-0003: VDFS 双层内容寻址、无锁边车标签与本体对象互索引

- **Status**: Accepted
- **Date**: 2026-12-23
- **EvoSim Feature IDs**: `C17`, `C18`, `A2`, `F3`, `F9`
- **OpenSpec Change IDs**: `01-foundation-ontology-vdfs-and-tags`, `05-evolution-roles-bridge-plugins-and-memory`
- **Upstream Feature Source**: `/root/codespace/docs/feature/evosim-feature-analysis.md`
- **Upstream Provenance**: `spacedrive` ([https://github.com/spacedriveapp/spacedrive](https://github.com/spacedriveapp/spacedrive), Apache-2.0 · `main` · `c3523cc`, `core/src/domain/content_identity.rs`), `knovum` ([https://github.com/madebyzan/knovum](https://github.com/madebyzan/knovum), MIT · `main` · `d9e0bf1`, `src-tauri/crates/spaces-knowledge/src/projection/object_types.rs`, `src-tauri/crates/spaces-knowledge/src/grounding/citations/mod.rs`), `tagspaces` Core ([https://github.com/tagspaces/tagspaces](https://github.com/tagspaces/tagspaces), AGPL-3.0 Core / `@tagspaces/*` MIT · `develop` · `c5c3aac`, excluding `tagspacespro/`, `src/renderer/services/taglibrary-utils.ts`, `src/renderer/services/zodObjects.ts`, `src/renderer/hooks/TaggingActionsContextProvider.tsx`, `src/renderer/utils/CommonLocation.ts`, `src/main/macUserTags.ts`)

---

## Context

EvoSim 5.x OAG（C17/C18）要求将 `node-index.json` 节点升级为强类型本体对象（含 `objectType`、`properties`、`relations`、`sources`、`governance`），并实现本体对象与本地 GDD 文档、代码文件、行业模板资产之间的 **KAG 双向互索引**。

传统仅以文件路径（如 `gdd/battle-system.md#L120`）作为引用锚点的方案存在三大工程缺陷：
1. **文件搬家/重命名即断链**：开发者或子 Agent 重构目录结构后，本体 `sources[]` 引用立即失效。
2. **数据库强锁与文件侵入冲突**：若把标签写入集中式私有库或改写原文件头，易与 Git/外部编辑器冲突，且破坏文件内容哈希。
3. **标签词表无约束导致本体漂移**：多 Agent 或多行业角色自由打标容易产生同义碎片，破坏 Domain Mapping 与 Schema 校验。

---

## Decision

采用 **「Spacedrive 双层内容身份（VDFS）+ Knovum 强类型对象/关系/引用校验 + TagSpaces Core 工作区无锁边车标签库」** 三位一体数据层架构：

```
  Local Workspace File (e.g. gdd/battle-system.md or src/battle/ctrl.ts)
     |
     +---> [evosim-content-id (spacedrive)]
     |       - <= 100 KiB: full BLAKE3(size_le || bytes)[..16]
     |       - >  100 KiB: sampled_hash (~58 KiB: 8KB head + 4x10KB + 8KB tail)
     |       - On-demand:  integrity_hash (full streaming 1MiB-buf BLAKE3)
     |       - ContentKind (27 variants: Document=4, Code=6, ModelEntry=25, Memory=26)
     |
     +---> [Sidecar Metadata (tagspaces Core, AGPL-3.0)]
     |       - .ts/<file>.json (TS.FileSystemEntryMeta: id, tags, description, thumbPath)
     |       - Zero mutation to original file bytes -> ContentIdentity hash stays stable!
     |       - Optional macOS Finder bridge: xattr + plutil (bypassing mdls blind spots)
     |
     v
  +-------------------------------------------------------------------------+
  |  C17 Ontology Object (SQLite + JSON Schema Registry)                    |
  |  - objectType / validStatuses / fields  <-- knovum spaces_object_types  |
  |  - relations (10 typed RelationKind)    <-- knovum spaces_relations     |
  |  - sources: [{ chunkType, ref, content_uuid, sampled_hash, revision }]  |
  |  - tags: validated by Workspace TagLibrary (workSpaceId + readOnly pkg) |
  |          & Zod enum constraints (getZodTags / ObjectSchema)             |
  |  - citations: validate_live_refs(chunk_id, node_id, source_revision)    |
  +-------------------------------------------------------------------------+
```

1. **双层 BLAKE3 内容指纹（Direct Port `spacedrive` `content_identity.rs`）**：
   - 每个被本体 `sources[]` 引用的本地文件或代码资产均绑定 `ContentIdentity { uuid, kind: ContentKind, content_hash, integrity_hash, total_size }`。
   - 索引遍历阶段使用 `ContentHashGenerator::generate_content_hash_with_backend`（空文件显式返回 `ContentHashError::EmptyFile`；≤100 KiB 全读，>100 KiB 仅 58 KiB 区间采样），实现毫秒级搬家重连与去重；发布收据、重复组裁决或完整性校验时按需计算全量 `generate_integrity_hash`。
   - 完整保留 27 类 `ContentKind` 枚举（特别纳入 `Document=4`、`Code=6`、`Spreadsheet=17`、`Presentation=18`、`ModelEntry=25`、`Memory=26`），贯通 C17 资产分类与 C3 记忆资产。
2. **强类型本体对象与关系词汇表（Adapt `knovum` `object_types.rs` + `citations/mod.rs`）**：
   - 继承 `knovum` `spaces_object_types`（区分 `system=1` 内置类型与 `space_id` 空间自定义类型，携带 `fields` Schema 与 `validStatuses`）与 10 类强类型关系（`Reference`, `Related`, `Supports`, `Contradicts`, `DependsOn`, `Supersedes`, `Answers`, `Uses`, `DerivesFrom`, `CausedBy`）及关系状态（`Active`, `Contested`）。
   - 本体与文本块的双向引用通过 `validate_live_refs(chunk_id, node_id, source_revision)` 强校验，拒绝失效或跨修订幻觉引用；过期溯源自动进入 `stale-provenance` 健康巡检队列。
3. **工作区隔离标签库与无锁边车存储（Direct Port / Adapt `tagspaces` Core）**：
   - 移植 `taglibrary-utils.ts`（`getTagLibrary`, `setTagLibrary`, `getAllTags`）：官方行业预设标签包（A2）作为只读外部库（`readOnly: true`）加载，持久化时自动过滤只读与目录级私有组；按 `workSpaceId` 隔离项目标签并支持回退全局库及大小写不敏感去重。
   - **默认启用边车模式（`persistTagsInSidecarFile = true`）**：将标签、描述与缩略图路径写入 `.ts/` 隐藏边车 JSON（`CommonLocation.ts`），**不改写原文件名与原文件字节**，从而避免破坏 `ContentIdentity` 哈希、Git 路径或代码 `import` 路径；仅在用户显式启用文档归档文件名标签模式时使用 MIT 包 `@tagspaces/tagspaces-common/paths`。
   - 移植 `zodObjects.ts` 的 `getZodTags(max, tagsArray)` 与 `getZodDescription`，对 AI 自动打标与多模态图片属性抽取实施运行时 Zod 枚举闭环约束。
   - macOS 桌面环境可选移植 `macUserTags.ts`（`xattr -px` + `plutil -convert json` 绕开 Spotlight `mdls` 盲区）实现只读导入 Finder 标签。

---

## Alternatives Considered

1. **仅使用文件路径 + Git Blob SHA-1 作为本体引用标识**
   - 缺点：脱离 Git 仓库或存在未追踪/大体积二进制资产（PDF、设计图、Excel、模型权重）时无法提供稳定身份；且全量 SHA-1 计算大文件开销远高于 58 KiB `sampled_hash`。
2. **将标签直接编码进源代码/GDD 文件名（如 `battle[system p0].md`）作为默认模式**
   - 缺点：改名会破坏代码 `import`、Markdown 相对链接、GDDWeaver 模板路径约定与 Git 历史追踪。因此必须以 `.ts/` 边车模式为 EvoSim 默认存储模式。

---

## Consequences

- **Positive**：
  - 文件移动/重命名后可通过 `(sampled_hash, total_size)` 瞬间重绑定本体 `sources[]`，彻底根治知识图谱引用断链。
  - 边车元数据零锁定、零原文件侵入，与 Git 工作流及 `ContentIdentity` 天然正交。
  - 官方只读行业标签包 + 工作区自定义标签 + Zod 受控词表形成完整分类治理闭环。
- **Negative**：
  - `.ts/` 边车目录需要在项目 `.gitignore` 与打包/同步策略中显式约定（确定哪些边车元数据入库共享、哪些仅本地缓存）。
  - 移植 `tagspaces` Core 模块须遵守 ADR-0001 的 `vendor-agpl/` 隔离与 `Pro.*` 剥离规则。
- **Mitigations**：
  - 在 `evosim-content-id` 中暴露 `verify_content_hash` 与后台增量重哈希任务；项目初始化模板自动生成 `.ts/` 归属规则（元数据 JSON 可选提交，缩略图缓存忽略）。

---

## Source-Verified Anchors

| 上游仓库 | 核验文件路径与行号 | 核心符号 |
|---|---|---|
| `spacedrive` | `core/src/domain/content_identity.rs:17-340` | `ContentIdentity`, `ContentKind` (0–26), `MINIMUM_FILE_SIZE` (100 KiB), `SAMPLE_COUNT` (4), `SAMPLE_SIZE` (10 KiB), `HEADER_OR_FOOTER_SIZE` (8 KiB), `ContentHashGenerator::{generate_content_hash, generate_integrity_hash, generate_content_hash_with_backend, verify_content_hash}`, `ContentHashError::EmptyFile` |
| `knovum` | `src-tauri/crates/spaces-knowledge/src/projection/object_types.rs:1-66` | `list_object_types`, `VALID_RELATION_KINDS` (10 kinds), `VALID_RELATION_STATUSES` |
| `knovum` | `src-tauri/crates/spaces-knowledge/src/grounding/citations/mod.rs:1-74` | `validate_conversation_citations`, `validate_live_refs`, `CurrentCitationRef` |
| `tagspaces` Core | `src/renderer/services/taglibrary-utils.ts:14-145` | `getTagLibrary`, `setTagLibrary`, `getAllTags`, `prepareTagGroupsForExport`, `exportTagGroups` |
| `tagspaces` Core | `src/renderer/services/zodObjects.ts:19-104` | `getZodTags`, `ObjectSchema`, `imageDescriptionObj`, `getZodDescription` |
| `tagspaces` Core | `src/renderer/hooks/TaggingActionsContextProvider.tsx:249-985`, `src/renderer/utils/CommonLocation.ts:1246-1308`, `src/main/macUserTags.ts:26-94` | `addTagsToFsEntry`, `collectTagsToLibrary`, `loadFileMetaDataPromise`, `readMacOSTags`, `parseMacUserTags` |

---

## Compliance & Verification

1. **对应验收用例**：`TC-12`（A2 行业标签与校验规则）、`TC-18`（C17 本体升级、Schema 非法拦截、对象↔文本互索引回溯）。
2. **核心单测要求**：
   - 空文件调用 `generate_content_hash` 返回 `ContentHashError::EmptyFile`；>100 KiB 文件移动路径后 `sampled_hash` 与 `integrity_hash` 保持不变并自动重连本体 `sources[]`。
   - 边车写入标签后原文件 `integrity_hash` 与 `mtime` 保持不变。
   - `getZodTags(4, allowedTags)` 拒绝词表外标签；`validate_live_refs` 拒绝篡改的 `source_revision` 或跨节点 `chunk_id`。
3. **合规门禁**：`tagspaces` Core 移植代码不得引入 `Pro.contextProviders.WorkSpacesContext`、`Pro.UI.GeoTagEditor`、`Pro.UI.DateTagEditor` 或任何 `tagspacespro/` 路径（见 ADR-0001）。
