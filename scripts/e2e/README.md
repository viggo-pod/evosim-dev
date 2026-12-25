# Wave 端到端回归

按 [Wave 清单](../../TODO.md)选取任务，在 [waves.py](waves.py) 或 [Web 浏览器用例](../../packages/web/e2e/workbench.spec.ts)中先写能复现目标行为的脚本，记录期望与失败，再修改实现并复跑。新增外部集成场景也遵循这一顺序。按[验收矩阵](../../docs/checklists/workbench-grok-review.md)核对整条场景后再勾选门禁。

## 运行

在 Linux 仓库根目录使用项目 Rust 工具链、Node.js、npm、Python 3、Python Playwright 与 Chromium。当前云端已安装依赖。

```bash
source /workspace/evosim-dev.sh
CHROMIUM_PATH=/usr/bin/chromium bash scripts/e2e/run.sh
```

其他环境先安装 Web 锁定依赖和浏览器。使用 Playwright 管理的 Chromium 时可省略 CHROMIUM_PATH。

```bash
npm ci --prefix packages/web
python3 -m pip install playwright
python3 -m playwright install chromium
bash scripts/e2e/run.sh
```

入口构建调试版 evosim-server 和 Web 生产包。已有最新构建时可直接运行 Python，或按 unittest 方法名筛选场景。

```bash
CHROMIUM_PATH=/usr/bin/chromium python3 scripts/e2e/waves.py Waves.test_tc09_contract Waves.test_tc14_queue Waves.test_tc15_interfaces
```

## 验证范围

- 24 个分项场景对应清单中的 23 个编号。多数经 HTTP 调用 Rust，TC-22 与 TC-27 启动 Vite 和 Chromium。TC-09 分别覆盖离线与适配器响应。
- 每项使用回环端口和临时目录。测试覆盖服务重启、SQLite 会话与工作流恢复。测试进程设置 EVOSIM_SESSION_DB 和 EVOSIM_LOCAL_WORKFLOWS=1，仅执行本地工作流状态操作。
- 测试移除继承的 EVOSIM_SPEC2AGENT_SOCKET，按需创建 [Unix Socket 测试替身](../../docs/spec2agent.md)。不会连接真实上游、启动 Docker 项目或调用付费模型。真实环境门禁保持未勾选。
