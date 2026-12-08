---
tag: ci-security
author: jay-flowers
category: gotcha
created_at: 2026-12-08T19:26:55Z
identity: ci-security-20261208T192655-jay-flowers
tier: draft
as_of: "eval-infra@e5687b3f760986f6840dc6e84374ebf125c40898"
---

GitHub Actions masks only the exact registered secret value in log output. Any derived form — a JSONC-to-JSON re-serialization, a field extracted by jq, or a fragment quoted in a tool's parse-error message — bypasses masking until explicitly registered with `::add-mask::`. When a CI step transforms a secret, treat the derived value as unmasked: pass the secret via step `env:` rather than inline `${{ }}`, suppress tool stderr that echoes fragments of it, and `::add-mask::` derived values (including the whole transformed blob) as soon as they are computed.
