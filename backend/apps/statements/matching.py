"""What a bank line already is in the ledger, and what it most likely is if it isn't there.
Pure functions over rows already loaded."""

import re
from dataclasses import dataclass, field
from decimal import Decimal

INCOME, EXPENSE, TRANSFER = "income", "expense", "transfer"
# How many days either side an entry may be and still be the same money.
NEAR_DAYS = 3


def tidy(bank_text: str) -> str:
    """The bank's text for matching: lower case, single spaces, times (09H15) dropped."""
    without_times = re.sub(r"\b\d{1,2}h\d{2}\b", " ", bank_text.casefold())
    return " ".join(without_times.split())


def same_lines(lines: dict[str, str], stored) -> dict:
    """{key: stored line} for `lines`, {key: bank's text}, that were stored under another balance:
    the bank dated something back, which moves every balance after it. Those with the same date,
    amount and text are the same line, one for one."""
    waiting: dict[tuple, list] = {}
    for row in sorted(stored, key=lambda row: row.id):
        waiting.setdefault((*row.key.split("|")[:2], row.text), []).append(row)
    found = {}
    for key, bank_text in lines.items():
        if rows := waiting.get((*key.split("|")[:2], tidy(bank_text))):
            found[key] = rows.pop(0)
    return found


def effect(entry, account_id: int) -> Decimal:
    """What a ledger entry does to an account: positive in, negative out."""
    if entry.kind == TRANSFER:
        return entry.amount if entry.transfer_to_id == account_id else -entry.amount
    return entry.amount if entry.kind == INCOME else -entry.amount


def find_duplicates(lines, entries, account_id: int) -> dict[int, tuple]:
    """{index of a line: (flag, entry)}. Each entry accounts for one line at most, exact dates
    first, then the nearest."""
    by_effect: dict[Decimal, list] = {}
    for entry in entries:
        by_effect.setdefault(effect(entry, account_id), []).append(entry)
    pairs = sorted(
        (abs((entry.date - line.date).days), index, entry.id, entry)
        for index, line in enumerate(lines)
        for entry in by_effect.get(line.amount, [])
        if abs((entry.date - line.date).days) <= NEAR_DAYS
    )
    found, used = {}, set()
    for days, index, entry_id, entry in pairs:
        if index not in found and entry_id not in used:
            found[index] = ("possible_duplicate" if days else "duplicate", entry)
            used.add(entry_id)
    return found


@dataclass
class Known:
    """What suggestions are made from. Only active units and accounts belong in it."""

    units: list  # RentalUnit
    beneficiaries: list  # Beneficiary
    accounts: list  # PaymentMethod, without the statement's own
    latest: dict  # {(text, is_deposit): StatementLine}
    transfer_words: list[str] = field(default_factory=list)


def has_transfer_words(text: str, words) -> bool:
    return any(tidy(word) in text for word in words)


def digits(value: str) -> str:
    return re.sub(r"\D", "", value)


def account_in(text: str, accounts):
    """The one account a number in the text ends the way of, at least four digits."""
    found = set()
    for account in accounts:
        number = digits(account.account_number) or account.last4
        for run in re.findall(r"\d{4,}", text):
            length = min(len(run), len(number))
            if length >= 4 and run[-length:] == number[-length:]:
                found.add(account)
    return found.pop() if len(found) == 1 else None


def _named(text: str, rows, names):
    """The one row with a name that's in the text as whole words."""
    found = [
        row
        for row in rows
        if any(
            (wanted := tidy(name)) and re.search(rf"(?<!\w){re.escape(wanted)}(?!\w)", text)
            for name in names(row)
        )
    ]
    return found[0] if len(found) == 1 else None


def _as_last_time(line, text, account_id: int, known: Known) -> dict | None:
    stored = known.latest.get((text, line.amount > 0))
    if not stored:
        return None
    entry = stored.transaction
    units = {unit.id for unit in known.units}
    unit = entry.rental_unit_id if entry.rental_unit_id in units else None
    if entry.kind == TRANSFER:
        # The other side from the account whose statement it was.
        own = stored.payment_method_id
        other = entry.transfer_to_id if entry.payment_method_id == own else entry.payment_method_id
        if other == account_id or other not in {account.id for account in known.accounts}:
            return None
        return {"other_account": other}
    return {
        "rental_unit": unit,
        "beneficiary": entry.beneficiary_id,
        "tags": [tag.id for tag in entry.tags.all()],
    }


def _describe(bank_text: str) -> tuple[str, str]:
    """(description, reference): the bank's first line and its second, the other way round when
    the first holds only numbers."""
    parts = [*bank_text.split("\n"), ""]
    first, second = parts[0].strip(), parts[1].strip()
    if second and not re.search(r"[^\W\d_]", tidy(first)):
        first, second = second, first
    return first[:255], "" if second == first else second[:100]


def suggest(line, bank_text: str, account_id: int, known: Known) -> tuple[dict, bool]:
    """(the fields of a new transaction, whether it looks like a transfer to an account that
    isn't known). The first rule that applies wins: as last time, a transfer by its account
    number, then by name."""
    text = tidy(bank_text)
    words = has_transfer_words(text, known.transfer_words)
    matched = account_in(text, known.accounts) if words else None

    chosen = _as_last_time(line, text, account_id, known)
    if chosen is None and matched:
        chosen = {"other_account": matched.id}
    if chosen is None:
        unit = _named(text, known.units, lambda row: [row.tenant_name, row.name])
        payee = _named(text, known.beneficiaries, lambda row: [row.name])
        chosen = {
            "rental_unit": unit and unit.id,
            "beneficiary": payee and payee.id,
        }

    deposit = line.amount > 0
    other = chosen.pop("other_account", None)
    description, reference = _describe(bank_text)
    draft = {
        "kind": INCOME if deposit else EXPENSE,
        "amount": abs(line.amount),
        "date": line.date,
        "description": description,
        "payment_method": account_id,
        "transfer_to": None,
        "rental_unit": None,
        "beneficiary": None,
        "tags": [],
        "reference": reference,
        "notes": "",
        **chosen,
    }
    if other:
        draft.update(kind=TRANSFER, payment_method=other if deposit else account_id)
        draft["transfer_to"] = account_id if deposit else other
    return draft, words and not matched and not other
