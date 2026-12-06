#!/usr/bin/env python3
"""
RepoCheck 一键上线脚本（GitHub REST API，无需 git / gh CLI）

用法：
    python3 launch/push.py --user <GH_USER>
    python3 launch/push.py --user <GH_USER> --repo github-repo-check --dry-run

Token 读取顺序：
    1) 环境变量 GITHUB_TOKEN
    2) 文件 .secrets/github_token（相对仓库根目录；权限建议 chmod 600）

需要的 token 类型：
    classic PAT，勾选 repo + workflow，建议 30 天过期、上线后吊销。
"""

import argparse
import base64
import json
import pathlib
import sys
import time
import urllib.error
import urllib.request

API = "https://api.github.com"
ROOT = pathlib.Path(__file__).resolve().parent.parent
TOKEN_FILE = ROOT.parent.parent / ".secrets" / "github_token"  # 工作区根 .secrets/

FILES = [
    "README.md",
    "LICENSE",
    "CHANGELOG.md",
    "CONTRIBUTING.md",
    ".gitignore",
    "docs/index.html",
    "docs/styles.css",
    "docs/app.js",
    "docs/score.js",
    "docs/score-rules.md",
    "docs/demo.json",
    "docs/.nojekyll",
    "docs/og.png",
    "docs/buy.html",
    "docs/assets/wechat-pay.jpg",
    "tests/score.test.mjs",
    "tests/test_deploy.py",
    "tests/live-check.mjs",
    "launch/push.py",
    "package.json",
    ".github/workflows/ci.yml",
    ".github/ISSUE_TEMPLATE/bug_report.md",
    ".github/ISSUE_TEMPLATE/feature_request.md",
]

TOPICS = ["github", "developer-tools", "readme", "code-quality", "repo-health", "static-site", "chinese"]

DESCRIPTION = "10 秒给 GitHub 仓库做体检：五维 24 项检查 + 可执行的改进清单。纯前端、无后端、不收集数据。"


class Api:
    def __init__(self, token: str, base: str = API):
        self.token = token
        self.base = base.rstrip("/")

    def request(self, method: str, path: str, data=None, accept=None):
        url = self.base + path
        body = None
        headers = {
            "Authorization": f"Bearer {self.token}",
            "Accept": accept or "application/vnd.github+json",
            "User-Agent": "repo-check-launcher",
            "X-GitHub-Api-Version": "2022-11-28",
        }
        if data is not None:
            body = json.dumps(data).encode()
            headers["Content-Type"] = "application/json"
        req = urllib.request.Request(url, data=body, method=method, headers=headers)
        try:
            with urllib.request.urlopen(req, timeout=60) as resp:
                raw = resp.read().decode() or "{}"
                return resp.status, json.loads(raw)
        except urllib.error.HTTPError as e:
            raw = e.read().decode()
            try:
                parsed = json.loads(raw)
            except Exception:
                parsed = {"raw": raw}
            return e.code, parsed


