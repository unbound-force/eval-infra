"""Import bank statements exported as CSV."""

from __future__ import annotations

import datetime as dt
from dataclasses import dataclass

from ledger.dates import parse_date
from ledger.money import parse_amount


@dataclass(frozen=True)
class Transaction:
    """One statement line. Negative amounts are money leaving the account."""

    date: dt.date
    payee: str
    amount: int
    memo: str = ""


def split_line(line: str) -> list[str]:
    """Split one CSV line into fields.

    Fields may be wrapped in double quotes, which protect commas, and a
    doubled quote ("") inside a quoted field is a literal quote.
    """
    fields: list[str] = []
    current: list[str] = []
    quoted = False
    i = 0
    while i < len(line):
        ch = line[i]
        if quoted:
            if ch == '"':
                # BUG: a doubled quote should yield one literal quote, not
                # end the field.
                quoted = False
            else:
                current.append(ch)
        elif ch == '"':
            quoted = True
        elif ch == ",":
            fields.append("".join(current))
            current = []
        else:
            current.append(ch)
        i += 1
    fields.append("".join(current))
    return fields


def read_statement(text: str) -> list[Transaction]:
    """Read a statement with a header row: date,payee,amount[,memo].

    Header names are matched case-insensitively and may appear in any
    order. Blank lines are skipped.
    """
    lines = [line for line in text.splitlines() if line.strip()]
    if not lines:
        return []
    # BUG: header names are matched case-sensitively and in fixed order.
    header = split_line(lines[0])
    columns = {"date": 0, "payee": 1, "amount": 2, "memo": 3}
    if header[:3] != ["date", "payee", "amount"]:
        raise ValueError(f"unexpected header: {header}")
    out: list[Transaction] = []
    for line in lines[1:]:
        fields = split_line(line)
        memo = fields[columns["memo"]] if len(fields) > columns["memo"] else ""
        out.append(
            Transaction(
                date=parse_date(fields[columns["date"]]),
                payee=fields[columns["payee"]].strip(),
                amount=parse_amount(fields[columns["amount"]]),
                memo=memo.strip(),
            )
        )
    return out
