---
tag: opencode-config
author: jay-flowers
category: gotcha
created_at: 2026-12-07T19:03:20Z
identity: opencode-config-20261207T190320-jay-flowers
tier: draft
as_of: "eval-infra@af54ce2acbc54624d221c6e886d2ebd6a704fd42"
---

An opencode custom provider's `npm` field names an npm package the runtime installs when the provider is first used. On an ephemeral CI runner that means a fresh, unpinned resolution on every run — and the adapter executes inside the opencode server process with the provider's apiKey in hand. Pin the exact version in the spec (e.g. `@ai-sdk/openai-compatible@<version>`, verified to resolve) in any provider config written by an automated job, the same way workflow actions are SHA-pinned. Without a pin, an upstream release can change the runtime under test or reach the key with no lockfile bounding it — and the drift also silently invalidates cross-run eval comparisons even when nothing malicious happens.
