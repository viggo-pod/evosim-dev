"""真实 Spec2Agent CLI 验收。使用上游样例和临时 SQLite，禁止回退到套接字替身。"""

import contextlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import time
import unittest
import zipfile

from waves import ROOT, Waves, COMMANDS

UPSTREAM = Path(os.environ["SPEC2AGENT_HOME"]).resolve()
CLI = UPSTREAM / "bin/spec2agent"


class Live(unittest.TestCase):
    start = Waves.start
    post = Waves.post

    def setUp(self):
        Waves.setUp(self)
        self.work = self.db.parent
        for name in ["payments-openapi.yaml", "payments.ts"]:
            shutil.copyfile(UPSTREAM / "website/fixtures" / name, self.work / name)

    def cli(self, *args):
        result = subprocess.run(
            ["node", CLI, *args, "--workdir", self.work, "--json"],
            cwd=self.work,
            text=True,
            capture_output=True,
            timeout=45,
        )
        self.assertEqual(result.returncode, 0, result.stderr[:500] + result.stdout[:500])
        data = json.loads(result.stdout)
        self.assertTrue(data["ok"])
        return data["data"]

    def ingest(self, split=False):
        for domain in ["api", "design"]:
            self.cli(
                "ingest",
                "--domain",
                domain,
                "--source",
                "payments-openapi.yaml",
                "--db",
                f"{domain}.sqlite" if split else "knowledge.sqlite",
                "--embedding-engine",
                "noop",
            )

    def test_cli(self):
        self.ingest()
        for domain in ["api", "design"]:
            data = self.cli(
                "kb",
                "query",
                "--q",
                "refund",
                "--domain",
                domain,
                "--db",
                "knowledge.sqlite",
                "--embedding-engine",
                "noop",
            )
            self.assertEqual(data["domain"], domain)
            self.assertTrue(data["hits"] and data["citations"])
            self.assertEqual(data["degraded"], "bm25")

    @contextlib.contextmanager
    def bridge(self, *extra):
        with subprocess.Popen(
            [
                sys.executable,
                ROOT / "scripts/spec2agent_bridge.py",
                "--cli",
                CLI,
                "--socket",
                self.path,
                "--workdir",
                self.work,
                "--input",
                "payments-openapi.yaml",
                "--entry",
                "payments.ts",
                "--domains",
                "api,design",
                *extra,
            ],
            cwd=self.work,
        ) as child:
            try:
                for _ in range(100):
                    if child.poll() is not None:
                        self.fail("适配器未启动")
                    if self.path.exists():
                        break
                    time.sleep(0.05)
                with self.start(self.path):
                    yield
            finally:
                child.terminate()
                child.wait(timeout=5)

    def test_tc09(self):
        self.ingest()
        with self.bridge():
            status, result = self.post("/evolution/external", query="refund")
            self.assertEqual(status, 200, result)
            self.assertEqual(result["mode"], "bm25")
            self.assertTrue(result["remote"])
            self.assertEqual(
                {c.split(":")[0] for h in result["hits"] for c in h["citations"]}, {"api", "design"}
            )
            self.assertTrue(all("refund" in h["text"].lower() for h in result["hits"]))
            self.assertNotEqual(self.post("/evolution/external", query="--dry-run")[0], 200)

    def test_tc09_quota_browser(self):
        from http.server import BaseHTTPRequestHandler, HTTPServer
        from playwright.sync_api import sync_playwright, expect
        import threading
        from waves import service, WEB, port

        requests = []

        class Quota(BaseHTTPRequestHandler):
            def do_POST(self):
                requests.append(self.path)
                self.send_response(429)
                self.end_headers()

        self.ingest(split=True)
        self.assertFalse((self.work / "knowledge.sqlite").exists())
        for domain in ["api", "design"]:
            self.assertGreater((self.work / f"{domain}.sqlite").stat().st_size, 0)
        project = Waves.project(self, 2)
        (project / "gdd/a.md").write_text("# Refund\n[依赖](../implementation/b.md)")
        server = HTTPServer(("127.0.0.1", 0), Quota)
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        ui = port()
        url = f"http://127.0.0.1:{ui}/"
        with self.bridge(
            "--split-db",
            "--embedding-url",
            f"http://127.0.0.1:{server.server_port}/v1",
            "--embedding",
            "fixture",
        ), service(
            [
                "node_modules/.bin/vite",
                "preview",
                "--host",
                "127.0.0.1",
                "--port",
                str(ui),
                "--strictPort",
                "--bypass-lock",
            ],
            url,
            WEB,
            EVOSIM_DEV_PORT=str(self.port),
        ), sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"))
            page = browser.new_page()
            page.route("https://fonts.googleapis.com/**", lambda r: r.abort())
            page.goto(url)
            page.get_by_role("button", name="加载项目").click()
            expect(page.locator(".react-flow__node")).to_have_count(2)
            page.keyboard.press("Control+k")
            page.get_by_role("dialog").get_by_role("button", name="演化", exact=True).click()
            page.get_by_label("spec2agent 查询").fill("refund")
            page.get_by_role("button", name="外部检索").click()
            expect(page.get_by_text("BM25 · 2 条结果")).to_be_visible(timeout=12000)
            for domain in ("api", "design"):
                expect(page.get_by_text(domain + ":payments-openapi.yaml#doc-")).to_be_visible()
            self.assertEqual(requests, ["/v1/embeddings"] * 2)
            page.get_by_role("button", name="关联图谱").first.click(timeout=5000)
            expect(page.locator(".react-flow__node.selected")).to_contain_text("Refund")
            expect(page.get_by_text("已关联 1 个本体对象，第 1 跳")).to_be_visible()
            page.get_by_role("button", name="下一跳").click()
            expect(page.get_by_text("第 2 跳", exact=True)).to_be_visible()
            for name in COMMANDS:
                page.get_by_label("spec2agent 任务").select_option(name)
                page.get_by_role("button", name="提交任务").click()
                expect(page.get_by_text(name + " · 已完成", exact=True)).to_be_visible(timeout=20000)
            browser.close()

    def test_tc11_smoke(self):
        report = self.cli(
            "gen-eval",
            "--input",
            "payments-openapi.yaml",
            "--output",
            "checks",
            "--target",
            "mock",
            "--run-smoke",
            "--max-retries",
            "0",
        )
        self.assertGreater(report["testCaseCount"], 0)
        self.assertTrue(report["smoke"]["passed"], report["smoke"])

    def test_tc15_docker(self):
        def docker(*args):
            return subprocess.check_output(["docker", *args], text=True, timeout=30).strip()

        container = docker(
            "run",
            "-d",
            "--rm",
            "--network=none",
            "busybox:1.37.0",
            "httpd",
            "-f",
            "-p",
            "8000",
            "-h",
            "/tmp",
        )
        try:
            docker("cp", str(self.work / "payments-openapi.yaml"), container + ":/tmp/openapi.yaml")
            self.assertIn(
                "Payments API",
                docker("exec", container, "wget", "-Y", "off", "-qO-", "http://127.0.0.1:8000/openapi.yaml"),
            )
            with self.bridge("--container", container):
                status, result = self.post("/evolution/interfaces", kind="software")
                self.assertEqual(status, 200, result)
                self.assertEqual(result["kept"], ["sdk", "openapi", "SKILL.md", "mcp"], result)
                out = self.work / "out/interfaces"
                self.assertIn("/v2/refunds", json.loads((out / "openapi.json").read_text())["paths"])
                self.assertTrue((out / "SKILL.md").read_text().strip())
                self.assertTrue(json.loads((out / "mcp-server.json").read_text()))
                self.assertTrue((out / "sdk/index.ts").is_file())
                subprocess.run(
                    [
                        ROOT / "packages/web/node_modules/.bin/tsc",
                        "--ignoreConfig",
                        "--noEmit",
                        "--target",
                        "es2022",
                        "--module",
                        "esnext",
                        "--moduleResolution",
                        "bundler",
                        "--skipLibCheck",
                        out / "sdk/index.ts",
                    ],
                    cwd=self.work,
                    check=True,
                    timeout=30,
                )
        finally:
            docker("rm", "-f", container)

    def test_tc14_assets(self):
        with self.bridge():
            for name in COMMANDS:
                status, data = self.post("/evolution/schedule", commands=[name])
                self.assertEqual(status, 200, name)
                self.assertTrue(data["ok"], (name, data))
            files = self.work / "out"
            for name in [
                "SKILL.md",
                "mcp-server.json",
                "preview.html",
                "openapi.json",
                "*.jsonl",
                "test*.py",
            ]:
                self.assertTrue(any(p.stat().st_size for p in files.rglob(name)), name)
            with zipfile.ZipFile(files / "project.zip") as z:
                self.assertIsNone(z.testzip())
                self.assertTrue(any(n.endswith("SKILL.md") for n in z.namelist()))
                self.assertFalse(any("sqlite" in n for n in z.namelist()))


if __name__ == "__main__":
    unittest.main(
        module=None,
        argv=[
            sys.argv[0],
            *["__main__.Live" + ("." + name if name else "") for name in (sys.argv[1:] or [""])],
        ],
        verbosity=2,
    )
