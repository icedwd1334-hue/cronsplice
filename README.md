<h1 align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/wordmark-dark.png"><img src="docs/wordmark.png" width="190" alt="CronSplice"></picture></h1>

<p align="center"><strong>Find the cron shifts that shorten your GitHub Actions queue.</strong><br>
Replay recorded jobs, compare runner capacity and bring the results to your pull request.</p>

<p align="center"><a href="index.html"><strong>Offline app</strong></a> &nbsp;·&nbsp; <a href="docs/walkthrough.mp4">25-second demo</a> &nbsp;·&nbsp; <a href="docs/optimizer.md">How it works</a> &nbsp;·&nbsp; <a href="README.zh-CN.md">简体中文</a></p>

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/preview.png">
  <img src="docs/demo.gif" width="100%" alt="OpenTelemetry replay. Two shifts reduce simulated total wait by 81.0% and the longest wait by 88.9% with one runner slot.">
</picture>

**Two timing changes. 45 minutes less simulated waiting.** In a one-slot replay of [310 OpenTelemetry jobs](docs/optimizer.md), total wait fell **81.0%** (3,338 → 635 s) and the longest wait fell **88.9%** (497 → 55 s). Nineteen jobs waited less. The other 291 were unchanged.

## Try it in 30 seconds

**Browser** — Download [index.html](index.html) with **Download raw file** and open it locally. Switch between **Total wait** and **Longest wait**. Hover over the first job to inspect its 483-second reduction in simulated wait. [View the full dashboard](docs/optimize.png)

**Terminal** — Run this from the checkout with Node.js 20+. No install, token or network required.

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

**Take it to a pull request.** Open [Export review](docs/review.png) to see the proposed shifts and their impact together. Copy the Markdown into a PR, or download it with the comparison table and replay assumptions.

The [sample](examples/history/shared-workflows.json) contains 928 recorded jobs. CronSplice selects offsets on 378 earlier runs and evaluates them on 190 later runs. The later jobs actually waited 2,199 seconds combined. The figures above compare simulations with fixed durations. No upstream changes were deployed. [Reproduce the analysis](docs/optimizer.md)

## Optimize your own schedules

Replace `OWNER/REPO` with your repository, choose the runner capacity you want to test and point the last command to your local checkout.

```sh
node bin/cronsplice.js collect OWNER/REPO --runs 40 > jobs.json
node bin/cronsplice.js optimize jobs.json --slots 2 --markdown > review.md
node bin/cronsplice.js optimize jobs.json --slots 2 --workflows ../project/.github/workflows
```

Only `collect` calls GitHub. Set `GH_TOKEN` with Actions read access for private repositories. Import `jobs.json` through **Use my data** or run the CLI. Check that your YAML and history refer to the same schedules. Keep exports private.

**Ready to review a diff?** The `--workflows` option restricts the search to editable triggers. Add `--patch` to print a diff. CronSplice withholds the patch if any test job waits longer or the resulting 30-day calendar exceeds one start per minute. [Patch checks and limitations](docs/optimizer.md) · [Compare a later period](docs/history.md)

## What can you improve?

We examined **5,050 assigned scheduled jobs** across 73 repositories in [OpenTelemetry's public data](https://github.com/open-telemetry/shared-workflows/tree/4f99d8abb8aff08a34b7df83f92d426c32043acc/jobs). Two examples show how the tool helps with capacity decisions and repeated failures. You can also audit workflow YAML before collecting any job history.

| Recorded workload | What the replay showed |
| --- | --- |
| [Collector load tests](examples/history/opentelemetry-collector-contrib.json) | A second slot cut simulated total wait **53.8%** on 32 held-out jobs. |
| [pip schedules](docs/audit.png) | Moving the weekly redirect update one minute clears **all five over-limit minutes** in the [June calendar](docs/cases.md) while preserving all 45 scheduled starts. |
| [Spec link updates](examples/history/semantic-conventions.json) | Skipping once after two consecutive failures on the same revision would have avoided 23 failed executions totaling **181 s**. Future successes could be missed. |

The queue model holds execution durations fixed and excludes outside demand. No changes were deployed upstream. These scenarios cannot establish billing savings. Run `npm run evidence` to verify the numbers or `npm run cases` to check [121 workflow files across six projects](docs/cases.md).

## Use it in review

| Task | Entry point |
| --- | --- |
| Catch new or worse collisions on a pull request | [Read-only PR workflow](.github/workflows/schedule-review.yml) · [Composite Action](action.yml) |
| Review time zones and concurrency policies | [Kubernetes CronJobs](docs/kubernetes.md) · [Calendar](docs/kubernetes.png) |
| Test runtime estimates and capacity limits | [Crontab planner](docs/guide.md) · [Load charts](docs/planner.png) |

[Workflow YAML and schedule routing](docs/workflows.md) · Calendar searches cover up to 100 rules and 31 days. Review deadlines and dependencies before applying a patch. [Solver limits](docs/solver.md) · [Benchmarks](docs/benchmark.md) · [Contributing](CONTRIBUTING.md) · [Third-party notices](THIRD_PARTY.md) · [MIT](LICENSE)
