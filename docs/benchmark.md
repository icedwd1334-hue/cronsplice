# Solver regression benchmark

The first version struggled with a plain crontab where many jobs start at the top of the hour. These synthetic workloads reproduce that failure. They are deliberately focused on simultaneous demand. They cannot estimate how often a production schedule will fit.

Run `npm run bench` from the project root. To compare another version, run `node scripts/benchmark.js /path/to/trusted/previous/src/engine.js`. Only load code you trust. The script checks every returned plan by auditing its output and prints workload, status, edited row count, total shift and charged nodes.

## Results

Both engines ran locally on Windows with Node 24.13.0. The date is 2026-06-01 UTC. Each run models one day, three slots and a 20,000-node budget. The following results measure solutions and proof status. Node charges include greedy passes in 1.1.0 and are not wall-clock speedups.

| Workload | 1.0.0 | 1.1.0 | Edits | Total shift | 1.1.0 nodes |
| --- | --- | --- | ---: | ---: | ---: |
| hourly-8 | unknown | optimal | 5 | 35 min | 9 |
| hourly-12 | unknown | optimal | 9 | 90 min | 13 |
| hourly-20 | unknown | optimal | 17 | 285 min | 21 |
| hourly-30 | unknown | optimal | 27 | 675 min | 31 |
| hourly-31 | unknown | infeasible | — | — | 1 |
| mixed-8 | feasible, 6 edits | optimal | 3 | 15 min | 17,844 |
| mixed-12 | unknown | feasible | 7 | 76 min | 20,000 |
| mixed-20 | unknown | feasible | 16 | 227 min | 20,000 |

**Hourly** jobs start at minute zero every hour, run for five minutes and may move up to 45 minutes. Capacity allows three starts per batch at minutes 0, 5, …, 45. Thirty jobs fit. A 31st would need a later start. See [why the lower bound works](solver.md).

**Mixed** jobs start at minutes 0, 1 or 2 with deterministic durations of 2–7 minutes and movement allowances of 20–43 minutes. The generator is in [scripts/benchmark.js](../scripts/benchmark.js). Two cases still reach the budget. Their plans fit the model but a cheaper plan might exist. The engine can still return unknown on other inputs.
