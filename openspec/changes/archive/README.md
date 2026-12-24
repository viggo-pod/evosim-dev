# 归档判定

本目录只接收已经闭合、并且通过归档门禁的 OpenSpec Change。2026-12-24 核对后，Wave 0 到 Wave 5 都留在 `openspec/changes/`，没有移动。

归档门禁写在 `openspec/config.yaml` 与 `AGENTS.md`：Delta Spec 必须已经同步到 `openspec/specs/<capability>/spec.md`，并且 `openspec validate --all --strict` 通过。当前环境没有 `openspec` 命令。`node scripts/openspec-strict-check.mjs` 退出码 0，只说明五个 Change 的四件套结构还在，不能代替严格校验。`openspec/specs/` 里仍然只有注册表，没有 capability 规格。

| Change | 归档 | 原因 |
|---|---|---|
| Wave 0 | 不适用 | 不是 OpenSpec Change |
| `01-foundation-ontology-vdfs-and-tags` | 否 | 哈希、本体、引用、标签、回溯只做到内核子集 |
| `02-multimodal-canvas-layout-and-search` | 否 | 布局和检索有契约，没有 LanceDB、Cytoscape.js、mind-map 移植 |
| `03-security-mcp-agent-write-and-checkpoints` | 否 | 写令牌、纪元、子树锁、快照有规则，没有 MCP 服务和五步提交 |
| `04-orchestration-simulation-and-llm-judge` | 否 | T1/T2/T3 是规则分，没有 n8n，缺口不回写本体 |
| `05-evolution-roles-bridge-plugins-and-memory` | 否 | 仍在浏览器契约，没有进内核 |

未闭合的评审增量写在 `TODO.md` 各 Wave 的「评审回填」和对应 `tasks.md` 末节。
