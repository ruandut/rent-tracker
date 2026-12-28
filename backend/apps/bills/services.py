from django.db import transaction

from apps.core.errors import UserFacingError

from .models import Bill, BillLine, BillTemplate, BillUnit
from .signals import bill_deleting, bill_saved


@transaction.atomic
def save_template(template: BillTemplate | None, fields: dict) -> BillTemplate:
    """Create or update a template, keeping exactly one default."""
    if template is None:
        template = BillTemplate(**fields)
    else:
        for name, value in fields.items():
            setattr(template, name, value)
    if template.is_default:
        BillTemplate.objects.filter(realm=template.realm, is_default=True).exclude(
            pk=template.pk
        ).update(is_default=False)
    template.save()
    return template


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
    # Locked and read again, so no payment can be linked between checking and deleting.
    bill.refresh_from_db(from_queryset=Bill.objects.select_for_update())
    if bill.payments.exists():
        raise UserFacingError("This bill has payments linked. Unlink them before deleting it.")
    if bill.settled_on:
        raise UserFacingError("This bill is marked settled. Mark it unsettled before deleting it.")
    bill_deleting.send(sender=Bill, bill=bill)
    bill.delete()
