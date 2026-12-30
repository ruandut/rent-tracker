"""Reviewing a statement, which saves nothing, and importing what was kept."""

from datetime import date, timedelta
from decimal import Decimal

from django.db import transaction

from apps.core.errors import UserFacingError
from apps.core.filters import RangeFilter
from apps.ledger.models import Beneficiary, PaymentMethod, RentalUnit, Transaction

from . import matching, reader
from .models import StatementLine, StatementTemplate
from .reader import spoken_date

MOST_LINES = 1000


def _pick_template(realm, text: str, chosen=None) -> StatementTemplate:
    if chosen:
        return chosen
    for template in StatementTemplate.objects.in_realm(realm).in_order_of_preference():
        if reader.fits(text, template.definition):
            return template
    raise reader.ReadError("No statement template fits this PDF. Add one for this bank first.")


def _find_account(realm, number: str) -> PaymentMethod | None:
    """By its full number, then by its last four digits; only when exactly one matches."""
    if not number:
        return None
    accounts = list(PaymentMethod.objects.in_realm(realm))
    exact = [a for a in accounts if matching.digits(a.account_number) == number]
    found = exact or [a for a in accounts if a.last4 and a.last4 == number[-4:]]
    return found[0] if len(found) == 1 else None


def _warning(account: PaymentMethod, number: str) -> str:
    own = matching.digits(account.account_number)
    differs = own != number if own else bool(account.last4) and account.last4 != number[-4:]
    if not number or not differs:
        return ""
    return (
        f"This statement is for the account ending {number[-4:]}, "
        f"but {account.name} has a different number."
    )


def _keys(lines) -> list[str]:
    """date|signed amount|balance|n for each, where n counts identical ones."""
    seen: dict[str, int] = {}
    keys = []
    for line in lines:
        base = f"{line.date.isoformat()}|{line.amount:.2f}|{line.balance:.2f}"
        seen[base] = seen.get(base, 0) + 1
        keys.append(f"{base}|{seen[base]}")
    return keys


def _known(realm, account, template, texts) -> matching.Known:
    return matching.Known(
        units=list(RentalUnit.objects.in_realm(realm).filter(is_active=True)),
        beneficiaries=list(Beneficiary.objects.in_realm(realm)),
        accounts=list(PaymentMethod.objects.in_realm(realm).active().exclude(pk=account.pk)),
        latest=StatementLine.objects.in_realm(realm).latest_like(texts),
        transfer_words=template.definition.get("transfer_words", []),
    )


def _balance_at(realm, account, day) -> Decimal:
    rows = PaymentMethod.objects.in_realm(realm).with_balance(RangeFilter(date_to=day))
    return rows.get(pk=account.pk).balance


def _reviewed_lines(realm, account, template, statement) -> list[dict]:
    keys = _keys(statement.lines)
    bank_texts = ["\n".join(line.text) for line in statement.lines]
    mine = StatementLine.objects.in_realm(realm).of_account(account)
    stored = mine.by_key(keys)
    if len(stored) < len(keys):
        days = [line.date for line in statement.lines]
        others = mine.dated(min(days), max(days)).exclude(key__in=keys).with_entries()
        unknown = {k: t for k, t in zip(keys, bank_texts, strict=True) if k not in stored}
        stored |= matching.same_lines(unknown, others)
    # A line seen before that has no entry is compared too: it may have been typed in since.
    open_lines = [
        index
        for index, key in enumerate(keys)
        if key not in stored or stored[key].transaction_id is None
    ]

    entries = (
        Transaction.objects.in_realm(realm)
        .listed()
        .near(
            account.pk,
            [statement.lines[index].date for index in open_lines],
            days=matching.NEAR_DAYS,
        )
    )
    accounted = mine.accounted()
    found = matching.find_duplicates(
        [statement.lines[index] for index in open_lines],
        [entry for entry in entries if entry.id not in accounted],
        account.pk,
    )
    duplicates = {open_lines[position]: match for position, match in found.items()}

    known = _known(realm, account, template, [matching.tidy(text) for text in bank_texts])
    reviewed = []
    for index, (key, line, bank_text) in enumerate(
        zip(keys, statement.lines, bank_texts, strict=True)
    ):
        draft, unknown_transfer = matching.suggest(line, bank_text, account.pk, known)
        if key in stored:
            flag = "seen"
            match = stored[key].transaction or duplicates.get(index, (None, None))[1]
        elif index in duplicates:
            flag, match = duplicates[index]
        else:
            flag, match = ("transfer" if unknown_transfer else None), None
        reviewed.append(
            {
                "key": key,
                "bank_text": bank_text,
                "date": line.date,
                "amount": line.amount,
                "flag": flag,
                "match": match,
                "draft": draft,
            }
        )
    return reviewed


