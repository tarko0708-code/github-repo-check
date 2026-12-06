/**
 * RepoCheck 评分引擎（纯函数，无依赖，可在浏览器与 Node 中运行）
 *
 * 输入 ctx（全部来自 GitHub 公共 API，缺省时按 0 分处理，不抛异常）：
 *   repo            GET /repos/{owner}/{repo}
 *   readme          GET /repos/{owner}/{repo}/readme（raw markdown 文本）
 *   rootNames       根目录文件名数组
 *   workflows       .github/workflows 下的文件名数组
 *   releases        /releases?per_page=5
 *   contributors    /contributors?per_page=100
 *   topics          仓库 topics 字符串数组
 *   latestCommitDate 最新提交时间（ISO 字符串）
 */

const DAY = 24 * 60 * 60 * 1000;

const has = (ctx, re) => ctx.rootNames.some((n) => re.test(n));
const daysSince = (iso) => {
  if (!iso) return Infinity;
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return Infinity;
  return (Date.now() - t) / DAY;
};
const cjkCount = (s) => (s.match(/[\u4e00-\u9fff]/g) || []).length;

function firstParagraph(readme) {
  const text = readme.replace(/^---[\s\S]*?---\s*/m, '');
  const lines = text.split('\n');
  let buf = [];
  for (const raw of lines) {
    let line = raw.trim();
    if (!line) {
      if (buf.length) break;
      continue;
    }
    if (/^#{1,6}\s/.test(line)) {
      if (buf.length) break;
      continue;
    }
    if (/^<[^>]+>$/.test(line) || /^<\/?[a-z]/i.test(line)) continue;   // 纯 HTML 标签行
    if (/^!\[[^\]]*\]\([^)]*\)$/.test(line)) continue;               // 纯图片行
    if (/^\[!\[.*$/.test(line)) continue;                                // 纯徽章行
    if (/^\|/.test(line)) continue;                                      // 表格
    line = line.replace(/<[^>]+>/g, '').trim();                            // 去掉行内 HTML
    if (line.length < 4) continue;
    buf.push(line);
    if (buf.join(' ').length > 500) break;
  }
  return buf.join(' ').trim();
}

