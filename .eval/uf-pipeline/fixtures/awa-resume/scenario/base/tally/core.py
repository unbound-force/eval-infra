"""Count words."""

from __future__ import annotations

import re
from collections import Counter

WORD = re.compile(r"[A-Za-z0-9']+")


def count_words(text: str) -> Counter[str]:
    """Case-insensitive word counts for `text`."""
    return Counter(w.lower() for w in WORD.findall(text))


def top(counts: Counter[str], n: int) -> list[tuple[str, int]]:
    """The `n` most common words, ties broken alphabetically."""
    return sorted(counts.items(), key=lambda kv: (-kv[1], kv[0]))[:n]
