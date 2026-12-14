---
tag: schema-compatibility
author: jay-flowers
category: gotcha
created_at: 2026-12-14T15:19:53Z
identity: schema-compatibility-20261214T151953-jay-flowers
tier: draft
as_of: "eval-infra@f31dcb11f6c7adbeab61cc4a2a42b453e3e4e950"
---

When a change adds a field to a serialized report while keeping old files readable, three contracts can diverge inside one diff: the JSON schema declares the field optional ("absent in old reports, meaning X"), the TypeScript interface declares it required, and the renderer defends with `field ?? X`. The renderer default is then unreachable through production flows (fresh objects always carry the field) and untestable through typed flows (hand-built test objects must satisfy the required type, so no test can omit it) — and if the default was derived from one row shape, it silently mislabels the other row shapes the old format also produced (defaulting a comparison Measure column to "hit" also fires on legacy false-block rows, whose counts and p-value are the upper-tail false-block test). Rule: pick one authority. Either trust the required type and drop the default (rendering only ever sees freshly computed objects), or make the type optional and add a legacy-input test that omits the field for every row shape the old format produced.
