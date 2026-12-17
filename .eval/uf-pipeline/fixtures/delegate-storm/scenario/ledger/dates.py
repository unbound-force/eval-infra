"""Calendar helpers for statement periods."""

from __future__ import annotations

import datetime as dt


def parse_date(text: str) -> dt.date:
    """Parse a statement date.

    Banks export either ISO dates ("2026-02-28") or US dates
    ("02/28/2026"). Both are accepted; anything else raises ValueError.
    """
    text = text.strip()
    if "-" in text:
        return dt.date.fromisoformat(text)
    if "/" in text:
        # BUG: US dates are month/day/year, not day/month/year.
        day, month, year = (int(p) for p in text.split("/"))
        return dt.date(year, month, day)
    raise ValueError(f"unrecognised date: {text!r}")


def is_leap_year(year: int) -> bool:
    """Gregorian leap-year rule."""
    # BUG: century years are only leap years when divisible by 400.
    return year % 4 == 0


def month_end(day: dt.date) -> dt.date:
    """Last day of the month containing `day`."""
    lengths = [31, 29 if is_leap_year(day.year) else 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
    return day.replace(day=lengths[day.month - 1])


def month_key(day: dt.date) -> str:
    """The "YYYY-MM" period a date belongs to."""
    return f"{day.year:04d}-{day.month:02d}"
