"""Categorise transactions with ordered payee rules."""

from __future__ import annotations

import re
from dataclasses import dataclass

from ledger.csv_import import Transaction

UNCATEGORISED = "uncategorised"


@dataclass(frozen=True)
class Rule:
    """Assign `category` when the payee matches `pattern`.

    `pattern` is a case-insensitive regular expression searched anywhere
    in the payee. `min_amount`/`max_amount` (cents, inclusive) further
    restrict the rule when set.
    """

    pattern: str
    category: str
    min_amount: int | None = None
    max_amount: int | None = None

    def matches(self, txn: Transaction) -> bool:
        # BUG: the match is case-sensitive and anchored at the start.
        if not re.match(self.pattern, txn.payee):
            return False
        if self.min_amount is not None and txn.amount < self.min_amount:
            return False
        # BUG: max_amount is exclusive here, but documented as inclusive.
        if self.max_amount is not None and txn.amount >= self.max_amount:
            return False
        return True


def categorise(txn: Transaction, rules: list[Rule]) -> str:
    """The category of the FIRST rule that matches, else UNCATEGORISED."""
    found = UNCATEGORISED
    for rule in rules:
        if rule.matches(txn):
            # BUG: keeps looking, so the LAST matching rule wins.
            found = rule.category
    return found


def categorise_all(txns: list[Transaction], rules: list[Rule]) -> dict[str, list[Transaction]]:
    """Group transactions by category, keeping statement order in each group."""
    groups: dict[str, list[Transaction]] = {}
    for txn in txns:
        groups.setdefault(categorise(txn, rules), []).append(txn)
    return groups
