---
tag: test-quality
author: jay-flowers
category: pattern
created_at: 2026-12-07T16:11:37Z
identity: test-quality-20261207T161137-jay-flowers
tier: draft
as_of: "eval-infra@b6b6cbf67af6f75dc1abf2921ea3bf0ae6c40596"
---

A bug fix that is a single integration line — passing an option to a constructor — gets no regression protection from unit tests of a newly extracted pure helper. The helper's tests keep passing if the integration line is deleted, so the original bug returns with a green suite. The regression test must exercise the integration point itself: inject the constructor/factory as a dependency and assert the constructed options, or assert the observable downstream effect end-to-end. Seen in eval-infra PR #33: inlineConfig() was fully unit-tested while the `config:` wiring that actually fixed the bug stayed untested.
