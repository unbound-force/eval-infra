import unittest
from collections import Counter

from tally.export import to_csv


class ExportTest(unittest.TestCase):
    def test_header_and_order(self):
        self.assertEqual(to_csv(Counter({"b": 1, "a": 3})), "word,count\na,3\nb,1\n")

    def test_limit(self):
        self.assertEqual(to_csv(Counter({"b": 1, "a": 3}), limit=1), "word,count\na,3\n")

    def test_quotes_commas(self):
        self.assertEqual(to_csv(Counter({"x,y": 1})), 'word,count\n"x,y",1\n')

    def test_negative_limit(self):
        with self.assertRaises(ValueError):
            to_csv(Counter(), limit=-1)


if __name__ == "__main__":
    unittest.main()
