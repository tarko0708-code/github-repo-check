import { scoreRepo } from './score.js';

/* ============================================================
 * 配置（上线前由组长替换）
 * ============================================================ */
const CONFIG = {
  // 购买页（Pro 解锁码）；换收款方式时只改这两行
  buyPro: './buy.html',
  buySupport: './buy.html',
  // Pro 解锁码（SHA-256）。已发放的码泄露后整体换一批即可。
  proHashes: [
    '033346c6f992e1df39651e2981263bf31a947763b43002fddedd4fe0fc3c7a42', // 测试/自用码 REPOCHECK-2026-PRO
    'e8bfe0dad62173ef2cbd46a17a0bc37d7310dc4f6492fe7c0f042f3f1f2d5599',
    '0167d46ecab68156d482960c8564fb938f432b0bcfb6f019226a3b48b4b5dd79',
    '2eaa76811ff958766124b3377822a755ce664a2c8c021c976d9f4fdb1fe28c44',
    '747201c24c37c5cee92026eb23647ba65091ec8d0f53243243cd65276b612440',
    '008735f325c2fe029db2fc82f2deefc212ee66704adc86e7f5cfbfb8c6f24cd2',
    '3acf6929bf401fa86a992b2e7d4a2c8cd6bd411b16e9e6961176756e62f86372',
    '9e3f6859f90b3d0c8c6fc7a81a7d48be4ad406b91d3dedc5a73d43c7ae00934c',
    'c5028504616a979e176a173ed17e5816b5178e000975ff41b3d1326cc7e8d905',
    '7a3395d1591ca04a989fff545e5adddc41752e6475d07a3a8bad81e19a519fb5',
    '001f50f4b6b0c21d1d5e0888ea55d0322cccc01f96def96f4060af59a0768b2d',
    '9eb870deba3de9329cfca67e8868cade187008faff5519598147dd56a56ceb7d',
    '002b30323a7f49ad915d6da9eaae116ee160f2c8f412668ca479e8383b42d6a8',
    '96dbb52cd241e70ec86f723c3905ca7597356f6683ac8589b9cf49a8adc64786',
    'c0b8bec239517606269fe33485e795937bffb90dea98e24abcb578ff0a0f326a',
    '0653caa26f0aa28a6550f11bda19b8b298e7d65bfd0c56587b2d0537bade91a0',
    '5e8c6cf85fb90d060be50a06dc06af8b7d7325183125bdc93ef6e1b2f5520d3f',
    'e12d518982cbbc3f1b18ea6507b0dcd422447d19cd5fb9b8805aef52371fc379',
    '4549165a96c48df0b0259b9c42e7e0be144a2617384676be4a8e627259850222',
    '736b77c36dc5aeea458a062b8d989fcd75381d393e949992c23f5a0a14cf138e',
    'c0ef8dab856d3af6cfa891b96614f3c70450fe30949084413620c1429ae794db',
  ],
  cacheTtl: 60 * 60 * 1000,
};

const $ = (sel) => document.querySelector(sel);
const paymentReady = () => !CONFIG.buyPro.includes('REPLACE_ME');
const state = { report: null, loading: false, unlocked: false };

/* ============================================================
 * 工具
 * ============================================================ */
function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { el.hidden = true; }, 2200);
}

function setStatus(kind, html) {
  const el = $('#status');
  el.hidden = false;
  el.className = 'status' + (kind === 'error' ? ' error' : '');
  el.innerHTML = kind === 'loading' ? `<span class="spinner"></span>${html}` : html;
}

function clearStatus() { $('#status').hidden = true; }

function fmtNum(n) {
  if (n == null) return '—';
  if (n >= 10000) return (n / 1000).toFixed(1).replace(/\.0$/, '') + 'k';
  return String(n);
}

