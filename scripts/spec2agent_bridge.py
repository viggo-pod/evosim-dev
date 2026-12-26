#!/usr/bin/env python3
"""EvoSim 单机专用适配器。调用已构建的 Spec2Agent CLI，不导入其私有模块。"""

import argparse
import fcntl
import json
import os
from pathlib import Path
import shutil
import signal
import socketserver
import subprocess
import sys
import tempfile
import zipfile

SDK = Path(__file__).resolve().parents[1] / "node_modules/openapi-typescript-codegen/bin/index.js"
LIMIT = 65536


def require(ok):
    if not ok:
        raise ValueError("参数或产物无效")


def safe_file(root, name):
    path = root / name
    require(path.resolve().is_relative_to(root) and path.is_file() and not path.is_symlink())
    return path


class Bridge:
    def __init__(self, args):
        self.root = args.workdir.resolve(strict=True)
        self.cli = args.cli.resolve(strict=True)
        self.spec = safe_file(self.root, args.input)
        self.entry = safe_file(self.root, args.entry) if args.entry else None
        self.domains = list(dict.fromkeys(args.domains.split(",")))
        require(set(self.domains) <= {"api", "design", "intel"})
        self.databases = {
            domain: f"{domain}.sqlite" if args.split_db else "knowledge.sqlite" for domain in self.domains
        }
        self.embedding = ["--embedding-engine", "noop"]
        if args.embedding_url or args.embedding:
            from urllib.parse import urlsplit

            require(args.embedding_url and args.embedding and not args.embedding.startswith("-"))
            endpoint = urlsplit(args.embedding_url)
            require(
                endpoint.scheme == "http"
                and endpoint.hostname in ("127.0.0.1", "::1")
                and not endpoint.username
                and not endpoint.password
            )
            self.embedding = [
                "--embedding-engine",
                "loopback",
                "--embedding",
                args.embedding,
                "--embedding-url",
                args.embedding_url,
            ]
        self.container = args.container
        self.kind = args.kind
        self.out = self.root / "out"
        self.out.mkdir(exist_ok=True)
        require(self.out.resolve() == self.out)
        self.lock = os.open(self.out, os.O_RDONLY | os.O_DIRECTORY)
        fcntl.flock(self.lock, fcntl.LOCK_EX | fcntl.LOCK_NB)

    def call(self, *args, timeout=35):
        result = subprocess.run(
            ["node", self.cli, *args, "--workdir", self.root, "--json"],
            cwd=self.root,
            capture_output=True,
            timeout=timeout,
            env={"PATH": os.environ["PATH"], "HOME": str(self.root)},
        )
        if result.returncode:
            print(f"Spec2Agent {args[0]} 退出码 {result.returncode}", file=sys.stderr)
            raise ValueError("上游执行失败")
        reply = json.loads(result.stdout)
        require(reply["ok"] is True and reply["schemaVersion"] == "1.0")
        return reply["data"]

    def query(self, text):
        require(
            isinstance(text, str)
            and text.strip()
            and not text.strip().startswith("-")
            and len(text.encode()) <= 4096
            and "\0" not in text
        )
        groups = []
        degraded = False
        for domain, database in self.databases.items():
            db = safe_file(self.root, database)
            data = self.call(
                "kb",
                "query",
                "--q",
                text,
                "--domain",
                domain,
                "--top-k",
                "4",
                *self.embedding,
                "--db",
                db,
                timeout=8 / len(self.domains),
            )
            require(data["domain"] == domain and data["degraded"] in (None, "bm25"))
            degraded |= data["degraded"] == "bm25"
            group = []
            for hit in data["hits"]:
                citation = hit["citation"]
                require(
                    citation in data["citations"]
                    and citation["ref"] == hit["chunkId"]
                    and citation["ref"].strip()
                    and citation["source"].strip()
                    and hit["text"].strip()
                )
                source = Path(citation["source"])
                locator = (
                    str(source.relative_to(self.root)) if source.is_relative_to(self.root) else source.name
                )
                group.append({"text": hit["text"], "citations": [f"{domain}:{locator}#{citation['ref']}"]})
            groups.append(group)
        # 单域排名由上游决定，跨域按名次交错归并。
        hits = [g[i] for i in range(4) for g in groups if i < len(g)]
        return {"ok": True, "mode": "bm25" if degraded else "embed", "hits": hits}

    def task(self, name):
        if name == "export-project":
            # 上游没有该子命令，单独封装本次生成的资产，避免收录凭据、数据库或旧文件。
            with tempfile.TemporaryDirectory(dir=self.out) as tmp:
                stage = Path(tmp)
                self.call("package", "--input", self.spec, "--output", stage)
                require(any(stage.rglob("SKILL.md")))
                target = stage / "project.zip"
                with zipfile.ZipFile(target, "w", zipfile.ZIP_DEFLATED) as archive:
                    archive.write(self.spec, self.spec.name)
                    for path in sorted(stage.rglob("*")):
                        if path != target and path.is_file() and not path.is_symlink():
                            archive.write(path, "assets/" + str(path.relative_to(stage)))
                target.replace(self.out / "project.zip")
            return
        commands = {
            "parse": ["parse", "--input", self.spec, "--emit", "openapi"],
            "read-code": ["read-code", "--entry", self.entry, "--emit", "all", "--with-mindmap"],
            "preview": ["preview", "--input", self.spec, "--renderer", "basic"],
            "gen-eval --with-mock": ["gen-eval", "--input", self.spec, "--target", "mock"],
            "export-rag": [
                "export-rag",
                "--input",
                self.spec,
                "--emit",
                "jsonl",
                "--embedding-engine",
                "noop",
            ],
            "package": ["package", "--input", self.spec],
        }
        args = commands[name]
        require(None not in args)
        dest = self.out / args[0]
        with tempfile.TemporaryDirectory(dir=self.out) as tmp:
            stage = Path(tmp)
            self.call(*args, "--out-dir" if name == "read-code" else "--output", stage)
            require(any(p.is_file() and p.stat().st_size for p in stage.rglob("*")))
            self.publish(stage, dest)

    def publish(self, stage, dest):
        require(not dest.is_symlink() and dest.resolve().is_relative_to(self.out))
        # 独占输出目录，只替换已成功生成的同名文件。
        dest.mkdir(exist_ok=True)
        for path in stage.rglob("*"):
            require(not path.is_symlink())
            if path.is_file():
                target = dest / path.relative_to(stage)
                require(target.resolve().is_relative_to(dest))
                target.parent.mkdir(parents=True, exist_ok=True)
                path.replace(target)

    def running(self):
        if not self.container:
            return False
        result = subprocess.run(
            ["docker", "container", "inspect", "--format", "{{.State.Running}}", "--", self.container],
            text=True,
            capture_output=True,
            timeout=4,
        )
        return result.returncode == 0 and result.stdout.strip() == "true"

    def inspect(self):
        self.spec_data = None
        running = self.running()
        endpoints = 0
        if running:
            data = self.call("parse", "--input", self.spec, "--emit", "openapi", timeout=5)
            spec = data["apiSpec"]
            endpoints = sum(
                k.lower() in {"get", "put", "post", "delete", "patch", "head", "options", "trace"}
                for item in spec["paths"].values()
                for k in item
            )
            if endpoints:
                self.spec_data = spec
        return {"ok": True, "kind": self.kind, "running": running, "endpoints": endpoints}

    def export(self, fmt):
        require(getattr(self, "spec_data", None) and self.running())
        with tempfile.TemporaryDirectory(dir=self.out) as tmp:
            stage = Path(tmp)
            spec = stage / "openapi.json"
            spec.write_text(json.dumps(self.spec_data, ensure_ascii=False))
            if fmt == "sdk":

                def local_refs(obj):
                    if isinstance(obj, dict):
                        return all(
                            (key != "$ref" or str(val).startswith("#/")) and local_refs(val)
                            for key, val in obj.items()
                        )
                    return not isinstance(obj, list) or all(map(local_refs, obj))

                require(local_refs(self.spec_data))
                subprocess.run(
                    ["node", SDK, "--input", spec, "--output", stage / "sdk", "--client", "fetch"],
                    cwd=self.root,
                    timeout=40,
                    capture_output=True,
                    check=True,
                )
                safe_file(stage, "sdk/index.ts")
                spec.unlink()
            elif fmt in ("SKILL.md", "mcp"):
                name = "SKILL.md" if fmt == "SKILL.md" else "mcp-server.json"
                self.call("package", "--input", spec, "--output", stage / "assets")
                artifact = next((stage / "assets").rglob(name))
                require(artifact.stat().st_size and not artifact.is_symlink())
                artifact.replace(stage / name)
                spec.unlink()
                shutil.rmtree(stage / "assets")
            else:
                require(fmt == "openapi")
            self.publish(stage, self.out / "interfaces")

    def dispatch(self, req):
        if req["op"] == "query":
            return self.query(req["query"])
        if req["op"] == "task":
            self.task(req["command"])
            return {"ok": True}
        if req["op"] == "inspect":
            return self.inspect()
        require(req["op"] == "export")
        self.export(req["format"])
        return {"ok": True, "format": req["format"]}


