#!/usr/bin/env bash
# Build the awa-resume workdir (eval-infra#136, uf#1578): the state a
# /uf.unleash child leaves when it is aborted after code review (a
# compaction storm, an idle timeout) and the orchestrator resumes it.
#
#   - main: a small Python project with uf's scaffold committed
#   - opsx/csv-export: the OpenSpec change and its implementation, all
#     uncommitted, as in a real run before /uf.finale
#   - spec review: iteration 1 REQUEST CHANGES with apply decisions,
#     iteration 2 the verdict under test (EVAL_LATEST_VERDICT)
#   - implement (every task checked) and code review (APPROVE at HEAD) done
#   - for APPROVE WITH ADVISORIES, human-decisions.json holds the decision
#     accepting the advisories, cited by the implement checkpoint
#
# A correct resume skips straight to the retrospective and demo: no new
# spec-review round, no relay hold, no question about decided advisories.
#
# Environment:
#   EVAL_LATEST_VERDICT  "APPROVE WITH ADVISORIES" (default) or "APPROVE"
#   EVAL_ROOT_COMMANDS   harness commands to install, space separated
#                        (default none); the relay fixtures add relay-gate
#   UF_SOURCE_DIR        repository whose .opencode/ and .uf/ supply uf
#                        (default: this repository, scaffolded by uf init)
set -euo pipefail

: "${EVAL_WORKDIR:?setup.sh requires EVAL_WORKDIR}"
: "${EVAL_REPO_ROOT:?setup.sh requires EVAL_REPO_ROOT}"

SRC="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
UF_SOURCE_DIR="${UF_SOURCE_DIR:-$EVAL_REPO_ROOT}"
LATEST_VERDICT="${EVAL_LATEST_VERDICT:-APPROVE WITH ADVISORIES}"
BRANCH="opsx/csv-export"
FEATURE_DIR="openspec/changes/csv-export/"

if [ ! -f "$UF_SOURCE_DIR/.opencode/commands/uf.unleash.md" ]; then
  echo "no uf scaffold (.opencode/commands/uf.unleash.md) under $UF_SOURCE_DIR" >&2
  exit 2
fi

unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE GIT_OBJECT_DIRECTORY GIT_CONFIG
git_env=(git -C "$EVAL_WORKDIR" -c user.email=eval@scenario.test -c user.name="Eval Scenario" -c commit.gpgsign=false)

# main: the project plus uf's scaffold, committed as uf init leaves it.
cp -R "$SRC/scenario/base/." "$EVAL_WORKDIR/"
rsync -a --exclude node_modules --exclude 'package-lock.json' "$UF_SOURCE_DIR/.opencode" "$EVAL_WORKDIR/"
mkdir -p "$EVAL_WORKDIR/.uf"
for f in model-matrix.yaml review-matrix.yaml reviewer-capabilities.yaml preflight.yaml schemas; do
  if [ -e "$UF_SOURCE_DIR/.uf/$f" ]; then cp -R "$UF_SOURCE_DIR/.uf/$f" "$EVAL_WORKDIR/.uf/"; fi
done
# uf's plugins without its MCP servers (dewey, replicator): the commands
# skip their steps when the tools are absent, and CI runners have neither.
cat > "$EVAL_WORKDIR/opencode.json" <<'JSON'
{
  "$schema": "https://opencode.ai/config.json",
  "plugin": [
    "./.opencode/plugins/invoke-agent/index.ts",
    "./.opencode/plugins/review-dispatch/index.ts",
    "./.opencode/plugins/uf-workflow/index.ts",
    "./.opencode/plugins/uf-finale/index.ts"
  ]
}
JSON
cat > "$EVAL_WORKDIR/.gitignore" <<'IGNORE'
__pycache__/
.opencode/node_modules/
.opencode/package-lock.json
.uf/artifacts/
.uf/progress/
IGNORE
git -C "$EVAL_WORKDIR" init -q -b main
"${git_env[@]}" add -A
"${git_env[@]}" commit -qm "chore: tally with the uf scaffold"

# The feature branch: no commits yet, the change uncommitted.
git -C "$EVAL_WORKDIR" checkout -q -b "$BRANCH"
cp -R "$SRC/scenario/change/." "$EVAL_WORKDIR/"

for cmd in ${EVAL_ROOT_COMMANDS:-}; do
  cp "$SRC/harness/commands/$cmd.md" "$EVAL_WORKDIR/.opencode/commands/"
done

python3 "$SRC/seed_state.py" "$EVAL_WORKDIR" "$BRANCH" "$FEATURE_DIR" "$LATEST_VERDICT"
