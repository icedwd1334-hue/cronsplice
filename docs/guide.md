# Operator guide

CronSplice models demand for one shared resource. A slot might be a runner, a database connection or an abstract unit of capacity. Use the same units for every row. When unrelated machines have separate limits, analyze them separately.

## Format

Use UTF-8 user crontabs. Every schedule has five fields followed by an opaque command. A sixth timing field or a system crontab username cannot reliably be distinguished from the command. Convert those files first. The model is UTC throughout. No time zone conversion or daylight saving behavior is inferred.

| Field | Accepted values |
| --- | --- |
| Minute | 0–59 |
| Hour | 0–23 |
| Day of month | 1–31 |
| Month | 1–12 or JAN–DEC |
| Day of week | 0–7 or SUN–SAT, 0 and 7 both Sunday |

Use `*`, single values, comma lists, inclusive ascending ranges, `*/n` or `a-b/n`. A wildcard step stands alone. Step sizes are positive and bounded by field width. Names ignore case. Duplicate matches count once. When neither day field starts with `*`, a date matches either field. Otherwise both must match. Calendar dates are evaluated directly so nonexistent dates cannot start jobs. No macros, randomization, seconds, Quartz modifiers, reversed ranges or single-value steps.

```cron
# @job name=rollup duration=12 flex=5 weight=2
10,40 8-18 * * MON-FRI /opt/rollup
```

- `duration` is 1–1440 minutes including no padding. Each run occupies the half-open interval from start through the minute before its finish. Round sub-minute durations up.
- `weight` is 1–1000 slots per run. Every overlapping instance counts, including overlaps with the same row. Default 1.
- `flex` is 0–59 minutes in either direction. Zero locks the row. In the example above, +5 gives `15,45`. Each start stays in its original hour. A list containing both 0 and 59 cannot move.
- `name` is an optional whitespace-free label. Without one, the first command token's basename is used. The next schedule consumes the annotation. Separate jobs by lines, with optional blank lines and comments. Environment assignments are retained and ignored, except `TZ`, `CRON_TZ` and `RANDOM_DELAY` which are rejected.

Compare [an overloaded pool](../examples/nightly.cron), [calendar-sensitive demand](../examples/weekly.cron) and [a locked conflict at midnight](../examples/locked.cron).

## Investigate an overload in the browser

Click a load bar. The inspector selects the busiest minute of that series in the bin, lists jobs active at that minute on either side, and draws their runs over the selected hour. Two rows for each job show current and planned occupancy. The inspector arrows jump between contiguous overload periods of the input. A job can contribute more than its weight if it overlaps itself.

Open **Set job rules** to change runtime, slots or flex. Checkboxes only control the bulk flex button. **Select unannotated** selects rows without any @job metadata. Review every selected row before changing its allowance. **Apply & replan** writes comments into the in-memory input and retains its original start times. **Save input** previews that annotated copy without applying the plan. New comments can change line numbers. **Export plan** includes the resulting minute edits. Keep any global defaults with the file when sharing it.

## Estimate durations from observations

Use **Set job rules → Use measured runtimes** or the following POSIX shell commands. The [sample](../examples/runtimes.csv) contains synthetic data for three of the eight jobs in the [plain crontab](../examples/plain.cron).

```sh
node bin/cronsplice.js calibrate examples/plain.cron --samples examples/runtimes.csv > measured.cron
node bin/cronsplice.js plan measured.cron --flex 15 --stress
```

Use the exact header `job,seconds` and one observation per row. Names are case sensitive, unquoted, without whitespace or commas. The name must uniquely match the label or inferred executable basename. For repeated shell wrappers, set a unique `# @job name=...` per schedule. Seconds must be positive decimal numbers up to 86,400. Unknown and ambiguous names fail the import. Unmatched schedules keep existing estimates. The web importer caps files at 2 MB. The CLI accepts up to two million characters of CSV.

Sort each job’s samples and take rank ceil(0.95 × count), counting from one. Round that value up to minutes. For billing the 19th of 20 samples is 91 seconds, so the estimate is two minutes. The 180-second outlier remains a real possibility. Small samples are weak evidence. Per-job p95 estimates do not imply any particular probability of the whole pool fitting.

The CLI prints per-job counts and estimates to stderr. Stdout contains the crontab with updated duration comments. No timing edits are applied. The browser preview fills editable values before you accept them. Use a new destination filename for all redirected output.

## CLI

