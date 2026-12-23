# EvoSim AGPL-3.0 开源许可合规与零 Pro 污染检查清单 (`CHECKLIST-agpl-license-compliance.md`)

> **法律与治理基准**：EvoSim 为 **100% 开源项目**，组合发布许可证为 **GNU Affero General Public License v3.0 (AGPL-3.0)**，依法单向兼容并复用 `MIT`（`knovum`、`mind-map`、`@tagspaces/*` 10 个共享包）与 `Apache-2.0`（`spacedrive`）及 `AGPL-3.0`（`tagspaces` Core）开源代码；**绝对禁止任何商业闭源 `tagspacespro/` 污染**。
> **上游需求基线**：`/root/codespace/docs/feature/evosim-feature-analysis.md`
> **关联治理**：`AGENTS.md` §2 · `ADR-0001` · [../reuse/rust-core-reuse-matrix.md](../reuse/rust-core-reuse-matrix.md) §5 · [../reuse/web-canvas-tag-reuse-matrix.md](../reuse/web-canvas-tag-reuse-matrix.md) §3。

### 上游四仓许可证归属总表

| 上游仓库 | GitHub 仓库地址 | 核验版本 | 许可证 | EvoSim 强制义务 |
|---|---|---|---|---|
| `knovum` | [https://github.com/madebyzan/knovum](https://github.com/madebyzan/knovum) | `main` · `d9e0bf1` | MIT | 保留 `Copyright (c) 2026 Zan` 与 MIT 文本至 `THIRD_PARTY_LICENSES/knovum-MIT.txt` |
| `spacedrive` | [https://github.com/spacedriveapp/spacedrive](https://github.com/spacedriveapp/spacedrive) | `main` · `c3523cc` | Apache-2.0 | 保留 Apache-2.0 原文、`spacedrive/NOTICE`（§4(d)）与文件修改声明（§4(b)），商标隔离（§6） |
| `mind-map` | [https://github.com/wanglin2/mind-map](https://github.com/wanglin2/mind-map) | `main` · `5ee941d` | MIT | 保留 `Copyright (c) 2021-2023 The MindMap Team` 与 MIT 文本至 `THIRD_PARTY_LICENSES/mind-map-MIT.txt` |
| `tagspaces` (Core Only) | [https://github.com/tagspaces/tagspaces](https://github.com/tagspaces/tagspaces) | `develop` · `c5c3aac` | AGPL-3.0 Core / `@tagspaces/*` MIT（**排除 `tagspacespro/`**） | 保留 TagSpaces GmbH 版权与 §5(a) 修改声明、遵守 §13 网络服务源码义务、清理商标、CI 硬拦截 `tagspacespro/` |

---

## 1. AGPL-3.0 整体发布与 §13 网络服务源码义务

- [ ] **根目录完整许可证**：`evosim-dev` 统一仓库根目录存在未经篡改的 AGPL-3.0 官方原文文件 `LICENSE`（SPDX: `AGPL-3.0-only` 或 `AGPL-3.0-or-later`，需与 `ADR-0001` 保持一致）。
- [ ] **§5(c) 组合作品统一许可**：组合发布的 EvoSim 服务端二进制、Docker 镜像、桌面壳与前端 Web 构建产物统一声明以 **AGPL-3.0** 许可分发。
- [ ] **§13 网络交互对应源代码入口（强制硬项）**：
  - [ ] Web IDE 底部栏与「关于 / 设置（About）」弹窗提供显著且无需登录即可访问的 **Corresponding Source** 获取链接（指向对应 Release Tag 的完整开源源码仓库或同服源码归档下载端点）。
  - [ ] 对外暴露的 HTTP/MCP 网关（F4 编排服务 API、`evosim-mcp-gateway`）在服务元数据端点（如 `/health` 或 MCP Server `Implementation` metadata / `/.well-known/`）中包含当前构建版本号、Git Commit 与 Corresponding Source URL。
  - [ ] 容器镜像（Dockerfile / OCI labels）设置 `org.opencontainers.image.licenses="AGPL-3.0"` 与 `org.opencontainers.image.source` 标签。
- [ ] **§5(a) TagSpaces Core 修改声明与目录隔离**：
  - [ ] 所有直接拷贝/改编自 `tagspaces` Core（`c5c3aac` · `v6.15.3`）的文件集中存放于 `packages/web/src/vendor-agpl/tagspaces-core/`，禁止与自研代码混放。
  - [ ] 每个移植/修改文件顶部保留原始 AGPL-3.0 版权头（`Copyright (C) 2017-present TagSpaces GmbH`）并追加显著修改日期与说明（`Modified by EvoSim Contributors (YYYY-MM-DD): stripped Pro hooks and rebranded for EvoSim`）。

---

## 2. Apache-2.0 合规义务（`spacedrive` · [https://github.com/spacedriveapp/spacedrive](https://github.com/spacedriveapp/spacedrive) · `main` · `c3523cc`）

- [ ] **§4(a) 原许可证保留**：原样保存 `spacedrive` 的 Apache-2.0 完整文本至 `THIRD_PARTY_LICENSES/spacedrive-Apache-2.0.txt`。
- [ ] **§4(b) 显著修改声明**：凡移植并修改自 `spacedrive` 的源文件（涵盖 `evosim-content-id`、`evosim-fs-guard`、`evosim-auth`、`evosim-search`、`evosim-judge`、`evosim-mcp-gateway`），均已在文件头部注明修改内容（例如 `Ported and modified from Spacedrive (Apache-2.0, commit c3523cc): decoupled from CoreContext/sea-orm and adapted to sqlx 0.9 / axum 0.8`）。
- [ ] **§4(c) 原版权与专利注释保留**：未删除任何上游源码中的版权、专利或归属注释。
- [ ] **§4(d) `spacedrive/NOTICE` 完整传播**：EvoSim 根目录 `NOTICE` 文件、二进制发行文档及 Web UI「开源致谢」页面均**原字不差**包含以下声明：
  ```text
  Spacedrive
  Copyright 2026 Spacedrive Technology Inc.
  This product includes software developed at Spacedrive Technology Inc. (https://spacedrive.com).
  Licensed under the Apache License, Version 2.0. See LICENSE for the full terms.
  Releases prior to 2026-03-24 were published under AGPL-3.0 and remain available under that license.
  ```

---

## 3. MIT 合规义务（`knovum`、`mind-map`、`@tagspaces/*` 共享库）

- [ ] **`knovum`（[https://github.com/madebyzan/knovum](https://github.com/madebyzan/knovum) · `main` · `d9e0bf1` · MIT）**：
  - 原样保留上游 `LICENSE`（`Copyright (c) 2026 Zan`）至 `THIRD_PARTY_LICENSES/knovum-MIT.txt`。
  - 在派生 Rust crate（`evosim-auth`、`evosim-storage-sqlite`、`evosim-vector-index`、`evosim-search`、`evosim-canvas-exchange`、`evosim-actions`、`evosim-mcp-gateway`）的 `lib.rs` 及对应模块头标注 `Ported/Adapted from Knovum (MIT License, Copyright (c) 2026 Zan, commit d9e0bf1)`。
- [ ] **`mind-map`（[https://github.com/wanglin2/mind-map](https://github.com/wanglin2/mind-map) · `main` · `5ee941d` · `simple-mind-map@0.14.0-fix.3` · MIT）**：
  - 原样保留上游 `LICENSE`（`Copyright (c) 2021-2023 The MindMap Team`）至 `THIRD_PARTY_LICENSES/mind-map-MIT.txt`。
  - 在 `packages/web/src/vendor-mit/mind-map/` 对应移植文件头及 `THIRD_PARTY_NOTICES.md` 中保留版权声明。
- [ ] **`@tagspaces/*` 10 个 MIT 公共 npm 包**：
  - 仅允许从公共 npm registry 引入已核验的 MIT 包（`@tagspaces/tagspaces-common`、`@tagspaces/tagspaces-common-node`、`@tagspaces/tagspaces-common-aws3`、`@tagspaces/tagspaces-indexer`、`@tagspaces/tagspaces-search`、`@tagspaces/tagspaces-pdf-extraction`、`@tagspaces/tagspaces-thumbgen-image`、`@tagspaces/tagspaces-workers`、`@tagspaces/tagspaces-ws`、`@tagspaces/extensions`）。
  - 在 `THIRD_PARTY_NOTICES.md` 与 Web UI「开源致谢」页面完整列出 `Copyright (c) 2021-present TagSpaces Authors` / `Ilian Sapundshiev` MIT 许可声明。

---

## 4. 商标隔离与品牌清理检查（Apache-2.0 §6 & `tagspaces/LICENSING.md:L85-L91`）

- [ ] **TagSpaces 品牌清零**：移植 `taglibrary-utils.ts`、`export-import-utils.ts`、`secure-crypto.ts` 与视角组件时，已全部替换：
  - `localStorage` 键名：`tsTagLibrary` → `evosimTagLibrary`
  - 导出默认文件名前缀：`tagspaces-settings-export` → `evosim-settings-export`
  - 元数据 `appName` 字段、UI 文案、图标/Logo 均不得使用 `TagSpaces` 品牌标识。
- [ ] **Spacedrive 品牌清零**：移植 `service/agent_mcp/SKILL.md` 与 HTTP/MCP 路由时，自定义 HTTP 头 `x-spacedrive-*` 全部替换为 `x-evosim-*`，MCP 服务名与提示词无 `Spacedrive` 冒名。
- [ ] **Knovum 品牌清零**：移植 `agent_mcp_server/mod.rs:206` 时，MCP `Implementation::new(...)` 与错误码/环境变量前缀已替换为 `evosim`（非 `knovum`）。

---

## 5. 可执行 CI 零 `tagspacespro/` 阻断脚本与传递许可门禁

> **强制要求**：以下脚本须落盘为实现仓库 CI 必跑步骤（如 `.github/workflows/license-compliance.yml` 调用 `scripts/ci/check-agpl-pro-exclusion.sh`），**只要代码树、配置、lockfile 或构建产物中命中任何一条 Pro 黑名单规则，立即以非零退出码阻断 PR 合并与镜像发布**。

### 5.1 可执行 Bash 扫描门禁脚本（`check-agpl-pro-exclusion.sh`）

```bash
#!/usr/bin/env bash
set -euo pipefail

REPO_ROOT="${1:-.}"
cd "$REPO_ROOT"

echo "[compliance] Running zero-tagspacespro contamination scan in: $(pwd)"

# 1. 禁止存在 tagspacespro 目录或文件
PRO_PATHS=$(find . \
  -path './.git' -prune -o \
  -path './node_modules' -prune -o \
  -path './target' -prune -o \
  \( -iname '*tagspacespro*' -o -path '*/tagspacespro/*' \) -print)

if [[ -n "$PRO_PATHS" ]]; then
  echo "[FAIL] Forbidden tagspacespro path(s) detected:"
  echo "$PRO_PATHS"
  exit 1
fi

# 2. 源码、配置与 lockfile 严禁出现商业 Pro 包名、路径与运行时加载点
#    说明：在实现仓库运行；若对纯文档仓库运行，需排除合规禁令说明文档目录。
FORBIDDEN_REGEX='(tagspacespro/|@tagspacespro/|@tagspaces/tagspaces-pro-|src/renderer/pro/index\.ts|services/iap\.ts|Pro\.Perspectives\.|Pro\.contextProviders\.|Pro\.UI\.|Pro\.exportAsCsv|Pro\.EULAContent|public/modules/@tagspacespro|web/modules/@tagspacespro)'

if grep -rnE \
  --exclude-dir=.git \
  --exclude-dir=target \
  --exclude-dir=dist \
  --exclude-dir=build \
  --exclude='CHECKLIST-agpl-license-compliance.md' \
  --exclude='web-canvas-tag-reuse-matrix.md' \
  --exclude='ADR-0001-*.md' \
  "$FORBIDDEN_REGEX" .; then
  echo "[FAIL] Forbidden TagSpaces Pro reference detected! Build aborted."
  exit 1
fi

# 3. 校验全部 package.json 与 lockfile 不含 @tagspacespro 作用域依赖
while IFS= read -r pkg_file; do
  if grep -nE '(@tagspacespro/|@tagspaces/tagspaces-pro-)' "$pkg_file"; then
    echo "[FAIL] Forbidden Pro package found in $pkg_file"
    exit 1
  fi
done < <(find . -path './.git' -prune -o -path './node_modules' -prune -o \
  \( -name 'package.json' -o -name 'package-lock.json' -o -name 'pnpm-lock.yaml' -o -name 'yarn.lock' \) -print)

# 4. 校验必备许可归属文件存在（适用于实现仓库）
if [[ -f "Cargo.toml" ]]; then
  for required in \
    "LICENSE" \
    "NOTICE" \
    "THIRD_PARTY_LICENSES/knovum-MIT.txt" \
    "THIRD_PARTY_LICENSES/spacedrive-Apache-2.0.txt" \
    "THIRD_PARTY_LICENSES/mind-map-MIT.txt"; do
    if [[ ! -s "$required" ]]; then
      echo "[FAIL] Missing or empty required attribution file: $required"
      exit 1
    fi
  done

  if ! grep -Fq "Copyright 2026 Spacedrive Technology Inc." NOTICE; then
    echo "[FAIL] NOTICE missing mandatory Spacedrive Apache-2.0 §4(d) notice text!"
    exit 1
  fi
fi

echo "[PASS] Zero tagspacespro/ contamination & attribution baseline verified."
```

### 5.2 Rust 与 Node 传递依赖许可扫描命令

- [ ] **Rust `cargo-deny` 门禁**（沿用 `knovum/deny.toml` 范式）：
  ```bash
  cargo deny check licenses bans sources advisories
  ```
  - 允许列表仅开放与 AGPL-3.0 兼容的开源许可（`MIT`, `Apache-2.0`, `BSD-2-Clause`, `BSD-3-Clause`, `ISC`, `MPL-2.0`, `Zlib`, `Unicode-3.0`, `AGPL-3.0-only`, `AGPL-3.0-or-later`, `LGPL-3.0`）；任何 `Proprietary` / `UNLICENSED` / `GPL-2.0-only` 依赖必须立即阻断构建。
- [ ] **Node 依赖许可门禁**：
  ```bash
  npx license-checker --production --failOn "Proprietary;UNLICENSED;Commercial"
  ```
- [ ] **门禁自证测试（Negative Test）**：在 CI 或本地临时分支中向测试文件写入 `import '@tagspacespro/tagspacespro'` 与路径 `tagspacespro/EULA.txt`，确认 `check-agpl-pro-exclusion.sh` 返回退出码 `1` 并准确打印命中行后清理临时改动。
