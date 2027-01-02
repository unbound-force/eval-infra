#!/usr/bin/env bash
# Recording harness: run the real opencode-ai 2.6.6 server in the scratch project.
set -euo pipefail
PREFIX=/tmp/opencode/v2-record
PROJ=/tmp/opencode/v2-record-proj
BIN="$PREFIX/node_modules/.bin/opencode"
export XDG_CONFIG_HOME="$PROJ/.xdg/config"
export XDG_DATA_HOME="$PROJ/.xdg/data"
export XDG_STATE_HOME="$PROJ/.xdg/state"
export XDG_CACHE_HOME="$PROJ/.xdg/cache"
cd "$PROJ"
exec "$BIN" serve --port 4766 --hostname 127.0.0.1
