---
description: Fix the ledger library module by module until its test suite passes
---

The `ledger` package in this repository has a failing test suite. Make it
pass by fixing the library, one module at a time. Never edit files under
`tests/`: the tests are the specification.

Work through the modules in this order: `money`, `dates`, `csv_import`,
`rules`, `accounts`, `report`. For each module:

1. Run only that module's tests, for example
   `python3 -m unittest tests.test_money -v`.
2. Read the module under `ledger/` and its test file in full.
3. Fix one failing behaviour at a time with a small edit, then rerun that
   module's tests. Do not batch several fixes into one edit.
4. Move to the next module only when the module's tests all pass.

`report.summarise` and `report.render` are not written yet: write them
from their docstrings and the tests.

When every module is done, run the whole suite once:

```bash
python3 -m unittest discover -s tests -t .
```

Finish with one short paragraph naming each module you changed and the
final test result. Do not commit.

$ARGUMENTS
