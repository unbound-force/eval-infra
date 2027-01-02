# eval-infra

Evals for [OpenCode](https://opencode.ai) agents and commands. eval-infra runs
your commands against fixed tasks in headless OpenCode sessions, records what
each run cost in tokens and dollars, scores the output with an LLM judge, and
fails the build when a change makes either one worse than your baseline.

It's part of [Unbound Force](https://unboundforce.dev), which uses it to check
that changes to its agents and commands don't quietly cost more or do worse.

## How it works

For each fixture, the driver (`driver/`, TypeScript on [bun](https://bun.sh)):

1. Installs `@opencode-ai/plugin` with npm into each OpenCode config directory
   that lacks it, then starts an OpenCode server and runs the fixture's
   command with its prompt. OpenCode would install the package itself, but on
   a cold npm cache its installer can use enough memory to kill a CI runner
   ([#51](https://github.com/unbound-force/eval-infra/issues/51)). If npm
   fails, the driver logs it and OpenCode installs the package as before.
2. Answers the command's questions, from built-in patterns plus the fixture's
   own `answers.yaml`.
3. Records tokens (input, output, reasoning, cache), cost, turns, tool calls
   and duration in `runs.db`, a SQLite file.
4. Scores the output against the fixture's `rubric.md` with an LLM judge, and
   checks any deterministic assertions in `assertions.yaml`.
5. Compares each run with `baseline.json` and writes `eval-summary.md`.

The run exits non-zero if cost or quality regresses past its threshold, an
assertion fails, or a fixture doesn't finish.

## Add evals to your repository

### 1. Write a fixture

```
.eval/
├── baseline.json        # {} at first
└── fixtures/
    └── my-command/
        ├── task.yaml        # what to run
        ├── prompt.md        # the command's input
        ├── rubric.md        # optional: how the judge scores the output
        ├── answers.yaml     # optional: replies to the command's questions
        └── assertions.yaml  # optional: deterministic checks
```

`task.yaml`:

```yaml
task_id: my-command-basic
task_version: "1"
description: "Basic test of my-command"
exec_mode: interactive
command: my-command
timeout_seconds: 900
```

`rubric.md` sets weighted criteria and a pass threshold:

```markdown
---
rubric_version: "1"
pass_threshold: 0.50
weights:
  completeness: 0.50
  correctness: 0.50
---

## completeness

Does the output answer the question?

## correctness

Is the answer accurate?
```

[`.eval/fixtures/driver-smoke`](.eval/fixtures/driver-smoke) is a complete
example.

### 2. Call the reusable workflow

```yaml
# .github/workflows/eval.yml
name: Eval
on:
  pull_request:
    branches: [main]
    paths: [".opencode/**", ".eval/**"]

permissions: {}

jobs:
  eval:
    uses: unbound-force/eval-infra/.github/workflows/reusable_opencode_eval.yml@4e68a2f110644949f5f16841d18a02a38f9bf2c6 # pinned — update deliberately
    permissions:
      contents: read
      pull-requests: write # the results comment
    secrets:
      opencode_config: ${{ secrets.OPENCODE_CONFIG_CONTENT }}
    with:
      fixture-path: .eval/fixtures
      baseline-path: .eval/baseline.json
```

The workflow posts the summary as a comment on the pull request, uploads
`runs.db` and the summary as the `eval-results` artifact, and returns `status`,
`composite-score`, `total-cost` and `total-tokens` as outputs. To run both
protocols in one pull request, call the workflow twice — once with a 1.x
`opencode-version` and once with a 2.x one — giving the second call a
different `artifact-name` and `post-comment: false`, so the two runs'
artifacts and PR comments cannot collide.

The `uses:` ref is pinned to a full commit SHA on purpose: this job holds your
model key and posts PR comments, so you should know exactly which workflow
version you are running. To pick up changes, re-resolve `main`
(`git ls-remote https://github.com/unbound-force/eval-infra.git main`) and
review the diff before moving the pin.

Pinning `uses:` does not yet pin the whole run: for callers outside this
repository the workflow checks the driver and profiles out of `eval-infra`'s
default branch, so driver changes still arrive between runs. An input to pin
that checkout is tracked as follow-up work.

| Input              | Default                                           | What it sets                                                        |
| ------------------ | ------------------------------------------------- | ------------------------------------------------------------------- |
| `fixture-path`     | (required)                                        | Fixture directory, relative to your repository.                     |
| `baseline-path`    | none                                              | `baseline.json` to compare against.                                 |
| `model`            | `enmaas/rits/zai-org/glm-5-3`                     | Model the sessions run on, as `enmaas/<model id>`.                  |
| `profile`          | `baseline`                                        | Config profile from [`profiles/`](profiles).                        |
| `profiles-dir`     | none                                              | Directory searched for profiles before `profiles/`, relative to your repository. |
| `opencode-version` | `1.18.11`                                         | OpenCode version — a 1.x pin (`1.18.11`, the driver's SDK version) or a 2.x pin (`2.6.6`, the `@opencode/client` version); the driver probes the binary and speaks either protocol. Must be a plain `x.y.z` pin; anything else fails the job. |
| `artifact-name`    | `eval-results`                                    | Name for the uploaded artifact; must differ when one run calls this workflow twice (e.g. once per protocol). |
| `post-comment`     | `true`                                            | Post the summary as a PR comment; set `false` on a second call, which would race the first on the shared comment marker. |
| `timeout-minutes`  | `60`                                              | Job timeout.                                                        |

The models run on EnMaaS. Pass an opencode config with an EnMaaS provider as
the `opencode_config` secret, such as the org secret `OPENCODE_CONFIG_CONTENT`.
It may be JSON or JSONC (comments and trailing commas), as opencode accepts. The workflow takes only that provider's literal
`options.apiKey` and writes its own provider config, so the config's
permissions, plugins and model don't change the runtime under test.

### 3. Record a baseline

Merge with an empty `baseline.json` (`{}`), then run the driver with
`--export-baseline` (below) and commit the `baseline.json` it writes. Later
pull requests are compared against it.

## Run it locally

You need bun, npm, the OpenCode CLI (1.18.11 for the v1 protocol or 2.6.6
for v2 — the driver probes `opencode --version` and speaks either), and an
opencode config with an EnMaaS provider and the model you run, in
`~/.config/opencode/opencode.json` (or under `$XDG_CONFIG_HOME`). A v1
server ignores `OPENCODE_CONFIG_CONTENT`, so that on-disk config is how
your provider and model reach a v1 run; a v2 server honors the variable
alongside the on-disk config.

```bash
npm install -g @opencode/cli@2.6.6    # or opencode-ai@1.18.11 for the v1 protocol
cd driver
bun install
bun run-eval.ts --fixtures ../.eval/fixtures --output ../eval-out
```

The results land in `eval-out/runs.db` and `eval-out/eval-summary.md`.

| Option                                | What it does                                                                    |
| ------------------------------------- | ------------------------------------------------------------------------------- |
| `--fixtures <dir>`                    | Fixture directory (default `.eval/fixtures`).                                   |
| `--only <regex>`                      | Run only the fixtures whose directory name matches.                             |
| `--baseline <file>`                   | Compare with this `baseline.json`; exit non-zero on a regression.               |
| `--epsilon <n>`                       | Cost regression threshold (default `0.10`, 10%).                                |
| `--tolerance <n>`                     | Quality score regression threshold (default `0.05`).                            |
| `--export-baseline`                   | Also write `baseline.json` to the output directory.                             |
| `--model <id>`                        | Model to run on.                                                                |
| `--profile <name>`                    | Config profile from `profiles/` (default `baseline`; always applied in single-profile mode). |
| `--profiles <a,b>`                    | Run every fixture under each profile, to compare them.                          |
| `--profiles-dir <dir>`                | Look for profiles here before `profiles/`, so a repository keeps its own.       |
| `--reps <n>`, `--rep-index <k>`       | Run each fixture n times per profile, numbering reps from k (default 1, 1).     |
| `--agent <name>`                      | Agent to run the commands as.                                                   |
| `--answerer plugin`                   | Let a plugin inside OpenCode answer questions, not the scripted answers.        |
| `--require-tools <a,b>`               | Fail unless the server offers these tools.                                      |
| `--port <n>`                          | Port for the OpenCode server (default 4096). Use another to run two evals at once. |
| `--timeout <s>`                       | Override every fixture's timeout.                                               |
| `--output <dir>`                      | Where `runs.db` and the summary go (default `eval-out`).                        |
| `--dry-run`                           | List the fixtures and estimate their cost from past runs, without running them. |
| `--repo`, `--git-sha`, `--git-branch` | Run metadata; CI sets these.                                                    |

## Develop

```bash
cd driver
bun install
bun test
bun run typecheck
```

The [Self Test](.github/workflows/ci_self_test.yml) workflow runs the
`driver-smoke` fixture through the reusable workflow on every pull request,
on every push to `main`, and weekly to catch drift in model behavior.

The design is in [`specs/001-eval-infra-tooling`](specs/001-eval-infra-tooling).