def review_statement(realm, data: bytes, account=None, template=None) -> dict:
    """What the ledger would look like if the statement's lines were accepted. Without `account`,
    the statement's number says which; if it can't, there are no lines until one is picked."""
    text = reader.extract_text(data)
    template = _pick_template(realm, text, template)
    statement = reader.read_statement(text, template.definition)
    account = account or _find_account(realm, statement.account_number)

    review = {
        "template": template,
        "account_ending": statement.account_number[-4:],
        "payment_method": account,
        "warning": "",
        "date_from": statement.date_from,
        "date_to": statement.date_to,
        "opening_balance": statement.opening_balance,
        "closing_balance": statement.closing_balance,
        "ledger_opening": None,
        "ledger_closing": None,
        "checks": statement.checks,
        "entries": [],
        "lines": [],
    }
    if account is None:
        return review

    in_dates = RangeFilter(statement.date_from, statement.date_to)
    return review | {
        "warning": _warning(account, statement.account_number),
        "ledger_opening": _balance_at(realm, account, statement.date_from - timedelta(days=1)),
        "ledger_closing": _balance_at(realm, account, statement.date_to),
        "entries": list(
            Transaction.objects.in_realm(realm).listed().through(account.pk).filter(in_dates.q())
        ),
        "lines": _reviewed_lines(realm, account, template, statement),
    }


def _printed(key: str) -> tuple[date, Decimal]:
    """The date and signed amount the bank printed."""
    day, amount, *_ = key.split("|")
    return date.fromisoformat(day), Decimal(amount)


def _keeps_to(account, key: str, entry: dict) -> bool:
    """Whether the entry moves money on the statement's account, the way its bank line did."""
    deposit = _printed(key)[1] > 0
    if entry["kind"] == Transaction.Kind.TRANSFER:
        side = entry["transfer_to"] if deposit else entry["payment_method"]
    else:
        if (entry["kind"] == Transaction.Kind.INCOME) != deposit:
            return False
        side = entry["payment_method"]
    return side == account


def _could_be(account, key: str, entry: Transaction) -> bool:
    """Whether the bank line could be this ledger entry, as the review matches them."""
    day, amount = _printed(key)
    return (
        account.pk in (entry.payment_method_id, entry.transfer_to_id)
        and matching.effect(entry, account.pk) == amount
        and abs((entry.date - day).days) <= matching.NEAR_DAYS
    )


def _stored_line(realm, account, row: dict, entry) -> StatementLine:
    return StatementLine(
        realm=realm,
        payment_method=account,
        transaction=entry,
        key=row["key"],
        text=matching.tidy(row["bank_text"]),
        is_deposit=_printed(row["key"])[1] > 0,
    )


@transaction.atomic
def import_lines(realm, account, lines: list[dict], removed: list[dict]) -> int:
    """Adds the kept lines to the ledger and remembers them and the removed ones, all or nothing.

    Each of `lines` has `key`, `bank_text` and `entry`, a checked transaction's fields; each of
    `removed` has `key`, `bank_text` and the entry it duplicates, `match`, if any.
    """
    if not lines and not removed:
        raise UserFacingError("There's nothing to import.")
    # Held until the lines are stored, so two people can't import the same statement.
    account = PaymentMethod.objects.in_realm(realm).select_for_update().get(pk=account.pk)
    rows = StatementLine.objects.in_realm(realm).of_account(account)
    stored = rows.by_key([row["key"] for row in [*lines, *removed]])

    for row in lines:
        known = stored.get(row["key"])
        if known and known.transaction_id:
            day = spoken_date(_printed(row["key"])[0])
            raise UserFacingError(
                f"The line on {day} was already imported. Read the statement again."
            )
        if not _keeps_to(account, row["key"], row["entry"]):
            raise UserFacingError("This line has to stay on the statement's account.")

    removed = [row for row in removed if row["key"] not in stored]
    matches = [row["match"].pk for row in removed if row.get("match")]
    if len(set(matches)) != len(matches) or not all(
        _could_be(account, row["key"], row["match"]) for row in removed if row.get("match")
    ):
        raise UserFacingError(
            "A removed line doesn't match its ledger entry. Read the statement again."
        )

    entries = _add_entries(realm, [row["entry"] for row in lines])
    new, put_back = [], []
    for row, entry in zip(lines, entries, strict=True):
        if known := stored.get(row["key"]):  # Removed before.
            known.transaction = entry
            put_back.append(known)
        else:
            new.append(_stored_line(realm, account, row, entry))
    new += [_stored_line(realm, account, row, row.get("match")) for row in removed]
    StatementLine.objects.bulk_create(new)
    StatementLine.objects.in_realm(realm).bulk_update(put_back, ["transaction"])
    return len(lines)


def _add_entries(realm, entries: list[dict]) -> list[Transaction]:
    """New ledger entries with their tags, in a few queries however many there are."""
    made = Transaction.objects.bulk_create(
        Transaction(
            **{name: value for name, value in entry.items() if name != "tags"},
            realm=realm,
            source=Transaction.Source.STATEMENT,
        )
        for entry in entries
    )
    link = Transaction.tags.through
    link.objects.bulk_create(
        link(transaction_id=row.pk, tag_id=tag.pk)
        for row, entry in zip(made, entries, strict=True)
        for tag in {tag.pk: tag for tag in entry.get("tags", [])}.values()
    )
    return made
