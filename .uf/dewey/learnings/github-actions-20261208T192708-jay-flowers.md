---
tag: github-actions
author: jay-flowers
category: gotcha
created_at: 2026-12-08T19:27:08Z
identity: github-actions-20261208T192708-jay-flowers
tier: draft
as_of: "eval-infra@e5687b3f760986f6840dc6e84374ebf125c40898"
---

Parse errors from runtime tools (bun, jq) quote the offending input text, so parsing a secret-bearing config can echo the secret into the job log where GitHub's masking may not catch transformed or partial renderings. The safe CI pattern is `2>/dev/null` on the parse plus a generic `::error::` annotation that names the secret and the expected format, failing before any dependent work starts. Make the annotation state that details were suppressed and how to validate locally — otherwise operators hitting the error cannot distinguish a malformed secret from a tool failure.
