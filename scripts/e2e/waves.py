"""使用真实 Rust、SQLite 与 Web，默认只在 Unix 套接字边界替换外部进程。"""
import concurrent.futures
import contextlib
import json
import os
from pathlib import Path
import socket
import socketserver
import subprocess
import tempfile
import threading
import time
import unittest
import urllib.error
import urllib.request

ROOT = Path(__file__).resolve().parents[2]
WEB = ROOT / "packages/web"
SERVER = ROOT / "evosim-rust/target/debug/evosim-server"
COMMANDS = ["parse", "read-code", "preview", "gen-eval --with-mock", "export-rag", "package", "export-project"]


def port():
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


@contextlib.contextmanager
def service(command, url, cwd=ROOT, **settings):
    env = os.environ.copy()
    for key in ("EVOSIM_SESSION_DB", "EVOSIM_SPEC2AGENT_SOCKET", "EVOSIM_PROJECT_ROOT", "EVOSIM_PROJECT_INDEX", "EVOSIM_OLLAMA_PORT","EVOSIM_OLLAMA_MODEL"):
        env.pop(key, None)
    with subprocess.Popen(command, cwd=cwd, env={**env, **settings}) as proc:
        try:
            for _ in range(200):
                if proc.poll() is not None:
                    raise RuntimeError(f"启动失败 {command[0]}")
                try:
                    with urllib.request.urlopen(url, timeout=1) as response:
                        if response.status == 200:
                            break
                except OSError:
                    time.sleep(0.05)
            else:
                raise TimeoutError(url)
            yield
        finally:
            proc.terminate()
            try:
                proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                proc.kill()


class Adapter(socketserver.ThreadingUnixStreamServer):
    daemon_threads = True

    def __init__(self, path):
        self.calls = []
        self.running = True
        self.endpoints = 2
        self.failures = 0
        self.active = self.peak = 0
        self.lock = threading.Lock()
        super().__init__(str(path), Handler)


class Handler(socketserver.StreamRequestHandler):
    def handle(self):
        request = json.loads(self.rfile.readline(65536))
        s = self.server
        with s.lock:
            s.calls.append(request)
            s.active += 1
            s.peak = max(s.peak, s.active)
        try:
            if request["op"] == "query":
                q = request["query"]
                if q == "坏帧":
                    self.wfile.write(b"hello\n")
                    return
                if q == "过大":
                    self.wfile.write(b"x" * 70000 + b"\n")
                    return
                if q == "服务故障":
                    self.wfile.write(b'{"ok":false,"error":"private-detail"}\n')
                    return
                result = {"ok": True, "mode": "embed" if q == "向量" else "bm25", "hits": [
                    {"text": "zz_unmapped_143" if q == "孤立结果" else "预占数量以账本为准", "citations": [] if q == "缺引用" else ["kb:inventory#12", "kb:ledger#4"]}
                ]}
            elif request["op"] == "inspect":
                result = {"ok": True, "kind": "software", "running": s.running, "endpoints": s.endpoints}
            elif request["op"] == "export":
                failed = request["format"] == "openapi" and s.failures > 0
                if failed:
                    s.failures -= 1
                result = {"ok": not failed, "format": request["format"]}
            else:
                time.sleep(0.04)
                result = {"ok": request["command"] != "package"}
        finally:
            with s.lock:
                s.active -= 1
        self.wfile.write(json.dumps(result).encode() + b"\n")


