# Measuring Actions queues

For the default dashboard and `cronsplice optimize`, read [the optimizer guide](optimizer.md). The standalone `history` command below keeps the original workflow-name-order search for comparison.

[Runner history screenshot](history.png) · [Offline app](../index.html) · [Executable evidence](../scripts/evidence.js)

## Collect and compare

Use Node.js 20+ in this checkout. The app opens exported JSON locally. The collector alone needs network access. For a private repository or higher rate limits, supply `GH_TOKEN` or `GITHUB_TOKEN` through your environment with Actions read access. Keep secrets out of command lines and browser files.

```sh
node bin/cronsplice.js collect cli/cli --workflow bump-go.yml --runs 20 > earlier.json
node bin/cronsplice.js history earlier.json --slots 2 --flex 5 --html > review.html
# After a deployment and 20 distinct later scheduled runs
node bin/cronsplice.js collect cli/cli --workflow bump-go.yml --runs 20 > later.json
node bin/cronsplice.js history earlier.json --compare later.json --json
```

These examples use a POSIX shell. In Windows PowerShell 5.1, pipe text to `Out-File -Encoding utf8 earlier.json` to avoid UTF-16 redirects. Omit `--workflow` for a repository-wide sample. Fetch 1–100 recent completed scheduled runs, default 20. Each request uses [workflow runs](https://docs.github.com/en/rest/actions/workflow-runs) followed by [job pages](https://docs.github.com/en/rest/actions/workflow-jobs) for each run, including attempts, up to 100 pages per run. Expect at least one request plus one per run. HTTP errors stop collection. A 403 can indicate permissions or exhausted API quota. The bundled fixtures work offline.

The collector excludes unassigned, skipped, incomplete and inconsistent records. Its `skipped` counters cover jobs returned by the API. Skipped workflow triggers, never-created jobs and pre-assignment cancellations are invisible. Runner names become file-local aliases. Repository, workflow path, job names, labels, timestamps, SHAs and IDs can still be sensitive. Review files and reports before sharing.

A snapshot has `repository` in owner/repo form and `jobs` with 1–20,000 arrays. Fields in order are job ID, run ID (decimal strings), workflow identity, exact sorted label set as one string, integer Unix seconds for created, started and completed, conclusion and optional runner alias, job name and commit SHA. IDs must be unique per job. Do not mix snapshots using workflow display names with those using workflow paths. Browser imports are limited to 16 MB.

**Compare later period** requires the same repository, strictly ordered job creation windows and distinct runs. Rows match by exact workflow identity and labels. A positive P95 change means slower starts. Unmatched groups stay visible. Watch workload mix, time of day, external demand, runner image and job count. Use comparable weeks, record change dates and report failures and execution time alongside latency. A difference between periods alone cannot attribute a cause.

## How the model works

The observed strip shows each job's wait and execution, ordered by creation time. Click a bar to open its source job. Above 120 records, adjacent jobs are grouped into 120 buckets. Each bar uses the longest-waiting job in that bucket and its own execution duration. The full data still drives every statistic. Expand the failed and cancelled job list to inspect the ten longest executions.

### Replay your proposed workflow edits

Use a checkout and history from the same repository and matching revision. The schedule report has no repository identity, so verify the pairing yourself. Example with the public GitHub CLI repository checked out in a sibling directory.

```sh
node bin/cronsplice.js workflows ../cli/.github/workflows --json > audit.json
node bin/cronsplice.js collect cli/cli --runs 30 > jobs.json
node bin/cronsplice.js history jobs.json --plan audit.json --slots 2 --html > review.html
```

In the offline page import local workflow YAML, run the audit and obtain a fitting edit. Switch to **Run history**, import your own collected JSON, then check **Replay local YAML plan**. Re-run the local workflow audit to replace the in-memory plan.

This panel uses the full sample for a fixed plan selected independently of timings. Each moved workflow must have one scheduled trigger and an exact matching `.github/workflows/filename.yml` path in the data. The report lists ambiguous and absent edits. Other arrivals remain in the simulation. No matching edits means no estimate. Earlier public samples with workflow display names lack paths and cannot be paired. Check totals and maximum waits in each affected label group. This is separate from the trained what-if models below.

### Queue and failure scenarios

- Observed wait is `started_at − created_at` per assigned job. It can include delays beyond runner contention. Trigger-to-run dispatch lag is outside this interval. Execution is `completed_at − started_at`. Overlapping intervals count separately. Reported peak uses half-open execution intervals. Median averages middle values and P95 uses nearest rank.
- Group jobs by exact labels. Labels can hide shared capacity or several independent pools. Order distinct run IDs by first observed job creation within each group. Train on the first two thirds rounded down and evaluate on the rest. Three runs minimum. Runs can overlap in wall time. Each simulation starts empty.
- Simulate FIFO with 1–64 equal slots. In workflow name order, try whole-minute shifts in alternating positive and negative directions up to `--flex` (0–30, default 5). Keep only strict reductions in total training wait. This is a greedy scenario. Above 32 workflow identities or 2 million estimated search operations, omit the staggered result. Each workflow in a group moves as one unit. A single workflow cannot benefit from a uniform shift in isolation.
- Compare held-out baseline, staggered arrivals and one additional slot at original arrivals. Execution times stay fixed. Refit at the observed concurrency peak when different and within range. That peak is a sensitivity check. No queue model here includes unrelated demand, provisioning, autoscaling, dependencies or specific GitHub dispatch semantics. Independent group shifts may conflict. Check schedules and dependency guards separately before editing YAML.
- **Backoff** requires job name and SHA. After two consecutive failures in distinct runs with the same workflow, name, labels and revision, each completed by the next arrival, skip just the next occurrence and reset. Record its actual outcome for evaluation only. This uses the full ordered stream. It does not disable jobs. Missing records, repeated names, external changes and dependency effects can invalidate the estimate. Inspect every candidate, including successful checks that would have been missed. Failed runs may provide valuable information.

## Reproduce the public data

The [repository-level aggregate](../examples/history/overview.json) stores counts by waiting seconds, plus job counts and execution seconds by outcome. This lets the offline checks recalculate the overall results without shipping all upstream records.

`npm run evidence` checks the bundled subsets offline. [OpenTelemetry's data reference](https://github.com/open-telemetry/shared-workflows/blob/main/github-actions-queue/data-reference.md) describes assignment and timestamps. The [immutable source tree](https://github.com/open-telemetry/shared-workflows/tree/4f99d8abb8aff08a34b7df83f92d426c32043acc/jobs) contains hourly gzip collections. Rebuild the three extracts using Python 3.9+ and Git with partial clone support.

```sh
git clone --filter=blob:none --no-checkout --single-branch --branch otelbot/github-actions-queue-data https://github.com/open-telemetry/shared-workflows.git ../otel-data
git -C ../otel-data checkout 4f99d8abb8aff08a34b7df83f92d426c32043acc -- jobs/date=2026-12-21 jobs/date=2026-12-22 jobs/date=2026-12-23
python scripts/extract_history.py ../otel-data
npm run evidence
```

The [extractor](../scripts/extract_history.py) reads 72 collection files. Partition dates refer to collection, not necessarily job creation. Keep schedule events with ordered timestamps, verify upstream queue seconds and deduplicate by job ID. In these partitions 5,050 assigned jobs from 73 repositories had median wait 6 s, P95 16 s, maximum 37,855 s and 769,534 cumulative waiting seconds. There were 4,897 successes with 1,113,186 execution seconds and 153 failures with 35,635 execution seconds. No assigned cancellations appeared. No inference about all GitHub repositories follows from this sample.

| Offline selection | Observations and interpretation |
| --- | --- |
| [Collector load tests](../examples/history/opentelemetry-collector-contrib.json) | 186 load-test jobs excluding ubuntu-slim. The Oracle group had 96 jobs on one observed runner across six runs. The first three runs had P95 8,280 s and the last three 35,869 s. This is natural variation without an intervention. [Longest wait](https://github.com/open-telemetry/opentelemetry-collector-contrib/actions/runs/51058283054/job/157690797696). |
| [Shared workflows](../examples/history/shared-workflows.json) | 928 jobs, 568 runs. Held-out 310 jobs actually waited 2,199 s in total. One-slot simulation reduces cumulative wait from 3,338 s to 1,349 s but increases maximum wait from 497 s to 645 s. Two slots yield 203 → 158 s and four yield 0 → 0 s. [Example job](https://github.com/open-telemetry/shared-workflows/actions/runs/50826124971/job/156861835854). |
| [Spec link updates](../examples/history/semantic-conventions.json) | 144 jobs in Auto-update spec repo links. All 72 update jobs failed across four revisions, consuming 594 s. Backoff identifies 23 failed executions totaling 181 s, including [this instance](https://github.com/open-telemetry/semantic-conventions/actions/runs/50710327547/job/156479220338). The other job in each run still executes. |
| [GitHub CLI jobs](../examples/history/cli-jobs.json) | Separate GitHub REST sample collected Dec 27, 2026 via `collect cli/cli --runs 32`. All 35 assigned jobs match [the audited revision](https://github.com/cli/cli/tree/0c8853fe5d5b5ec65e967daaf026b1f8ea130771/.github/workflows). Another 34 records were skipped or unassigned. Waiting totaled 236 s. The observed maximum was [12 seconds](https://github.com/cli/cli/actions/runs/52083023610/job/161043979773). |
| [GitHub CLI run pages](../examples/history/cli-runs.json) | Scheduled [Bump Go](https://github.com/cli/cli/actions/workflows/bump-go.yml?query=event%3Aschedule) and [triage](https://github.com/cli/cli/actions/workflows/triage-scheduled-tasks.yml?query=event%3Aschedule) runs created during 03 UTC, Dec 20–27, 2026. Eight and sixteen entries respectively. Approximate windows start at page creation timestamp and use displayed duration. Triage has multiple rules. Pairwise overlap is zero with or without shifting Bump Go by one minute. [Example run](https://github.com/cli/cli/actions/runs/50574235243). These are run-level proxies, unsuitable for measuring runner occupancy. |

For the GitHub CLI job sample, `npm run evidence` checks every recorded SHA, then audits Dec 1–27 with the pinned snapshot. Both this calendar and the June example move Bump Go and CodeQL forward by one minute. Select **GitHub CLI · 32 runs** for the December plan or **Replay 35 jobs** on the workflow page for the displayed calendar's plan. The latter replays the offsets on December arrivals regardless of the calendar selected. The 32 ubuntu-latest jobs include [two simultaneous CodeQL jobs](https://github.com/cli/cli/actions/runs/52029887480) executing for 191 and 41 seconds. Ties in FIFO use ascending job ID strings, so the 191-second job goes first. Reversing the tie would change the one-slot baseline, but both jobs still shift together. Three ubuntu-slim jobs are outside the edited label group. The REST sample and page sample overlap and are separate from the OpenTelemetry population. A new collection returns a moving window.

No experiment was deployed upstream. A simulated reduction in cumulative job wait is distinct from wall time, execution time and billed minutes.
