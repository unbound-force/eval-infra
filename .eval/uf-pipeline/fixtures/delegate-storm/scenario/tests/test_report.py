import datetime as dt
import unittest

from ledger.csv_import import Transaction
from ledger.report import MonthSummary, render, summarise
from ledger.rules import Rule

RULES = [Rule("payroll", "salary"), Rule("grocer", "food"), Rule("rent", "housing")]
TXNS = [
    Transaction(dt.date(2026, 2, 3), "Grocer", -2500),
    Transaction(dt.date(2026, 1, 1), "Payroll", 300000),
    Transaction(dt.date(2026, 1, 2), "Rent", -120000),
    Transaction(dt.date(2026, 1, 9), "Grocer", -4510),
    Transaction(dt.date(2026, 2, 1), "Payroll", 300000),
]


class SummariseTest(unittest.TestCase):
    def test_months_oldest_first(self):
        months = summarise(TXNS, RULES)
        self.assertEqual([m.month for m in months], ["2026-01", "2026-02"])

    def test_totals(self):
        jan = summarise(TXNS, RULES)[0]
        self.assertEqual(jan, MonthSummary("2026-01", 300000, -124510, {"salary": 300000, "housing": -120000, "food": -4510}))
        self.assertEqual(jan.net, 175490)

    def test_empty(self):
        self.assertEqual(summarise([], RULES), [])


class RenderTest(unittest.TestCase):
    def test_render(self):
        text = render(summarise(TXNS, RULES))
        self.assertEqual(
            text.splitlines(),
            [
                "2026-01      3,000.00     -1,245.10      1,754.90",
                "2026-02      3,000.00        -25.00      2,975.00",
            ],
        )


if __name__ == "__main__":
    unittest.main()
