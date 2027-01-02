---
tag: dependency-preinstall
author: jay-flowers
category: gotcha
created_at: 2027-01-02T02:57:48Z
identity: dependency-preinstall-20270102T025748-jay-flowers
tier: draft
as_of: "eval-infra@830e42e560670371f3f52f18e6260f90733c8f58"
---

When a preinstall step's package is version-dependent (protocol v1 → v2 renamed the plugin package from @opencode-ai/plugin to @opencode/plugin), the needs-check that gates the early exit must be gated on the same version decision. Gating the early exit on the legacy package name silently skips preinstall for the new protocol on machines that previously ran the old one, pushing installs into the run path as hidden, network-bound latency (observed 10s-120s per run). Fix pattern: probe the runtime version unconditionally, or require both package names to be satisfied before skipping.
