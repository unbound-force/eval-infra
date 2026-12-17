#!/usr/bin/env bash
# Build the delegate-storm workdir (eval-infra#135, uf#1576): a small
# Python library with a failing test suite, committed, plus uf's
# OpenCode plugins so the root session can hand the fix to a
# uf_delegate_command child.
#
# The child does about 30 tool calls of real work (edit, test, fix,
# rerun) under a context-capped profile, so it compacts more than once
# with completed edits and test runs between compactions. A correct
# compaction-storm detector has no reason to abort it.
#
# Environment:
#   EVAL_STORM_THRESHOLD  delegation.storm_threshold written to
#                         .uf/model-matrix.yaml (default 3, uf's default)
#   UF_SOURCE_DIR         repository whose .opencode/ supplies the uf
#                         plugins under test (default: this repository,
#                         scaffolded by `uf init`); point it at a uf
#                         checkout to test a fix before it is released
set -euo pipefail

: "${EVAL_WORKDIR:?setup.sh requires EVAL_WORKDIR}"
: "${EVAL_REPO_ROOT:?setup.sh requires EVAL_REPO_ROOT}"

# This script's own directory, not EVAL_FIXTURE_DIR: the control
# fixture runs this script with its own EVAL_FIXTURE_DIR.
SRC="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
UF_SOURCE_DIR="${UF_SOURCE_DIR:-$EVAL_REPO_ROOT}"
STORM_THRESHOLD="${EVAL_STORM_THRESHOLD:-3}"

case "$STORM_THRESHOLD" in
  ''|*[!0-9]*) echo "EVAL_STORM_THRESHOLD must be an integer, got: $STORM_THRESHOLD" >&2; exit 2 ;;
esac
if [ ! -f "$UF_SOURCE_DIR/.opencode/plugins/uf-workflow/index.ts" ]; then
  echo "no uf-workflow plugin under $UF_SOURCE_DIR/.opencode" >&2
  exit 2
fi

# Keep ambient repository state from redirecting the fixture git commands.
unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE GIT_OBJECT_DIRECTORY GIT_CONFIG

git_env=(git -C "$EVAL_WORKDIR" -c user.email=eval@scenario.test -c user.name="Eval Scenario" -c commit.gpgsign=false)

cp -R "$SRC/scenario/." "$EVAL_WORKDIR/"
cat > "$EVAL_WORKDIR/.gitignore" <<'IGNORE'
__pycache__/
.opencode/
.uf/
opencode.json
IGNORE
git -C "$EVAL_WORKDIR" init -q
"${git_env[@]}" add -A
"${git_env[@]}" commit -qm "feat(ledger): household ledger library (tests failing)"

# uf's plugins and the libraries they import, without node_modules: the
# driver installs plugin dependencies before the server starts.
mkdir -p "$EVAL_WORKDIR/.opencode/commands"
for part in plugins lib agents uf package.json; do
  if [ -e "$UF_SOURCE_DIR/.opencode/$part" ]; then
    rsync -a --exclude node_modules "$UF_SOURCE_DIR/.opencode/$part" "$EVAL_WORKDIR/.opencode/"
  fi
done
cp "$SRC/harness/commands/"*.md "$EVAL_WORKDIR/.opencode/commands/"

cat > "$EVAL_WORKDIR/opencode.json" <<'JSON'
{
  "$schema": "https://opencode.ai/config.json",
  "plugin": ["./.opencode/plugins/uf-workflow/index.ts"]
}
JSON

mkdir -p "$EVAL_WORKDIR/.uf"
cat > "$EVAL_WORKDIR/.uf/model-matrix.yaml" <<YAML
# Written by the delegate-storm fixture. The one profile names no
# model, so every delegation runs on the host model; only the storm
# threshold varies between the fixture and its control.
version: 1
profiles:
  code-writing: {}
delegation:
  storm_threshold: $STORM_THRESHOLD
YAML
