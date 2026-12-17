"""Account balances built from transactions."""

from __future__ import annotations

import datetime as dt
from dataclasses import dataclass, field

from ledger.csv_import import Transaction


class OverdraftError(RuntimeError):
    """Raised when a withdrawal would take a no-overdraft account below zero."""


@dataclass
class Account:
    """A running account. Amounts are integer cents."""

    name: str
    opening_balance: int = 0
    allow_overdraft: bool = True
    history: list[Transaction] = field(default_factory=list)

    @property
    def balance(self) -> int:
        # BUG: subtracts transactions; deposits are positive amounts and
        # withdrawals negative, so the balance is opening + sum.
        return self.opening_balance - sum(t.amount for t in self.history)

    def post(self, txn: Transaction) -> None:
        """Record a transaction, refusing an overdraft when not allowed."""
        # BUG: the overdraft check is missing.
        self.history.append(txn)

    def balance_on(self, day: dt.date) -> int:
        """Balance at the end of `day` (transactions on that day included)."""
        # BUG: excludes transactions dated exactly `day`.
        return self.opening_balance + sum(t.amount for t in self.history if t.date < day)
