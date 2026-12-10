---
tag: ci-cd
author: jay-flowers
category: gotcha
created_at: 2026-12-08T19:27:01Z
identity: ci-cd-20261208T192701-jay-flowers
tier: draft
as_of: "eval-infra@e5687b3f760986f6840dc6e84374ebf125c40898"
---

A reusable workflow step that parses a caller-supplied config secret with jq fails on JSONC (comments, trailing commas) — the very format opencode accepts for its config, so a valid org secret such as OPENCODE_CONFIG_CONTENT breaks a strict JSON parse (every eval-infra run after the Vertex→EnMaaS swap failed this way until PR #82). Fix pattern: install bun before the parsing step and normalize the secret through `bun -e 'process.stdout.write(JSON.stringify(Bun.JSONC.parse(await Bun.stdin.text())))'` — plain JSON is a subset of JSONC, so one parser covers both — then hand the result to jq. Redirect the parser's stderr to /dev/null and emit a generic ::error:: message: parse errors quote the offending input, and GitHub's secret masking does not cover fragments of the secret embedded in other text, so a quoted line containing the key could reach the log.
