import datetime as dt
import unittest

from ledger.csv_import import Transaction, read_statement, split_line


class SplitLineTest(unittest.TestCase):
    def test_plain(self):
        self.assertEqual(split_line("a,b,c"), ["a", "b", "c"])

    def test_quoted_comma(self):
        self.assertEqual(split_line('2026-01-02,"Acme, Inc",-1.00'), ["2026-01-02", "Acme, Inc", "-1.00"])

    def test_doubled_quote(self):
        self.assertEqual(split_line('x,"say ""hi""",y'), ["x", 'say "hi"', "y"])


class ReadStatementTest(unittest.TestCase):
    def test_reads_rows(self):
        text = "date,payee,amount,memo\n2026-01-02,Grocer,-45.10,weekly\n\n01/03/2026,\"Payroll, Co\",\"2,000.00\",\n"
        self.assertEqual(
            read_statement(text),
            [
                Transaction(dt.date(2026, 1, 2), "Grocer", -4510, "weekly"),
                Transaction(dt.date(2026, 1, 3), "Payroll, Co", 200000, ""),
            ],
        )

    def test_header_any_case_and_order(self):
        text = "Amount,Date,Payee\n(3.00),2026-02-01,Cafe\n"
        self.assertEqual(read_statement(text), [Transaction(dt.date(2026, 2, 1), "Cafe", -300, "")])

    def test_empty(self):
        self.assertEqual(read_statement(""), [])


if __name__ == "__main__":
    unittest.main()
