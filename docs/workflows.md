# Reviewing GitHub Actions schedules

## What is measured

One match of an `on.schedule` expression counts as one scheduled start. We count matches even when a job condition might skip work. A workflow with a build matrix still contributes one start per matching entry. If two entries match simultaneously, both count. GitHub can delay scheduled events. The workflow view makes no assumptions about actual starts, job duration, queueing or compute costs. See [GitHub's schedule event documentation](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule).

The default review window is 30 UTC days starting today. A minute is over the limit when more than one expression matches it, unless you change the limit. Cells in the browser each span one hour. Red denotes at least one minute above the limit in that hour. Click to inspect exact minutes. Conflict groups collect occurrences with the same set of matching rules. The proposed calendar keeps starts inside the same hour.

IANA `timezone` values on individual schedule entries are resolved before combining rules in UTC. The hour constraint applies to the original local hour. See [clock changes and pinned rules](kubernetes.md) and [run history](history.md) for the separate queue analysis.

## CLI

```sh
node bin/cronsplice.js workflows ../target/.github/workflows --date 2026-06-01 --days 30 --limit 1 --flex 5
```

Read a flat directory of regular UTF-8 `.yml` and `.yaml` files with simple alphanumeric, underscore, dot or hyphen filenames. Maximum 1 MB per file, 10 MB total, 100 scheduled rules. YAML is parsed as data. Neither workflow expressions nor commands are executed. Never select unrelated YAML alongside workflows. An empty directory or invalid file produces a diagnostic. The CLI accepts valid workflows with no scheduled events as an empty policy result.

| Flag | Meaning |
| --- | --- |
| `--days N` | 1–31 whole UTC days |
| `--date YYYY-MM-DD` | Start at midnight UTC. Use the same date for comparable reviews |
| `--limit N` | Permitted rule starts per minute. Default 1 |
| `--flex N` | Per-rule movement in either direction from 0 to 59 minutes. Default 5 |
| `--budget N` | Search limit, default 20,000 nodes |
| `--json` | Include source metadata, proposed expressions and every offending minute. Minute offsets are zero-based from the window start. Collision rows are zero-based indices into rows |
| `--check` | Exit 1 for existing policy violations even if the solver finds a repair |
| `--baseline DIR` | Compare with another workflow directory for the same date and limit. Only new or worse over-limit minutes fail. Identical counts with different participants do not fail |
| `--patch` | Unified Git diff on stdout for a fitting plan. Incompatible with check, baseline, HTML and JSON. Empty if nothing needs changing |
| `--html` | Standalone report with UTC calendar, source references, edits and first 100 offending minutes. Use JSON for full details |
| `--summary` | Append Markdown to GITHUB_STEP_SUMMARY, falling back to stderr outside Actions |

Without a check flag, plans exit 0 for a fitting result, 1 for infeasible, 3 for unknown. Errors exit 2. The solver minimizes changed expressions, then the sum of absolute shift minutes **over all shifted starts in the window**. This differs from the crontab planner's per-row tie-breaker. A weekly trigger can be cheaper to move than a daily one. Each rule shifts as a unit. Read [the proof sketch](solver.md) for the underlying bounds. Multiplying shift costs by at least one leaves the original lower bounds valid.

## Review a patch

```sh
node bin/cronsplice.js workflows ../target/.github/workflows --date 2026-06-01 --patch > schedules.patch
git -C ../target apply --check - < schedules.patch
# After inspecting the patch in a disposable checkout
git -C ../target apply - < schedules.patch
node bin/cronsplice.js workflows ../target/.github/workflows --date 2026-06-01 --check
```

Use a byte-preserving shell for redirection. Paths in the patch are rooted at `.github/workflows`. Review context lines before sharing. Patches include nearby YAML and may reveal private details. The tool changes only the minute token. It re-parses the proposed YAML, compares every resulting expression to the planned rule and rechecks scheduled demand. Time comments are left untouched and flagged for review. Empty patches do not need Git application.

The browser offers **Export review** for a Markdown summary without workflow steps and **Review patch** for imported local files. Snapshots have no full YAML bodies, so they only export a review. Browser imports start with today's date. Set June 1, 2026 and 30 days to match the fixtures.

### Limits worth reviewing

- Files with a detected `event.schedule` read (including common bracket forms) or generation markers such as `DO NOT EDIT` are pinned. The expression text may be an input to job routing. Files that serialize the broader event context are flagged for review. These checks are heuristics. Dynamic expressions, reusable workflows and external scripts can hide dependencies. Pin more rules in the browser when in doubt.
- Only literal, single-line, five-field schedules are supported. Unsupported event declarations, schedule aliases, unknown zones, malformed YAML and unsupported cron syntax stop the audit. The parser is not a complete Actions validator. Verify the target platform's calendar and minimum-frequency rules.
- A move can affect business deadlines. Queued jobs can still overlap. Use the [capacity planner](guide.md) with measured durations to study resource demand. No checks are made beyond the chosen calendar window.

## Run in CI

The [composite action](../action.yml) uses Bash and Node 20+ on the runner. The following is the repository's self-check form when CronSplice itself is the checkout. For another project, reference the published action by its repository and a reviewed commit SHA instead of `./`. Keep the tool in a trusted checkout when reviewing untrusted contributions.

```yaml
name: Schedule policy
on: [push, pull_request]
permissions:
  contents: read
jobs:
  review:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v6
        with:
          persist-credentials: false
      - uses: actions/setup-node@v6
        with:
          node-version: 24
          package-manager-cache: false
      - uses: ./
        with:
          directory: .github/workflows
          days: '30'
          limit: '1'
```

Set `baseline` to a second local workflow directory to allow existing collisions, or run this command directly after preparing both checkouts. Base and head must use the same policy.

```sh
node bin/cronsplice.js workflows ../head/.github/workflows --baseline ../base/.github/workflows --date 2026-06-01 --json
```

## Automatic pull request report

The [repository workflow](../.github/workflows/schedule-review.yml) runs on pull requests touching workflow files. It uses the base revision of CronSplice and scans YAML from the proposed merge as data. It requests contents read, writes a [job summary](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-commands#adding-a-job-summary) and retains an HTML artifact for 14 days, including when the comparison fails. It never comments or pushes. The initial import skips comparison if the base has no CLI. For other repositories, check out a trusted CronSplice revision in a third directory and point the Node command there. Keep both policy inputs in the two project checkouts.

## Reproduce the upstream cases

`npm run cases` uses [pinned schedule metadata](../examples/github/snapshots.json) and an independent, deliberately small June counter in [scripts/cases.js](../scripts/cases.js). That counter uses no code from the solver's calendar implementation. For an exact source check, use a fresh checkout at the recorded SHA. Example for GitHub CLI in a POSIX shell:

```sh
git clone --filter=blob:none --no-checkout https://github.com/cli/cli.git ../cli-case
git -C ../cli-case checkout 0c8853fe5d5b5ec65e967daaf026b1f8ea130771 -- .github/workflows
node scripts/cases.js cli/cli ../cli-case/.github/workflows
```

The source check compares file counts, every extracted expression and its original file, line number, and review flags. It exercises the patch generation and YAML round trip. Use the Git steps above to apply a patch to that disposable checkout. The calendar is a common simulation window regardless of commit date. It is not a reconstruction of historical runs.

For the release check, the six GitHub source ZIPs were identified by their archive commit IDs. A raw workflow per repository was compared byte-for-byte against the pinned source. The previous crontab parser rejected all 25 schedule-bearing workflow files. The new scanner processed all 121 workflow files and found 27 rules. The three nonempty diffs passed `git apply --check` and were applied in temporary copies. Each rescan and a separate Python calendar count found zero remaining over-limit minutes under the example policy. The other three repositories produced no diff.
