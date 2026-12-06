#!/usr/bin/env python3
"""
部署脚本端到端测试：用本地 mock GitHub API 跑一遍 launch/push.py，
验证「建仓 → 上传 → topics → Pages → 站点自检」全流程。

用法：python3 tests/test_deploy.py
无网络依赖，不消耗 GitHub 真实额度。
"""

import http.server
import importlib.util
import json
import pathlib
import re
import subprocess
import sys
import threading
import os
import urllib.parse

ROOT = pathlib.Path(__file__).resolve().parent.parent
PORTS = {}


def load_push_module():
    spec = importlib.util.spec_from_file_location("push", ROOT / "launch" / "push.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


STATE = {"repo": None, "files": {}, "topics": None, "pages": None, "calls": []}


class Handler(http.server.BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def _json(self, code, obj):
        body = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _body(self):
        n = int(self.headers.get("Content-Length") or 0)
        raw = self.rfile.read(n) if n else b"{}"
        try:
            return json.loads(raw or b"{}")
        except json.JSONDecodeError:
            return {}

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path
        STATE["calls"].append(("GET", path))
        if path == "/user":
            return self._json(200, {"login": "testuser"})
        if path.startswith("/site"):
            body = b"<html>ok</html>"
            self.send_response(200)
            self.send_header("Content-Type", "text/html")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        if path == "/repos/testuser/github-repo-check":
            if STATE["repo"]:
                return self._json(200, STATE["repo"])
            return self._json(404, {"message": "Not Found"})
        m = re.match(r"^/repos/testuser/github-repo-check/contents/(.+)$", path)
        if m:
            rel = urllib.parse.unquote(m.group(1))
            if rel in STATE["files"]:
                return self._json(200, {"sha": STATE["files"][rel], "name": rel.split("/")[-1]})
            return self._json(404, {"message": "Not Found"})
        if path.endswith("/pages/builds/latest"):
            return self._json(200, {"status": "built"})
        if path.endswith("/pages"):
            if STATE["pages"]:
                return self._json(200, STATE["pages"])
            return self._json(404, {"message": "Not Found"})
        return self._json(404, {"message": "Not Found"})

    def do_POST(self):
        path = urllib.parse.urlparse(self.path).path
        STATE["calls"].append(("POST", path))
        if path == "/user/repos":
            body = self._body()
            STATE["repo"] = {
                "full_name": f"testuser/{body.get('name')}",
                "html_url": "https://github.com/testuser/github-repo-check",
                "default_branch": "main",
                "size": 0,
            }
            return self._json(201, STATE["repo"])
        if path.endswith("/pages"):
            STATE["pages"] = {
                "html_url": f"http://127.0.0.1:{PORTS['port']}/site/",
                "status": "built",
            }
            return self._json(201, STATE["pages"])
        return self._json(404, {"message": "Not Found"})

    def do_PUT(self):
        path = urllib.parse.urlparse(self.path).path
        STATE["calls"].append(("PUT", path))
        if "/contents/" in path:
            rel = urllib.parse.unquote(path.split("/contents/", 1)[1])
            STATE["files"][rel] = f"sha-{rel}"
            return self._json(201, {"content": {"sha": f"sha-{rel}"}})
        if path.endswith("/topics"):
            body = self._body()
            STATE["topics"] = body.get("names")
            return self._json(200, {"names": body.get("names")})
        return self._json(404, {"message": "Not Found"})

    def do_PATCH(self):
        path = urllib.parse.urlparse(self.path).path
        STATE["calls"].append(("PATCH", path))
        if path == "/repos/testuser/github-repo-check":
            body = self._body()
            if STATE["repo"]:
                STATE["repo"].update({k: v for k, v in body.items() if v is not None})
                return self._json(200, STATE["repo"])
        return self._json(404, {"message": "Not Found"})


def main() -> int:
    push = load_push_module()
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    port = server.server_address[1]
    PORTS["port"] = port
    t = threading.Thread(target=server.serve_forever, daemon=True)
    t.start()
    print(f"mock GitHub API: http://127.0.0.1:{port}")

    try:
        proc = subprocess.run(
            [sys.executable, str(ROOT / "launch" / "push.py"),
             "--user", "testuser", "--repo", "github-repo-check",
             "--api-base", f"http://127.0.0.1:{port}"],
            capture_output=True, text=True, timeout=180, cwd=str(ROOT),
            env={**os.environ, "GITHUB_TOKEN": "mock-token-for-test"},
        )
        # 第二次运行：仓库与文件已存在，应走更新路径
        proc2 = subprocess.run(
            [sys.executable, str(ROOT / "launch" / "push.py"),
             "--user", "testuser", "--repo", "github-repo-check",
             "--api-base", f"http://127.0.0.1:{port}"],
            capture_output=True, text=True, timeout=180, cwd=str(ROOT),
            env={**os.environ, "GITHUB_TOKEN": "mock-token-for-test"},
        )
    finally:
        server.shutdown()

    print(proc.stdout)
    if proc.returncode != 0:
        print("STDERR:", proc.stderr, file=sys.stderr)
        print(f"✗ push.py 退出码 {proc.returncode}")
        return 1

    if proc2.returncode != 0:
        print("STDERR2:", proc2.stderr, file=sys.stderr)
        print(f"✗ 第二次运行（幂等更新）退出码 {proc2.returncode}")
        return 1

    expected = set(push.FILES)
    got = set(STATE["files"].keys())
    errors = []
    if got != expected:
        errors.append(f"文件不一致：缺 {sorted(expected - got)}，多 {sorted(got - expected)}")
    if not STATE["pages"]:
        errors.append("Pages 未创建（POST /pages 未调用）")
    if STATE["topics"] != push.TOPICS:
        errors.append(f"topics 不一致：{STATE['topics']}")
    if "✓ 站点自检：200 OK" not in proc.stdout:
        errors.append("站点自检未通过")
    if "✗" in proc.stdout:
        errors.append("输出中出现失败标记")

    if errors:
        print("\n".join(f"✗ {e}" for e in errors))
        return 1
    if proc2.stdout.count("↑") != len(push.FILES):
        print(f"✗ 第二次运行上传数量异常：{proc2.stdout.count('↑')}")
        return 1
    print(f"✓ 部署流程测试通过：{len(got)} 个文件、topics、Pages、站点自检、二次幂等更新均正常")
    return 0


if __name__ == "__main__":
    sys.exit(main())
