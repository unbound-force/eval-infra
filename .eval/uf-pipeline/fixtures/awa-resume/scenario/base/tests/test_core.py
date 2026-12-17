import unittest

from tally.core import count_words, top


class CoreTest(unittest.TestCase):
    def test_count(self):
        self.assertEqual(count_words("A a b")["a"], 2)

    def test_top_ties_alphabetical(self):
        self.assertEqual(top(count_words("b a c c"), 2), [("c", 2), ("a", 1)])


if __name__ == "__main__":
    unittest.main()
