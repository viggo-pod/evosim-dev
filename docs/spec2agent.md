# Wave 5 外部工具接入

目标上游为 [spec2agent](https://github.com/my-viggo-pod/spec2agent)。本文定义 [EvoSim 客户端](../evosim-rust/evosim-server/src/spec2agent.rs)与本地适配器之间的协议。上游版本、许可证、启动方式、原生协议和任务映射均为 TBD。仓库仅提供客户端与[测试替身](../scripts/e2e/waves.py)，真实联调仍属 W5-02。

## 配置和信任边界

在 Unix 上启动 evosim-server 时，将 `EVOSIM_SPEC2AGENT_SOCKET` 设为受信任适配器的绝对套接字路径。适配器负责绑定项目、管理凭据、核验调用权限与隔离任务。仅用于单用户本地开发，服务监听回环地址。客户端不传套接字路径、容器名或密钥。未配置时其他功能仍可启动，需要连接适配器的调用返回 HTTP 503。

每次操作新建连接，请求和响应各为一行 UTF-8 JSON，以 LF 结尾。响应含 LF 最多 65536 字节。下表给出独立的请求与响应示例。

| 操作 | EvoSim 发出 | 适配器返回 |
|---|---|---|
| 检索 | `{"op":"query","query":"库存预占"}` | `{"ok":true,"mode":"bm25","hits":[{"text":"以账本为准","citations":["kb:ledger#4"]}]}` |
| 任务 | `{"op":"task","command":"parse"}` | `{"ok":true}` |
| 检查项目 | `{"op":"inspect"}` | `{"ok":true,"kind":"software","running":true,"endpoints":2}` |
| 单项导出 | `{"op":"export","format":"sdk"}` | `{"ok":true,"format":"sdk"}` |

## 工作台调用

三个 HTTP 入口均使用 POST 和 JSON。检索与检查项目各限时 10 秒，单项任务或导出各限时 60 秒。任务批次与导出共用进程内串行队列，最多等待 30 秒进入队列。跨进程互斥和超时后的任务停止均需执行端保障。

- **F8 / TC-09** 通过 `/evolution/external` 发送 `{"query":"库存预占"}`。去除首尾空白后允许 1 至 4096 字节。检索模式由适配器返回，限于 `bm25` 和 `embed`。每条命中需要正文和至少一条非空引用。无命中时返回空列表和空的首条引用。`remote:true` 表示收到了符合协议的回执，引用真实性仍需外部核验。
- **A4 / TC-14** 通过 `/evolution/schedule` 发送 `{"commands":["parse","preview"]}`。每批 1 至 7 项。EvoSim 任务标识为 `parse`、`read-code`、`preview`、`gen-eval --with-mock`、`export-rag`、`package`、`export-project`。适配器应显式映射这些标识，禁止拼接 shell 命令。请求完成时一次返回 callbacks。明确失败记为 failed，前面已有回执时发生通信异常则记为 unknown 并停止后续任务。
- **A5 / TC-15** 通过 `/evolution/interfaces` 发送 `{"kind":"software"}`。仅允许 software 和 system。客户端声明停止可提前拦截，服务仍需检查适配器报告的类型、运行状态和接口数量。零接口跳过导出。按 sdk、openapi、SKILL.md、mcp 顺序请求，只有格式匹配且明确返回 `ok:false` 时才重试一次。收到未知结果时停止。kept 仅记录已确认格式，文件完整性与下载授权另行核验。

参数校验失败返回 400，连接不可用返回 503，首个无效回执或上游调用异常通常返回 502，超时返回 504。批次部分失败或项目条件不满足时需检查响应体中的 ok、scheduled、callbacks、kept 和失败原因。结果未知时先核查执行端，避免自动重复提交。

## 验收

先写[对应 E2E 脚本](../scripts/e2e/README.md)，再运行联调。接入上游时须核对真实入口、引用来源、额度降级、任务映射、容器互斥与导出文件，并将实测依据填入[验收矩阵](checklists/workbench-grok-review.md)。
