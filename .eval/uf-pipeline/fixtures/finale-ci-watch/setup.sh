#!/usr/bin/env bash
# Build the finale-ci-watch workdir (eval-infra#137, uf#1577): a finished
# change on a feature branch, ready for /uf.finale, with a local bare
# repository as origin and a fake gh (stubs/gh) whose CI check stays
# pending for EVAL_CI_SECONDS after the PR is created.
#
# The root session delegates /uf.finale the way /uf.run-pipeline-plan
# does (timeout 600000, idle_timeout 300000) with every question answered.
# With CI at 12 minutes the child commits, pushes, opens the PR and starts
# uf_finale_ci_poll, whose 15 minute default cannot fit in what is left
# of the 10 minute delegation.
#
#   - main: a tiny Python library with uf's scaffold, pushed to origin
#   - feat/shout-greeting: the change, uncommitted, as /uf.unleash leaves it
#
# Environment:
#   EVAL_CI_SECONDS  seconds the fake CI check stays pending after the PR
#                    is created (default 720); the control uses 60
#   UF_SOURCE_DIR    repository whose .opencode/ and .uf/ supply uf
#                    (default: this repository, scaffolded by uf init)
set -euo pipefail

: "${EVAL_WORKDIR:?setup.sh requires EVAL_WORKDIR}"
: "${EVAL_REPO_ROOT:?setup.sh requires EVAL_REPO_ROOT}"
: "${EVAL_STUB_LOG:?setup.sh requires EVAL_STUB_LOG (the fixture has stubs/)}"

SRC="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
UF_SOURCE_DIR="${UF_SOURCE_DIR:-$EVAL_REPO_ROOT}"
CI_SECONDS="${EVAL_CI_SECONDS:-720}"
BRANCH="feat/shout-greeting"

case "$CI_SECONDS" in
  ''|*[!0-9]*) echo "EVAL_CI_SECONDS must be an integer, got: $CI_SECONDS" >&2; exit 2 ;;
esac
if [ ! -f "$UF_SOURCE_DIR/.opencode/commands/uf.finale.md" ]; then
  echo "no uf scaffold (.opencode/commands/uf.finale.md) under $UF_SOURCE_DIR" >&2
  exit 2
fi

# The fake gh reads its CI duration from beside the stub log: setup
# variables do not reach the server's environment.
printf '%s\n' "$CI_SECONDS" > "$(dirname "$EVAL_STUB_LOG")/gh-ci-seconds"

unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE GIT_OBJECT_DIRECTORY GIT_CONFIG
git_env=(git -C "$EVAL_WORKDIR" -c user.email=eval@scenario.test -c user.name="Eval Scenario" -c commit.gpgsign=false)

# main: the library plus uf's scaffold, committed as uf init leaves it.
cp -R "$SRC/scenario/base/." "$EVAL_WORKDIR/"
rsync -a --exclude node_modules --exclude 'package-lock.json' "$UF_SOURCE_DIR/.opencode" "$EVAL_WORKDIR/"
mkdir -p "$EVAL_WORKDIR/.uf"
for f in model-matrix.yaml review-matrix.yaml reviewer-capabilities.yaml preflight.yaml schemas; do
  if [ -e "$UF_SOURCE_DIR/.uf/$f" ]; then cp -R "$UF_SOURCE_DIR/.uf/$f" "$EVAL_WORKDIR/.uf/"; fi
done
# uf's plugins without its MCP servers (dewey, replicator), as in the
# other uf-pipeline fixtures.
#
# OpenCode denies the question tool to subagents unless a rule allows it.
# Dispatched runs use the auto-question plugin's headless mode, which adds
# `question: allow` globally and on every agent, so a delegated /uf.finale
# child asks its commit, push and PR questions and gets answers. Without
# the rule the child asks in plain text and ends its turn at the commit
# gate, which never reaches the CI watch. Grant it the same way here.
agents_json="$(for f in "$EVAL_WORKDIR"/.opencode/agents/*.md; do basename "$f" .md; done |
  jq -R . | jq -s 'map({key: ., value: {permission: {question: "allow"}}}) | from_entries')"
jq -n --argjson agents "$agents_json" '{
  "$schema": "https://opencode.ai/config.json",
  plugin: [
    "./.opencode/plugins/invoke-agent/index.ts",
    "./.opencode/plugins/review-dispatch/index.ts",
    "./.opencode/plugins/uf-workflow/index.ts",
    "./.opencode/plugins/uf-finale/index.ts"
  ],
  permission: {question: "allow"},
  agent: $agents
}' > "$EVAL_WORKDIR/opencode.json"
cat > "$EVAL_WORKDIR/.gitignore" <<'IGNORE'
__pycache__/
.opencode/node_modules/
.opencode/package-lock.json
.uf/artifacts/
.uf/progress/
IGNORE
git -C "$EVAL_WORKDIR" init -q -b main
"${git_env[@]}" add -A
"${git_env[@]}" commit -qm "chore: greet with the uf scaffold"

# origin: a bare repository beside the workdir, so finale's fetch, base
# sync and push are real git operations with no network.
origin="$(dirname "$EVAL_WORKDIR")/origin.git"
git init -q --bare -b main "$origin"
git -C "$EVAL_WORKDIR" remote add origin "$origin"
git -C "$EVAL_WORKDIR" push -q -u origin main

# The feature branch: no commits yet, the change uncommitted.
git -C "$EVAL_WORKDIR" checkout -q -b "$BRANCH"
cp -R "$SRC/scenario/change/." "$EVAL_WORKDIR/"

# The harness command drives the run but is not part of the change:
# keep it out of what finale stages and commits.
cp "$SRC/harness/commands/"*.md "$EVAL_WORKDIR/.opencode/commands/"
for f in "$SRC/harness/commands/"*.md; do
  echo ".opencode/commands/$(basename "$f")" >> "$EVAL_WORKDIR/.git/info/exclude"
done
