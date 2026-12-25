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
    for key in ("EVOSIM_SESSION_DB", "EVOSIM_SPEC2AGENT_SOCKET"):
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
                    {"text": "预占数量以账本为准", "citations": [] if q == "缺引用" else ["kb:inventory#12", "kb:ledger#4"]}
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
                page.get_by_label("spec2agent 任务").select_option("parse")
                page.get_by_role("button", name="提交任务").click()
                expect(page.get_by_text("parse · 已完成")).to_be_visible()
                page.get_by_role("button", name="导出接口资产").click()
                expect(page.get_by_text("已导出 sdk、openapi、SKILL.md、mcp")).to_be_visible()
                browser.close()


if __name__ == "__main__":
    unittest.main(verbosity=2)
