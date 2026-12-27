# Working on CronSplice

The application and standalone HTML reports share an offline font via `src/typography.js`. Keep the font notice with all standalone exports. Use `var(--ui)` for text and controls, `var(--display)` for the wordmark and headings, and `var(--figures)` for prominent values. The embedded `QueueDigits` face is restricted to decimal digits in mixed text.

The Optimize tab runs `src/optimizer.js` inside a worker. Keep training and evaluation separate. The CLI entry is `bin/optimize.js`, and the UI uses `web/optimize.js` and `web/optimize.css`. Run `npm run optimize` and `npm run evidence` after editing the queue model.

Interaction helpers live in `web/interaction.js` and `web/interaction.css`. Run `node scripts/browser.js` with normal motion and `node scripts/browser.js --capture` for reduced-motion checks and deterministic screenshots.

Run `npm run evidence` after any history change. Keep new public data reproducible and document selection effects. See [history](docs/history.md) for the pinned source and rebuild process. Use synthetic data in unit tests. Preserve source attribution and never commit local exports. History logic is in `src/history.js`, rendered reports in `src/reports.js`, CronJob handling in `src/kube.js` and history UI in `web/traces.js`.

Use Node.js 20 or newer and Git. The checked-in CLI, offline HTML and core tests need no package installation. The workflow scanner includes an ISC-licensed YAML parser. Run `npm run verify`, `npm run cases` and `npm run demo`.

- Edit `src/workflows.js` for Actions metadata, guard detection and patch generation. The CLI is in `bin/workflows.js`, with the separate offline UI in `web/audit.js` and `web/theme.css`. Never include upstream steps in the snapshot file. For a new case, record a commit SHA, compare every scheduled rule to the original, and extend the independent fixture counter.
- To rebuild the bundled parser, install the pinned development packages from the comment in `scripts/vendor.js`, run `node scripts/vendor.js`, then rebuild the page. Retain the embedded license and update [third-party notices](THIRD_PARTY.md) when changing versions.

- Edit `src/engine.js` for parsing, load accounting and optimization. Keep the factory self-contained for the browser worker. Update the oracle or add a minimal counterexample for solver changes.
- Edit `web/template.html`, `web/style.css`, `web/inspector.js` and `web/app.js` for the offline page. Put public samples in `examples/`. Run `npm run build` and commit the regenerated `index.html`. Never add a private schedule to the build.
- Edit `bin/cronsplice.js` for CLI behavior. Keep raw schedule output on stdout and diagnostics on stderr with `--emit`. Test status codes and invalid input.
- For an optional browser check, install Google Chrome and run `npm install --no-save --package-lock=false playwright-core` followed by `node scripts/browser.js`. Use `--capture` to replace the README screenshot. This check uses a local file URL.

Keep examples synthetic. Before reporting a mismatch, run `node bin/cronsplice.js fixture input.cron`, inspect the result and include the exact date, days, limit, padding and budget. Never include credentials or confidential schedules. For sensitive issues, use private vulnerability reporting if the repository has it enabled.
