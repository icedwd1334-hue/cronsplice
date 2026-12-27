# Changelog

## 1.7.1

- Use Cambria numerals across metrics, dates, chart labels and review exports. Include an offline fallback for devices without Cambria.
- Restore Georgia headings and the CronSplice wordmark. Refresh both introductions, screenshots, interactive walkthrough and release artwork.

## 1.7.0

- Switch between total and longest wait on the same replay. Inspect the time saved by an individual job and preview a formatted review before copying Markdown.
- Bundle Inter variable type in the offline app and standalone HTML reports. Refresh the English and Chinese introductions, dashboard screenshots and walkthrough.
- Start Schedules on the pip example. Inspect a one-minute calendar correction directly from the source snapshot.

## 1.6.0

- Open on an interactive queue comparison. Change capacity, pin workflows, inspect slower jobs and export a Markdown review. The dashboard and CLI use the same optimizer.
- Run `node bin/cronsplice.js optimize` for the offline example, or pass a job snapshot. Use `--workflows DIR` to constrain timing changes to local triggers. The optional patch path checks the calendar and rejects individual wait regressions.
- Compare the new search against the workflow-name-order reference on the same recorded jobs. [Assumptions and reproduction](docs/optimizer.md).

## 1.5.0

- Compare calendar collisions and simulated queue time on the opening screen. Switch between one and two runner slots, then inspect the same plan against the 35 recorded GitHub CLI jobs.
- Run `node bin/cronsplice.js demo` to reproduce the opening example offline with no dependencies to install.
- Add a short animated walkthrough, a still preview and the complete 25-second recording. Move the full six-repository comparison into [case notes](docs/cases.md).

## 1.4.0

- Compare the same selected UTC hour across plans. Link conflict groups to the calendar, page by week on small screens and navigate by keyboard.
- Replay with one click at 1, 2, 4 or 8 slots. Inspect individual job bars with hover, keyboard or touch. Synchronize the two capacity charts at the pointer.
- Keep workflow and Kubernetes selection, pins and settings separate. Invalidate stale exports without collapsing results and ignore superseded imports.
- Tighten spacing and table rows, add layered shadows and respect reduced motion. Expand browser coverage across nine viewport widths and touch input.

## 1.3.0

- Collect and replay scheduled Actions jobs per runner label set. Compare observed periods, inspect failed execution, simulate bounded backoff and test sensitivity to runner count.
- Bundle three OpenTelemetry job samples, the organization summary and two GitHub CLI snapshots. Replay actual YAML edits against matched workflow paths and reproduce the comparisons with `npm run evidence`.
- Read zoned Actions schedules and batch/v1 CronJobs, pin offset changes and report same-resource policy estimates.
- Publish pull request summaries and visual HTML reports. Add offline history and Kubernetes views with serif tabular figures and local file import.

## 1.2.0

- Audit a directory of GitHub Actions YAML files. Review file and line references, compare a baseline and export a Git patch. A composite Action runs policy checks in CI.
- Keep detected schedule-string consumers and generated files pinned. For equal edit counts, the workflow mode minimizes total movement over actual calendar matches.
- Replay 27 schedule rules from six pinned repositories. Verify the results with a separate counter and optionally a local checkout.
- New offline workflow calendar, local multi-file import, policy controls, manual pins and Markdown export. Updated typography and colors across both views.
- Bundle the ISC-licensed YAML parser for offline use. Crontab planning retains its per-row cost and existing CLI syntax.

## 1.1.0

- Start with an ordinary crontab, inspect the jobs active at a peak, then set movement allowances, runtimes and weights visually.
- Use the new `calibrate` command or import CSV samples in the browser to estimate per-job runtimes.
- Inspect the first uniform runtime increase that overloads a fixed plan with `--stress`. Replan from the original schedule at that threshold.
- Seed the solver with verified schedules, bound simultaneous starts and reuse identical profiles. See the [benchmark comparison](docs/benchmark.md).
- Extend the independent oracle to 1,000 cases. Add CSV, fixed-plan stress, collision timeline and plain-input browser regression tests.

## 1.0.0

Initial distribution of the offline planner and Node.js CLI.

- Simulate weighted UTC jobs including carry-in, self-overlap and runtime padding.
- Minimize edited schedules and then total absolute movement. Report incomplete searches explicitly.
- Review a proposed crontab, audit schedules in CI, export JSON or strip commands from reproduction cases.
- Include three examples, an independent exhaustive test and a standalone browser build.
