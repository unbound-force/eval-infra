import datetime as dt
import unittest

from ledger.accounts import Account, OverdraftError
from ledger.csv_import import Transaction


class AccountTest(unittest.TestCase):
    def test_balance(self):
        acct = Account("checking", opening_balance=10000)
        acct.post(Transaction(dt.date(2026, 1, 1), "Payroll", 50000))
        acct.post(Transaction(dt.date(2026, 1, 2), "Rent", -30000))
        self.assertEqual(acct.balance, 30000)

    def test_overdraft_refused(self):
        acct = Account("savings", opening_balance=1000, allow_overdraft=False)
        with self.assertRaises(OverdraftError):
            acct.post(Transaction(dt.date(2026, 1, 1), "ATM", -1001))
        self.assertEqual(acct.history, [])
        acct.post(Transaction(dt.date(2026, 1, 1), "ATM", -1000))
        self.assertEqual(acct.balance, 0)

    def test_balance_on_includes_the_day(self):
        acct = Account("checking")
        acct.post(Transaction(dt.date(2026, 1, 1), "A", 100))
        acct.post(Transaction(dt.date(2026, 1, 2), "B", 200))
        acct.post(Transaction(dt.date(2026, 1, 3), "C", 400))
        self.assertEqual(acct.balance_on(dt.date(2026, 1, 2)), 300)


if __name__ == "__main__":
    unittest.main()
