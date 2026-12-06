# Changelog

本项目遵循 [Semantic Versioning](https://semver.org/lang/zh-CN/)。

## [Unreleased]

## [0.1.2] - 2026-12-06

### Added
- 部署脚本端到端测试 `tests/test_deploy.py`（本地 mock GitHub API，覆盖建仓/上传/topics/Pages/站点自检/二次幂等更新）
- GitHub Actions CI（评分引擎单测 + 部署流程测试）
- `package.json`（`npm test` / `npm run test:deploy`）
- README 徽章改为免费功能（复制 `shields.io` 静态徽章，促进传播）

### Changed
- Pro 权益收敛为：全部检查项修复方案、90 天路线、PDF 导出

## [0.1.1] - 2026-12-06

### Added
- `?demo=1` 示例报告（内置 fixture，不调用 GitHub API，可用于离线预览与截图）

### Fixed
- 「有截图/演示图」不再把 shields 徽章算作演示图，避免与「README 有徽章」重复计分
- 报告页操作按钮在窄屏下被分享卡撑高的问题

## [0.1.0] - 2026-12-06

### Added
- 五维 24 项仓库体检评分引擎（`docs/score.js`）
- 静态站点：仓库地址解析、GitHub 公共 API 抓取、结果渲染、错误与限流提示
- 分享卡生成（Canvas 1080×1350 PNG，含站点水印）
- Pro 解锁码机制：全部检查项修复方案、90 天改进路线、README 徽章、PDF 导出
- 评分规则公开文档（`docs/score-rules.md`）
- 零依赖单元测试（`node tests/score.test.mjs`）