function parseRepo(input) {
  let s = String(input || '').trim();
  if (!s) return null;
  s = s.replace(/^https?:\/\/(www\.)?github\.com\//i, '')
    .replace(/^git@github\.com:/i, '')
    .replace(/\.git$/i, '')
    .replace(/[?#].*$/, '')
    .replace(/\/+$/, '');
  const parts = s.split('/').filter(Boolean);
  if (parts.length < 2) return null;
  const [owner, name] = parts;
  if (!/^[A-Za-z0-9_.-]+$/.test(owner) || !/^[A-Za-z0-9_.-]+$/.test(name)) return null;
  return { owner, name };
}

/* ============================================================
 * GitHub API（未认证，带 1 小时本地缓存）
 * ============================================================ */
const cache = new Map();

class ApiError extends Error {
  constructor(code, status, resetAt) {
    super(code);
    this.code = code;
    this.status = status;
    this.resetAt = resetAt || 0;
  }
}

async function ghJson(path, accept) {
  const key = path + '|' + (accept || '');
  const hit = cache.get(key);
  if (hit && Date.now() - hit.t < CONFIG.cacheTtl) return hit.v;

  const res = await fetch('https://api.github.com' + path, {
    headers: { Accept: accept || 'application/vnd.github+json' },
  });

  if (res.status === 404) throw new ApiError('not_found', 404);
  if (res.status === 403 || res.status === 429) {
    const resetAt = Number(res.headers.get('x-ratelimit-reset') || 0) * 1000;
    throw new ApiError('rate_limit', res.status, resetAt);
  }
  if (!res.ok) throw new ApiError('http_' + res.status, res.status);

  const v = await res.json();
  cache.set(key, { t: Date.now(), v });
  return v;
}

async function ghRaw(path) {
  const key = path + '|raw';
  const hit = cache.get(key);
  if (hit && Date.now() - hit.t < CONFIG.cacheTtl) return hit.v;
  const res = await fetch('https://api.github.com' + path, {
    headers: { Accept: 'application/vnd.github.raw' },
  });
  if (!res.ok) return '';
  const text = await res.text();
  cache.set(key, { t: Date.now(), v: text });
  return text;
}

/* ============================================================
 * 抓取 + 评分
 * ============================================================ */
async function loadDemoReport() {
  setStatus('loading', '正在加载示例报告（demo 数据，不调用 GitHub API）…');
  const res = await fetch('demo.json', { cache: 'no-store' });
  if (!res.ok) throw new ApiError('demo_missing');
  const ctx = await res.json();
  const report = scoreRepo(ctx);
  report.repo = ctx.repo;
  report.ctx = ctx;
  report.demo = true;
  return report;
}

async function loadReport(input) {
  if (new URLSearchParams(location.search).get('demo')) return loadDemoReport();
  const parsed = parseRepo(input);
  if (!parsed) throw new ApiError('format');
  const { owner, name } = parsed;
  const base = `/repos/${owner}/${encodeURIComponent(name)}`;

  setStatus('loading', `正在体检 <b>${owner}/${name}</b> …`);
  const repo = await ghJson(base);
  const branch = repo.default_branch || 'main';
  const q = `?ref=${encodeURIComponent(branch)}`;

  const settled = await Promise.allSettled([
    ghRaw(`${base}/readme`),
    ghJson(`${base}/contents${q}`),
    ghJson(`${base}/contents/.github/workflows${q}`),
    ghJson(`${base}/releases?per_page=5`),
    ghJson(`${base}/contributors?per_page=100`),
    ghJson(`${base}/commits?per_page=1`),
    ghJson(`${base}/topics`, 'application/vnd.github.mercy-preview+json'),
  ]);
  const val = (i, dflt) => (settled[i].status === 'fulfilled' ? settled[i].value : dflt);
  const root = val(1, []);
  const wf = val(2, []);
  const commits = val(5, []);
  const topics = val(6, {});

  const ctx = {
    repo,
    readme: val(0, '') || '',
    rootNames: Array.isArray(root) ? root.map((f) => f.name) : [],
    workflows: Array.isArray(wf) ? wf.map((f) => f.name) : [],
    releases: val(3, []) || [],
    contributors: val(4, []) || [],
    latestCommitDate: (Array.isArray(commits) && commits[0] && commits[0].commit && commits[0].commit.committer
      ? commits[0].commit.committer.date
      : repo.pushed_at),
    topics: (topics && topics.names) || repo.topics || [],
  };

  const report = scoreRepo(ctx);
  report.repo = repo;
  report.ctx = ctx;
  return report;
}

/* ============================================================
 * 渲染
 * ============================================================ */
function render(report) {
  state.report = report;
  renderHead(report);
  renderDims(report);
  renderIssues(report);
  renderPro(report);
  renderActions(report);
  $('#result').hidden = false;
  clearStatus();
  $('#result').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function looksLikeList(r) {
  const manifestRe = /^(package\.json|pyproject\.toml|setup\.py|requirements\.txt|Cargo\.toml|go\.mod|pom\.xml|build\.gradle|Gemfile|composer\.json|CMakeLists\.txt|Makefile|meson\.build|build\.zig|Package\.swift|deno\.json|Project\.toml|DESCRIPTION|mix\.exs)$/i;
  const hasManifest = (r.ctx.rootNames || []).some((n) => manifestRe.test(n));
  const head = (r.ctx.readme || '').slice(0, 2500);
  const listy = /(awesome|列表|资源汇总|资源合集|合集|精选|收录|周刊|月刊|导航|收藏夹)/i.test(head);
  return listy && !hasManifest;
}

function renderHead(r) {
  const repo = r.repo;
  const pushed = r.ctx.latestCommitDate ? new Date(r.ctx.latestCommitDate) : null;
  const days = pushed ? Math.round((Date.now() - pushed.getTime()) / 86400000) : null;
  $('#report-head').innerHTML = `
    <div class="score-ring" style="--pct:${r.total};--ring-color:${r.color}">
      <div class="score-inner">
        <div class="score-num" style="color:${r.color}">${r.total}</div>
        <div class="score-max">/ 100</div>
      </div>
    </div>
    <div class="head-meta">
      <div class="repo-line">
        <a class="repo-name" href="${repo.html_url}" target="_blank" rel="noopener">${escapeHtml(repo.full_name)}</a>
        <span class="grade-badge" style="color:${r.color}">${r.grade} · ${r.gradeLabel}</span>
      </div>
      <p class="repo-desc">${escapeHtml(repo.description || '（没有仓库简介，这是可发现性的第一处失分）')}</p>
      ${looksLikeList(r) ? `<p class="repo-caveat">看起来是资源列表 / 文档型仓库：安装、测试、依赖等检查项可能不适用，分数只反映通用公开指标。</p>` : ''}
      <div class="repo-facts">
        <span>★ <b>${fmtNum(repo.stargazers_count)}</b></span>
        <span>Fork <b>${fmtNum(repo.forks_count)}</b></span>
        <span>语言 <b>${escapeHtml(repo.language || '—')}</b></span>
        <span>最近提交 <b>${days == null ? '—' : days + ' 天前'}</b></span>
        <span>创建于 <b>${new Date(repo.created_at).toLocaleDateString('zh-CN')}</b></span>
      </div>
    </div>`;
}

function renderDims(r) {
  const locked = !state.unlocked;
  $('#dims').innerHTML = r.dims.map((d) => {
    const pct = Math.round((d.score / d.max) * 100);
    const items = d.items.map((it) => {
      const cls = it.ok ? 'ok' : it.partial ? 'partial' : 'no';
      const mark = it.ok ? '✓' : it.partial ? '~' : '✕';
      return `<div class="check">
        <span class="mark ${cls}">${mark}</span>
        <span>${escapeHtml(it.label)}
          <span class="detail">${escapeHtml(it.detail || '')}</span>
        </span>
      </div>`;
    }).join('');
    return `<div class="dim">
      <div class="dim-top">
        <span class="dim-name">${escapeHtml(d.name)}</span>
        <span class="dim-score">${d.score} / ${d.max}</span>
      </div>
      <div class="bar"><i style="width:${pct}%"></i></div>
      <div class="dim-items">${items}</div>
    </div>`;
  }).join('');
  if (locked) {
    // 免费版也展示检查项，但不给修复方案
  }
}

function renderIssues(r) {
  const free = r.issues.slice(0, 3);
  const rest = r.issues.slice(3);
  const issueHtml = (it, hidden) => {
    const lost = it.points - it.got;
    const sev = lost >= 6 ? 'high' : lost >= 4 ? 'mid' : 'low';
    const sevLabel = sev === 'high' ? '高优先' : sev === 'mid' ? '中优先' : '低优先';
    return `<div class="issue">
      <div class="issue-head">
        <span class="sev ${sev}">${sevLabel}</span>
        <span class="issue-title">${escapeHtml(it.label)}</span>
        <span class="issue-dim">${escapeHtml(it.dim)} · ${it.got}/${it.points}</span>
      </div>
      ${it.detail ? `<p class="issue-detail">${escapeHtml(it.detail)}</p>` : ''}
      ${hidden ? '' : `<p class="issue-fix"><b>怎么改：</b>${escapeHtml(it.fix)}</p>`}
    </div>`;
  };

  const head = r.issues.length
    ? `<h3>最值得修的 ${Math.min(3, r.issues.length)} 个问题</h3>
       <p class="lead">按「失分多少 × 修复难度」排序。修完这三项通常能提升 15–30 分。</p>
       ${free.map((it) => issueHtml(it, false)).join('')}`
    : `<h3>没有发现明显问题 🎉</h3><p class="lead">这个仓库在公开可读性、工程规范与可发现性上都做得不错。</p>`;

  const lockedArea = rest.length
    ? `<div class="locked">
         <div class="blur">${rest.map((it) => issueHtml(it, true)).join('')}</div>
       </div>` : '';

  $('#issues').innerHTML = head + (state.unlocked ? '' : lockedArea);
  if (state.unlocked && rest.length) {
    $('#issues').innerHTML = head + `<h3 style="margin-top:22px">其余 ${rest.length} 个检查项</h3>` +
      rest.map((it) => issueHtml(it, false)).join('');
  }
}

function renderPro(r) {
  const el = $('#pro');
  if (state.unlocked) {
    const buckets = { week1: [], weeks2_4: [], months2_3: [] };
    r.issues.forEach((it) => {
      const lost = it.points - it.got;
      if (lost >= 6) buckets.week1.push(it);
      else if (lost >= 4) buckets.weeks2_4.push(it);
      else buckets.months2_3.push(it);
    });
    const list = (arr) => arr.length
      ? `<ul>${arr.map((i) => `<li>${escapeHtml(i.label)}</li>`).join('')}</ul>`
      : '<ul><li>这一阶段没有必须项</li></ul>';
    el.innerHTML = `
      <h3>✅ Pro 已解锁 · 90 天改进路线</h3>
      <p class="lead">按「对第一印象影响最大」排序，从第 1 周开始做。</p>
      <div class="roadmap">
        <div class="week"><h4>第 1 周 · 止血</h4>${list(buckets.week1)}</div>
        <div class="week"><h4>第 2–4 周 · 补基础</h4>${list(buckets.weeks2_4)}</div>
        <div class="week"><h4>第 2–3 月 · 加分项</h4>${list(buckets.months2_3)}</div>
      </div>
      `;
    return;
  }

  el.innerHTML = `
    <h3>🔒 完整报告（Pro）</h3>
    <p class="lead">免费版给了分数和 Top 3 问题；Pro 解锁其余 ${Math.max(0, r.issues.length - 3)} 项修复方案、90 天排序路线与 PDF 导出。</p>
    <div class="lock-box">
      <p>已购买？输入解锁码（购买页付款后邮件里包含）：</p>
      <div class="code-row">
        <input id="code-input" type="text" placeholder="REPOCHECK-XXXX-XX" spellcheck="false" autocomplete="off">
        <button class="btn" id="unlock-btn" type="button">解锁</button>
      </div>
      <p style="margin-top:12px">${paymentReady()
        ? `<a href="${CONFIG.buyPro}" target="_blank" rel="noopener">前往购买页解锁 Pro（¥19.9，一次买断）</a>`
        : 'Pro 完整报告即将开放，当前版本免费使用。'}</p>
    </div>`;
  $('#unlock-btn').addEventListener('click', tryUnlock);
  $('#code-input').addEventListener('keydown', (e) => { if (e.key === 'Enter') tryUnlock(); });
}

function renderActions(r) {
  $('#actions').innerHTML = `
    <button class="btn" id="card-btn" type="button">生成分享卡（PNG）</button>
    <button class="btn ghost" id="copy-btn" type="button">复制体检文案</button>
    <button class="btn ghost" id="badge-btn" type="button">复制 README 徽章</button>
    ${state.unlocked ? '<button class="btn ghost" id="print-btn" type="button">导出报告 PDF</button>' : ''}
    <button class="btn ghost" id="again-btn" type="button">换个仓库</button>`;
  $('#card-btn').addEventListener('click', () => downloadCard(r));
  $('#copy-btn').addEventListener('click', () => copySummary(r));
  $('#badge-btn').addEventListener('click', () => copyBadge(r));
  const printBtn = $('#print-btn');
  if (printBtn) printBtn.addEventListener('click', () => window.print());
  $('#again-btn').addEventListener('click', () => {
    $('#result').hidden = true;
    $('#repo-input').value = '';
    $('#repo-input').focus();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });
}

/* ============================================================
 * 分享卡（Canvas 1080×1350）
 * ============================================================ */
function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function wrapText(g, text, x, y, maxWidth, lineHeight, maxLines) {
  const chars = Array.from(text);
  let line = '';
  const lines = [];
  for (const ch of chars) {
    const test = line + ch;
    if (g.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = ch;
      if (maxLines && lines.length >= maxLines) break;
    } else {
      line = test;
    }
  }
  if (line && (!maxLines || lines.length < maxLines)) lines.push(line);
  lines.forEach((l, i) => g.fillText(l, x, y + i * lineHeight));
  return lines.length;
}

function buildCard(r) {
  const W = 1080, H = 1350;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  const FONT = '"PingFang SC","Hiragino Sans GB","Microsoft YaHei",system-ui,sans-serif';

  // 背景
  const bg = g.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#0a0f1f');
  bg.addColorStop(0.55, '#0e1530');
  bg.addColorStop(1, '#121a3a');
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);

  const blob = (x, y, rad, color) => {
    const rg = g.createRadialGradient(x, y, 0, x, y, rad);
    rg.addColorStop(0, color);
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = rg;
    g.fillRect(0, 0, W, H);
  };
  blob(120, 80, 520, 'rgba(124,140,255,0.35)');
  blob(980, 1180, 560, 'rgba(52,211,230,0.18)');

  // 顶栏
  g.fillStyle = r.color;
  roundRect(g, 72, 72, 56, 56, 14);
  g.fill();
  g.fillStyle = '#fff';
  g.font = `800 34px ${FONT}`;
  g.textAlign = 'center';
  g.fillText('✓', 100, 112);
  g.textAlign = 'left';
  g.fillStyle = 'rgba(232,236,248,0.92)';
  g.font = `700 30px ${FONT}`;
  g.fillText('仓库体检', 148, 112);
  g.fillStyle = 'rgba(148,160,189,0.85)';
  g.font = `600 22px ${FONT}`;
  g.fillText('RepoCheck', 148, 140);

  g.textAlign = 'right';
  g.fillStyle = 'rgba(148,160,189,0.8)';
  g.font = `400 22px ${FONT}`;
  g.fillText(new Date().toLocaleDateString('zh-CN'), W - 72, 106);
  g.textAlign = 'left';

  // 仓库名
  g.fillStyle = 'rgba(148,160,189,0.9)';
  g.font = `500 24px ${FONT}`;
  g.fillText('GitHub 仓库', 72, 210);
  g.fillStyle = '#ffffff';
  g.font = `800 52px ${FONT}`;
  const nameLines = wrapText(g, r.repo.full_name, 72, 278, W - 144, 62, 2);
  const nameH = nameLines * 62;

  // 分数
  const scoreY = 470;
  g.fillStyle = r.color;
  g.font = `800 190px ${FONT}`;
  g.fillText(String(r.total), 64, scoreY + 150);
  const scoreW = g.measureText(String(r.total)).width;

  g.fillStyle = 'rgba(148,160,189,0.75)';
  g.font = `500 40px ${FONT}`;
  g.fillText('/100', 72 + scoreW + 16, scoreY + 140);

  // 等级胶囊
  const pillX = 72, pillY = scoreY + 190;
  g.fillStyle = 'rgba(255,255,255,0.06)';
  roundRect(g, pillX, pillY, 260, 64, 32);
  g.fill();
  g.strokeStyle = r.color;
  g.lineWidth = 3;
  roundRect(g, pillX, pillY, 260, 64, 32);
  g.stroke();
  g.fillStyle = r.color;
  g.font = `700 30px ${FONT}`;
  g.fillText(`${r.grade} · ${r.gradeLabel}`, pillX + 26, pillY + 42);

  // 五维
  const barX = W - 430, barW = 320;
  let by = 380;
  g.textAlign = 'left';
  r.dims.forEach((d) => {
    g.fillStyle = 'rgba(232,236,248,0.9)';
    g.font = `600 26px ${FONT}`;
    g.fillText(d.name, barX, by);
    g.textAlign = 'right';
    g.fillStyle = 'rgba(148,160,189,0.9)';
    g.font = `500 24px ${FONT}`;
    g.fillText(`${d.score}/${d.max}`, barX + barW, by);
    g.textAlign = 'left';
    g.fillStyle = 'rgba(255,255,255,0.1)';
    roundRect(g, barX, by + 16, barW, 10, 5);
    g.fill();
    const pct = d.score / d.max;
    if (pct > 0) {
      g.fillStyle = r.color;
      roundRect(g, barX, by + 16, Math.max(10, barW * pct), 10, 5);
      g.fill();
    }
    by += 86;
  });

  // 分隔线
  g.strokeStyle = 'rgba(255,255,255,0.1)';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(72, 1080);
  g.lineTo(W - 72, 1080);
  g.stroke();

  // 短板
  g.fillStyle = 'rgba(232,236,248,0.9)';
  g.font = `700 28px ${FONT}`;
  g.fillText('最值得先修的 3 件事', 72, 1132);
  const top = r.issues.slice(0, 3);
  g.font = `400 25px ${FONT}`;
  g.fillStyle = 'rgba(180,192,220,0.95)';
  top.forEach((it, i) => {
    const label = `${i + 1}. ${it.label}`;
    g.fillStyle = 'rgba(180,192,220,0.95)';
    g.font = `400 25px ${FONT}`;
    const shown = Array.from(label).slice(0, 30).join('');
    g.fillText(shown, 72, 1182 + i * 42);
  });

  // 底部
  const url = location.origin + location.pathname;
  g.fillStyle = 'rgba(148,160,189,0.75)';
  g.font = `500 24px ${FONT}`;
  g.fillText('免费体检你的仓库 →', 72, 1300);
  g.fillStyle = 'rgba(124,140,255,1)';
  g.font = `600 24px ${FONT}`;
  g.fillText(url.replace(/^https?:\/\//, ''), 360, 1300);
  return c;
}

function badgeColor(r) {
  return r.total >= 85 ? 'brightgreen' : r.total >= 70 ? 'green' : r.total >= 50 ? 'yellow' : 'red';
}

function badgeUrl(r) {
  const label = encodeURIComponent('RepoCheck');
  const msg = encodeURIComponent(r.total + '/100');
  return `https://img.shields.io/badge/${label}-${msg}-${badgeColor(r)}`;
}

async function downloadCard(r) {
  try {
    const c = buildCard(r);
    c.toBlob((blob) => {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `repocheck-${r.repo.full_name.replace('/', '-')}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      toast('分享卡已生成');
    }, 'image/png');
  } catch (e) {
    console.error(e);
    toast('生成失败，请重试');
  }
}

async function copySummary(r) {
  const top = r.issues.slice(0, 3).map((i) => i.label).join('；');
  const text = `我给 ${r.repo.full_name} 做了个仓库体检：${r.total}/100（${r.grade}）。\n最该先修：${top}\n免费体检你的仓库：${location.origin + location.pathname}`;
  try {
    await navigator.clipboard.writeText(text);
    toast('文案已复制，可直接发帖');
  } catch {
    toast('复制失败，请手动选择');
  }
}

async function copyBadge(r) {
  const md = `[![RepoCheck](${badgeUrl(r)})](${location.origin + location.pathname})`;
  try {
    await navigator.clipboard.writeText(md);
    toast('徽章代码已复制，粘贴到 README 顶部');
  } catch {
    toast('复制失败，请手动复制');
  }
}

/* ============================================================
 * 解锁
 * ============================================================ */
async function sha256hex(str) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function tryUnlock() {
  const input = $('#code-input');
  if (!input) return;
  const code = input.value.trim().toUpperCase();
  if (!code) return toast('请输入解锁码');
  const hash = await sha256hex(code);
  if (CONFIG.proHashes.includes(hash)) {
    state.unlocked = true;
    localStorage.setItem('repocheck.pro', '1');
    toast('已解锁 Pro');
    if (state.report) render(state.report);
  } else {
    toast('解锁码不正确，请检查大小写与连字符');
  }
}

/* ============================================================
 * 事件
 * ============================================================ */
function escapeHtml(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (m) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[m]));
}

async function handleSubmit(e) {
  if (e) e.preventDefault();
  if (state.loading) return;
  const value = $('#repo-input').value;
  const btn = $('#submit-btn');
  state.loading = true;
  btn.disabled = true;
  btn.textContent = '体检中…';
  $('#result').hidden = true;
  try {
    const report = await loadReport(value);
    render(report);
  } catch (err) {
    console.error(err);
    $('#result').hidden = true;
    if (err.code === 'format') {
      setStatus('error', '仓库地址格式不对。输入 <code>owner/repo</code> 或完整 GitHub 链接，例如 <code>duckdb/duckdb</code>。');
    } else if (err.code === 'not_found') {
      setStatus('error', '找不到这个仓库：可能拼写有误，或者它不是公开仓库。');
    } else if (err.code === 'rate_limit') {
      const mins = err.resetAt ? Math.max(1, Math.ceil((err.resetAt - Date.now()) / 60000)) : 10;
      setStatus('error', `GitHub 未登录接口限流了（每小时 60 次）。约 ${mins} 分钟后恢复；已查过的仓库会命中本地缓存。`);
    } else {
      setStatus('error', '请求失败，可能是网络问题或 GitHub 暂时不可用，稍后重试。');
    }
  } finally {
    state.loading = false;
    btn.disabled = false;
    btn.textContent = '开始体检';
  }
}

function boot() {
  if (paymentReady()) {
    $('#buy-support').href = CONFIG.buySupport;
    $('#buy-pro').href = CONFIG.buyPro;
  } else {
    const support = document.querySelector('#support');
    if (support) support.hidden = true;
    const navCta = document.querySelector('.nav-cta');
    if (navCta) navCta.hidden = true;
  }
  state.unlocked = localStorage.getItem('repocheck.pro') === '1';

  $('#repo-form').addEventListener('submit', handleSubmit);
  document.querySelectorAll('[data-repo]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const v = btn.dataset.repo;
      if (v === 'your-name/your-repo') {
        toast('把 your-name/your-repo 换成你自己的仓库');
        return;
      }
      $('#repo-input').value = v;
      handleSubmit();
    });
  });

  const params = new URLSearchParams(location.search);
  if (params.get('demo')) {
    $('#repo-input').value = params.get('repo') || 'demo-user/tiny-tool';
    handleSubmit().then(() => {
      if (params.get('card') && state.report) {
        const canvas = buildCard(state.report);
        canvas.id = 'card-preview';
        canvas.style.cssText = 'width:100%;max-width:380px;border-radius:14px;border:1px solid rgba(255,255,255,.15);margin-top:16px';
        const slot = document.createElement('div');
        slot.className = 'card-slot';
        slot.appendChild(canvas);
        document.querySelector('#actions').after(slot);
      }
    });
    return;
  }
  const q = params.get('repo');
  if (q) {
    $('#repo-input').value = q;
    handleSubmit();
  }
}

boot();
