---
tag: testing
author: jay-flowers
category: pattern
created_at: 2026-12-07T23:21:10Z
identity: testing-20261207T232110-jay-flowers
tier: draft
as_of: "eval-infra@63d31b26b1a90abb5b550cd14f57b32aee8fbb77"
---

When a test must assert on a component's log output and the component has no injectable log sink, add a constructor-injected `logFn` option rather than casting the instance to overwrite a private field. In eval-infra's OpencodeDriver (PR #70's stop() tests), the double-cast poke `(driver as unknown as { logFn }).logFn = ...` became the suite's first private-field reach-in, while the module's own documented seam philosophy (DriverOptions.onEvent exists so consumers observe internals "without modifying driver internals") already prescribes constructor injection for exactly this need. The fix is one defaulted option — `logFn?: (msg: string) => void` falling back to the format-selected writer — which keeps log assertions type-checked and rename-safe.
