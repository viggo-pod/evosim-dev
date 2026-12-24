# Tasks: 01-foundation-ontology-vdfs-and-tags

## 1. Workspace, Contracts & Schemas

- [ ] 1.1 初始化 EvoSim Rust Workspace 基线（MSRV `1.95`、`sqlx 0.9`、`ts-rs 12`、`schemars 1.2`、`blake3 1.5.5`）及根 `LICENSE`（AGPL-3.0）、`NOTICE`（完整传播 `spacedrive/NOTICE`）与 `THIRD_PARTY_LICENSES/` 目录。
- [ ] 1.2 定义 `OntologyObject`、`OntologySchemaRegistry`（`node-types.yaml` 三域 Schema）、`RelationDef`（含基数与目标类型）、`ComputedPropertyExpr` 与 `CitationRef` Rust/TS 双向契约（`ts-rs` 导出 + Draft 2020-12 JSON Schema）。
- [ ] 1.3 定义 `node-index.json`（2.x 遗留格式）到 `OntologyObject`（5.x C17 格式）的幂等升级映射器。

## 2. Rust Core: VDFS ContentIdentity & Ontology Store

- [ ] 2.1 创建 `crates/evosim-content-id/`，直接移植 `spacedrive/core/src/domain/content_identity.rs:1-402` 的 `ContentIdentity`、`ContentKind`（27 类）与 `ContentHashGenerator`（58 KiB 采样哈希 + 全量流式 `integrity_hash` + `EmptyFile` 防护），剥离 `VolumeBackend`/`specta` 耦合，文件头注明 Apache-2.0 §4(b) 修改说明。
- [ ] 2.2 适配 `knovum/src-tauri/crates/spaces-knowledge/src/projection/object_types.rs:1-66` 与 `0001_spaces.sql`，实现 SQLite 本体对象表、关系表（10 类强类型关系 + 基数校验）及计算属性求值器。
- [ ] 2.3 实现 KAG 双向互索引（本体对象 ↔ `ContentIdentity` + 文本/代码块）与实时引用校验（适配 `knovum` `grounding/citations/mod.rs:1-74` `validate_live_refs`），支持文件移动/重命名后的哈希重绑定。
- [ ] 2.4 实现 OWL/RDF（RDF/XML）往返序列化器与环依赖检测器（含 `evosim:*` 注解扩展保留 `governance` 与 `computedProperties`）。
- [ ] 2.5 实现 C18 外部 RAG 命中回溯服务（参考 `knovum` `enrich_search_response`）：基于 KAG 互索引 + 概念同义词二次匹配输出关联本体对象清单与回链缓存，无交集显式返回空关联标识。

## 3. Web / TypeScript: Lock-Free TagLibrary & Zod Controlled Schemas

- [ ] 3.1 在 `packages/web/src/vendor-agpl/tagspaces-core/` 移植 `tagspaces` Core 的 `taglibrary-utils.ts:14-145`、`taglibrary-default.ts`、`zodObjects.ts:19-104`、`macUserTags.ts:26-94`，保留 AGPL-3.0 版权头并替换 `tagspaces` 品牌字样及 `localStorage` 键名前缀（`evosimTagLibrary`）。
- [ ] 3.2 安装 MIT 共享依赖 `@tagspaces/tagspaces-common@4.8.9`，适配 `TaggingActionsContextProvider.tsx` 与 `CommonLocation.ts:1246-1308` 的双模无锁标签读写封装（默认 `.ts/` 边车 JSON，可选文件名编码），彻底剥离全部 `Pro.*` 分支。
- [ ] 3.3 对接前端本体 Schema 实时校验器，确保编辑期拦截缺失必填字段、非法枚举与关系基数违规。

## 4. Compliance & Verification Gates

- [ ] 4.1 编写并执行许可与零污染静态扫描门禁，确认零 `tagspacespro/`、`@tagspacespro/*`、`Pro.contextProviders` 残留且 `NOTICE` / `THIRD_PARTY_LICENSES/` 完整：
  ```bash
  ! grep -rnE "tagspacespro|@tagspacespro|Pro\.contextProviders|Pro\.Perspectives|Pro\.UI" packages/ crates/ package.json Cargo.toml
  ```
- [ ] 4.2 编写 `evosim-content-id` 单测：验证 `<=100 KiB` 全量哈希、`>100 KiB` 58 KiB 采样哈希、0 字节 `EmptyFile` 拒绝、文件移动/重命名后互索引不断链与 `.ts/` 边车打标不改变原文件哈希。
- [ ] 4.3 编写 **TC-18** 集成测试：非法本体对象写入拦截、计算属性更新、OWL/RDF 往返保真与环依赖拒绝、受控词表 `getZodTags` 拒收幻觉标签。
- [ ] 4.4 编写 **TC-19（C18 部分）** 集成测试：F8 外部 RAG 文档回溯关联本体对象高亮与无交集文档显式提示。

## 5. 评审回填（未闭合，本 Change 不可归档）

- [ ] 5.1 RDF 往返不得宣称通用 OWL。补齐拒绝任意 RDF/XML 的测试，并写明当前只接受本仓库发出的子集。
- [ ] 5.2 标签实现若继续保持重写，必须在任务上注明不是 `taglibrary-utils.ts` 原文，并补 macOS `xattr` 或明确标成未接入。
- [ ] 5.3 把 `POST /rag` 的关联结果接到画布逐跳高亮。无交集时不得点亮任何节点。
- [ ] 5.4 引用重绑要落到文本块或代码块，不能只比较整文件哈希。

