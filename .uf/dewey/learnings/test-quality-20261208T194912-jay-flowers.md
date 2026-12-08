---
tag: test-quality
author: jay-flowers
category: gotcha
created_at: 2026-12-08T19:49:12Z
identity: test-quality-20261208T194912-jay-flowers
tier: draft
as_of: "eval-infra@ae87d56a893a4353277597ffdd6aae4bbfc379c6"
---

When a contract test verifies a feature by injecting a collaborator (regex, stub driver, seam) directly into a function one layer below the CLI entrypoint, the entrypoint's argument pass-through becomes the unguarded link: dropping or reordering the pass-through keeps every test green while production silently loses the behavior. In eval-infra PR 037-us2, the agent-settings round-trip test injected recordAgents straight into executeFixture, leaving main()'s `profile?.record_agents ?? null` pass-through untested — the same PR guarded the adjacent applyProfileDecision wiring with a source-level call-site check but not this one. Pair each injection-style contract test with a wiring guard at the call site (a source-text call-site count at minimum, or better, a behavioral test that drives the entrypoint through an injectable seam).
