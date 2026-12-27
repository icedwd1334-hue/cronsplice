# 真实开源项目回放

[返回项目首页](../README.zh-CN.md) · [English](cases.md) · [作业级数据口径](history.md)

我们读取下表中固定提交的 **121 份 YAML 文件、27 条定时规则**，将每个仓库单独放到 2026 年 6 月 UTC 日历上回放。测试策略为每个仓库每分钟最多一条计划触发，每条允许在同一小时内偏移最多 5 分钟。这是为验证工具设定的严格策略，GitHub 本身允许并发。

| 固定版本来源 | 文件数 | 规则数 | 计划触发次数 | 超限分钟数，原排程 → 建议方案 | 改动规则 |
| --- | ---: | ---: | ---: | ---: | ---: |
| [cli/cli](https://github.com/cli/cli/tree/0c8853fe5d5b5ec65e967daaf026b1f8ea130771/.github/workflows) | 15 | 9 | 2,315 | 34 → 0 | 2 |
| [pypa/pip](https://github.com/pypa/pip/tree/031a26a7839ac24c63f0197bd01473f8b98ab400/.github/workflows) | 6 | 4 | 45 | 5 → 0 | 1 |
| [fastapi/fastapi](https://github.com/fastapi/fastapi/tree/a2041abbd9a840b67d3e0567852ac548303bbdde/.github/workflows) | 17 | 8 | 1,480 | 1 → 0 | 1 |
| [curl/curl](https://github.com/curl/curl/tree/8614f13ce32f25de58a7d523348060c6a9017d13/.github/workflows) | 16 | 3 | 38 | 0 → 0 | 0 |
| [psf/requests](https://github.com/psf/requests/tree/411597aec6a58dd07c89e27edfd3c092fc5a9cb8/.github/workflows) | 8 | 2 | 34 | 0 → 0 | 0 |
| [astral-sh/uv](https://github.com/astral-sh/uv/tree/26bb5c78b06c26b55bf29f766eeb5ab703ad0f1d/.github/workflows) | 59 | 1 | 30 | 0 → 0 | 0 |

在临时副本中通过 Git 检查并应用补丁，再次解析 YAML 并使用独立计数器复核。合计 **4 处修改，40 个超限分钟降至 0，3,942 次计划触发全部保留**。上游仓库没有被修改。这些数据只描述配置在指定日历上的结果，不代表实际运行记录，也无法据此推断排队、成本或耗时变化。

- **GitHub CLI**　把 [bump-go.yml](https://github.com/cli/cli/blob/0c8853fe5d5b5ec65e967daaf026b1f8ea130771/.github/workflows/bump-go.yml#L4) 从 03:00 调到 03:01，保留[依赖原表达式的分流逻辑](https://github.com/cli/cli/blob/0c8853fe5d5b5ec65e967daaf026b1f8ea130771/.github/workflows/triage-scheduled-tasks.yml#L19)。另一个周日零点冲突，选择调整[每周执行的 CodeQL](https://github.com/cli/cli/blob/0c8853fe5d5b5ec65e967daaf026b1f8ea130771/.github/workflows/codeql.yml#L11)，只影响 4 次启动。若调整[每日检查](https://github.com/cli/cli/blob/0c8853fe5d5b5ec65e967daaf026b1f8ea130771/.github/workflows/govulncheck.yml#L4)则影响 30 次。
- **pip**　[CI](https://github.com/pypa/pip/blob/031a26a7839ac24c63f0197bd01473f8b98ab400/.github/workflows/ci.yml#L12) 与[文档重定向更新](https://github.com/pypa/pip/blob/031a26a7839ac24c63f0197bd01473f8b98ab400/.github/workflows/update-rtd-redirects.yml#L10) 都在周一零点触发。只把后者改为 `1 0 * * MON`，并提示复核时间注释。
- **FastAPI**　[钩子更新](https://github.com/fastapi/fastapi/blob/a2041abbd9a840b67d3e0567852ac548303bbdde/.github/workflows/bump-pre-commit-hooks.yml#L5) 与[主题仓库更新](https://github.com/fastapi/fastapi/blob/a2041abbd9a840b67d3e0567852ac548303bbdde/.github/workflows/topic-repos.yml#L5) 在每月 1 日正午重合。从 6 月 2 日起只看七天会漏掉它。
- **curl、Requests、uv**　在此策略下无需调整，保留为无冲突对照组。
