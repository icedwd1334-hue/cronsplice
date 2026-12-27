<h1 align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/wordmark-dark.png"><img src="docs/wordmark.png" width="190" alt="CronSplice"></picture></h1>

<p align="center"><strong>找出能让 GitHub Actions 少排队的 cron 改动。</strong><br>
用真实作业记录比较错峰与扩容，逐个查看收益，导出可用于 PR 的审查摘要。</p>

<p align="center"><a href="index.html"><strong>离线应用</strong></a> &nbsp;·&nbsp; <a href="docs/walkthrough.mp4">25 秒演示</a> &nbsp;·&nbsp; <a href="docs/optimizer.md">算法与复算</a> &nbsp;·&nbsp; <a href="README.md">English</a></p>

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/preview.png">
  <img src="docs/demo.gif" width="100%" alt="OpenTelemetry 作业回放。两个工作流错峰后，单槽模拟累计等待减少 81.0%，最长等待减少 88.9%。">
</picture>

**调整两个工作流，模拟累计等待减少 45 分钟。** 在 [OpenTelemetry 的 310 个验证作业](docs/optimizer.md)中，单槽模拟累计等待减少 **81.0%**（3,338 → 635 秒），最长等待减少 **88.9%**（497 → 55 秒）。19 个作业少等了，其他 291 个保持不变。

## 30 秒亲手验证

**浏览器**　打开 [index.html](index.html) 的 GitHub 文件页，点击 **Download raw file**，下载后直接打开。切换 **Total wait** 和 **Longest wait**，查看两项指标的变化。把鼠标移到第一个作业上，可看到它在模拟中少等了 8 分 03 秒。[查看首页截图](docs/optimize.png)

**命令行**　在源码目录用 Node.js 20 或以上版本运行，无需安装依赖、联网或配置令牌。

```sh
node bin/cronsplice.js optimize
```

```text
Simulated total wait   3338 s → 635 s
Longest wait           497 s → 55 s
One extra slot         203 s (original timing)
19 shorter · 0 longer · 291 unchanged
  +2 min   Monitor pull request dashboard
  -5 min   Central instruction audit
```

**把结果带进 PR。** 打开 [Export review](docs/review.png)，在同一份摘要里核对两项改动及其收益。可以复制 Markdown 到 PR，也可以下载包含对比表和模拟条件的文件。

[样本](examples/history/shared-workflows.json)包含 928 个真实作业。CronSplice 用较早的 378 次运行选择偏移量，再用后续 190 次运行验证。后者实测累计等待 2,199 秒。上面的降幅来自固定执行时长的模拟对比，未在上游部署。[复算与模型边界](docs/optimizer.md)

## 使用自己的仓库

将 `OWNER/REPO` 换成仓库名，按实际容量调整执行槽数，最后一行指向本地项目目录。

```sh
node bin/cronsplice.js collect OWNER/REPO --runs 40 > jobs.json
node bin/cronsplice.js optimize jobs.json --slots 2 --markdown > review.md
node bin/cronsplice.js optimize jobs.json --slots 2 --workflows ../project/.github/workflows
```

只有 `collect` 访问 GitHub。私有仓库通过环境变量 `GH_TOKEN` 提供 Actions 只读权限。把 `jobs.json` 导入 **Use my data**，或直接用命令行。请核对配置和历史记录对应的排程，避免公开本地导出文件。Windows PowerShell 5.1 请用 `| Out-File -Encoding utf8 文件名` 保存 JSON 和 Markdown。

**准备审查补丁时**，`--workflows` 会把搜索限定在可编辑的触发器上。加上 `--patch` 即可输出差异。如果任何验证作业等得更久，或者新排程在 30 天日历中超过每分钟一次的限制，工具会拒绝输出补丁。[补丁约束](docs/optimizer.md) · [部署前后对照](docs/history.md)

## 还能优化什么

我们复核了 [OpenTelemetry 公开数据](https://github.com/open-telemetry/shared-workflows/tree/4f99d8abb8aff08a34b7df83f92d426c32043acc/jobs)中 73 个仓库的 **5,050 个已分配运行器的定时作业**。这批数据可以用来评估运行器容量和重复失败的代价。只有工作流 YAML 时，也能直接审查排程。

| 真实样本 | 回放结果 |
| --- | --- |
| [Collector 负载测试](examples/history/opentelemetry-collector-contrib.json) | 在 32 个留出作业上多加一个槽位，模拟累计等待减少 **53.8%**。 |
| [pip 排程](docs/audit.png) | 把每周一次的重定向更新推迟一分钟，消除[六月日历](docs/cases.zh-CN.md)里**全部 5 个超限分钟**，保留 45 次计划触发。 |
| [规范链接更新](examples/history/semantic-conventions.json) | 同一提交下连续失败两次后跳过下一次，可少执行 23 个失败作业，共 **181 秒**。将来仍可能漏掉恢复成功的作业。 |

队列模型固定执行时长，未计入外部负载。未向上游部署改动，无法由此推算实际账单节省。执行 `npm run evidence` 复算历史数据，或运行 `npm run cases` 检查[六个项目的 121 份配置](docs/cases.zh-CN.md)。

## 用在日常审查中

| 任务 | 入口 |
| --- | --- |
| 在 PR 中拦截新增或加重的冲突 | [只读审查流程](.github/workflows/schedule-review.yml) · [复合 Action](action.yml) |
| 核对跨时区排程、并发策略和挂起任务 | [Kubernetes CronJob](docs/kubernetes.md) · [日历截图](docs/kubernetes.png) |
| 根据运行时长规划容量，检查任务变慢的影响 | [Crontab 指南](docs/guide.md) · [负载图](docs/planner.png) |

[审查 YAML 和触发条件](docs/workflows.md) · 日历搜索最多支持 100 条规则、31 天。应用补丁前请检查业务截止时间和依赖关系。[求解边界](docs/solver.md) · [基准测试](docs/benchmark.md) · [参与开发](CONTRIBUTING.md) · [第三方声明](THIRD_PARTY.md) · [MIT](LICENSE)
