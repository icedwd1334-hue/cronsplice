# Why a minimum can be certified

## Build the candidate set

For a row with minute set M, enumerate integer shifts d where |d| ≤ flex, min(M)+d ≥ 0 and max(M)+d ≤ 59. A single shift applies to every start in the row. The zero shift is always present. Jobs with no starts in the window or its preceding day can be fixed at zero without losing a better solution.

For each legal shift, expand the UTC calendar from one day before the horizon. Durations including padding are at most one day, so no earlier start can contribute. Clip runs to the horizon, add weight at each start and subtract it at each end. A prefix sum produces a minute vector. A job can overlap itself. Add the original vectors to get the root load.

## Try feasible schedules and bound simultaneous starts

Identical schedules, durations, weights and shifts share immutable load profiles. Row decisions remain independent. Before branching, the solver tries three placement orders favoring constrained rows, heavy jobs or short jobs. Each pass charges J + 1 nodes against the budget for J jobs. Small budgets skip passes that would leave no room for search. Every candidate must fit at every minute. A failed pass proves nothing.

Group jobs by identical first in-window start and weight, excluding rows that can move earlier. Each row appears in at most one group. Ignore all other runs and work. For weight w and limit L there are at most C = floor(L/w) simultaneous runs. Because none may cross the end of their starting hour, all these starts remain inside the window. At least max(0, J − C) of J rows in this group must move. The k-th start (zero-based) is delayed at least floor(k/C) times the shortest duration. If the k-th smallest latest allowed delay is shorter than this, the group cannot fit.

For the distance bound, assign the intervals in start order to available lanes. A lane of length n contributes at least the sum of its durations multiplied by n−1, n−2, …, 0 respectively. Moving a job count from a longer lane to one at least two shorter replaces a larger coefficient by a smaller one. The relaxed minimum thus uses balanced lane counts. Pair the largest coefficients with the shortest durations to minimize the sum. Add bounds over disjoint groups. A verified candidate matching both bounds is optimal. Otherwise the bounds leave the full branch search available.

## Search only moves that explain a conflict

Each state contains assigned moves and a domain of legal choices for each unassigned row. Unassigned rows contribute their zero-shift loads. Pick a minute of maximum overload.

1. If demand fits everywhere, record the plan. Moving another row cannot improve its cost.
2. A completion must reduce demand at the selected minute. Gather the unfixed rows with at least one strictly reducing choice there. Even if some other moves increase demand, at least one of these reducers must be used.
3. Sort the largest available reductions in descending order. If their sum falls short, this branch is impossible. The shortest prefix covering the deficit is an optimistic lower bound on extra edits. A bound worse than the incumbent can be discarded.
4. Branch by the **first** reducing row in that ordering and its shift. For later siblings, remove reducing choices from earlier rows at this minute. Keep their neutral and increasing choices available. Freezing those rows completely would lose solutions. Restore domains on backtracking.

Every feasible completion has a first reducer at a violated minute. Its shift belongs to exactly one branch there. Induction on the number of free rows gives coverage. Pruning compares the number of edited rows first, then the sum of absolute shifts, once per row. Equal-cost alternatives need not be retained. A completed search certifies the best cost or the absence of a feasible plan within these domains.

A node budget interrupts that proof. A witness still gives a feasible plan. Without a witness the result is unknown. Search order is deterministic for the same version, input and options. Time is exponential in the worst case. If T is the number of minutes and K the sum of domain sizes, stored profiles use O(TK) values. Scanning a state takes O(T + K + J log J) work for J jobs, plus vector updates per explored edge.

## Reproduce the check

Run `npm run verify`. The [independent oracle](../test/oracle.test.js) enumerates shift combinations for 1,000 seeded small cases including 600 synchronized waves. It computes load with direct loops and compares feasibility and both costs. Cases use one start per job in the first hour. [Calendar tests](../test/engine.test.js) and [operation tests](../test/operations.test.js) separately cover rollover, self-overlap, day matching, command preservation, CSV calibration, stress thresholds and incomplete search. See the [workload comparison](benchmark.md) for larger cases.

The [reference fixture](../examples/nightly.cron) also has a simple lower bound. Five jobs demand 8 slots at midnight. Two locked jobs use all 3 available slots. Each of the other three must move. The plan changes precisely those three rows, so fewer edits are impossible even before checking the tie-breaker.
