"""What happens across bills, their shares, the ledger and meters, each as one action that all
happens or none. Other apps follow a bill through signals.py.

**Paying the municipality.** The payments are already expenses in the ledger, so linking them to
bills moves no money. A payment can be shared between bills, and a bill can have any number of
payments.
"""

from decimal import Decimal

from django.db import transaction
from django.dispatch import receiver

from apps.core.errors import UserFacingError
from apps.core.money import ZERO, rand
from apps.ledger.models import RentalUnit, Transaction
from apps.ledger.signals import transaction_changing

from .models import Bill, BillLine, BillPayment, BillTemplate, BillUnit, Meter
from .pdf_reader import extract_text, read_bill
from .signals import bill_deleting, bill_saved


@transaction.atomic
def save_bill(bill: Bill | None, fields: dict, units: list[dict] | None) -> Bill:
    """Create or update a bill. `units`, when given, replaces its shares and their lines."""
    if bill is None:
        bill = Bill(**fields)
    else:
        for name, value in fields.items():
            setattr(bill, name, value)
    bill.save()
    if units is not None:
        bill.units.all().delete()
        for position, unit in enumerate(units):
            share = BillUnit.objects.create(
                bill=bill, rental_unit=unit["rental_unit"], position=position
            )
            BillLine.objects.bulk_create(
                BillLine(bill_unit=share, position=index, **line)
                for index, line in enumerate(unit.get("lines", []))
            )
    bill_saved.send(sender=Bill, bill=bill)
    return bill


@transaction.atomic
def delete_bill(bill: Bill) -> None:
    """Deletes a bill. One with payments, or marked settled, stays until that's undone. Other
    apps can keep it too: invoices does while one of its invoices is marked paid."""
    # So no payment can be linked between checking and deleting.
    bill.refresh_from_db(from_queryset=_locked(bill))
    if bill.payments.exists():
        raise UserFacingError("This bill has payments linked. Unlink them before deleting it.")
    if bill.settled_on:
        raise UserFacingError("This bill is marked settled. Mark it unsettled before deleting it.")
    bill_deleting.send(sender=Bill, bill=bill)
    bill.delete()


def _locked(bill: Bill):
    """The bill's row, to read again and hold until the transaction ends."""
    return Bill.objects.in_realm(bill.realm_id).select_for_update()


# --- reading a PDF -------------------------------------------------------------------------


def draft_from_pdf(template: BillTemplate, data: bytes) -> dict:
    """What a bill PDF says, as a draft for the editor. Nothing is saved. `existing_bill` is the
    one already logged for that account and month."""
    realm = template.realm_id
    units = set(RentalUnit.objects.in_realm(realm).values_list("id", flat=True))
    meters = Meter.objects.in_realm(realm).units_by_number()
    draft = read_bill(extract_text(data), template.definition, meters, units)
    existing = Bill.objects.in_realm(realm).filter(
        account_number=draft["values"]["account_number"], period=draft["period"]
    )
    return {**draft, "existing_bill": existing.values_list("id", flat=True).first()}


# --- payments ------------------------------------------------------------------------------


@transaction.atomic
def link_payments(bill: Bill, payments: list[dict]) -> None:
    """Links each {transaction, amount?} to the bill, all or none.

    Without an amount, it's what the bill still owes or what the payment has left, whichever is
    less. Linking a payment again replaces its amount.
    """
    # Locked in a fixed order, so two people linking the same payment can't overspend it.
    bill.refresh_from_db(from_queryset=_locked(bill))
    ids = [row["transaction"].pk for row in payments]
    rows = Transaction.objects.in_realm(bill.realm_id).filter(pk__in=ids).order_by("pk")
    locked = {tx.pk: tx for tx in rows.select_for_update()}
    bill.payments.filter(transaction__in=ids).delete()

    # Amounts given by hand count first, so the ones left open share what remains.
    by_hand = sum((row["amount"] for row in payments if row.get("amount") is not None), ZERO)
    owed = bill.amount_to_pay - bill.payments.total() - by_hand
    for row in payments:
        tx = locked[row["transaction"].pk]
        if tx.kind != Transaction.Kind.EXPENSE:
            raise UserFacingError("Choose an outgoing payment.")
        left = tx.amount - tx.bill_payments.total()
        amount = row.get("amount")
        if amount is None:
            if left > 0 and owed <= 0:
                raise UserFacingError("This bill has nothing left to pay.")
            amount = min(owed, left)
            owed -= amount
        if left <= 0 or amount > left:
            raise UserFacingError(_too_much(tx, left))
        BillPayment.objects.create(realm_id=bill.realm_id, bill=bill, transaction=tx, amount=amount)


def _too_much(tx: Transaction, left: Decimal) -> str:
    name = f"The payment of {rand(tx.amount)} on {tx.date:%d %b %Y}"
    if left <= 0:
        return f"{name} is already used up by other bills."
    return f"{name} has only {rand(left)} left to link."


@receiver(transaction_changing, dispatch_uid="bills.keep_linked_payment")
def keep_linked_payment(sender, transaction: Transaction, **kwargs):
    """A payment linked to a bill stays an expense that covers what's linked."""
    linked = transaction.bill_payments.total()
    if linked and (transaction.kind != Transaction.Kind.EXPENSE or transaction.amount < linked):
        raise UserFacingError("This payment is linked to a municipal bill. Unlink it first.")
