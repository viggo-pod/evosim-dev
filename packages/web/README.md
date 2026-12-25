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
