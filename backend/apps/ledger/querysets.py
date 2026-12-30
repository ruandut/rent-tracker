"""Rules about many units, accounts, payees, tags or ledger entries at once, and their totals.

Each is strict about realms (realms/querysets.py). A rule about one row is a method on its model.

Totals over a unit's, payee's or tag's transactions take `within`, a RangeFilter (core/filters.py).
Annotating drops Meta.ordering, so those spell it out again.
"""

from datetime import timedelta
from decimal import Decimal

from django.db.models import Count, F, OuterRef, Q, Subquery, Sum
from django.db.models.functions import Coalesce, TruncMonth

from apps.core.filters import RangeFilter
from apps.core.money import ZERO
from apps.realms.querysets import TenantQuerySet

# Kinds of transaction, as Transaction.Kind has them.
INCOME, EXPENSE, TRANSFER = "income", "expense", "transfer"


def _moved(kind: str, within: RangeFilter | None = None):
    """What the row's transactions of one kind add up to."""
    condition = Q(transactions__kind=kind)
    if within:
        condition &= within.q(prefix="transactions__")
    return Coalesce(Sum("transactions__amount", filter=condition), ZERO)


def _received(within: RangeFilter | None = None):
    """Money moved into each account. A subquery, because a second join would repeat rows."""
    from .models import Transaction

    moved = Transaction.objects.filter(transfer_to=OuterRef("pk"))
    if within:
        moved = moved.filter(within.q())
    totals = moved.order_by().values("transfer_to").annotate(total=Sum("amount")).values("total")
    return Coalesce(Subquery(totals), ZERO)


class RentalUnitQuerySet(TenantQuerySet):
    def with_totals(self, within: RangeFilter):
        return self.annotate(
            income=_moved(INCOME, within), expense=_moved(EXPENSE, within)
        ).order_by("name")


class PaymentMethodQuerySet(TenantQuerySet):
    def active(self):
        return self.filter(is_active=True)

    def with_balance(self, within: RangeFilter | None = None):
        """Each account's `balance`. Over all time, unless `within` says up to when."""
        return self.annotate(
            balance=F("opening_balance")
            + _moved(INCOME, within)
            - _moved(EXPENSE, within)
            - _moved(TRANSFER, within)
            + _received(within)
        ).order_by("name")

    def with_totals(self, within: RangeFilter):
        """The balance, and what went in and out within the range."""
        return (
            self.with_balance()
            .annotate(
                income=_moved(INCOME, within),
                expense=_moved(EXPENSE, within),
                moved_in=_received(within),
                moved_out=_moved(TRANSFER, within),
            )
            .order_by("-is_active", "name")
        )


class BeneficiaryQuerySet(TenantQuerySet):
    def with_totals(self, within: RangeFilter):
        return self.annotate(
            paid=_moved(EXPENSE, within),
            received=_moved(INCOME, within),
            count=Count("transactions", filter=within.q(prefix="transactions__")),
        ).order_by("name")


class TagQuerySet(TenantQuerySet):
    def with_totals(self, within: RangeFilter):
        return self.annotate(
            total=_moved(EXPENSE, within),
            count=Count("transactions", filter=within.q(prefix="transactions__")),
        ).order_by("name")


class TransactionQuerySet(TenantQuerySet):
    def expenses(self):
        return self.filter(kind=EXPENSE)

    def listed(self):
        """With what the list shows."""
        return self.select_related(
            "payment_method", "transfer_to", "rental_unit", "beneficiary"
        ).prefetch_related("tags")

    def through(self, payment_method_id: int):
        """Into or out of an account, transfers included."""
        return self.filter(
            Q(payment_method_id=payment_method_id) | Q(transfer_to_id=payment_method_id)
        )

    def near(self, payment_method_id: int, dates, days: int):
        """Into or out of an account, from `days` before the first of `dates` to `days` after the
        last; none without dates."""
        if not dates:
            return self.none()
        margin = timedelta(days=days)
        return self.through(payment_method_id).filter(
            date__gte=min(dates) - margin, date__lte=max(dates) + margin
        )

    def matching(self, text: str):
        return self.filter(
            Q(description__icontains=text) | Q(reference__icontains=text) | Q(notes__icontains=text)
        )

    # Transfers count as neither income nor expense.
    _split = {
        "income": Coalesce(Sum("amount", filter=Q(kind=INCOME)), ZERO),
        "expense": Coalesce(Sum("amount", filter=Q(kind=EXPENSE)), ZERO),
    }

    def totals(self) -> dict[str, Decimal]:
        """{"income": .., "expense": .., "net": ..}"""
        totals = self.aggregate(**self._split)
        return {**totals, "net": totals["income"] - totals["expense"]}

    def by_month(self):
        """{"month", "income", "expense"} for each month that has any, oldest first."""
        months = self.annotate(month=TruncMonth("date")).values("month")
        return months.annotate(**self._split).order_by("month")

    def spending_by_tag(self):
        """{"tags__id", "tags__name", "tags__color", "total"} for each tag money was spent under,
        most first."""
        return (
            self.expenses()
            .filter(tags__isnull=False)
            .values("tags__id", "tags__name", "tags__color")
            .annotate(total=Sum("amount"))
            .order_by("-total")
        )
