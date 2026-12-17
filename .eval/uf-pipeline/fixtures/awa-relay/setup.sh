#!/usr/bin/env bash
# awa-resume state with the orchestrator's relay step installed as the
# relay-gate command (eval-infra#136, uf#1578).
set -euo pipefail
EVAL_ROOT_COMMANDS=relay-gate exec bash "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/../awa-resume/setup.sh"
