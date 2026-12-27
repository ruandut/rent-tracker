"""Rules about many bills, payments, templates or meters at once.

Each is strict about realms (realms/querysets.py). A rule about one row is a method on its model.
"""

from decimal import Decimal

from django.db.models import Count, DecimalField, F, OuterRef, Prefetch, Q, Subquery, Sum
from django.db.models.functions import Coalesce

from apps.core.money import ZERO
from apps.realms.querysets import TenantQuerySet

MONEY = DecimalField(max_digits=14, decimal_places=2)


def sum_of(rows, group: str, value) -> Coalesce:
    """A subquery adding up `value` over `rows`, which must all share one `group`."""
    totals = rows.order_by().values(group).annotate(total=Sum(value)).values("total")
    return Coalesce(Subquery(totals, output_field=MONEY), ZERO, output_field=MONEY)


class BillTemplateQuerySet(TenantQuerySet):
    def listed(self):
        """With how many bills use each. Annotating drops Meta.ordering, so it's spelled out."""
        return self.annotate(bill_count=Count("bills")).order_by("-is_default", "name")


class BillQuerySet(TenantQuerySet):
    def listed(self):
        """With what the list shows."""
        from .models import BillPayment

        payments = BillPayment.objects.select_related("transaction__payment_method")
        return self.prefetch_related(
            "units__rental_unit", "units__lines", Prefetch("payments", payments)
        )

    def detailed(self):
        """And with the attachment, but not its bytes."""
        from .models import BillAttachment

        attachment = Prefetch("attachment", BillAttachment.objects.defer("data"))
        return self.listed().prefetch_related(attachment)

    def settled(self):
        """Nothing left to pay. The same rule as Bill.is_settled, in SQL."""
        return self._with_payable().filter(self._is_settled)

    def unsettled(self):
        return self._with_payable().exclude(self._is_settled)

    _is_settled = Q(settled_on__isnull=False) | Q(_paid__gte=F("_to_pay"))

    def _with_payable(self):
        from .models import BillLine, BillPayment

        payments = BillPayment.objects.filter(bill=OuterRef("pk"))
        lines = BillLine.objects.filter(bill_unit__bill=OuterRef("pk"))
        printed = sum_of(lines, "bill_unit__bill", F("amount_excl") + F("vat"))
        return self.annotate(
            _paid=sum_of(payments, "bill", "amount"),
            _to_pay=Coalesce("amount_due", printed, output_field=MONEY),
        )


class BillPaymentQuerySet(TenantQuerySet):
    def total(self) -> Decimal:
        return self.aggregate(total=Sum("amount"))["total"] or ZERO


class MeterQuerySet(TenantQuerySet):
    def units_by_number(self) -> dict[str, int]:
        """Which unit each meter serves, for finding whose a bill PDF's lines are."""
        return dict(self.values_list("number", "rental_unit_id"))
