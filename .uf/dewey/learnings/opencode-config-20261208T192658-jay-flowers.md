---
tag: opencode-config
author: jay-flowers
category: gotcha
created_at: 2026-12-08T19:26:58Z
identity: opencode-config-20261208T192658-jay-flowers
tier: draft
as_of: "eval-infra@e5687b3f760986f6840dc6e84374ebf125c40898"
---

jq cannot parse JSONC (comments, trailing commas), yet opencode configs such as the OPENCODE_CONFIG_CONTENT org secret are written as JSONC because opencode itself accepts them — so a pipeline that extracts fields from such a config with jq fails on the real secret even though the config is valid for opencode. Normalize before jq: in bun-based projects, `printf '%s' \"$CONFIG\" | bun -e 'process.stdout.write(JSON.stringify(Bun.JSONC.parse(await Bun.stdin.text())))'` adds no new dependency (move any setup-bun step ahead of the consuming step). Suppress the parser's stderr inside the failure check: parse errors quote the offending input, and a quoted or truncated fragment of a secret no longer matches the value GitHub masks, so it can leak into logs.
