# Contributing

欢迎提 Issue 指出误判、补充检查项，或修 bug。

## 提 Issue

- 评分误判：请附仓库链接、当前得分、你期望的判定与理由；
- 新检查项：请说明「它为什么影响陌生人的第一印象」，以及能否用 GitHub 公共 API 自动判定；
- 功能建议：先看 `CHANGELOG.md` 的 Roadmap。

## 提 PR

1. Fork 并新建分支：`fix/xxx` 或 `feat/xxx`；
2. 评分逻辑改动必须同时更新 `docs/score-rules.md` 与 `tests/score.test.mjs`；
3. 本地跑通：

```bash
node tests/score.test.mjs
```

4. PR 描述里写清「改了什么、为什么、怎么验证」。

## 代码结构

```
docs/
  index.html   页面结构
  styles.css   样式
  app.js       API 抓取 + 渲染 + 分享卡
  score.js     纯函数评分引擎（无依赖，Node 可直接 import）
tests/
  score.test.mjs
```

## 原则

- 不引入后端、不引入追踪脚本、不收集用户数据；
- 不为了「好卖」而给付费用户改分；
- 评分规则公开可复核。
