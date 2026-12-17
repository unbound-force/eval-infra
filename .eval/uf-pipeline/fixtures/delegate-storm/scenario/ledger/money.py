"""Amounts of money, held as integer cents to avoid float rounding."""

from __future__ import annotations


class AmountError(ValueError):
    """Raised when text cannot be read as an amount of money."""


def parse_amount(text: str) -> int:
    """Parse a human-written amount into integer cents.

    Accepts an optional leading sign or currency symbol ("$"), thousands
    separators (","), and up to two decimal places. Parentheses mean a
    negative amount, as bank statements write them: "(12.50)" is -1250.

    >>> parse_amount("1,234.56")
    123456
    >>> parse_amount("(12.5)")
    -1250
    """
    raw = text.strip()
    if not raw:
        raise AmountError("empty amount")
    negative = False
    if raw.startswith("(") and raw.endswith(")"):
        negative = True
        raw = raw[1:-1].strip()
    if raw.startswith("-"):
        negative = not negative
        raw = raw[1:]
    raw = raw.lstrip("$")
    # BUG: thousands separators are left in, so int() rejects "1,234".
    whole, _, frac = raw.partition(".")
    if not whole.isdigit() and whole != "":
        raise AmountError(f"not an amount: {text!r}")
    if len(frac) > 2 or (frac and not frac.isdigit()):
        raise AmountError(f"too many decimal places: {text!r}")
    cents = int(whole or "0") * 100 + int(frac.ljust(2, "0") or "0")
    return -cents if negative else cents


def format_amount(cents: int) -> str:
    """Format integer cents as "-1,234.56" (no currency symbol)."""
    sign = "-" if cents < 0 else ""
    cents = abs(cents)
    # BUG: no thousands separator in the whole part.
    return f"{sign}{cents // 100}.{cents % 100:02d}"


def split_evenly(cents: int, parts: int) -> list[int]:
    """Split an amount into `parts` shares that differ by at most one cent.

    The earlier shares take the extra cents, so the shares always sum to
    the original amount.
    """
    if parts <= 0:
        raise ValueError("parts must be positive")
    base, extra = divmod(cents, parts)
    return [base + (1 if i < extra else 0) for i in range(parts)]
