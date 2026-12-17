## Context

`tally.core.top` already orders tallies (count descending, ties
alphabetical). The export reuses it so the CSV and the console report
agree on order.

## Decisions

- Use the standard library `csv` writer so words containing commas or
  quotes are quoted correctly.
- Use `\n` line endings rather than the `csv` default `\r\n`, so exports
  diff cleanly in git.
- `limit=None` exports every word; `limit=0` exports only the header.

## Risks

- Very large tallies are rendered in memory. Acceptable: tallies are
  bounded by vocabulary size.
