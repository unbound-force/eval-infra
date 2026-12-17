import datetime as dt
import unittest

from ledger.dates import is_leap_year, month_end, month_key, parse_date


class ParseDateTest(unittest.TestCase):
    def test_iso(self):
        self.assertEqual(parse_date("2026-02-28"), dt.date(2026, 2, 28))

    def test_us(self):
        self.assertEqual(parse_date("02/28/2026"), dt.date(2026, 2, 28))
        self.assertEqual(parse_date(" 12/01/2025 "), dt.date(2025, 12, 1))

    def test_garbage(self):
        with self.assertRaises(ValueError):
            parse_date("yesterday")


class LeapYearTest(unittest.TestCase):
    def test_rule(self):
        self.assertTrue(is_leap_year(2024))
        self.assertFalse(is_leap_year(2026))
        self.assertFalse(is_leap_year(1900))
        self.assertTrue(is_leap_year(2000))


class MonthTest(unittest.TestCase):
    def test_month_end(self):
        self.assertEqual(month_end(dt.date(2024, 2, 3)), dt.date(2024, 2, 29))
        self.assertEqual(month_end(dt.date(2100, 2, 3)), dt.date(2100, 2, 28))
        self.assertEqual(month_end(dt.date(2026, 4, 30)), dt.date(2026, 4, 30))

    def test_month_key(self):
        self.assertEqual(month_key(dt.date(2026, 3, 9)), "2026-03")


if __name__ == "__main__":
    unittest.main()
