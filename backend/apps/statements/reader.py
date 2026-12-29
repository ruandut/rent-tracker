"""Reads a bank statement PDF into its lines. Pure functions: no database, no model or OCR.

A statement template (see defaults.py for Standard Bank's) says which texts identify the bank,
how dates are written and what the opening balance, account number and totals are labelled.
Labels are matched as plain text, ignoring case, never as patterns.

An entry starts at a line beginning with a date and ends at a line ending in two amounts: the
entry's amount, then the balance. Which way the money went comes from the balance, not from the
columns, so columns can move and no minus sign is needed.
"""

import io
import re
from dataclasses import dataclass, field
from datetime import date, datetime
from decimal import Decimal

from pypdf import PdfReader
from pypdf.errors import DependencyError, PyPdfError

from apps.core.errors import UserFacingError
from apps.core.money import ZERO, rand

# How a date is written: its pattern, and how to parse what matched.
DATE_FORMATS = {
    "DD MMM YY": (r"\d{1,2} [A-Za-z]{3} \d{2}", "%d %b %y"),
    "DD MMM YYYY": (r"\d{1,2} [A-Za-z]{3} \d{4}", "%d %b %Y"),
    "DD/MM/YY": (r"\d{2}/\d{2}/\d{2}", "%d/%m/%y"),
    "DD/MM/YYYY": (r"\d{2}/\d{2}/\d{4}", "%d/%m/%Y"),
    "DD-MM-YYYY": (r"\d{2}-\d{2}-\d{4}", "%d-%m-%Y"),
    "YYYY-MM-DD": (r"\d{4}-\d{2}-\d{2}", "%Y-%m-%d"),
    "YYYY/MM/DD": (r"\d{4}/\d{2}/\d{2}", "%Y/%m/%d"),
}

# "1,234.50", "1 234.50", "-7.50", "(7.50)", "-R29,660.72", "R -1.00" or "7.50 Cr".
AMOUNT = re.compile(
    r"(?P<sign>-\s?)?(?P<open>\()?(?:-\s?)?(?:R\s?)?(?:-\s?)?"
    r"(?P<digits>\d{1,3}(?:[ ,]\d{3})+|\d+)(?P<cents>\.\d{2})\)?"
    r"(?:\s?(?P<suffix>[CcDd][Rr]))?"
)
# Columns are two or more spaces apart, which keeps "1 234.50" and a text's "DEC 25" whole.
COLUMNS = re.compile(r"\s{2,}")
# A dated line that never reaches two amounts, such as a stamp, is given up after this many.
MOST_TEXT_LINES = 8


class ReadError(UserFacingError):
    def __init__(self, message: str):
        super().__init__(message, field="file")


@dataclass(frozen=True)
class Line:
    date: date
    amount: Decimal  # Signed: money in is positive.
    balance: Decimal
    text: tuple[str, ...]


@dataclass
class Statement:
    account_number: str  # Digits only, or "".
    date_from: date
    date_to: date
    opening_balance: Decimal
    closing_balance: Decimal
    lines: list[Line]
    checks: list[dict] = field(default_factory=list)


def extract_text(data: bytes) -> str:
    """The PDF's text, laid out as printed. Some banks mark a statement as encrypted though it
    opens without a password."""
    try:
        reader = PdfReader(io.BytesIO(data))
        if reader.is_encrypted and not reader.decrypt(""):
            raise ReadError("This PDF is password protected. Save an unprotected copy first.")
        pages = [page.extract_text(extraction_mode="layout") for page in reader.pages]
    except (
        PyPdfError,
        DependencyError,
        AttributeError,
        IndexError,
        KeyError,
        NotImplementedError,
        TypeError,
        ValueError,
    ) as exc:
        raise ReadError("This file couldn't be read as a PDF.") from exc
    text = "\n".join(line.rstrip() for page in pages for line in page.splitlines())
    if not text.strip():
        raise ReadError("This PDF has no readable text, so it's probably a scan.")
    return text


def fits(text: str, definition: dict) -> bool:
    lowered = text.casefold()
    return all(words.casefold() in lowered for words in definition["recognise"])


def parse_amount(cell: str) -> Decimal | None:
    """The amount a cell holds, negative when marked as such; None when it isn't one."""
    found = AMOUNT.fullmatch(cell.strip())
    if not found:
        return None
    value = Decimal(re.sub(r"[ ,]", "", found["digits"]) + found["cents"])
    suffix = (found["suffix"] or "").casefold()
    negative = "-" in cell or found["open"] or suffix == "dr"
    return -value if negative else value


def _parse_date(value: str, date_format: str) -> date | None:
    try:
        return datetime.strptime(value, DATE_FORMATS[date_format][1]).date()
    except ValueError:
        return None


def _after(line: str, label: str) -> str | None:
    """What follows `label` on the line, up to the next column; None without the label."""
    if not label:
        return None
    at = line.casefold().find(label.casefold())
    if at < 0:
        return None
    return COLUMNS.split(line[at + len(label) :].strip())[0]


def _account_number(lines: list[str], label: str) -> str:
    for line in lines:
        digits = re.sub(r"\D", "", _after(line, label) or "")
        if digits:
            return digits
    return ""


def _labelled_date(lines: list[str], label: str, date_format: str) -> date | None:
    pattern = DATE_FORMATS[date_format][0]
    for line in lines:
        rest = _after(line, label)
        found = rest and re.match(pattern, rest)
        if found and (day := _parse_date(found.group(), date_format)):
            return day
    return None


def _total(lines: list[str], label: str) -> Decimal | None:
    """The last amount printed straight after `label`."""
    total = None
    for line in lines:
        rest = _after(line, label)
        if rest is not None and (amount := parse_amount(rest.lstrip(": "))) is not None:
            total = abs(amount)
    return total