class Handler(socketserver.StreamRequestHandler):
    def handle(self):
        self.connection.settimeout(5)
        req = {}
        try:
            line = self.rfile.readline(LIMIT + 1)
            require(line.endswith(b"\n") and len(line) <= LIMIT)
            req = json.loads(line)
            result = self.server.bridge.dispatch(req)
            data = json.dumps(result, ensure_ascii=False).encode()
            require(len(data) < LIMIT)
        except subprocess.TimeoutExpired:
            return
        except Exception as err:
            if not isinstance(err, ValueError):
                print("适配失败", type(err).__name__, file=sys.stderr)
            fail = {"ok": False}
            if isinstance(req, dict) and req.get("op") == "export":
                fail["format"] = req.get("format")
            data = json.dumps(fail).encode()
        self.wfile.write(data + b"\n")


def main():
    parser = argparse.ArgumentParser()
    for key in ("cli", "socket", "workdir"):
        parser.add_argument("--" + key, type=Path, required=True)
    parser.add_argument("--input", required=True)
    parser.add_argument("--entry")
    parser.add_argument("--container")
    parser.add_argument("--embedding-url")
    parser.add_argument("--embedding")
    parser.add_argument("--kind", choices=["software", "system"], default="software")
    parser.add_argument("--domains", default="api")
    parser.add_argument("--split-db", action="store_true", help="分别读取各域的 <domain>.sqlite")
    args = parser.parse_args()
    os.umask(0o077)
    bridge = Bridge(args)
    with socketserver.UnixStreamServer(str(args.socket), Handler) as server:
        server.bridge = bridge
        signal.signal(signal.SIGTERM, lambda *_: sys.exit(0))
        try:
            server.serve_forever()
        finally:
            args.socket.unlink(missing_ok=True)


if __name__ == "__main__":
    main()
