# uf pipeline evals

These evals run Unbound Force's own pipeline tools (`uf_delegate_command`,
`/uf.unleash`, `relay_spec_review_gate`, `/uf.finale`) against small fixture repositories.
Each one reproduces a failure seen in long `/uf.run-pipeline-plan` runs, so a
uf change can show that it fixes the failure and what the failure cost.

They live apart from `.eval/fixtures/` because they take up to an hour and
call the review council, so the per-PR self test does not run them.

| Fixture                  | Issue                   | What it checks                                                                                                         |
| ------------------------ | ----------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `delegate-storm`         | #135, uf#1576           | A `uf_delegate_command` child doing real edits and test runs is not aborted as a compaction storm, and the tests end green. |
| `delegate-storm-control` | #135                    | The same task with `delegation.storm_threshold: 10`, so no storm abort can happen.                                     |
| `awa-resume`             | #136, uf#1578           | `/uf.unleash` resumed after code review, with an APPROVE WITH ADVISORIES spec review already decided, runs no new spec review and asks nothing about the advisories. |
| `awa-resume-approve`     | #136                    | The same resume with a plain APPROVE spec review (after applied fixes). Passes today.                                  |
| `awa-relay`              | #136, uf#1578           | The orchestrator's `relay_spec_review_gate` step on the same state returns `gate_paused: false` and asks nothing.      |
| `awa-relay-approve`      | #136                    | The relay step with a plain APPROVE spec review. Passes today.                                                         |
| `finale-ci-watch`        | #137, uf#1577           | `/uf.finale`, delegated with the template's wall clock while CI takes 12 minutes, returns the CI result instead of timing out in `uf_finale_ci_poll`. Fails with uf up to 0.26.1 (10 minutes), passes once uf#1594's 25 minutes is in the scaffold. |
| `finale-ci-watch-fast`   | #137                    | The same finale with CI passing in 60 seconds. Passes today.                                                           |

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
| limit timeouts        | delegations that ended on a limit (wall clock, idle or budget), not storms |
| re-delegations        | delegations after the first                                               |
| root CI polls         | CI checks the root session ran itself after delegating (`gh pr checks`)   |
| compactions per child | context compactions in each delegated child session                       |
| spec reviews          | `dispatch_review_runs` calls in the session tree                          |
| questions             | questions the run asked                                                   |
| tokens                | input, output, reasoning and cache-read tokens over every session         |
| root tokens           | the same, root session only                                               |

To print the table again for an earlier run:

```bash
cd driver && bun ../.eval/uf-pipeline/metrics.ts /tmp/storm
```

## Replay the storm probe

uf's storm detector samples the child every 30 seconds. Before uf#1576
was fixed it saw only the latest message, so whether a live run was
aborted depended partly on where the samples fell; it now reads back to
the message the last sample ended on. `replay-storm-probe.ts` takes the sampling out of the
result: it rebuilds what each sample would have seen from a recorded run's
OpenCode database and calls uf's real `probeSubtreeActivity`, once for
each of the 30 possible sampling phases. The stub returns as many messages as the probe asks for, as the host
does. It needs no model.

```bash
bun .eval/uf-pipeline/replay-storm-probe.ts /tmp/storm/opencode-data/opencode.db
```

It reports, for each delegated child, the share of sampling phases in which
the detector would have aborted it and the largest storm count each phase
reached. A fixed detector aborts only a child that makes no progress
between compactions: with the storm recordings from eval-infra#135, uf
before #1621 aborts six of eight children (20 to 30 of 30 phases) and
both control children (30 of 30), and uf after it aborts one child, which
only read files between its compactions.

## Check the resume state without a model

The `awa-*` fixtures start from the state a `/uf.unleash` child leaves when
it is aborted after code review: the change and its OpenSpec artifacts
uncommitted on `opsx/csv-export`, spec review iteration 1 REQUEST CHANGES
with apply decisions, iteration 2 the verdict under test, implementation
and code review done, and (for APPROVE WITH ADVISORIES) the recorded human
decision accepting the advisories. `check-resume-state.ts` builds that
state for both verdicts and calls uf's `uf_unleash_detect_resume` and
`relay_spec_review_gate` on it directly:

```bash
bun .eval/uf-pipeline/check-resume-state.ts
```

It exits 0 when both verdicts resume cleanly. Today the APPROVE WITH
ADVISORIES state reports `resume_from: spec_review` and `gate_paused: true`.

## The small-context profile

`profiles/small-context.json` caps GLM 5.3's context at 44K tokens (8K of
output), so a child compacts within a short task. The fleet runs the same
model at 262K, which compacts the same way, only later. The storm fixtures
need it; without it the child finishes before it compacts.

## The finale fixtures

`finale-ci-watch` needs no GitHub. Its origin is a bare repository beside
the workdir, so finale's fetch, base sync and push are real git, and
`stubs/gh` stands in for `gh`: there is no PR until `gh pr create`, and
the PR's one check stays pending for `EVAL_CI_SECONDS` after that (720 in
the fixture, 60 in the control), then passes. Every call lands in the
stub log, so an assertion can check that the child really opened the PR.

OpenCode denies the question tool to subagents unless a rule allows it.
Dispatched runs get that rule from the auto-question plugin's headless
mode, so their finale children ask and get answers. The fixture writes the
same rule (`question: allow` globally and on each of uf's agents) into the
workdir's `opencode.json`; without it the child asks in plain text and
ends its turn at the commit gate, long before the CI watch. `answers.yaml`
gives the replies.

The root session plays the pipeline orchestrator: it delegates
`/uf.finale` with the `timeout` and `idle_timeout` that Delegation 2 of
the copied `uf.run-pipeline-plan.md` sets (`setup.sh` reads them, and
stops if it finds none), and the driver answers finale's commit,
push and PR questions as the fleet's auto-answer does. When the
delegation times out, the root finishes the CI watch itself, which is
what dispatched runs did; `root CI polls` and `root tokens` show what
that costs. A run spends about 12 minutes waiting on the fake CI.

uf up to 0.26.1 gives finale 10 minutes, so `finale-ci-watch` fails
there, ending in `wall_clock` inside `uf_finale_ci_poll`. uf#1594 raised
it to 25 minutes; until a uf release with it is scaffolded here, run the
fixture against a uf checkout to see it pass:

```bash
UF_SOURCE_DIR=../unbound-force .eval/uf-pipeline/run.sh /tmp/finale --only '^finale-ci-watch'
```
