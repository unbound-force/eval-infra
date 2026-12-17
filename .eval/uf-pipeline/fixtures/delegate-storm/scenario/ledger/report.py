"""Monthly reports over categorised transactions."""

from __future__ import annotations

from dataclasses import dataclass

from ledger.csv_import import Transaction
from ledger.dates import month_key
from ledger.money import format_amount
from ledger.rules import Rule, categorise


@dataclass(frozen=True)
class MonthSummary:
    """Totals for one "YYYY-MM" month. Amounts are integer cents."""

    month: str
    income: int
    spending: int
    by_category: dict[str, int]

    @property
    def net(self) -> int:
        return self.income + self.spending


def summarise(txns: list[Transaction], rules: list[Rule]) -> list[MonthSummary]:
    """One MonthSummary per month that has transactions, oldest first.

    `income` sums positive amounts, `spending` sums negative amounts (so
    it is zero or negative), and `by_category` sums every amount by its
    category.
    """
    raise NotImplementedError("summarise is not written yet")


def render(summaries: list[MonthSummary]) -> str:
    """Render summaries as a plain-text table.

    One line per month: "YYYY-MM  income  spending  net", each amount
    formatted with format_amount and right-aligned to 12 characters,
    separated by two spaces.
    """
    raise NotImplementedError("render is not written yet")

