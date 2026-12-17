## 1. Export

- [x] 1.1 Add `tally/export.py` with `to_csv(counts, limit=None)` reusing `tally.core.top`
- [x] 1.2 Reject negative limits with `ValueError`
- [x] 1.3 Use `\n` line endings and the `csv` writer for quoting

## 2. Tests

- [x] 2.1 Add `tests/test_export.py`: header and order, limit, quoting, negative limit
- [x] 2.2 Run the whole suite green
