import datetime as dt
import unittest

from ledger.csv_import import Transaction
from ledger.rules import UNCATEGORISED, Rule, categorise, categorise_all

D = dt.date(2026, 1, 1)


class RuleTest(unittest.TestCase):
    def test_search_anywhere_ignoring_case(self):
        rule = Rule("grocer", "food")
        self.assertTrue(rule.matches(Transaction(D, "Big GROCER Ltd", -100)))

    def test_amount_bounds_inclusive(self):
        rule = Rule("cafe", "treats", min_amount=-1000, max_amount=-100)
        self.assertTrue(rule.matches(Transaction(D, "Cafe", -100)))
        self.assertTrue(rule.matches(Transaction(D, "Cafe", -1000)))
        self.assertFalse(rule.matches(Transaction(D, "Cafe", -1001)))


class CategoriseTest(unittest.TestCase):
    rules = [Rule("amazon", "shopping"), Rule("amazon prime", "subscriptions"), Rule("rent", "housing")]

    def test_first_match_wins(self):
        self.assertEqual(categorise(Transaction(D, "Amazon Prime", -1499), self.rules), "shopping")

    def test_uncategorised(self):
        self.assertEqual(categorise(Transaction(D, "Mystery", -1), self.rules), UNCATEGORISED)

    def test_group(self):
        txns = [Transaction(D, "Rent Co", -90000), Transaction(D, "amazon", -500), Transaction(D, "Rent Co", -100)]
        groups = categorise_all(txns, self.rules)
        self.assertEqual([t.amount for t in groups["housing"]], [-90000, -100])
        self.assertEqual(list(groups), ["housing", "shopping"])


if __name__ == "__main__":
    unittest.main()
