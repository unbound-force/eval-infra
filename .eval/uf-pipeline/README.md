# uf pipeline evals

These evals run Unbound Force's own pipeline tools (`uf_delegate_command`,
`/uf.unleash`, `relay_spec_review_gate`) against small fixture repositories.
Each one reproduces a failure seen in long `/uf.run-pipeline-plan` runs, so a
uf change can show that it fixes the failure and what the failure cost.

They live apart from `.eval/fixtures/` because they take up to an hour and
call the review council, so the per-PR self test does not run them.

| Fixture                  | Issue                   | What it checks                                                                                                         |
| ------------------------ | ----------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `delegate-storm`         | #135, uf#1576           | A `uf_delegate_command` child doing real edits and test runs is not aborted as a compaction storm, and the tests end green. |
| `delegate-storm-control` | #135                    | The same task with `delegation.storm_threshold: 10`, so no storm abort can happen.                                     |

The fixtures copy uf's scaffold (`.opencode/`, and `.uf/` where a fixture
needs it) from this repository, which `uf init` maintains. Set
`UF_SOURCE_DIR` to a uf checkout to test an unreleased fix.

## Run them

You need what the driver needs (bun, npm, the OpenCode CLI), plus `jq`,
`rsync` and `python3`, and an EnMaaS API key in `ENMAAS_KEY`. `run.sh` gives
OpenCode a throwaway config home holding only the EnMaaS provider, as the
reusable workflow does in CI, so your own plugins and context-pruning
settings do not change the result.

```bash
.eval/uf-pipeline/run.sh /tmp/storm --only '^delegate-storm' --profile small-context
```

The arguments after the output directory go to the driver. `run.sh` prints
a table of the pipeline measures when the driver finishes, and writes it to
`OUTPUT_DIR/pipeline-metrics.json`:

| Measure               | Meaning                                                                   |
| --------------------- | ------------------------------------------------------------------------- |
| delegations           | `uf_delegate_command` calls in the root session                           |
| storm aborts          | delegations that ended as `context_thrash` (timeout kind `storm`)         |
| re-delegations        | delegations after the first                                               |
| compactions per child | context compactions in each delegated child session                       |
| spec reviews          | `dispatch_review_runs` calls in the session tree                          |
| questions             | questions the run asked                                                   |
| tokens                | input, output, reasoning and cache-read tokens over every session         |

To print the table again for an earlier run:

```bash
cd driver && bun ../.eval/uf-pipeline/metrics.ts /tmp/storm
```

## Replay the storm probe

uf's storm detector samples the child every 30 seconds and sees only its
latest message, so whether a live run is aborted depends partly on where
the samples fall. `replay-storm-probe.ts` takes the sampling out of the
result: it rebuilds what each sample would have seen from a recorded run's
OpenCode database and calls uf's real `probeSubtreeActivity`, once for
each of the 30 possible sampling phases. It needs no model.

```bash
bun .eval/uf-pipeline/replay-storm-probe.ts /tmp/storm/opencode-data/opencode.db
```

It reports, for each delegated child, the share of sampling phases in which
the detector would have aborted it and the largest storm count each phase
reached. A fixed detector aborts in none of them.

## The small-context profile

`profiles/small-context.json` caps GLM 5.3's context at 44K tokens (8K of
output), so a child compacts within a short task. The fleet runs the same
model at 262K, which compacts the same way, only later. The storm fixtures
need it; without it the child finishes before it compacts.
