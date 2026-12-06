import { scoreRepo, gradeOf, DIMENSIONS } from '../docs/score.js';
import assert from 'node:assert';

const now = new Date();
const daysAgo = (d) => new Date(now.getTime() - d * 86400000).toISOString();

// 一个“好仓库”
const good = {
  repo: {
    full_name: 'acme/good-tool',
    html_url: 'https://github.com/acme/good-tool',
    description: 'A tiny CLI that formats JSON from stdin, fast.',
    stargazers_count: 420,
    forks_count: 42,
    language: 'TypeScript',
    license: { spdx_id: 'MIT' },
    topics: ['cli', 'json', 'typescript'],
    homepage: 'https://acme.dev/good-tool',
    pushed_at: daysAgo(3),
    created_at: daysAgo(400),
    default_branch: 'main',
  },
  readme: `# good-tool\n\n一个很快的 JSON 格式化 CLI，支持 stdin 与文件输入。\n\n## 安装\n\n\`\`\`bash\nnpm i -g good-tool\n\`\`\`\n\n## 快速开始\n\n\`\`\`bash\ngood-tool data.json\n\`\`\`\n\n![demo](https://img.shields.io/badge/build-passing-brightgreen)\n\n## 示例\n\n\`\`\`ts\nimport { format } from 'good-tool';\n\`\`\`\n\n## 常见问题\n\n暂无。\n\n${'更多说明。'.repeat(120)}\n`,
  rootNames: ['README.md', 'LICENSE', 'package.json', '.gitignore', 'tests', 'docs', 'CHANGELOG.md'],
  workflows: ['ci.yml'],
  releases: [{ tag_name: 'v2.1.0', published_at: daysAgo(20) }],
  contributors: [
    { login: 'a', contributions: 120 },
    { login: 'b', contributions: 30 },
  ],
  latestCommitDate: daysAgo(3),
  topics: ['cli', 'json', 'typescript'],
};

// 一个“烂尾仓库”
const bad = {
  repo: {
    full_name: 'me/lost-project',
    html_url: 'https://github.com/me/lost-project',
    description: '',
    stargazers_count: 0,
    forks_count: 0,
    language: null,
    license: null,
    topics: [],
    homepage: null,
    pushed_at: daysAgo(900),
    created_at: daysAgo(1000),
    default_branch: 'main',
  },
  readme: '',
  rootNames: ['main.py'],
  workflows: [],
  releases: [],
  contributors: [{ login: 'me', contributions: 3 }],
  latestCommitDate: daysAgo(900),
  topics: [],
};

const rGood = scoreRepo(good);
const rBad = scoreRepo(bad);

console.log('good:', rGood.total, rGood.grade, 'top issues:', rGood.issues.slice(0, 3).map((i) => i.label));
console.log('bad :', rBad.total, rBad.grade, 'issues:', rBad.issues.length);

// 结构完整性
assert.strictEqual(rGood.dims.length, 5);
assert.strictEqual(rGood.dims.reduce((a, d) => a + d.max, 0), 100);
assert.ok(rGood.total > 70, `好仓库应 >70，实际 ${rGood.total}`);
assert.ok(rBad.total < 40, `烂尾仓库应 <40，实际 ${rBad.total}`);
assert.ok(rGood.issues.every((i) => i.got < i.points));
assert.ok(rGood.passed.length > 10, '好仓库通过项应足够多');

// 边界：空上下文不崩溃
const empty = scoreRepo({ repo: {}, readme: '', rootNames: [], workflows: [], releases: [], contributors: [], topics: [] });
assert.strictEqual(empty.total, 0);
assert.ok(empty.issues.length === empty.dims.flatMap((d) => d.items).length);

// 等级边界
assert.strictEqual(gradeOf(85).grade, 'A');
assert.strictEqual(gradeOf(84).grade, 'B');
assert.strictEqual(gradeOf(70).grade, 'B');
assert.strictEqual(gradeOf(69).grade, 'C');
assert.strictEqual(gradeOf(50).grade, 'C');
assert.strictEqual(gradeOf(49).grade, 'D');

// 检查项总数
const totalItems = DIMENSIONS.flatMap((d) => d.items).length;
assert.strictEqual(totalItems, 24);

console.log('ALL TESTS PASSED (24 checks)');
