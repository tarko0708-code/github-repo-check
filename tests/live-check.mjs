/**
 * 真实仓库冒烟测试：用 GitHub 公共 API 抓取数据 → 跑评分 → 打印结果
 * 用法：node tests/live-check.mjs duckdb/duckdb 521xueweihan/HelloGitHub
 * 注意：未认证 API 限额 60 次/小时/IP，每个仓库约 8 次请求。
 */
import { scoreRepo } from '../docs/score.js';

const targets = process.argv.slice(2);
if (!targets.length) {
  targets.push('duckdb/duckdb', '521xueweihan/HelloGitHub', 'tiangolo/fastapi');
}

const API = 'https://api.github.com';
const H = { Accept: 'application/vnd.github+json', 'User-Agent': 'repo-check-smoke' };

async function j(path, accept) {
  const res = await fetch(API + path, { headers: accept ? { ...H, Accept: accept } : H });
  if (!res.ok) throw new Error(`${path} -> ${res.status}`);
  return res.json();
}
async function raw(path) {
  const res = await fetch(API + path, { headers: { 'User-Agent': 'repo-check-smoke', Accept: 'application/vnd.github.raw' } });
  return res.ok ? res.text() : '';
}

async function check(full) {
  const [owner, name] = full.split('/');
  const base = `/repos/${owner}/${name}`;
  const repo = await j(base);
  const branch = repo.default_branch || 'main';
  const q = `?ref=${encodeURIComponent(branch)}`;
  const [readme, root, wf, releases, contributors, commits, topics] = await Promise.all([
    raw(`${base}/readme`),
    j(`${base}/contents${q}`),
    j(`${base}/contents/.github/workflows${q}`).catch(() => []),
    j(`${base}/releases?per_page=5`),
    j(`${base}/contributors?per_page=100`).catch(() => []),
    j(`${base}/commits?per_page=1`),
    j(`${base}/topics`, 'application/vnd.github.mercy-preview+json').catch(() => ({ names: [] })),
  ]);

  const ctx = {
    repo,
    readme,
    rootNames: Array.isArray(root) ? root.map((f) => f.name) : [],
    workflows: Array.isArray(wf) ? wf.map((f) => f.name) : [],
    releases,
    contributors,
    latestCommitDate: commits[0]?.commit?.committer?.date || repo.pushed_at,
    topics: topics.names || repo.topics || [],
  };
  const r = scoreRepo(ctx);
  return {
    repo: full,
    stars: repo.stargazers_count,
    score: r.total,
    grade: r.grade,
    dims: Object.fromEntries(r.dims.map((d) => [d.name, `${d.score}/${d.max}`])),
    topIssues: r.issues.slice(0, 3).map((i) => i.label),
    issueCount: r.issues.length,
  };
}

const out = [];
for (const t of targets) {
  try {
    const r = await check(t);
    out.push(r);
    console.log(JSON.stringify(r));
  } catch (e) {
    out.push({ repo: t, error: String(e.message || e) });
    console.log(JSON.stringify({ repo: t, error: String(e.message || e) }));
  }
}
console.log('---SUMMARY---');
console.log(JSON.stringify(out, null, 2));
