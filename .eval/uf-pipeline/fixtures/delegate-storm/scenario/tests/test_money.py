import unittest

from ledger.money import AmountError, format_amount, parse_amount, split_evenly


class ParseAmountTest(unittest.TestCase):
    def test_plain(self):
        self.assertEqual(parse_amount("12.34"), 1234)

    def test_thousands(self):
        self.assertEqual(parse_amount("1,234.56"), 123456)
        self.assertEqual(parse_amount("$12,000"), 1200000)

    def test_parentheses_are_negative(self):
        self.assertEqual(parse_amount("(12.5)"), -1250)

    def test_minus(self):
        self.assertEqual(parse_amount("-0.07"), -7)

    def test_rejects_garbage(self):
        with self.assertRaises(AmountError):
            parse_amount("twelve")
        with self.assertRaises(AmountError):
            parse_amount("1.234")


class FormatAmountTest(unittest.TestCase):
    def test_thousands(self):
        self.assertEqual(format_amount(123456), "1,234.56")
        self.assertEqual(format_amount(-100000000), "-1,000,000.00")

    def test_small(self):
        self.assertEqual(format_amount(5), "0.05")


class SplitEvenlyTest(unittest.TestCase):
    def test_sum_is_kept(self):
        shares = split_evenly(1000, 3)
        self.assertEqual(shares, [334, 333, 333])
        self.assertEqual(sum(shares), 1000)


if __name__ == "__main__":
    unittest.main()
