# Six real repositories, one explicit policy

[Back to CronSplice](../README.md) · [中文](cases.zh-CN.md) · [Job-level evidence](history.md)

We scanned **121 workflow files** at the commits linked below. We replayed their schedule rules separately on the June 2026 UTC calendar. The test policy allows **one scheduled start per minute per repository**, with moves up to five minutes inside the original hour. This is a deliberately strict example policy. GitHub does not require it.

| Pinned source | YAML files | Rules | Starts | Minutes above limit, before → proposed | Edits |
| --- | ---: | ---: | ---: | ---: | ---: |
| [cli/cli](https://github.com/cli/cli/tree/0c8853fe5d5b5ec65e967daaf026b1f8ea130771/.github/workflows) | 15 | 9 | 2,315 | 34 → 0 | 2 |
| [pypa/pip](https://github.com/pypa/pip/tree/031a26a7839ac24c63f0197bd01473f8b98ab400/.github/workflows) | 6 | 4 | 45 | 5 → 0 | 1 |
| [fastapi/fastapi](https://github.com/fastapi/fastapi/tree/a2041abbd9a840b67d3e0567852ac548303bbdde/.github/workflows) | 17 | 8 | 1,480 | 1 → 0 | 1 |
| [curl/curl](https://github.com/curl/curl/tree/8614f13ce32f25de58a7d523348060c6a9017d13/.github/workflows) | 16 | 3 | 38 | 0 → 0 | 0 |
| [psf/requests](https://github.com/psf/requests/tree/411597aec6a58dd07c89e27edfd3c092fc5a9cb8/.github/workflows) | 8 | 2 | 34 | 0 → 0 | 0 |
| [astral-sh/uv](https://github.com/astral-sh/uv/tree/26bb5c78b06c26b55bf29f766eeb5ab703ad0f1d/.github/workflows) | 59 | 1 | 30 | 0 → 0 | 0 |

The three affected repositories needed four rule edits in total. The proposals preserve all **3,942 scheduled starts** and shift 40 of them by one minute. We applied the patches to disposable copies, parsed the YAML again and checked both calendars with an independent counter. **No upstream repository was changed.** These are schedule coincidences, not measured runner contention, failures, cost savings or an account of what actually ran in June.

## Which line should move?

- **GitHub CLI** — [bump-go.yml](https://github.com/cli/cli/blob/0c8853fe5d5b5ec65e967daaf026b1f8ea130771/.github/workflows/bump-go.yml#L4) moves from 03:00 to 03:01. [The triage condition](https://github.com/cli/cli/blob/0c8853fe5d5b5ec65e967daaf026b1f8ea130771/.github/workflows/triage-scheduled-tasks.yml#L19) still matches its original expression. On Sundays, shift [CodeQL](https://github.com/cli/cli/blob/0c8853fe5d5b5ec65e967daaf026b1f8ea130771/.github/workflows/codeql.yml#L11) by one minute instead of changing [the daily check](https://github.com/cli/cli/blob/0c8853fe5d5b5ec65e967daaf026b1f8ea130771/.github/workflows/govulncheck.yml#L4). That touches four Sunday starts instead of 30 daily starts.
- **pip** — [CI](https://github.com/pypa/pip/blob/031a26a7839ac24c63f0197bd01473f8b98ab400/.github/workflows/ci.yml#L12) and [redirect updates](https://github.com/pypa/pip/blob/031a26a7839ac24c63f0197bd01473f8b98ab400/.github/workflows/update-rtd-redirects.yml#L10) both start at midnight Monday. Move only the redirect rule to `1 0 * * MON`. Review its time comment as well.
- **FastAPI** — [hook updates](https://github.com/fastapi/fastapi/blob/a2041abbd9a840b67d3e0567852ac548303bbdde/.github/workflows/bump-pre-commit-hooks.yml#L5) and [topic updates](https://github.com/fastapi/fastapi/blob/a2041abbd9a840b67d3e0567852ac548303bbdde/.github/workflows/topic-repos.yml#L5) coincide at noon on the first of the month. A seven-day audit starting June 2 misses it. Thirty days starting June 1 catch it.
- **curl, Requests and uv** — no changes under this policy. Their schedules are included as controls.

[Reproduce the cases, see the exact patch commands and audit limitations](workflows.md). Only schedule metadata is bundled. No upstream workflow bodies or run logs are required.