export const DIMENSIONS = [
  {
    key: 'docs',
    name: '文档',
    max: 25,
    items: [
      {
        id: 'readme',
        label: '仓库有 README',
        points: 6,
        check: (c) => (c.readme.trim().length > 0 ? 6 : 0),
        detail: (c) => (c.readme.trim().length > 0 ? `已检测到 README（${c.readme.length} 字符）` : '根目录没有 README'),
        fix: '在仓库根目录添加 README.md，第一段用一句话说清「这是什么、解决什么问题」。',
      },
      {
        id: 'readme-length',
        label: 'README 内容充实（≥ 1200 字符）',
        points: 4,
        check: (c) => (c.readme.replace(/\s/g, '').length >= 1200 ? 4 : 0),
        detail: (c) => `当前约 ${c.readme.replace(/\s/g, '').length} 字符`,
        fix: '补齐「它是什么 / 为什么用它 / 怎么装 / 怎么用 / 示例 / 常见问题」六块内容，目标 1200 字符以上。',
      },
      {
        id: 'sections',
        label: '有安装 / 快速开始 / 使用章节',
        points: 5,
        check: (c) => /(^|\n)#{1,6}\s*(安装|安装方法|快速开始|快速上手|使用方法|用法|install|installation|quick ?start|getting started|usage)/i.test(c.readme) ? 5 : 0,
        detail: () => '自动识别 README 中的章节标题',
        fix: '加「## 安装」「## 快速开始」两节；安装命令用代码块，三行以内能跑通。',
      },
      {
        id: 'code-block',
        label: '有可复制的代码示例',
        points: 4,
        check: (c) => /```/.test(c.readme) ? 4 : 0,
        detail: () => 'README 中是否包含围栏代码块',
        fix: '至少给一段可直接粘贴运行的命令或代码，并注明运行环境。',
      },
      {
        id: 'headings',
        label: '结构清晰（≥ 4 个标题）',
        points: 3,
        check: (c) => ((c.readme.match(/^#{1,6}\s/gm) || []).length >= 4 ? 3 : 0),
        detail: (c) => `检测到 ${(c.readme.match(/^#{1,6}\s/gm) || []).length} 个标题`,
        fix: '用二级标题把长 README 切成若干节，并加一个目录（TOC）。',
      },
      {
        id: 'visual',
        label: '有截图 / 演示图',
        points: 3,
        check: (c) =>
          /!\[[^\]]*\]\((?!https?:\/\/(img\.shields\.io|badgen\.net|badge\.fury\.io))/i.test(c.readme) ? 3 : 0,
        detail: (c) => {
          const img = /!\[[^\]]*\]\((?!https?:\/\/(img\.shields\.io|badgen\.net|badge\.fury\.io))/i.test(c.readme);
          const badge = /img\.shields\.io|badgen\.net|badge\.fury\.io/i.test(c.readme);
          if (img) return '检测到截图或演示图';
          return badge ? '只有徽章，没有真实截图' : '未检测到截图或演示图';
        },
        fix: '放一张真实界面截图或 GIF 演示（徽章不算演示）；没有截图的工具类项目转化率明显更低。',
      },
    ],
  },
  {
    key: 'eng',
    name: '工程',
    max: 25,
    items: [
      {
        id: 'license',
        label: '有开源许可证',
        points: 7,
        check: (c) => (c.repo.license || has(c, /^LICEN[CS]E/i) ? 7 : 0),
        detail: (c) => (c.repo.license ? `许可证：${c.repo.license.spdx_id || c.repo.license.name}` : '未检测到 LICENSE 文件'),
        fix: '加一个 LICENSE 文件（MIT / Apache-2.0 / GPL-3.0 按需选）。没有许可证 = 默认保留所有权利，别人不敢用。',
      },
      {
        id: 'ci',
        label: '配置了 CI（GitHub Actions 等）',
        points: 6,
        check: (c) => (c.workflows.length > 0 ? 6 : 0),
        detail: (c) => (c.workflows.length ? `检测到 ${c.workflows.length} 个 workflow` : '未检测到 .github/workflows'),
        fix: '加一个最小 workflow：push 时跑 lint + 测试，并在 README 放构建徽章。',
      },
      {
        id: 'tests',
        label: '有测试目录 / 测试文件',
        points: 5,
        check: (c) => (has(c, /^(tests?|__tests__|spec|e2e|cypress)$/i) || c.rootNames.some((n) => /\.(test|spec)\./) ? 5 : 0),
        detail: () => '检查根目录测试目录或 *.test.* / *.spec.* 文件',
        fix: '哪怕只写 3 个核心函数的测试，也把 tests/ 目录和运行命令写进 README。',
      },
      {
        id: 'manifest',
        label: '有依赖 / 构建清单',
        points: 4,
        check: (c) => (has(c, /^(package\.json|pyproject\.toml|setup\.py|requirements\.txt|Cargo\.toml|go\.mod|pom\.xml|build\.gradle|Gemfile|composer\.json|CMakeLists\.txt|Makefile|meson\.build|build\.zig|Package\.swift|deno\.json|Project\.toml|DESCRIPTION|mix\.exs)$/i) ? 4 : 0),
        detail: () => '检查 package.json / pyproject.toml / Cargo.toml / go.mod 等',
        fix: '把依赖声明文件提交进仓库（package.json、pyproject.toml、go.mod 等），锁定版本。',
      },
      {
        id: 'gitignore',
        label: '有 .gitignore',
        points: 3,
        check: (c) => has(c, /^\.gitignore$/) ? 3 : 0,
        detail: () => '检查是否存在 .gitignore',
        fix: '加 .gitignore，避免把 node_modules、构建产物、密钥文件提交上去。',
      },
    ],
  },
  {
    key: 'activity',
    name: '活跃度',
    max: 20,
    items: [
      {
        id: 'push',
        label: '最近 90 天有提交',
        points: 10,
        check: (c) => {
          const d = daysSince(c.latestCommitDate || c.repo.pushed_at);
          if (d <= 30) return 10;
          if (d <= 90) return 8;
          if (d <= 180) return 5;
          if (d <= 365) return 2;
          return 0;
        },
        detail: (c) => {
          const d = daysSince(c.latestCommitDate || c.repo.pushed_at);
          return Number.isFinite(d) ? `最近一次提交在 ${Math.round(d)} 天前` : '无法获取最近提交时间';
        },
        fix: '如果你还在维护，保持每月至少一次有意义的提交；已归档的项目请在 README 顶部写明「已停止维护」。',
      },
      {
        id: 'commits',
        label: '累计提交量（贡献者合计 ≥ 50）',
        points: 4,
        check: (c) => {
          const total = (c.contributors || []).reduce((a, b) => a + (b.contributions || 0), 0);
          if (total >= 50) return 4;
          if (total >= 10) return 3;
          if (total >= 1) return 1;
          return 0;
        },
        detail: (c) => {
          const total = (c.contributors || []).reduce((a, b) => a + (b.contributions || 0), 0);
          return `前 100 位贡献者合计约 ${total} 次提交`;
        },
        fix: '项目太小不必刷提交量；把开发过程拆成可读的小提交，对后来者更友好。',
      },
      {
        id: 'recent-release',
        label: '近一年发过 Release',
        points: 3,
        check: (c) => (c.releases && c.releases[0] && daysSince(c.releases[0].published_at || c.releases[0].created_at) <= 365 ? 3 : 0),
        detail: (c) => (c.releases && c.releases[0] ? `最近版本：${c.releases[0].tag_name}` : '未发现 Release'),
        fix: '用 Release 发布里程碑版本，写清变更点；用户更愿意下载有版本号的产物。',
      },
      {
        id: 'age',
        label: '项目已运行 ≥ 6 个月',
        points: 3,
        check: (c) => {
          const d = daysSince(c.repo.created_at);
          return Number.isFinite(d) && d >= 180 ? 3 : 0;
        },
        detail: (c) => {
          const d = daysSince(c.repo.created_at);
          return Number.isFinite(d) ? `项目创建于 ${new Date(c.repo.created_at).toLocaleDateString('zh-CN')}（${Math.round(d / 30)} 个月）` : '';
        },
        fix: '新项目不必着急；持续 3–6 个月的稳定提交本身就是最强的可信度信号。',
      },
    ],
  },
  {
    key: 'community',
    name: '社区',
    max: 15,
    items: [
      {
        id: 'description',
        label: '有仓库简介（Description）',
        points: 4,
        check: (c) => ((c.repo.description || '').trim().length >= 8 ? 4 : 0),
        detail: (c) => (c.repo.description ? `简介：${c.repo.description}` : '仓库简介为空'),
        fix: '在仓库首页右侧 About 里填一句话简介（含核心关键词），它会出现在搜索与分享卡片上。',
      },
      {
        id: 'topics',
        label: '设置了 Topics（≥ 3 个）',
        points: 4,
        check: (c) => ((c.topics || []).length >= 3 ? 4 : 0),
        detail: (c) => ((c.topics || []).length ? `Topics：${c.topics.join(', ')}` : '未设置 Topics'),
        fix: '添加 3–8 个精准 Topics（语言 + 领域 + 场景），GitHub 搜索会按 Topics 归类。',
      },
      {
        id: 'contributors',
        label: '有 2 位及以上贡献者',
        points: 3,
        check: (c) => ((c.contributors || []).length >= 2 ? 3 : 0),
        detail: (c) => `检测到 ${(c.contributors || []).length} 位贡献者`,
        fix: '把 issue 标成 good first issue，吸引第一位外部贡献者；多人项目比单人项目更可信。',
      },
      {
        id: 'stars',
        label: '有基础关注度（Stars）',
        points: 4,
        check: (c) => {
          const s = c.repo.stargazers_count || 0;
          if (s >= 100) return 4;
          if (s >= 10) return 3;
          if (s >= 1) return 2;
          return 0;
        },
        detail: (c) => `当前 ${c.repo.stargazers_count || 0} stars`,
        fix: '不要刷星；把项目发到 1–2 个真正相关的社区，让人因为「有用」而 star。',
      },
    ],
  },
  {
    key: 'discover',
    name: '可发现性',
    max: 15,
    items: [
      {
        id: 'homepage',
        label: '有项目主页 / 文档链接',
        points: 3,
        check: (c) => !!c.repo.homepage,
        detail: (c) => (c.repo.homepage ? `主页：${c.repo.homepage}` : '未设置 Homepage'),
        fix: '用 GitHub Pages 搭一个一页式文档或演示页，并填到 About 的 Website 里。',
      },
      {
        id: 'badges',
        label: 'README 有构建 / 版本徽章',
        points: 3,
        check: (c) => /img\.shields\.io|badgen\.net|badge\.fury\.io/i.test(c.readme) ? 3 : 0,
        detail: () => '检查 shields.io 等徽章服务的使用',
        fix: '加 1–3 个真实徽章（CI 状态、最新版本、许可证），这是「活着」的最快信号。',
      },
      {
        id: 'docs-dir',
        label: '有 docs / 示例目录',
        points: 3,
        check: (c) => has(c, /^(docs?|examples?|demo|samples?|website)$/i) ? 3 : 0,
        detail: () => '检查根目录 docs/ examples/ demo/ 等',
        fix: '把长文档拆到 docs/，README 只留「一句话 + 安装 + 3 分钟示例 + 链接」。',
      },
      {
        id: 'changelog',
        label: '有 CHANGELOG / CONTRIBUTING / 行为准则',
        points: 3,
        check: (c) => has(c, /^(CHANGELOG|CHANGES|HISTORY|CONTRIBUTING|CODE_OF_CONDUCT)(\.(md|rst|txt))?$/i) ? 3 : 0,
        detail: () => '检查 CHANGELOG / CONTRIBUTING / CODE_OF_CONDUCT',
        fix: '加 CHANGELOG.md 与 CONTRIBUTING.md；写清怎么提 issue、怎么跑测试、怎么发 PR。',
      },
      {
        id: 'intro',
        label: 'README 开头有一句话简介（20–500 字）',
        points: 3,
        check: (c) => {
          const p = firstParagraph(c.readme);
          return p.length >= 20 && p.length <= 500 ? 3 : 0;
        },
        detail: (c) => {
          const p = firstParagraph(c.readme);
          return p ? `开头段落约 ${p.length} 字` : '未识别到开头简介段落';
        },
        fix: 'README 第一段（标题下）用 20–400 字说清：给谁用、解决什么问题、和同类有什么不同。',
      },
    ],
  },
];

export function gradeOf(total) {
  if (total >= 85) return { grade: 'A', label: '优秀', color: '#22c55e' };
  if (total >= 70) return { grade: 'B', label: '良好', color: '#84cc16' };
  if (total >= 50) return { grade: 'C', label: '及格', color: '#f59e0b' };
  return { grade: 'D', label: '待改进', color: '#ef4444' };
}

/**
 * @returns {{total:number, grade:string, gradeLabel:string, color:string,
 *            dims:Array, issues:Array, passed:Array}}
 */
export function scoreRepo(ctx) {
  const dims = DIMENSIONS.map((dim) => {
    const items = dim.items.map((it) => {
      let got = 0;
      try {
        got = Math.max(0, Math.min(it.points, Number(it.check(ctx)) || 0));
      } catch {
        got = 0;
      }
      return {
        id: it.id,
        label: it.label,
        points: it.points,
        got,
        ok: got >= it.points,
        partial: got > 0 && got < it.points,
        detail: safeDetail(it, ctx),
        fix: it.fix,
      };
    });
    const score = items.reduce((a, b) => a + b.got, 0);
    return { key: dim.key, name: dim.name, max: dim.max, score, items };
  });

  const total = dims.reduce((a, b) => a + b.score, 0);
  const g = gradeOf(total);
  const issues = dims
    .flatMap((d) => d.items.filter((i) => !i.ok).map((i) => ({ ...i, dim: d.name, dimKey: d.key })))
    .sort((a, b) => b.points - b.got - (a.points - a.got) || b.points - a.points);

  return {
    total,
    grade: g.grade,
    gradeLabel: g.label,
    color: g.color,
    dims,
    issues,
    passed: dims.flatMap((d) => d.items.filter((i) => i.ok)),
  };
}

function safeDetail(it, ctx) {
  try {
    return typeof it.detail === 'function' ? it.detail(ctx) || '' : '';
  } catch {
    return '';
  }
}

export const __test__ = { firstParagraph, daysSince, cjkCount };
