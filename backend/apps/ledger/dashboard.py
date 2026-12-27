"""What the dashboard shows: balances now, this month so far, and the chosen range."""

from django.utils import timezone

from apps.core.dates import month_start
from apps.core.filters import RangeFilter
from apps.core.money import ZERO

from .models import PaymentMethod, Transaction

RECENT = 8


def dashboard_figures(realm, within: RangeFilter) -> dict:
    today = timezone.localdate()
    this_month = RangeFilter(month_start(today), today, within.unit)
    accounts = list(PaymentMethod.objects.in_realm(realm).active().with_balance())
    transactions = Transaction.objects.in_realm(realm)
    in_range = transactions.filter(within.q())

    balance = sum((account.balance for account in accounts), ZERO)
    savings = sum((account.balance for account in accounts if account.is_savings), ZERO)
    return {
        "balance": balance,
        "available": balance - savings,
        "savings": savings,
        "accounts": accounts,
        "month": {
            "start": this_month.date_from,
            **transactions.filter(this_month.q()).totals(),
        },
        "range": in_range.totals(),
        "monthly": in_range.by_month(),
        "by_tag": in_range.spending_by_tag(),
        "recent": in_range.listed()[:RECENT],
    }
