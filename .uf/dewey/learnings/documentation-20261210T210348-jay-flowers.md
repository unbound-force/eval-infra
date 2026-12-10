---
tag: documentation
author: jay-flowers
category: gotcha
created_at: 2026-12-10T21:03:48Z
identity: documentation-20261210T210348-jay-flowers
tier: draft
as_of: "eval-infra@d1ae9c1fa8e221d4c4ca09f3c64613a759226193"
---

When inserting a helper function immediately above an existing function, check the doc comment at the insertion point first: inserting between a JSDoc block and its function silently re-attaches the comment to the new code. In eval-infra PR #119 (aggregate.ts), the new tally() helper landed between `/** Arithmetic mean; null for an empty list. */` and the exported mean() it documented, leaving mean undocumented (DR-001 violation) and describing tally with mean's contract — a signature that does not even type-match the misattached comment. Agents doing anchor-based insertion should verify after the edit that every adjacent comment still pairs with its original declaration.
