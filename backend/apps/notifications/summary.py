"""The summary text itself: where the account stands, to date."""

from datetime import date
from decimal import Decimal

from django.utils import timezone

from apps.core.dates import month_start
from apps.core.money import ZERO
from apps.ledger.models import PaymentMethod, Transaction


def money(value: Decimal) -> str:
    sign = "-" if value < 0 else ""
    return f"{sign}R {abs(value):,.2f}".replace(",", " ")


def _totals(realm, label: str, start: date, today: date) -> list[str]:
    totals = Transaction.objects.in_realm(realm).filter(date__range=(start, today)).totals()
    return [
        label,
        f"  In:  {money(totals['income'])}",
        f"  Out: {money(totals['expense'])}",
        f"  Net: {money(totals['net'])}",
    ]


def build_summary(realm) -> tuple[str, str]:
    """A realm's (subject, body) as plain text, which reads the same in an email and in
    Telegram."""
    today = timezone.localdate()
    accounts = list(PaymentMethod.objects.in_realm(realm).active().with_balance())
    balance = sum((account.balance for account in accounts), ZERO)

    lines = [f"Account balance: {money(balance)}"]
    lines += [f"  {account.name}: {money(account.balance)}" for account in accounts]
    lines += ["", *_totals(realm, f"{today:%B %Y} to date", month_start(today), today)]
    lines += ["", *_totals(realm, f"{today.year} to date", today.replace(month=1, day=1), today)]

    subject = f"Rent Tracker summary for {realm.name}, {today.day} {today:%B %Y}"
    return subject, "\n".join(lines)
