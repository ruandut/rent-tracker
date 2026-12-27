"""Paying the municipality: which ledger payments went to which bill, and what's still owed.

The payments are already expenses in the ledger, so linking them moves no money. A payment can
be shared between bills, and a bill can have any number of payments.
"""

from datetime import timedelta
from decimal import Decimal

from django.db import transaction
from django.db.models import DecimalField, F, OuterRef, Q, Subquery, Sum
from django.db.models.functions import Coalesce
from django.db.models.signals import pre_save
from django.dispatch import receiver
from rest_framework.exceptions import ValidationError

from apps.ledger.models import Transaction

from .models import ZERO, Bill, BillLine, BillPayment

# How far either side of the due date a payment is offered without searching for it.
NEARBY = timedelta(days=60)
MAX_OFFERED = 50

MONEY = DecimalField(max_digits=14, decimal_places=2)


def _sum_of(rows, group: str, value) -> Coalesce:
    """A subquery adding up `value` over `rows`, which must all share one `group`."""
    totals = rows.order_by().values(group).annotate(total=Sum(value)).values("total")
    return Coalesce(Subquery(totals, output_field=MONEY), ZERO, output_field=MONEY)


def filter_status(bills, settled: bool):
    """Bills with nothing left to pay, or the rest. Matches Bill.is_settled, in SQL."""
    lines = BillLine.objects.filter(bill_unit__bill=OuterRef("pk"))
    bills = bills.annotate(
        _paid=_sum_of(BillPayment.objects.filter(bill=OuterRef("pk")), "bill", "amount"),
        _to_pay=Coalesce(
            "amount_due",
            _sum_of(lines, "bill_unit__bill", F("amount_excl") + F("vat")),
            output_field=MONEY,
        ),
    )
    is_settled = Q(settled_on__isnull=False) | Q(_paid__gte=F("_to_pay"))
    return bills.filter(is_settled) if settled else bills.exclude(is_settled)


def offered(bill: Bill, search: str = "") -> list[Transaction]:
    """Outgoing payments this bill could be linked to, each with `left` to link.

    Near the due date, or anywhere in the ledger when searching. Those for exactly what the bill
    owes come first, then the newest.
    """
    used = BillPayment.objects.filter(transaction=OuterRef("pk"))
    rows = (
        Transaction.objects.filter(realm=bill.realm, kind=Transaction.Kind.EXPENSE)
        .exclude(bill_payments__bill=bill)
        .annotate(left=F("amount") - _sum_of(used, "transaction", "amount"))
        .filter(left__gt=0)
        .select_related("payment_method")
    )
    if search:
        rows = rows.filter(
            Q(description__icontains=search)
            | Q(reference__icontains=search)
            | Q(beneficiary__name__icontains=search)
        )
    else:
        around = bill.due_date or bill.period
        rows = rows.filter(date__range=(around - NEARBY, around + NEARBY))
    owed = bill.amount_owed
    exact = list(rows.filter(left=owed)[:MAX_OFFERED])
    others = rows.exclude(pk__in=[row.pk for row in exact])
    return exact + list(others[: MAX_OFFERED - len(exact)])


@transaction.atomic
def link_payments(bill: Bill, payments: list[dict]) -> None:
    """Links each {transaction, amount?} to the bill, all or none.

    Without an amount, it's what the bill still owes or what the payment has left, whichever is
    less. Linking a payment again replaces its amount.
    """
    # Locked in a fixed order, so two people linking the same payment can't overspend it.
    Bill.objects.select_for_update().get(pk=bill.pk)
    ids = [row["transaction"].pk for row in payments]
    locked = {
        tx.pk: tx
        for tx in Transaction.objects.select_for_update().order_by("pk").filter(pk__in=ids)
    }
    chosen = BillPayment.objects.filter(bill=bill, transaction__in=ids)
    chosen.delete()
    paid = BillPayment.objects.filter(bill=bill).aggregate(total=Sum("amount"))["total"] or ZERO
    owed = bill.amount_to_pay - paid
    # Amounts given by hand count first, so the ones left open share what remains.
    owed -= sum((row["amount"] for row in payments if row.get("amount") is not None), ZERO)
    for row in payments:
        tx = locked[row["transaction"].pk]
        if tx.kind != Transaction.Kind.EXPENSE:
            raise ValidationError({"detail": "Choose an outgoing payment."})
        used = BillPayment.objects.filter(transaction=tx).aggregate(total=Sum("amount"))["total"]
        left = tx.amount - (used or ZERO)
        amount = row.get("amount")
        if amount is None:
            if left > 0 and owed <= 0:
                raise ValidationError({"detail": "This bill has nothing left to pay."})
            amount = min(owed, left)
            owed -= amount
        if left <= 0 or amount > left:
            raise ValidationError({"detail": _too_much(tx, left)})
        BillPayment.objects.create(realm=bill.realm, bill=bill, transaction=tx, amount=amount)


def _too_much(tx: Transaction, left: Decimal) -> str:
    name = f"The payment of R {tx.amount:,.2f} on {tx.date:%d %b %Y}"
    if left <= 0:
        return f"{name} is already used up by other bills."
    return f"{name} has only R {left:,.2f} left to link."


def refuse_delete(bill: Bill) -> None:
    """A bill with payments, or marked settled, stays until that's undone.

    Checked by the API rather than a pre_delete receiver, so deleting a whole realm still works.
    """
    if bill.payments.exists():
        raise ValidationError(
            {"detail": "This bill has payments linked. Unlink them before deleting it."}
        )
    if bill.settled_on:
        raise ValidationError(
            {"detail": "This bill is marked settled. Mark it unsettled before deleting it."}
        )


@receiver(pre_save, sender=Transaction, dispatch_uid="bills.keep_linked_payment")
def keep_linked_payment(sender, instance: Transaction, raw=False, **kwargs):
    """A payment linked to a bill stays an expense that covers what's linked."""
    if raw or instance.pk is None:
        return
    linked = BillPayment.objects.filter(transaction=instance).aggregate(total=Sum("amount"))
    if linked["total"] is None:
        return
    if instance.kind != Transaction.Kind.EXPENSE or instance.amount < linked["total"]:
        raise ValidationError(
            {"detail": "This payment is linked to a municipal bill. Unlink it first."}
        )
