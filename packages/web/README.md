# EvoSim 浏览器工作台

工作台默认加载订单履约示例。入口为 `src/main.tsx`，`@/` 指向 `src/`。推荐 Node.js 24。以下命令在仓库根目录执行。

## 启动

```sh
npm ci --prefix packages/web
npm run dev --prefix packages/web
```

打开 Vite 输出的本机地址。没有数据库服务时，标签仅在当前浏览器会话中恢复。独立窗口不写入主窗口的服务器会话。

如需重启后恢复主窗口标签，先在另一个终端启动服务。首次运行需要 Rust 1.95、CMake 和 protoc，数据库的父目录必须已存在。

```sh
mkdir -p "${HOME}/.local/share/evosim"
EVOSIM_SESSION_DB="${HOME}/.local/share/evosim/session.sqlite" \
  cargo run --locked --manifest-path evosim-rust/Cargo.toml -p evosim-server
```

云端主目录只读时，可将路径换为工作区内的专用数据库路径，例如 `/workspace/.evodev/session.sqlite`。请勿指向其他应用的数据库。服务会创建表并在旁边创建 LanceDB 目录。

开发服务器将 `/db/session`、`/db/session/load` 和 [spec2agent 的三个 HTTP 入口](../../docs/spec2agent.md)转发至 `127.0.0.1:7331`。可用 `EVOSIM_DEV_PORT` 指定后端端口。同一服务实例共享主会话，仅适用于本地单用户开发。静态部署需自行配置同源代理。示例图、推演结果与外部服务凭据不通过这两个接口持久化。

## 验证

```sh
npm run typecheck --prefix packages/web
npm test --prefix packages/web
npm run build --prefix packages/web
CHROMIUM_PATH=/usr/bin/chromium npm run e2e --prefix packages/web
```

浏览器测试会构建生产包，并在 5181 端口单独启动预览。若已安装 Playwright 自带 Chromium，可省略 `CHROMIUM_PATH`。测试使用模拟会话响应，覆盖布局、命令、标签拆分和并发恢复。实际数据库读写需另行联调。

## 本地项目与导出

在启动 Rust 服务前设置以下变量。项目目录下只读取 gdd 和 implementation 直属的普通 Markdown 文件。索引使用项目外专属的私有目录，权限 0700，勿与其他项目共用。

```bash
export EVOSIM_PROJECT_ROOT=/绝对路径/项目
export EVOSIM_PROJECT_INDEX="$(mktemp -d)"
evosim-rust/target/debug/evosim-server
```

如需复用文件身份，重启时指定同一索引目录。服务每 500 毫秒扫描文件元数据，写入 node-index.json、edges.json、node-contents。支持相对 Markdown 链接。单文件上限 1 MiB，最多 5000 个文件、32 MiB 和 20000 条边。选择「加载项目」刷新并替换当前视图。先导出需保留的画布。侧栏使用浏览器内的图数据，独立的 POST /project/search 支持正文检索和以问号结尾的本地向量查询。

小图通过 ReactFlow 展示，1000 个节点起使用 Cytoscape。自由布局支持拖动。文本节点的 JSON Canvas 支持导入和导出，暂不支持导入文件和分组节点。另可导出 HTML、SVG、PNG、PDF 和 XMind。导出仅面向当前可见对象。实际操作见[端到端脚本](../../scripts/e2e/waves.py)。

## 工作流与评审

同时设置 EVOSIM_SESSION_DB 与 EVOSIM_LOCAL_WORKFLOWS=1 后启动服务，通过 Rust HTTP 端口直接调用。下面的启动请求执行检索后暂停，恢复请求执行依赖步骤。对同一工作流编号提交不一致计划返回 409。

```bash
curl -fsS http://127.0.0.1:7331/workflow/demo/start -H 'Content-Type: application/json' \\
  -d '{"steps":[{"id":"库存","kind":"retrieve"},{"id":"确认","kind":"condition","needs":["库存"]}],"docs":[{"id":"source1","text":"库存预占"}],"pauseAfter":"库存"}'
curl -fsS http://127.0.0.1:7331/workflow/demo/resume -H 'Content-Type: application/json' -d '{}'
```

使用本机 Ollama 时配置 EVOSIM_OLLAMA_PORT 和 EVOSIM_OLLAMA_MODEL，并在 POST /judge/evaluate 或 /impact 请求中指定 `"backend":"ollama"`。模型只解释影响结果，评分需返回有引用的概率分布。未配置模型时显式请求模型会返回 503。可参考[协议测试](../../scripts/e2e/waves.py)中的 test_tc24_loopback。

## 本机协作

在受信任的 Git 仓库运行 `evosim-agent <代理名> <相对子树> <受信命令> [参数...]`。工具在 Git 公共目录内的 evosim/worktrees 下创建独立的 detached worktree，以首次启动时的 HEAD 为基线并保留之后的编辑。父子路径互斥，同级路径可并行。非空 merge-queue.json 阻止执行。锁只约束使用该工具的协作者，命令仍拥有当前账户的系统权限。

### 本地多 CLI 路由

用 `cargo build --locked --manifest-path evosim-rust/Cargo.toml -p evosim-fs-guard` 构建 evosim-agent。直接传命令时只执行一次。需重试时显式传入受信的本机 JSON 配置。以下示例只读取 Git 工作树，不调用模型。

```json
{
  "timeoutMs": 30000,
  "models": {"main": "main-model", "planner": "plan-model", "fast": "fast-model"},
  "profiles": [
    {"name": "inspect", "tags": ["review"], "argv": ["git", "diff", "--stat"]},
    {"name": "summary", "tags": ["plan"], "argv": ["git", "status", "--short"]}
  ],
  "fallback": "summary"
}
```

```bash
evosim-rust/target/debug/evosim-agent alice src --route /绝对路径/routes.json review main --
evosim-rust/target/debug/evosim-agent bob docs --route /绝对路径/routes.json review fast --cli summary --
```

按配置顺序推荐首个场景标签匹配的命令。`--cli` 可选用其他已注册命令。程序按参数数组启动，`--` 后的参数原样追加，单独的 `{model}` 参数替换为所选模型名。命令可读取 EVOSIM_SUBTREE、EVOSIM_SCENE、EVOSIM_MODEL、EVOSIM_MODE 和 EVOSIM_ATTEMPT。模型名仅用于传参，须自行安装对应命令并配置模型。

首次调用失败或超时后最多重试两次，随后执行一次 fallback，退出码反映最终命令结果。Unix 超时会终止同组进程。重试复用同一工作树，不撤销失败命令的副作用。仅为可安全重试的命令启用该模式。不要直接执行来自项目或外部的未审查配置。

每次执行前后检查工作树中受 Git 跟踪的未提交变更与未忽略的新文件。不同代理改动同一路径时保留各自版本，将路径和代理名写到主工作区 merge-queue.json，每行一条 JSON，返回失败。人工核对差异并处理工作树后再清空队列。该检测不覆盖已提交的修改、忽略文件或独立脱离进程组的后台任务。
