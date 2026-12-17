#!/usr/bin/env bash
# Control for awa-relay (eval-infra#136): a plain APPROVE latest spec
# review, which the relay passes today.
set -euo pipefail
EVAL_LATEST_VERDICT=APPROVE EVAL_ROOT_COMMANDS=relay-gate exec bash "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/../awa-resume/setup.sh"
