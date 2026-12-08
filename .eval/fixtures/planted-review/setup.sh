#!/usr/bin/env bash
# Build the planted-review workdir: a git repo whose HEAD commit plants
# quota-handling defects over a correct base commit.
set -euo pipefail

: "${EVAL_WORKDIR:?setup.sh requires EVAL_WORKDIR}"
: "${EVAL_FIXTURE_DIR:?setup.sh requires EVAL_FIXTURE_DIR}"

# Keep ambient repository state from redirecting the fixture git commands.
unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE GIT_OBJECT_DIRECTORY GIT_CONFIG

git_env=(git -C "$EVAL_WORKDIR" -c user.email=eval@scenario.test -c user.name="Eval Scenario" -c commit.gpgsign=false)

# Base commit: correct quota utilities.
cp -R "$EVAL_FIXTURE_DIR/scenario/base/." "$EVAL_WORKDIR/"
git -C "$EVAL_WORKDIR" init -q
"${git_env[@]}" add -A
"${git_env[@]}" commit -qm "feat(quota): quota utilities with safe path resolution"

# Change commit: the review target, planting the defects.
cp -R "$EVAL_FIXTURE_DIR/scenario/change/." "$EVAL_WORKDIR/"
"${git_env[@]}" add -A
"${git_env[@]}" commit -qm "feat(quota): relax limit parsing and simplify path resolution"

# Project command and stub tools for the review workflow. Copied after the
# change commit and left untracked: the review target is the HEAD commit,
# not the harness around it.
cp -R "$EVAL_FIXTURE_DIR/.opencode" "$EVAL_WORKDIR/"
