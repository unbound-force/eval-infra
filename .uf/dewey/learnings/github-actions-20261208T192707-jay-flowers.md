---
tag: github-actions
author: jay-flowers
category: pattern
created_at: 2026-12-08T19:27:07Z
identity: github-actions-20261208T192707-jay-flowers
tier: draft
as_of: "eval-infra@e5687b3f760986f6840dc6e84374ebf125c40898"
---

When a GitHub Actions step must jq-filter a config secret that users author as JSONC (opencode configs allow comments and trailing commas), normalize it to plain JSON before jq: `printf '%s' \"$CONFIG\" | bun -e 'process.stdout.write(JSON.stringify(Bun.JSONC.parse(await Bun.stdin.text())))'`. jq has no JSONC mode, so a JSONC secret silently breaks every downstream jq filter (eval-infra issue: every eval run failed at the jq count check until this normalization was added). Two ordering rules: install bun (setup-bun) before the first step that consumes it, and reassign the normalized value back to the original variable so all downstream jq calls consume the converted form.
