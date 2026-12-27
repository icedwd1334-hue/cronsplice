# Optimize GitHub Actions queues

[Open the offline app](../index.html) · [Screenshot](optimize.png) · [Source data and collection](history.md) · [Search implementation](../src/optimizer.js)

## Read a queue review

**Total wait** compares the sum of all simulated waits. **Longest wait** compares the two maximum waits, which may belong to different jobs. Both views use the same offsets and the same test jobs. The [+1 slot comparison](optimize.png) keeps the original timing. Hover or focus a job to inspect the difference for that job. Open [Export review](review.png) to preview, copy or download the Markdown.

## Reproduce the example

Run these commands with Node.js 20+ in this directory's parent. No installation or credential is needed for the bundled sample.

```sh
node bin/cronsplice.js optimize
node bin/cronsplice.js optimize --slots 2
node bin/cronsplice.js optimize --slots 4
node bin/cronsplice.js optimize --pin "Central instruction audit" --markdown
node bin/cronsplice.js optimize --edits 1 --json
npm run evidence
```

The [OpenTelemetry shared-workflows extract](../examples/history/shared-workflows.json) contains 928 assigned jobs on `ubuntu-latest`. We used the first 378 runs (618 jobs) to select offsets. The following 190 runs (310 jobs) are the replay set. Those 310 jobs **actually waited 2,199 seconds in total** from job creation to start. Each row below compares counterfactuals under a fixed slot count.

| Scenario | Original total | New total | Longest, before → after | Shorter / longer |
| --- | ---: | ---: | ---: | ---: |
| 1 slot | 3,338 s | 635 s | 497 → 55 s | 19 / 0 |
| 1 slot, pin Central instruction audit | 3,338 s | 757 s | 497 → 115 s | 19 / 1 |
| 2 slots | 203 s | 158 s | 15 → 9 s | 6 / 0 |
| 4 slots | 0 s | 0 s | 0 → 0 s | 0 / 0 |

The one-slot search evaluated 120 candidates across three rounds. It moved **Monitor pull request dashboard** two minutes later and **Central instruction audit** five minutes earlier. The third round found no improvement. The biggest reduction was [483 seconds on one job](https://github.com/open-telemetry/shared-workflows/actions/runs/51227306257/job/158231873006). This is the simulated change for that job. OpenTelemetry's extract identifies workflows by name. These are hypothetical timing offsets and cannot be applied directly as a YAML diff.

The earlier `history` reference search makes a single pass in workflow-name order. On the same one-slot example that pass saves 59.6% overall while increasing the longest wait to 645 seconds. **Optimize** tests all remaining workflows before choosing each edit. Use **Inspect history** to carry the selected plan into the history report. Changing the replay settings there returns to the reference search.

## Check your own data

1. Collect finished scheduled runs with `node bin/cronsplice.js collect OWNER/REPO --runs 40 > jobs.json`. Supply `GH_TOKEN` through the environment for private repositories. With Windows PowerShell 5.1 use `| Out-File -Encoding utf8 jobs.json` instead of redirection. Keep the history file private. It contains workflow paths, job names and revision IDs.
2. Open **Use my data** in the offline app, or run `node bin/cronsplice.js optimize jobs.json --json`. The busiest pool by job count is selected first. Use `--pool "exact,label,set"` or the pool selector to choose another. The model needs three or more distinct runs in that pool. Collect a representative period before making a scheduling decision.
3. Pin workflows with hard deadlines using their exact history names. For example `--pin .github/workflows/release.yml`. Repeat for additional pins. `--edits` caps the number of changed workflows (1–8, default 3). `--flex` sets the shift window in minutes (0–30, default 5). `--slots` accepts 1–64. `--protect` rejects candidates that increase the longest training wait above the training baseline. The replay can still regress.
4. Inspect **Slower** and the longest wait. Export Markdown for a PR or use `--markdown`. Validate a deployed change on a later period with [history comparison](history.md).

### Create a reviewable patch

Supply a checkout whose schedules correspond to your history. The CLI cannot verify that a local checkout belongs to a particular repository or reconstruct older versions of your YAML. Verify revisions, labels, schedule consistency, DST, dependencies and job routing before using the diff. The CLI never modifies your checkout.

```sh
node bin/cronsplice.js optimize jobs.json --workflows ../project/.github/workflows
node bin/cronsplice.js optimize jobs.json --workflows ../project/.github/workflows --patch > proposed.patch
git -C ../project apply --check ../cronsplice/proposed.patch
```

The last command assumes adjacent `project` and `cronsplice` directories. Use a shell that preserves UTF-8 diff bytes. With Windows PowerShell 5.1 use Git Bash for the patch command. Check the exit status before using the file.

- The search restricts editable schedules to exact workflow paths on one observed label set, with one UTC trigger and no detected generated-file, event-payload or schedule routing dependency. Minute fields cannot wrap across the hour. Unknown, ambiguous and pinned paths stay fixed.
- The patch is withheld if there is no total reduction, any replay job waits longer, the search hit its budget, or the proposed calendar exceeds one start per minute within 30 UTC days beginning today. The edited YAML is parsed again. A withheld patch does not trigger a second search. Inspect the regular report and adjust pins or constraints.
- Review unusual trigger semantics and time-sensitive comments manually. Other repositories and unsampled jobs may compete for the same runners.

## Model limits

Runs are ordered by the first job creation in the selected pool. The first two thirds, rounded down, form the training set. Each round tries signed offsets in whole minutes. The best strict improvement in training total wins. Equal totals prefer lower maximum wait, then a smaller absolute offset, then deterministic iteration order. Each workflow can move once. The search is greedy and can miss combinations. A work budget stops before a round that cannot be evaluated in full.

All jobs in a workflow shift together. Each replay starts empty, uses observed run durations, and assigns arrivals to the next free slot in FIFO order. Equal arrivals follow the sample's deterministic job ID order. Pools assume exact runner-label matches. The extra-slot bar holds timing fixed. The model omits dependency changes, outside arrivals, cancellations induced by a new schedule, runner startup costs and other service delays.

This is a retrospective case study used during development. Later runs are excluded from each fit but the example is not an independent performance benchmark. No upstream schedule was changed. A reduction in waiting does not imply fewer execution minutes or a smaller bill.
