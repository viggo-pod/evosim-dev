# Wave 端到端回归

按 [Wave 清单](../../TODO.md)选取任务，在 [waves.py](waves.py) 或 [Web 浏览器用例](../../packages/web/e2e/workbench.spec.ts)中先写能复现目标行为的脚本，记录期望与失败，再修改实现并复跑。新增外部集成场景也遵循这一顺序。按[验收矩阵](../../docs/checklists/workbench-grok-review.md)核对整条场景后再勾选门禁。

## 运行

云端已经构建上传包，以下命令按顺序运行。主套件构建服务、evosim-agent 与 Web，随后实机套件复用这些产物。

```bash
source /workspace/spec2agent-env.sh
bash scripts/e2e/run.sh
python3 -B scripts/e2e/spec2agent_live.py
```

新环境需要 Linux、Rust 1.95、CMake、protoc、Git、Node.js 24、Python 3.11+。在仓库根目录使用虚拟环境安装依赖。可通过 CHROMIUM_PATH 指定系统 Chromium。Docker 用例需要运行中的 Docker 与 busybox:1.37.0 镜像。

```bash
npm ci
npm ci --prefix packages/web
python3 -m pip install playwright pytest jsonschema
python3 -m playwright install chromium
bash scripts/e2e/run.sh
# 单独解压上传包，将 SPEC2AGENT_HOME 指向含 bin/spec2agent 的绝对目录
(cd "$SPEC2AGENT_HOME" && npm ci --ignore-scripts && node_modules/.bin/tsc -p tsconfig.json)
python3 -B scripts/e2e/spec2agent_live.py
```

已有最新构建时，可单独运行 `python3 scripts/e2e/waves.py Waves.test_tc04_disk` 或 `python3 scripts/e2e/spec2agent_live.py test_tc09_quota_browser`。

## 验证范围

- [常规套件](waves.py) 包含 32 个分项，覆盖清单中 23 个编号。用临时目录、真实 Git worktree、Rust HTTP、SQLite、Chromium 测试本地行为。外部协议异常与排队使用 Unix Socket 替身。模型接口使用本地 HTTP 响应样例，不衡量模型质量。
- [真实 CLI 套件](spec2agent_live.py) 有六项，经过独立构建的上游程序，覆盖同库分域和独立双库检索、关联图谱与逐跳高亮、引用校验、额度降级、任务、生成契约测试和容器接口资产。嵌入端点在本地模拟 429，Docker 容器仅提供样例规范。详见[接入说明](../../docs/spec2agent.md)。
- CI 执行常规套件。依赖上传包的 CLI 套件单独运行。清单中的完整交付条件见[实测矩阵](../../docs/checklists/workbench-grok-review.md)。
