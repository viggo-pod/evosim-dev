# Wave 5 外部工具接入

[Spec2Agent](https://github.com/cycliclab/spec2agent) 独立安装。联调使用上传的 `spec2agent.zip`，包名 `@viggo-pod/spec2agent`，版本 0.1.0，[MIT 许可](../THIRD_PARTY_LICENSES/spec2agent-MIT.txt)。压缩包的 SHA-256 为 `a32c0f3326344a0aa2c85e7e532dc5abd7b0985cf0b4505649e74f493e41d0fd`。包内无可核验的 Git 提交，无法据此确定组织仓库的最新版本。

## 本机快速联调

使用 Node.js 24、Python 3.11+ 和 Linux。按[回归说明](../scripts/e2e/README.md)安装依赖并完成构建。当前云环境可在仓库根目录执行以下命令。示例使用新的私有工作目录，复制上游随附的支付样例。

```bash
source /workspace/spec2agent-env.sh
export WORK="$(mktemp -d)"
cp "$SPEC2AGENT_HOME"/website/fixtures/{payments-openapi.yaml,payments.ts} "$WORK/"
(
  cd "$WORK" || exit 1
  for domain in api design; do
    node "$SPEC2AGENT_HOME/bin/spec2agent" ingest --workdir "$WORK" \
      --source payments-openapi.yaml --domain "$domain" --db knowledge.sqlite \
      --embedding-engine noop --json || exit 1
  done
)
echo "$WORK/bridge.sock"
python3 scripts/spec2agent_bridge.py --cli "$SPEC2AGENT_HOME/bin/spec2agent" \
  --workdir "$WORK" --socket "$WORK/bridge.sock" --input payments-openapi.yaml \
  --entry payments.ts --domains api,design
```

在第二个终端加载开发环境，将上面输出的绝对路径作为 `EVOSIM_SPEC2AGENT_SOCKET`，再启动 `evosim-rust/target/debug/evosim-server`。按[工作台说明](../packages/web/README.md)启动 Web。按 Ctrl+K 打开「演化」，检索 `refund`。点「关联图谱」按正文匹配可见节点，侧栏「下一跳」沿关系扩展。样例图未必与支付文档有关联。

## 适配范围

- [本地适配器](../scripts/spec2agent_bridge.py) 调用 `kb query`，按域检索同一 SQLite 库的 api、design 或 intel 分区。也可在入库时分别指定 api.sqlite 和 design.sqlite，启动适配器时加 `--split-db`，按域读取独立数据库。每域最多四条，按名次交错合并。核对引用表与 chunkId，回传 `域:来源#引用`。可选 `--embedding-url http://127.0.0.1:端口/v1 --embedding 模型名`，仅支持回环地址。实测用本地 HTTP 429 响应触发上游 BM25 降级，未向收费服务请求。
- parse、read-code、preview、package 调对应 CLI。gen-eval --with-mock 映射为 `gen-eval --target mock`，export-rag 输出 JSONL。export-project 由适配器组合 package 资产和规范文件打 ZIP，不包含完整业务源码或数据库。
- 导出接口资产需另传 `--container` 指定已有 Docker 容器。适配器检查容器运行状态，解析指定 OpenAPI 文件，在 `out/interfaces/` 写入 sdk、openapi.json、SKILL.md、mcp-server.json。SDK 由 openapi-typescript-codegen 生成。运行状态不能证明业务接口与规范一致。
- 每个受信项目使用独立私有目录、专属套接字及一个适配器进程。独占 out 目录锁，串行处理请求。不要在不受信任的工作目录中运行或向公网开放。尚未加入多用户鉴权、跨主机调度、部署和签名下载。

## 配置和信任边界

在 Unix 上启动 evosim-server 时，将 `EVOSIM_SPEC2AGENT_SOCKET` 设为受信任适配器的绝对套接字路径。[EvoSim 客户端](../evosim-rust/evosim-server/src/spec2agent.rs) 通过套接字访问固定项目。访问限制依赖本机目录权限。仅用于单用户本地开发，服务监听回环地址。客户端不传套接字路径、容器名或密钥。未配置时其他功能仍可启动，需要连接适配器的调用返回 HTTP 503。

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
