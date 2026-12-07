---
tag: assertion-depth
author: jay-flowers
category: gotcha
created_at: 2026-12-07T19:50:21Z
identity: assertion-depth-20261207T195021-jay-flowers
tier: draft
as_of: "eval-infra@ec55c3e2de23cef48089247d600b11792957554e"
---

An interaction assertion is tautological when the fixture data makes the broken implementation produce the same observable as the correct one. In eval-infra's aggregate.test.ts, the "excluded runs do not count" case for identical_across_reps gave the excluded run a different round-one digest ("d9" vs "d1"), so both counting and excluding it yielded false — the test could not detect the exclusion rule breaking. When testing an exclusion/filter rule, give the excluded fixture the SAME value the rule is supposed to ignore (excluded run sharing the valid digest: correct → false, broken → true) or assert the positive case that only holds when the rule works (2 valid same-digest runs + 1 excluded different-digest run → true).