def load_token() -> str:
    env = __import__("os").environ.get("GITHUB_TOKEN", "").strip()
    if env:
        return env
    if TOKEN_FILE.exists():
        return TOKEN_FILE.read_text().strip()
    for alt in [ROOT / ".secrets" / "github_token", pathlib.Path.home() / ".config" / "repo-check-token"]:
        if alt.exists():
            return alt.read_text().strip()
    return ""


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--user", required=True, help="GitHub 用户名（token 所属账号）")
    ap.add_argument("--repo", default="github-repo-check")
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--api-base", default=API, help="仅测试用：替换 GitHub API 地址")
    args = ap.parse_args()

    token = load_token()
    if not token:
        print("✗ 未找到 token。请设置 GITHUB_TOKEN 或写入 .secrets/github_token", file=sys.stderr)
        return 1

    api = Api(token, args.api_base)
    status, me = api.request("GET", "/user")
    if status != 200:
        print(f"✗ token 无效或权限不足（HTTP {status}）：{me}", file=sys.stderr)
        return 1
    login = me["login"]
    print(f"✓ token 属于 @{login}")
    if login.lower() != args.user.lower():
        print(f"! 警告：--user={args.user} 与 token 账号 @{login} 不一致，将以 @{login} 为准")
    user = login

    # 1. 建仓（若已存在则复用）
    status, repo = api.request("GET", f"/repos/{user}/{args.repo}")
    if status == 200:
        print(f"→ 仓库已存在：{repo['html_url']}")
    elif status == 404:
        if args.dry_run:
            print(f"[dry-run] 将创建仓库 {user}/{args.repo}")
        else:
            status, repo = api.request(
                "POST",
                "/user/repos",
                {
                    "name": args.repo,
                    "description": DESCRIPTION,
                    "private": False,
                    "has_issues": True,
                    "has_wiki": False,
                    "has_projects": False,
                    "auto_init": False,
                },
            )
            if status not in (200, 201):
                print(f"✗ 建仓失败（HTTP {status}）：{repo}", file=sys.stderr)
                return 1
            print(f"✓ 仓库已创建：{repo['html_url']}")
    else:
        print(f"✗ 查询仓库失败（HTTP {status}）：{repo}", file=sys.stderr)
        return 1

    # 2. 上传文件
    branch = repo.get("default_branch") or "main"
    uploaded = 0
    for rel in FILES:
        src = ROOT / rel
        if not src.exists():
            print(f"! 跳过缺失文件：{rel}")
            continue
        content = base64.b64encode(src.read_bytes()).decode()
        payload = {"message": f"chore: add {rel}", "content": content}
        if not args.dry_run:
            # 若文件已存在，需要带 sha
            st, existing = api.request("GET", f"/repos/{user}/{args.repo}/contents/{rel}?ref={branch}")
            if st == 200 and isinstance(existing, dict) and existing.get("sha"):
                payload["sha"] = existing["sha"]
                payload["message"] = f"chore: update {rel}"
            elif uploaded > 0 or repo.get("size", 0) > 0:
                payload["branch"] = branch
            st, res = api.request(
                "PUT", f"/repos/{user}/{args.repo}/contents/{rel}", payload
            )
            if st not in (200, 201):
                print(f"✗ 上传失败 {rel}（HTTP {st}）：{res}", file=sys.stderr)
                return 1
        uploaded += 1
        print(f"  ↑ {rel}")
        if uploaded == 1 and not args.dry_run:
            # 空仓库第一次写入后，读取真实默认分支（兼容 master 老账号）
            st, fresh = api.request("GET", f"/repos/{user}/{args.repo}")
            if st == 200 and fresh.get("default_branch"):
                branch = fresh["default_branch"]
                print(f"  · 默认分支：{branch}")
    print(f"✓ 文件上传完成：{uploaded} 个")

    # 3. topics
    if not args.dry_run:
        st, res = api.request(
            "PUT",
            f"/repos/{user}/{args.repo}/topics",
            {"names": TOPICS},
            accept="application/vnd.github.mercy-preview+json",
        )
        print(f"{'✓' if st == 200 else '!'} topics（HTTP {st}）")

    # 4. 开启 Pages（main /docs）
    pages = None
    if not args.dry_run:
        st, res = api.request("GET", f"/repos/{user}/{args.repo}/pages")
        if st == 200:
            pages = res
            print(f"→ Pages 已开启：{pages.get('html_url')}")
        elif st == 404:
            st, res = api.request(
                "POST",
                f"/repos/{user}/{args.repo}/pages",
                {"source": {"branch": branch, "path": "/docs"}},
            )
            if st in (200, 201):
                pages = res
                print(f"✓ Pages 已开启：{pages.get('html_url')}")
            elif st == 409:
                print("! Pages 已存在（409），跳过")
            else:
                print(f"! 开启 Pages 失败（HTTP {st}）：{res}")
                print("  可稍后在仓库 Settings → Pages 手动选择 main /docs")
    site = (pages or {}).get("html_url") or f"https://{user.lower()}.github.io/{args.repo}/"

    # 5. 更新仓库 homepage / description
    if not args.dry_run:
        st, _ = api.request(
            "PATCH",
            f"/repos/{user}/{args.repo}",
            {"description": DESCRIPTION, "homepage": site},
        )
        print(f"{'✓' if st == 200 else '!'} 更新仓库信息（HTTP {st}）")

    # 6. 等待 Pages 构建
    if not args.dry_run:
        print("… 等待 Pages 首次构建（最多 90 秒）")
        for i in range(18):
            time.sleep(5)
            st, res = api.request("GET", f"/repos/{user}/{args.repo}/pages/builds/latest")
            if st == 200 and res.get("status") == "built":
                print(f"✓ Pages 构建完成（第 {i + 1} 次轮询）")
                break
            if st == 200 and res.get("status") == "errored":
                print(f"! Pages 构建失败：{res}")
                break
        else:
            print("! 构建轮询超时，稍后手动访问确认")

    # 7. 站点自检
    if not args.dry_run:
        import urllib.request as _u
        ok = False
        for _ in range(12):
            try:
                with _u.urlopen(site, timeout=15) as r:
                    if r.status == 200:
                        ok = True
                        break
            except Exception:
                pass
            time.sleep(5)
        print(f"{'✓' if ok else '!'} 站点自检：{'200 OK' if ok else '暂未返回 200，请手动刷新确认'}（{site}）")

    print("\n===== 上线结果 =====")
    print(f"仓库：https://github.com/{user}/{args.repo}")
    print(f"站点：{site}")
    print(f"仓库设置：{site} 已写入 homepage")
    print("\n下一步：")
    print("  1) 打开站点，用 2–3 个真实仓库验收（含一个你自己的）")
    print("  2) 拿到爱发电商品链接后，替换 docs/app.js 里的 CONFIG.afdianPro / afdianSupport，重新运行本脚本")
    print("  3) 按 launch/runbook.md 第 4 步发帖")
    return 0


if __name__ == "__main__":
    sys.exit(main())
