# 仓库体检 · RepoCheck

[![CI](https://github.com/tarko0708-code/github-repo-check/actions/workflows/ci.yml/badge.svg)](https://github.com/tarko0708-code/github-repo-check/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

> 10 秒给任意公开 GitHub 仓库做一次体检：**五个维度、24 项检查、一份能照着做的改进清单。**
> 纯前端运行，无后端、无账号、无追踪。

**在线使用**：https://tarko0708-code.github.io/github-repo-check/

## 为什么做这个

绝大多数「项目没人看」不是因为代码差，而是因为陌生人在 30 秒内看不到三件事：

1. 它是什么、解决什么问题（README 第一段）；
2. 我能不能在 3 分钟内跑起来（安装/示例）；
3. 它是不是还活着、能不能协作（许可证/CI/最近提交/贡献指南）。

仓库体检把这三点拆成 24 个可自动检测的检查项，并给出每一项的具体改法。它不评价代码质量，只评价**一个陌生人第一次打开这个仓库时的体验**。

## 它检查什么

| 维度 | 分值 | 内容 |
|---|---|---|
| 文档 | 25 | README 完整性、安装/使用章节、代码示例、结构、截图与徽章 |
| 工程 | 25 | 许可证、CI、测试、依赖清单、.gitignore |
| 活跃度 | 20 | 最近提交、提交量、Release、项目年龄 |
| 社区 | 15 | 简介、Topics、贡献者、Stars |
| 可发现性 | 15 | 主页、徽章、docs 目录、CHANGELOG/CONTRIBUTING、一句话简介 |

完整规则与每项权重见 [docs/score-rules.md](docs/score-rules.md)。

## 使用

打开站点，输入 `owner/repo` 或完整 GitHub 链接即可。没有想好查哪个仓库？先看[示例报告](https://tarko0708-code.github.io/github-repo-check/?demo=1)。也可以直接带参数：

```
https://tarko0708-code.github.io/github-repo-check/?repo=duckdb/duckdb
```

## 隐私

- 没有后端，所有请求由你的浏览器直连 `api.github.com`；
- 不上传、不存储任何仓库数据；
- 查询结果只在浏览器内存与 `localStorage` 里缓存 1 小时，用于减少 API 调用；
- 站点不加载任何第三方统计脚本。

## 本地运行

```bash
cd docs
python3 -m http.server 8080
# 打开 http://localhost:8080
```

## 开发

```bash
node tests/score.test.mjs     # 评分引擎单元测试（无需依赖）
python3 tests/test_deploy.py  # 部署脚本端到端测试（本地 mock API，无网络）
```

- `docs/score.js`：纯函数评分引擎（浏览器 / Node 通用，零依赖）
- `docs/app.js`：界面、GitHub API 抓取、分享卡渲染
- `docs/index.html` / `docs/styles.css`：静态页面

## 已知限制

- 只支持公开仓库；私有仓库无法访问；
- GitHub 未登录 API 限流为每小时 60 次/IP，站点已做缓存与友好提示；
- 评分反映「公开可读性与可协作性」，不等于代码质量；
- 目前只支持 GitHub，不支持 Gitee / GitLab。

## 版本与后续

当前 v0.1 完全免费：总分、五维分数、全部检查项状态、Top 3 问题与修复建议、分享卡。

Pro（已上线）：
- 全部检查项修复方案、90 天改进路线、PDF 导出：https://afdian.com/item/ed6bca9cf17811f18722525400c8052f（¥19.9）

规划中：
- 人工深度诊断：体检报告 + README 重写 + 结构优化建议

如果你希望它长期维护，可以先在 Issue 里提需求；付费入口开放后会在这里更新。

## 支持本项目

如果这个工具帮你省了时间，可以在爱发电支持维护，或购买 Pro 解锁完整报告：

- 爱发电主页：https://afdian.com/a/tarkio
- Pro 解锁码（¥19.9，一次买断）：https://afdian.com/item/ed6bca9cf17811f18722525400c8052f

支持会用于维护检查项、更新评分规则与站点成本。

## 免责声明

非 GitHub 官方工具。评分算法公开可复核，欢迎在 Issue 里指出误判。

## License

[MIT](LICENSE)