def _entries(lines: list[str], definition: dict, earliest: date | None, latest: date | None):
    """(opening balance, [(date, amount, balance, text)], the lines that aren't part of one, those
    after the last entry, and the dates of entries that two printed dates could belong to).

    A line of an entry's text can start with a date too ("01 Sep 26 INVOICE"). One from before the
    last entry, or outside the statement's dates, is text. Any other starts a new entry, since the
    open one may only be a stamp, and is reported as doubtful.
    """
    pattern, date_format = DATE_FORMATS[definition["date_format"]][0], definition["date_format"]
    starts = re.compile(rf"\s*({pattern})(?=\s|$)")
    opening_label = definition["opening_label"].casefold()
    opening, entries, others, after_last, doubtful = None, [], [], [], []
    day, text, held, unsure = None, [], [], False

    for line in lines:
        after_last.append(line)
        cells = [cell for cell in COLUMNS.split(line.strip()) if cell]
        if opening_label in line.casefold():
            if opening is None and cells:
                opening = parse_amount(cells[-1])
            others += [*held, line]
            day, text, held = None, [], []
            continue
        if found := starts.match(line):
            parsed = _parse_date(found[1], date_format)
            has_text = day is not None and bool(text and text[0])
            since = entries[-1][0] if entries else earliest
            if has_text and parsed:
                if (since and parsed < since) or (latest and parsed > latest):
                    parsed = None
            if parsed:
                unsure = has_text
                others += held
                day, text, held = parsed, [], []
                cells = [cell for cell in COLUMNS.split(line[found.end() :].strip()) if cell]
        if day is None:
            others.append(line)
            continue
        held.append(line)
        amounts = [parse_amount(cell) for cell in cells[-2:]]
        if len(amounts) == 2 and None not in amounts:
            text.append(" ".join(cells[:-2]))
            entries.append((day, amounts[0], amounts[1], tuple(part for part in text if part)))
            if unsure:
                doubtful.append(day)
            day, text, held, unsure, after_last = None, [], [], False, []
        else:
            text.append(" ".join(cells))
            if len(held) >= MOST_TEXT_LINES:
                others += held
                day, text, held = None, [], []
    return opening, entries, others + held, after_last, doubtful


def _check_nothing_follows(lines: list[str], date_format: str, balance: Decimal) -> None:
    """Refuses a statement whose last line wasn't read. Any other missing line shows up in the next
    one's balance, but the last has none after it."""
    starts = re.compile(rf"\s*({DATE_FORMATS[date_format][0]})(?=\s|$)")
    for line in lines:
        amounts = [abs(parse_amount(found.group()) or ZERO) for found in AMOUNT.finditer(line)]
        dated = starts.match(line) and any(amount != abs(balance) for amount in amounts)
        moves = len(amounts) > 1 and amounts[-2] and _moves(balance, amounts[-2], amounts[-1])
        if dated or moves:
            raise ReadError(
                "There's a line after the last one that couldn't be read, so nothing was read: "
                f'"{" ".join(line.split())[:80]}"'
            )


def _moves(balance: Decimal, amount: Decimal, after: Decimal) -> bool:
    """Whether `amount` takes the balance to `after`, whichever signs weren't readable."""
    return any(abs(sign * after - balance) == amount for sign in (1, -1))


def spoken_date(value: date) -> str:
    return f"{value.day} {value:%b %Y}"


def read_statement(text: str, definition: dict) -> Statement:
    """The statement's lines, refused as a whole if any balance doesn't follow from the last."""
    lines = text.splitlines()
    date_format = definition["date_format"]
    date_from = _labelled_date(lines, definition.get("from_label"), date_format)
    date_to = _labelled_date(lines, definition.get("to_label"), date_format)
    opening, entries, others, after_last, doubtful = _entries(lines, definition, date_from, date_to)
    if not entries:
        raise ReadError("No transactions were found in this statement.")
    if opening is None:
        raise ReadError(
            "No opening balance was found, so nothing was read. "
            "Check the template's opening balance label."
        )

    balance, rows = opening, []
    for day, printed, after, words in entries:
        moved = after - balance
        if abs(moved) != abs(printed):
            where = spoken_date(day)
            raise ReadError(
                f"The balance doesn't add up at the line on {where}, so nothing was read."
            )
        balance = after
        if moved:  # A line that moves nothing has nothing to import.
            rows.append(Line(date=day, amount=moved, balance=after, text=words))

    _check_nothing_follows(after_last, date_format, balance)

    days = [day for day, *_ in entries]
    statement = Statement(
        account_number=_account_number(lines, definition["account_label"]),
        date_from=date_from or min(days),
        date_to=date_to or max(days),
        opening_balance=opening,
        closing_balance=balance,
        lines=rows,
    )
    statement.checks = [{"label": "Every line's balance follows from the one before", "ok": True}]
    statement.checks += [
        {
            "label": f"The line on {spoken_date(day)} may have the wrong date: two were printed",
            "ok": False,
        }
        for day in doubtful
    ]
    for label_key, name, sign in (
        ("payments_label", "Payments", -1),
        ("deposits_label", "Deposits", 1),
    ):
        printed = _total(others, definition.get(label_key))
        if printed is None:
            label = f"The statement's total for {name.lower()} wasn't found, so it isn't checked"
            statement.checks.append({"label": label, "ok": False})
            continue
        read = sum((row.amount * sign for row in rows if row.amount * sign > 0), ZERO)
        ok = read == printed
        label = (
            f"{name} add up to {rand(read)}"
            if ok
            else f"{name} add up to {rand(read)}, but the statement says {rand(printed)}"
        )
        statement.checks.append({"label": label, "ok": ok})
    return statement