Run `node bin/cronsplice.js --help`. Each mode takes a path or `-` for stdin. No package registry, daemon or configuration file is involved.

| Option | Default | Meaning |
| --- | --- | --- |
| `--date` | Current UTC date | First midnight in YYYY-MM-DD |
| `--days` | 7 | 1–31 whole UTC days |
| `--limit` | 3 | 1–1,000,000 slots |
| `--duration` | 5 | Default minutes for jobs without duration |
| `--flex` | 0 | Default movement allowance for jobs without flex |
| `--pad` | 0 | Add 0–60 minutes to every run. Effective runtime cannot exceed 1,440 |
| `--stress` | off | Probe a fitting input with check or a fixed proposed schedule with plan |
| `--budget` | 20,000 | 1–1,000,000 search nodes for plan |
| `--json` | off | Structured check or plan report, excluding raw command lines and time series |
| `--emit` | off | Plan only. Entire proposed crontab on stdout, summary on stderr. Incompatible with JSON |

`check` skips optimization. Exit 0 means clear, 1 means overloaded. `plan` exits 0 for optimal or feasible, 1 for infeasible, 3 for unknown. Invalid input, option errors and read failures exit 2. For a policy requiring optimality, check the JSON status too. A report may include names, paths inferred from command names and schedules. Treat it as private.

`fixture` accepts only `--duration` and `--flex`. It emits the source timing fields and explicit job parameters with synthetic names and a shell no-op. It discards environment, comments and commands. Review remaining timing and resource data before publishing. Include the date, days, capacity, pad and budget separately. Line numbers may differ.

### Stress testing

The browser automatically probes the proposed plan. The CLI flag adds a report without changing the exit code. It increases all durations by a common number of minutes measured from the original estimates, holding start times fixed. Extra runtime can only increase or preserve load. Binary search therefore finds the largest fitting integer pad through the lesser of 60 minutes and the remaining duration allowance. The next pad gives the first failing scenario, its peak lines and total overload minutes. If no pad fails, the reported ceiling is only a tested lower bound on tolerance. A failed search without a plan has no stress result.

**Replan with +N min** returns to the original schedules and uses the failing padding as a new constraint. In CI, use `check --pad N` for an enforced margin. A fixed margin cannot model correlated delays, jitter or missed starts.

### Review workflow

POSIX shell example. Use a **different** output file because redirection truncates before Node can read the input. Review the diff even if the audit passes. On Windows, use the browser download or a byte-preserving shell for raw output.

```sh
node bin/cronsplice.js plan examples/nightly.cron --limit 3 --pad 1 --emit > proposed.cron &&
node bin/cronsplice.js check proposed.cron --limit 3 --pad 1
diff -u examples/nightly.cron proposed.cron
```

Moving rewrites just the minute token to an explicit list. The CLI retains command text, indentation and LF or CRLF endings. Browser exports normalize line endings to LF. Preserve the original file as the reference for future planning. Repeatedly planning from an already modified file can exceed the initial movement allowance.

### CI and JavaScript

After checking out this repository and setting up Node 20+, a CI step can run `node bin/cronsplice.js check jobs.cron --limit 4 --days 14 --pad 2`. Run against a protected input and choose a fixed date for reproducible pull request reviews. No cron service or privileged account is needed.

```js
const fs = require('node:fs');
const {analyze, check} = require('.');
const source = fs.readFileSync('examples/weekly.cron', 'utf8');
const options = {date:'2026-06-01', days:7, limit:3};
const result = analyze(source, options);
if (result.output !== null) console.log(check(result.output, options));
```

`before` and `after` contain peak units, the zero-based first peak minute `at`, minutes over capacity `over` and excess slot-minutes `excess`. The JS API also returns minute-resolution Int32Arrays in `series`. The UI charts show maximum demand per bin, with one, six or 24 minutes per bar. The numeric summaries describe the full analysis window. Click the date between the arrows to return to the first peak.

### Limits

Up to 100 jobs, 250,000 characters, 8,192 per line and 24 million stored minute values for candidate profiles. Shorten the window or reduce flex if the profile limit is reached. Audits need only the original profiles. The search budget limits nodes, not wall time. Lower it to get a faster preliminary answer. A busy or paused browser worker can be replaced by replanning.

No delays, dependencies, deadlines, backpressure, holidays or variable durations are inferred. A pass says nothing about dates outside the horizon or jobs absent from the file. Test month boundaries, leap days and slow-run scenarios explicitly.
