## Why

Users copy word tallies into spreadsheets by hand. A CSV export lets them
open the totals directly.

## What Changes

- Add `tally.export.to_csv(counts, limit=None)`, which renders tallies as
  CSV with a `word,count` header, most common first.
- Negative limits are rejected.

## Impact

- New module `tally/export.py` and its tests. No change to existing APIs.