class Waves(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.db = Path(temp.name) / "tabs.sqlite"
        self.path = Path(temp.name) / "fixture.sock"
        self.port = port()
        self.api = f"http://127.0.0.1:{self.port}"

    def start(self, path=None):
        options = {"EVOSIM_SESSION_DB": str(self.db)}
        if hasattr(self,"backend"):
            options.update(EVOSIM_OLLAMA_PORT=str(self.backend), EVOSIM_OLLAMA_MODEL="fixture")
        if hasattr(self, "root"):
            options.update(EVOSIM_PROJECT_ROOT=str(self.root), EVOSIM_PROJECT_INDEX=str(self.index))
        if path:
            options["EVOSIM_SPEC2AGENT_SOCKET"] = str(path)
        options["EVOSIM_LOCAL_WORKFLOWS"] = "1"
        return service([SERVER, f"127.0.0.1:{self.port}"], self.api + "/health", **options)

    def fixture(self):
        adapter = Adapter(self.path)
        threading.Thread(target=adapter.serve_forever, daemon=True).start()
        self.addCleanup(adapter.server_close)
        self.addCleanup(adapter.shutdown)
        return adapter

    def post(self, route, **data):
        req = urllib.request.Request(self.api + route, data=json.dumps(data).encode(),
                                     headers={"Content-Type": "application/json"})
        try:
            response = urllib.request.urlopen(req, timeout=15)
        except urllib.error.HTTPError as error:
            response = error
        with response:
            return response.status, json.load(response)

    def project(self, count):
        root = self.db.parent / "demo"
        for area in ("gdd", "implementation"):
            (root / area).mkdir(parents=True)
        (root / "gdd/a.md").write_text("# 战斗系统\n[设计](../implementation/b.md)")
        (root / "implementation/b.md").write_text("# 结算\n余额冻结")
        for i in range(count - 2):
            (root / f"gdd/m{i}.md").write_text(f"# 文档 {i}")
        self.root = root
        self.index = self.db.parent / "index"
        return root

    def test_tc04_disk(self):
        root = self.project(500)
        (root / "gdd/private.md").symlink_to(self.db.parent / "outside")
        (self.db.parent / "outside").write_text("不应收录")
        (root / "gdd/AGENTS.md").write_text("不应收录")
        start = time.monotonic()
        with self.start():
            graph = self.post("/project/graph")[1]
            self.assertEqual(len(graph["nodes"]), 500)
            self.assertLess(time.monotonic() - start, 30)
            self.assertEqual(len(graph["edges"]), 1)
            for name in ["node-index.json", "edges.json"]:
                self.assertEqual(json.loads((self.index / name).read_text()), graph["edges" if name.startswith("edges") else "nodes"])
            node = next(n for n in graph["nodes"] if n["title"] == "结算")
            key = node["id"]
            self.assertIn("余额冻结", (self.index / "node-contents" / (key+".json")).read_text())
            for hit in [False, True]:
                self.assertEqual(self.post("/project/search", text="结算？")[1]["cacheHit"], hit)
            def wait_for(text, total):
                for _ in range(80):
                    data = self.post("/project/search", text=text)[1]
                    if data["total"] == total:
                        return data
                    time.sleep(.1)
                self.fail((text, data))
            file = root / "implementation/b.md"
            file.write_text("# 结算\n库存校验")
            changed = wait_for("库存校验", 1)
            self.assertEqual(changed["hits"][0]["id"], key)
            self.assertEqual(changed["changed"], 1)
            self.assertEqual(wait_for("余额冻结", 0)["total"], 0)
            moved = root / "gdd/new.md"
            file.rename(moved)
            for _ in range(80):
                updated = self.post("/project/graph")[1]
                if not updated["edges"]:
                    break
                time.sleep(.1)
            self.assertFalse(updated["edges"])
            self.assertEqual(next(n["id"] for n in updated["nodes"] if n["path"] == "gdd/new.md"), key)
        with self.start():
            self.assertEqual(wait_for("库存校验", 1)["hits"][0]["id"], key)
            moved.unlink()
            wait_for("库存校验", 0)
            self.assertFalse((self.index / "node-contents" / (key+".json")).exists())

    def test_tc03_project_latency(self):
        self.project(100)
        with self.start():
            times = []
            for _ in range(31):
                before = time.perf_counter()
                data = self.post("/project/search", text="战头系统 type:Module tag:gdd status:done")[1]
                times.append((time.perf_counter()-before)*1000)
                self.assertEqual(data["total"], 1)
            p95 = sorted(times[1:])[28]
            print(f"100 节点本机 HTTP p95 {p95:.2f} ms")
            self.assertLess(p95, 10)

    def test_tc10_import(self):
        from playwright.sync_api import sync_playwright, expect
        root = self.project(2)
        ui = port()
        url = f"http://127.0.0.1:{ui}/"
        with self.start(), service(["node_modules/.bin/vite", "preview", "--port", str(ui), "--host", "127.0.0.1",
                      "--strictPort", "--bypass-lock"], url, WEB, EVOSIM_DEV_PORT=str(self.port)), sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"))
            page = browser.new_page(viewport={"width":1440,"height":960})
            page.route("https://fonts.googleapis.com/**", lambda route: route.abort())
            page.set_default_timeout(5000)
            page.goto(url)
            page.get_by_role("button", name="关于").click()
            expect(page.get_by_role("link", name="获取源码")).to_have_attribute("href", "https://github.com/viggo-pod/evosim-dev/tree/codex/wave-spec2agent-e2e")
            page.get_by_role("button", name="关于").click()
            load = page.get_by_role("button", name="加载项目")
            load.click()
            nodes = page.locator(".react-flow__node")
            expect(nodes).to_have_count(2)
            expect(page.locator(".react-flow__edge")).to_have_count(1)
            layout = page.get_by_role("combobox")
            expect(layout).to_have_value("mindmap")
            values = layout.locator("option").evaluate_all("items => items.map(i => i.value)")
            self.assertEqual(len(values), 15)
            for value in values:
                layout.select_option(value)
                expect(nodes).to_have_count(2)
                expect(page.locator(".react-flow__node.draggable")).to_have_count(2 if value == "free" else 0)
            page.locator("aside input").first.fill("战头系统 type:Module tag:gdd status:done")
            page.locator("aside").first.get_by_text("战斗系统", exact=True).click()
            expect(page.locator(".react-flow__node.selected")).to_contain_text("战斗系统")
            layout.select_option("free")
            selected = page.locator(".react-flow__node.selected")
            # 等待居中动画结束，拖动后应保留新位置，取消重新加载也不能丢失。
            page.wait_for_timeout(400)
            before = selected.bounding_box()
            x, y = before["x"] + before["width"] / 2, before["y"] + before["height"] / 2
            page.mouse.move(x, y)
            page.mouse.down()
            page.mouse.move(x + 45, y + 15, steps=10)
            page.mouse.up()
            page.wait_for_timeout(200)
            self.assertGreater(selected.bounding_box()["x"], before["x"] + 20)
            prompts = []
            def cancel(dialog):
                prompts.append(dialog.message)
                dialog.dismiss()
            page.once("dialog", cancel)
            with page.expect_event("dialog"):
                load.click()
            self.assertTrue(prompts)
            self.assertGreater(selected.bounding_box()["x"], before["x"] + 20)
            for i in range(999):
                (root / f"gdd/ext{i}.md").write_text(f"# 扩展 {i}")
            for _ in range(80):
                if len(self.post("/project/graph")[1]["nodes"]) == 1001:
                    break
                time.sleep(.1)
            page.once("dialog", lambda dialog: dialog.accept())
            load.click()
            expect(layout).to_have_value("catalog")
            expect(page.locator('[data-graph-engine="cytoscape"] canvas').first).to_be_visible()
            browser.close()

    def test_tc02_weight_order(self):
        edges = [{"from":a,"to":b,"weight":n} for a,b,n in
                 [("a","b",1),("a","c",1),("c","b",50),("b","d",1)]]
        with self.start():
            first = self.post("/impact", origin="a", edges=edges)[1]
            second = self.post("/impact", origin="a", edges=edges[::-1])[1]
            self.assertEqual(first, second)
            self.assertEqual(first["hits"][-1], {"id":"d","score":52})
            self.assertEqual(self.post("/impact",origin="",edges=[])[0],400)
            self.assertEqual(self.post("/impact",origin="x",edges=[{}])[0],400)

    def test_tc24_loopback(self):
        from http.server import BaseHTTPRequestHandler, HTTPServer
        answers=[]
        class Backend(BaseHTTPRequestHandler):
            def do_POST(self):
                body=json.loads(self.rfile.read(int(self.headers["Content-Length"])))
                if self.path!="/api/generate" or body["model"]!="fixture" or body["stream"]:
                    self.send_error(400)
                    return
                self.send_response(200)
                self.end_headers()
                self.wfile.write(json.dumps({"response":json.dumps(answers.pop(0))}).encode())
        subjects=[dict(id="A",title="支付"),dict(id="B",title="退款")]
        with self.start():
            self.assertEqual(self.post("/judge/evaluate",backend="ollama",subjects=subjects)[0],503)
        server=HTTPServer(("127.0.0.1",0),Backend)
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        threading.Thread(target=server.serve_forever,daemon=True).start()
        self.backend=server.server_port
        with self.start():
            def judge(**overrides):
                answers.append(dict(probabilities={"A":0.2,"B":0.8},evidence_refs=["object:B"],note="可追溯") | overrides)
                return self.post("/judge/evaluate",backend="ollama",subjects=subjects)
            result=judge()[1]
            self.assertEqual(result["winner"],"B")
            self.assertEqual(result["ranking"],["B","A"])
            self.assertEqual(result["evidence_refs"],["object:B"])
            self.assertEqual(judge(probabilities={"A":0.6,"B":0.7})[0],502)
            self.assertEqual(judge(evidence_refs=["object:unknown"])[0],502)
            self.assertEqual(judge(evidence_refs=[])[0],502)
            answers.append(dict(note="下游依赖", evidence_refs=["object:b"]))
            result=self.post("/impact",origin="a",edges=[dict(**{"from":"a"},to="b",weight=7)],backend="ollama")[1]
            self.assertEqual(result["hits"],[dict(id="b",score=7)])
            self.assertEqual(result["note"],"下游依赖")
            self.assertEqual(answers,[])

    def test_tc02_impact(self):
        with self.start():
            edges = [{"from": "a", "to": "b", "weight": 2}, {"from": "b", "to": "c", "weight": 3}]
            result = self.post("/impact", origin="a", edges=edges)[1]
            self.assertEqual([(item["id"], item["weight"]) for item in result["beats"]], [("b", 2), ("c", 5)])
            self.assertTrue(self.post("/impact", origin="z", edges=edges)[1]["empty"])

    def test_tc03_combined_search(self):
        with self.start():
            base = dict(title="战斗系统", type="System", tags=["核心"], status="draft")
            docs = [dict(base, id="match"), dict(base, id="wrong", status="done")]
            hits = self.post("/search", text="战头系统 type:System tag:核心 status:draft", docs=docs)[1]["hits"]
            self.assertEqual([hit["id"] for hit in hits], ["match"])

    def test_tc04_incremental(self):
        with self.start():
            path = "gdd/order.md"
            snap = [{"path": path, "fingerprint": 7}]
            result = self.post("/search/sync", before=[], after=snap, files={path: "库存预占"})[1]
            self.assertEqual(result["mode"], "incremental")
            docs = result["docs"]
            self.assertEqual(self.post("/search", docs=docs, text="库存")[1]["total"], 1)
            deleted = self.post("/search/sync", before=snap, after=[], docs=docs)[1]
            self.assertEqual(deleted["docs"], [])
            original = dict(id="pay", path="pay.md", title="结算", type="System", tags=["核心"], status="draft")
            change = dict(id="pay", path="pay.md", title="结算", text="库存预占")
            changed = self.post("/search/file-change", docs=[original], change=change)[1]["docs"]
            self.assertEqual(self.post("/search", docs=changed, text="库存 type:System tag:核心")[1]["total"], 1)

    def test_tc05_execute(self):
        plan = dict(steps=[dict(id="确认", kind="condition", needs=["库存"]),
                           dict(id="库存", kind="retrieve")],
                    docs=[dict(id="source1", text="库存预占")])
        with self.start():
            self.assertEqual(self.post("/workflow/demo/start", **plan, pauseAfter="不存在")[0], 400)
            status, result = self.post("/workflow/demo/start", **plan, pauseAfter="库存")
            self.assertEqual(status, 200)
            self.assertEqual(result["status"], "paused")
            self.assertEqual(result["steps"][0]["detail"], "source1")
            self.assertEqual(len(result["steps"]), 1)
            self.assertEqual(self.post("/workflow/demo/start", steps=plan["steps"], docs=[])[0], 409)
        with self.start():
            def resume(_):
                return self.post("/workflow/demo/resume")[1]
            with concurrent.futures.ThreadPoolExecutor(2) as pool:
                replies = list(pool.map(resume, range(2)))
            self.assertEqual(sorted(r["ran"] for r in replies), [[], ["确认"]])
            self.assertTrue(all(r["status"] == "done" for r in replies))
            self.assertEqual(replies[0]["steps"][1]["detail"], "库存")
            self.assertEqual(self.post("/workflow/demo/start", **plan)[1]["ran"], [])
            self.assertEqual(self.post("/workflow/missing/resume")[0], 404)
            bad = [dict(id="c", kind="code"), dict(id="after", kind="retrieve", needs=["c"])]
            failed = self.post("/workflow/unsafe/start", steps=bad)[1]
            self.assertFalse(failed["ok"])
            self.assertEqual(failed["ran"], ["c"])
            self.assertEqual(self.post("/workflow/unsafe/resume")[1]["ran"], [])
            self.assertEqual(self.post("/workflow/demo/run", **plan)[1]["steps"], replies[0]["steps"])
            evidence = self.post("/reasoning/run", question="库存", domain="订单",
                                 sources=[dict(text="库存预占", citation="source1", domain="订单")])[1]
            self.assertEqual(evidence["conclusions"][0]["citation"], "source1")

    def test_tc06_routing(self):
        repo = self.db.parent / "repo"
        repo.mkdir()
        subprocess.run(["git", "init", "-q"], cwd=repo, check=True)
        subprocess.run(["git", "-c", "user.name=Test", "-c", "user.email=a@example.invalid",
                        "commit", "-qm", "base", "--allow-empty"], cwd=repo, check=True)
        log = self.db.parent / "attempts"
        config = self.db.parent / "routes.json"
        runner = self.db.parent / "record.py"
        runner.write_text("""import os, sys, time, subprocess
from pathlib import Path
mode, logfile, model, extra = sys.argv[1:]
attempt = os.environ["EVOSIM_ATTEMPT"]
with open(logfile, "a") as out:
    print(mode, os.environ["EVOSIM_MODE"], attempt, model, extra, file=out)
if mode == "slow":
    subprocess.Popen([sys.executable, "-c", "import time; time.sleep(1.2); open('escaped','w').close()"])
    time.sleep(20)
if mode == "stop": Path("merge-queue.json").write_text("pending")
sys.exit(0 if mode == "ok" or (mode == "recover" and attempt == "3") else 8)
""")
        def profile(name, tag):
            return {"name": name, "tags": [tag], "argv": ["python3", str(runner), name, str(log), "{model}"]}
        settings = dict(timeoutMs=3000, fallback="ok", models=dict(main="M", planner="P", fast="F"),
                        profiles=[profile("fail", "code"), profile("recover", "plan"),
                                  profile("ok", "review"), profile("slow", "review"), profile("stop", "code")])
        def run(scene, tier, *extra):
            config.write_text(json.dumps(settings))
            log.write_text("")
            cmd = [SERVER.with_name("evosim-agent"), "pair", "src", "--route",
                   config, scene, tier, *extra, "--", "$literal"]
            r = subprocess.run(cmd, cwd=repo, capture_output=True, text=True, timeout=10)
            return r, log.read_text().splitlines()
        r, lines = run("code", "main")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn("降级", r.stderr)
        self.assertEqual(lines, [f"fail multi {i} M $literal" for i in [1, 2, 3]] + ["ok single 1 M $literal"])
        r, lines = run("code", "planner", "--cli", "recover")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(lines, [f"recover multi {i} P $literal" for i in [1, 2, 3]])
        r, lines = run("code", "fast", "--cli", "ok")
        self.assertEqual(lines, ["ok multi 1 F $literal"])
        r, lines = run("plan", "fast", "--cli", "unknown")
        self.assertNotEqual(r.returncode, 0)
        self.assertFalse(lines)
        settings["fallback"] = "fail"
        r, lines = run("code", "fast")
        self.assertNotEqual(r.returncode, 0)
        self.assertEqual(lines[-1], "fail single 1 F $literal")
        # 两个不同可执行文件。Git 失败两次重试后交给 Node，末尾参数按字面量传递。
        settings["profiles"].extend([
            {"name": "git", "tags": ["inspect"], "argv": ["git", "show", "--quiet"]},
            {"name": "node", "tags": [], "argv": ["node", "-e", "console.log(process.env.EVOSIM_MODE, process.argv[1])"]},
        ])
        settings["fallback"] = "node"
        r, lines = run("inspect", "main")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(r.stdout.strip(), "single $literal")
        self.assertEqual(r.stderr.count("次失败"), 3)
        settings.update(timeoutMs=500, fallback="ok")
        r, lines = run("review", "fast", "--cli", "slow")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(len(lines), 4)
        self.assertIn("超时", r.stderr)
        time.sleep(1.3)
        self.assertFalse((repo / ".git/evosim/worktrees/pair/escaped").exists())
        r, lines = run("code", "fast", "--cli", "stop")
        self.assertNotEqual(r.returncode, 0)
        self.assertEqual(lines, ["stop multi 1 F $literal"])

    def test_tc06_overlap(self):
        repo = self.db.parent / "repo"
        repo.mkdir()
        subprocess.run(["git", "init", "-q"], cwd=repo, check=True)
        subprocess.run(["git", "-c", "user.name=Test", "-c", "user.email=a@example.invalid",
                        "commit", "-qm", "base", "--allow-empty"], cwd=repo, check=True)
        def cmd(agent):
            return [SERVER.with_name("evosim-agent"), agent, agent, "python3", "-c",
                    f"from pathlib import Path; Path('公共文件').write_text('{agent}')"]
        subprocess.run(cmd("one"), cwd=repo, check=True)
        result = subprocess.run(cmd("two"), cwd=repo, capture_output=True)
        self.assertNotEqual(result.returncode, 0)
        record = json.loads((repo / "merge-queue.json").read_text())
        self.assertEqual(record["path"], "公共文件")
        self.assertEqual(set(record["agents"]), {"one", "two"})
        self.assertFalse((repo / "公共文件").exists())
        for agent in ("one", "two"):
            self.assertEqual((repo / f".git/evosim/worktrees/{agent}/公共文件").read_text(), agent)
        self.assertNotEqual(subprocess.run(cmd("third"), cwd=repo, capture_output=True).returncode, 0)

    def test_tc06_git(self):
        repo = self.db.parent / "repo"
        repo.mkdir()
        def git(*args):
            subprocess.run(["git", *args], cwd=repo, check=True, capture_output=True)
        git("init")
        (repo / "src").mkdir()
        (repo / "src/file").write_text("original")
        git("add", "src/file")
        git("-c", "user.name=Fixture", "-c", "user.email=test@example.invalid", "commit", "-m", "base")
        exe = SERVER.with_name("evosim-agent")
        def run(agent, path, code):
            return [exe, agent, path, "python3", "-c", code]
        with subprocess.Popen(run("alpha", "src", 'from pathlib import Path; Path("src/file").write_text("alpha"); print("ready",flush=True); input()'),
                              cwd=repo, stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True) as first:
            self.assertEqual(first.stdout.readline().strip(), "ready")
            for path in ["src/file", "../src", ".git", "src"]:
                self.assertNotEqual(subprocess.run(run("beta", path, "pass"), cwd=repo, capture_output=True).returncode, 0)
            subprocess.run(run("beta", "docs", 'from pathlib import Path; assert Path("src/file").read_text()=="original"'), cwd=repo, check=True)
            first.communicate("\n", timeout=10)
        self.assertEqual((repo / "src/file").read_text(), "original")
        subprocess.run(run("alpha", "src", 'from pathlib import Path; assert Path("src/file").read_text()=="alpha"'), cwd=repo, check=True)
        (repo / "merge-queue.json").write_text('{"path":"src/file"}')
        self.assertNotEqual(subprocess.run(run("alpha","src","pass"),cwd=repo, capture_output=True).returncode, 0)

    def test_tc05_workflow(self):
        args = {"key": "order", "digest": "v1", "steps": [{"id": "b", "needs": ["a"]}, {"id": "a"}]}
        with self.start():
            self.assertEqual(self.post("/db/run", **args)[1]["order"], ["a", "b"])
            self.assertTrue(self.post("/db/run", **args)[1]["reused"])
            self.assertEqual(self.post("/db/run/interrupt", key="order", after="a")[0], 200)
        with self.start():
            self.assertEqual(self.post("/db/run/resume", key="order")[1]["ran"], ["b"])
            self.assertEqual(self.post("/db/run/resume", key="order")[1]["ran"], [])
            self.assertEqual(self.post("/db/run", **(args | {"digest": "other"}))[0], 400)

    def test_tc06_write_turn(self):
        with self.start():
            def acquire(agent):
                return self.post("/guard/turn", op="acquire", agent=agent)[0]
            with concurrent.futures.ThreadPoolExecutor(2) as pool:
                codes = list(pool.map(acquire, ["a", "b"]))
            self.assertEqual(sorted(codes), [200, 400])
            owner = ["a", "b"][codes.index(200)]
            self.assertEqual(self.post("/guard/turn", op="release", agent=owner)[0], 200)
            self.assertEqual(acquire("c"), 200)

    def test_tc07_suggestions(self):
        with self.start():
            args = dict(text="正文\n/btw 需要对账", nodes=[dict(id="pay", title="支付", score=23)], edges=[])
            result = self.post("/actions/suggest", **args)[1]
            self.assertEqual(result["gaps"], ["需要对账"])
            self.assertEqual([item["kind"] for item in result["suggestions"]], ["low-score", "isolated"])
            ignored = self.post("/actions/suggest", **args, ignored=["pay"])[1]
            self.assertEqual(ignored["suggestions"], [])

    def test_tc10_large_graph(self):
        with self.start():
            ids = [f"n{i}" for i in range(1001)]
            graph = self.post("/layout/place", layout="hierarchy", ids=ids)[1]
            self.assertEqual(graph["engine"], "cytoscape")
            self.assertFalse(graph["editable"])
            self.assertEqual({item["id"] for item in graph["positions"]}, set(ids))

    def test_tc13_trace(self):
        with self.start():
            report = self.post("/judge/evaluate", subjects=[dict(id="a", title="空白设计")])[1]
            self.assertEqual(report["kind"], "T1")
            self.assertTrue(all(d["evidence_refs"] and d["reason"] for d in report["dimensions"]))
            self.assertLess(report["aggregate"], 40)

    def test_tc17_search_scope(self):
        with self.start():
            docs = [dict(id=access, title="订单", governance={"accessLevel": access})
                    for access in ["public", "internal", "secret", "unknown"]]
            hits = self.post("/search", text="订单", docs=docs)[1]["hits"]
            self.assertEqual({h["id"] for h in hits}, {"public", "internal"})
            self.assertEqual(self.post("/auth/fence", current=3, grant=2)[0], 400)
            self.assertEqual(self.post("/auth/fence")[0], 400)

    def test_tc18_ontology(self):
        with self.start():
            args = dict(id="pay", title="结算", objectType="Document", domain="document")
            self.assertTrue(self.post("/ontology/validate", **args)[1]["ok"])
            self.assertEqual(self.post("/ontology/validate", **args, status="nope")[0], 400)
            self.assertEqual(self.post("/ontology/validate", **args, relations=[["pay"]])[0], 400)

    def test_tc19_rag(self):
        with self.start():
            objects = [dict(id="pay", synonyms=["支付"])]
            self.assertEqual(self.post("/rag", terms=["支付"], objects=objects)[1]["links"][0]["objectId"], "pay")
            self.assertTrue(self.post("/rag", terms=["无相关内容"], objects=objects)[1]["empty"])

    def test_tc20_component(self):
        with self.start():
            route = "/evolution/component"
            component = dict(id="sidebar", title="记录", region="sidebar")
            draft = self.post(route, component=component)[1]
            self.assertFalse(draft["committed"])
            self.assertEqual(self.post(route, commit=True, list=[component, {}])[0], 400)
            self.assertEqual(self.post(route, commit=True, list=[component, component])[0], 400)
            self.assertTrue(self.post(route, commit=True, list=draft["list"])[1]["committed"])
            self.assertEqual(len(self.post("/submit", schemaOk=True)[1]["steps"]), 5)
            self.assertEqual(self.post("/submit", schemaOk=False)[0], 400)

    def test_tc22_shortcuts(self):
        from playwright.sync_api import sync_playwright, expect
        ui = port()
        url = f"http://127.0.0.1:{ui}/"
        with self.start(), service(["node_modules/.bin/vite", "preview", "--port", str(ui),
                     "--host", "127.0.0.1", "--strictPort", "--bypass-lock"], url, WEB,
                     EVOSIM_DEV_PORT=str(self.port)), sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"))
            page = browser.new_page()
            page.route("https://fonts.googleapis.com/**", lambda route: route.abort())
            page.goto(url)
            page.get_by_label("新建标签").wait_for(timeout=5000)
            page.keyboard.press("Control+k")
            expect(page.get_by_role("dialog")).to_be_visible()
            page.keyboard.press("Escape")
            expect(page.get_by_role("dialog")).not_to_be_visible()
            page.locator("input").first.focus()
            page.keyboard.press("Control+k")
            expect(page.get_by_role("dialog")).not_to_be_visible()
            browser.close()

    def test_tc23_strategy(self):
        with self.start():
            selection = dict(layout="hierarchy", search="reverse", agent="plan-only", step="code")
            reply = self.post("/strategy/resolve", **selection)[1]
            for key, value in selection.items():
                self.assertEqual(reply[key], value)
            self.assertEqual(self.post("/strategy/resolve", **(selection | {"layout": "unknown"}))[0], 400)

    def test_tc24_pair(self):
        with self.start():
            subjects = [dict(id="A", title="空"), dict(id="B", title="结算", summary="核对每日账本并保留可复核的支付记录",
                                                        source="gdd/pay.md", targets=["A"])]
            result = self.post("/judge/evaluate", subjects=subjects)[1]
            self.assertEqual(result["kind"], "T3")
            self.assertEqual(result["winner"], "B")
            self.assertEqual(result["backend"], "rules")
            self.assertEqual(set(result["evidence_refs"]), {"object:A", "object:B"})
            tie = self.post("/judge/evaluate", subjects=[subjects[0], {"id": "C", "title": "空"}])[1]
            self.assertIsNone(tie["winner"])
            self.assertEqual(self.post("/judge/evaluate", subjects=subjects[:1]*2)[0], 400)

    def test_tc25_memory(self):
        with self.start():
            facts = [dict(id="pay", value="旧", validFrom="2025-01-01", validTo="2025-06-01", access="team"),
                     dict(id="pay", value="新", validFrom="2025-06-01", access="team")]
            def recall(role, at):
                return self.post("/evolution/memory", role=role, facts=facts, id="pay", at=at)[1]["value"]
            self.assertEqual(recall("developer", "2025-05-31"), "旧")
            self.assertEqual(recall("developer", "2025-06-01"), "新")
            self.assertIsNone(recall("guest", "2025-06-01"))
            self.assertIsNone(recall("unknown", "2025-06-01"))
            pack = self.post("/evolution/memory-pack", facts=facts, role="developer")[1]
            self.assertIn("旧", pack["text"])
            self.assertTrue(pack["integrityHash"])
            self.assertEqual(self.post("/evolution/memory-pack", facts=facts, role="guest")[0], 400)

    def test_tc26_image_script(self):
        with self.start():
            report = self.post("/evolution/image-script", nodeId="order", tag="flat", reference=True)[1]
            self.assertIn("sse:vision", report["events"])
            self.assertIn("sse:style:flat", report["events"])
            self.assertFalse(report["pixels"])
            self.assertEqual(self.post("/evolution/image-script", nodeId="order", tag="unknown")[0], 400)

    def test_tc09_unavailable(self):
        for path in [None, self.path]:
            with self.start(path):
                code, body = self.post("/evolution/external", reachable=True, query="订单")
                self.assertEqual(code, 503)
                self.assertFalse(body["remote"])
                self.assertIn("spec2agent", body["error"])
                self.assertEqual(body["hits"], [])
                self.assertEqual(self.post("/evolution/schedule", commands=["parse"])[0], 503)

    def test_tc09_contract(self):
        adapter = self.fixture()
        with self.start(self.path):
            self.assertEqual(self.post("/evolution/external", query="  ")[0], 400)
            self.assertEqual(adapter.calls, [])
            for query, mode in [("库存", "bm25"), ("向量", "embed")]:
                code, body = self.post("/evolution/external", query=query, reachable=False, embeddingQuota=0)
                self.assertEqual(code, 200)
                self.assertTrue(body["remote"])
                self.assertEqual(adapter.calls[-1], {"op": "query", "query": query})
                self.assertEqual(body["mode"], mode)
                self.assertEqual(body["hits"][0]["citations"], ["kb:inventory#12", "kb:ledger#4"])
            for query in ["缺引用", "坏帧", "过大", "服务故障"]:
                code, body = self.post("/evolution/external", query=query)
                self.assertEqual(code, 502)
                self.assertFalse(body["ok"])
                self.assertNotIn("private-detail", str(body))
                self.assertEqual(body["hits"], [])

    def test_tc14_queue(self):
        adapter = self.fixture()
        with self.start(self.path):
            def schedule(commands):
                return self.post("/evolution/schedule", commands=commands)
            for batch in [[], ["parse", "unknown"], ["parse", 1]]:
                self.assertEqual(schedule(batch)[0], 400)
            self.assertEqual(adapter.calls, [])
            with concurrent.futures.ThreadPoolExecutor(2) as pool:
                responses = list(pool.map(schedule, [COMMANDS[:4], COMMANDS[4:]]))
            self.assertEqual(adapter.peak, 1)
            calls = [item["command"] for item in adapter.calls]
            self.assertIn(calls, [COMMANDS, COMMANDS[4:] + COMMANDS[:4]])
            self.assertEqual(responses[0][0], 200)
            self.assertFalse(responses[1][1]["ok"])
            self.assertEqual([c["status"] for c in responses[1][1]["callbacks"]], ["done", "failed", "done"])

    def test_tc11_quality_gate(self):
        base = dict(frontMatter=True, headings=True, links=True, relations=True,
                    aggregate=75, dimensions=[40, 90], pendingMerges=0, resultWritable=True)
        with self.start():
            def gate(**changes):
                return self.post("/evolution/pre-goal", **(base | changes))[1]["ok"]
            self.assertTrue(gate())
            for key, value in base.items():
                with self.subTest(key=key):
                    bad = {"aggregate": 74, "dimensions": [39, 90], "pendingMerges": 1}.get(key, False)
                    self.assertFalse(gate(**{key: bad}))
            self.assertFalse(gate(dimensions=[80, None]))
            self.assertFalse(gate(dimensions=[]))
            for confirmed in [False, True]:
                _, result = self.post("/evolution/phase3", **base, confirmed=confirmed)
                self.assertEqual(result["ok"], confirmed)

    def test_tc12_industry(self):
        with self.start():
            for industry in ["ecommerce", "game", "manufacturing", "iot", "compliance"]:
                code, pack = self.post("/evolution/role", industry=industry, workspaceId="demo")
                self.assertEqual(code, 200)
                self.assertEqual(pack["workspaceId"], "demo")
                self.assertTrue(pack["readOnly"])
                self.assertTrue(pack["tags"] and pack["rules"] and pack["skills"])
            self.assertEqual(self.post("/evolution/role", industry="unknown", workspaceId="demo")[0], 400)

    def test_tc15_files(self):
        from playwright.sync_api import sync_playwright, expect
        import zipfile
        import xml.etree.ElementTree as ET
        ui = port()
        url = f"http://127.0.0.1:{ui}/"
        with self.start(), service(["node_modules/.bin/vite", "preview", "--port", str(ui), "--host", "127.0.0.1",
                      "--strictPort", "--bypass-lock"], url, WEB, EVOSIM_DEV_PORT=str(self.port)), sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"))
            page = browser.new_page()
            page.route("https://fonts.googleapis.com/**", lambda route: route.abort())
            page.set_default_timeout(5000)
            page.goto(url)
            doc = {"nodes":[dict(id="a",type="text",text="<script>测试</script>",x=5,y=6,width=190,height=81),
                            dict(id="b",type="text",text="验收节点",x=305,y=206,width=190,height=81)],
                   "edges":[dict(id="ab",fromNode="a",toNode="b",label="<&>")],
                   "extensions":{"x-test": True}}
            page.keyboard.press("Control+k")
            page.locator('input[type=file]').set_input_files(dict(name="demo.canvas", mimeType="application/json",
                                                                  buffer=json.dumps(doc).encode()))
            expect(page.locator(".react-flow__node")).to_have_count(2)
            for fmt in ["canvas","svg","html","png","pdf","xmind"]:
                page.get_by_role("button",name="导出",exact=True).click()
                with page.expect_download() as dl:
                    page.get_by_role("menuitem", name=fmt, exact=True).click()
                path = self.db.parent / dl.value.suggested_filename
                dl.value.save_as(path)
                self.assertEqual(path.suffix, "."+fmt)
                if fmt == "canvas":
                    self.assertEqual(json.loads(path.read_text()), doc)
                elif fmt == "svg":
                    root = ET.parse(path)
                    self.assertFalse(root.findall(".//{*}script"))
                    self.assertIn("验收节点", "".join(root.getroot().itertext()))
                elif fmt == "html":
                    self.assertIn("&lt;script&gt;",path.read_text())
                elif fmt == "png":
                    self.assertEqual(path.read_bytes()[:8], bytes.fromhex("89504e470d0a1a0a"))
                elif fmt == "pdf":
                    self.assertTrue(path.read_bytes().startswith(b"%PDF-"))
                    self.assertIn(b"%%EOF",path.read_bytes()[-32:])
                else:
                    with zipfile.ZipFile(path) as z:
                        sheet = json.loads(z.read("content.json"))[0]
                        self.assertEqual(len(sheet["rootTopic"]["children"]["attached"]), 2)
                        self.assertEqual(len(sheet["relationships"]), 1)
            browser.close()

    def test_tc15_interfaces(self):
        adapter = self.fixture()
        with self.start(self.path):
            def export(**data):
                return self.post("/evolution/interfaces", **data)[1]
            self.assertFalse(export(kind="document", running=True)["scheduled"])
            self.assertFalse(export(kind="software", running=False)["scheduled"])
            self.assertEqual(adapter.calls, [])
            adapter.running = False
            self.assertFalse(export(kind="software", running=True)["scheduled"])
            adapter.running = True
            adapter.endpoints = 0
            empty = export(kind="software")
            self.assertTrue(empty["ok"])
            self.assertEqual(empty["kept"], [])
            self.assertTrue(all(call["op"] == "inspect" for call in adapter.calls))
            adapter.endpoints = 2
            adapter.failures = 2
            partial = export(kind="system")
            self.assertFalse(partial["ok"])
            self.assertEqual(partial["kept"], ["sdk"])
            self.assertEqual(partial["failedStep"], "openapi")
            self.assertEqual(partial["retries"], 1)
            self.assertEqual([call["format"] for call in adapter.calls if call["op"] == "export"],
                             ["sdk", "openapi", "openapi"])
            adapter.failures = 1
            done = export(kind="software")
            self.assertTrue(done["ok"])
            self.assertEqual(done["kept"], ["sdk", "openapi", "SKILL.md", "mcp"])
            self.assertEqual(done["retries"], 1)

    def test_tc27_and_wave5_browser(self):
        from playwright.sync_api import sync_playwright, expect
        self.fixture()
        ui = port()
        url = f"http://127.0.0.1:{ui}/"
        with service(["node_modules/.bin/vite", "preview", "--port", str(ui), "--host", "127.0.0.1",
                      "--strictPort", "--bypass-lock"], url, WEB, EVOSIM_DEV_PORT=str(self.port)), sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"))
            def open_page():
                page = browser.new_page()
                page.route("https://fonts.googleapis.com/**", lambda route: route.abort())
                page.set_default_timeout(5000)
                with page.expect_response("**/db/session/load") as loaded:
                    page.goto(url)
                self.assertEqual(loaded.value.status, 200)
                return page
            with self.start(self.path):
                page = open_page()
                with page.expect_response("**/db/session") as saved:
                    page.get_by_label("新建标签").click()
                self.assertEqual(saved.value.status, 200)
                with page.expect_response("**/db/session") as saved:
                    page.get_by_role("combobox").select_option("radial")
                self.assertEqual(saved.value.status, 200)
                page.close()
            with self.start(self.path):
                page = open_page()
                expect(page.get_by_label("关闭标签")).to_have_count(2)
                expect(page.get_by_role("combobox")).to_have_value("radial")
                page.keyboard.press("Control+k")
                page.get_by_role("dialog").get_by_role("button", name="演化", exact=True).click()
                page.get_by_label("spec2agent 查询").fill("库存")
                page.get_by_role("button", name="外部检索").click()
                expect(page.get_by_text("预占数量以账本为准")).to_be_visible()
                expect(page.get_by_text("kb:ledger#4", exact=True)).to_be_visible()
                page.get_by_label("spec2agent 查询").fill("孤立结果")
                page.get_by_role("button", name="外部检索").click()
                expect(page.get_by_text("zz_unmapped_143")).to_be_visible()
                page.get_by_role("button", name="关联图谱").click()
                expect(page.get_by_text("未找到图谱关联", exact=True)).to_be_visible()
                expect(page.locator(".react-flow__node.selected")).to_have_count(0)
                page.get_by_label("spec2agent 任务").select_option("parse")
                page.get_by_role("button", name="提交任务").click()
                expect(page.get_by_text("parse · 已完成")).to_be_visible()
                page.get_by_role("button", name="导出接口资产").click()
                expect(page.get_by_text("已导出 sdk、openapi、SKILL.md、mcp")).to_be_visible()
                browser.close()


if __name__ == "__main__":
    unittest.main(verbosity=2)
