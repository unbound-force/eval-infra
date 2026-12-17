"""Export word tallies as CSV."""

from __future__ import annotations

import csv
import io
from collections import Counter

from tally.core import top

HEADER = ("word", "count")


def to_csv(counts: Counter[str], limit: int | None = None) -> str:
    """Render tallies as CSV with a header row, most common first.

    `limit` keeps only the first `limit` rows; None keeps every word.
    Rows end with "\\n" so the output diffs cleanly.
    """
    if limit is not None and limit < 0:
        raise ValueError("limit must not be negative")
    rows = top(counts, len(counts) if limit is None else limit)
    buf = io.StringIO()
    writer = csv.writer(buf, lineterminator="\n")
    writer.writerow(HEADER)
    writer.writerows(rows)
    return buf.getvalue()
