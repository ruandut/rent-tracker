"""Keeps a bill's invoices in step with its shares.

Every save of a bill (bills.signals.bill_saved) makes or updates one invoice per share that has
lines, keyed on the share's unit (none for the owner). Unpaid invoices follow the bill; a paid
one is left alone only if the bill still says exactly the same for it, and otherwise the save is
refused, so nobody quietly changes an invoice someone has paid.

A unit whose rent schedule combines municipal charges gets no invoice of its own: its share
waits (a CombinedShare) for its next rent invoice (rent.py), and once it's on one, editing the
bill updates that invoice by the same rule.
"""

from datetime import date
from decimal import Decimal

from django.db.models.signals import pre_delete
from django.dispatch import receiver
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from apps.bills.models import Bill, BillUnit
from apps.bills.signals import bill_saved
from apps.realms.signals import realm_created

from .models import ZERO, CombinedShare, Invoice, InvoiceTemplate, RentSchedule


def snapshot(bill: Bill, share: BillUnit) -> list[dict]:
    """The share's lines as the invoice shows them, in the bill's section order."""
    sections = {section["key"]: section for section in bill.layout.get("sections", [])}
    order = list(sections)
    lines = sorted(
        share.lines.all(),
        key=lambda line: (
            order.index(line.section) if line.section in order else len(order),
            line.position,
        ),
    )
    return [
        {
            "section": sections.get(line.section, {}).get("label", line.section),
            "charge_type": line.charge_type,
            "description": line.description,
            "charged_on": line.charged_on.isoformat() if line.charged_on else None,
            "meter_number": line.meter_number,
            "usage": None if line.usage is None else str(line.usage.normalize()),
            "usage_unit": sections.get(line.section, {}).get("usage_unit", ""),
            "amount_excl": str(line.amount_excl),
            "vat": str(line.vat),
            "total": str(line.total),
        }
        for line in lines
    ]


def next_number(realm, period: date, taken: set[str] = frozenset()) -> str:
    """The month's lowest free number, shared by bill and rent invoices: 2026-12-04."""
    prefix = f"{period:%Y-%m}-"
    used = (
        set(
            Invoice.objects.filter(realm=realm, number__startswith=prefix).values_list(
                "number", flat=True
            )
        )
        | taken
    )
    sequence = 1
    while f"{prefix}{sequence:02d}" in used:
        sequence += 1
    return f"{prefix}{sequence:02d}"


def _refuse(invoice: Invoice, change: str):
    raise ValidationError(
        {
            "detail": f"{invoice.party}'s invoice {invoice.number} is marked paid, and this would "
            f"{change} it. Mark it unpaid first."
        }
    )


def _sums(lines: list[dict]) -> dict[str, Decimal]:
    return {
        name: sum((Decimal(line[name]) for line in lines), ZERO)
        for name in ("amount_excl", "vat", "total")
    }


def rent_invoice_lines(invoice: Invoice) -> list[dict]:
    """A rent invoice's lines: its rent lines as issued, then the municipal shares on it."""
    lines = [line for line in invoice.lines if not line.get("bill")]
    for combined in invoice.combined_shares.select_related("bill"):
        bill = combined.bill
        share = bill.units.filter(rental_unit=combined.rental_unit_id).first()
        if share is None:
            continue
        group = f"Municipal charges, {bill.period:%B %Y}"
        extra = {"bill": bill.id, "bill_period": bill.period.isoformat(), "group": group}
        lines += [{**line, **extra} for line in snapshot(bill, share)]
    return lines


def update_rent_invoice(invoice: Invoice) -> None:
    """Brings a rent invoice's municipal lines up to date. Refuses if that changes a paid one."""
    lines = rent_invoice_lines(invoice)
    amounts = _sums(lines)
    if invoice.is_paid:
        if invoice.lines != lines or invoice.total != amounts["total"]:
            _refuse(invoice, "change")
        return
    invoice.lines = lines
    for name, value in amounts.items():
        setattr(invoice, name, value)
    invoice.save()


def sync_invoices(
    bill: Bill, issued_on: date | None = None, separate: frozenset = frozenset()
) -> list[Invoice]:
    """Makes the bill's invoices match its shares. Raises ValidationError over a paid one.

    Units in `separate` get an invoice of their own even if their rent combines charges.
    """
    issued_on = issued_on or timezone.localdate()
    existing = {invoice.rental_unit_id: invoice for invoice in bill.invoices.all()}
    combined = {
        share.rental_unit_id: share for share in bill.combined_shares.select_related("invoice")
    }
    combining = set(
        RentSchedule.objects.filter(realm=bill.realm, combine_municipal=True).values_list(
            "rental_unit_id", flat=True
        )
    )
    wanted = {}
    for share in bill.units.prefetch_related("lines").select_related("rental_unit"):
        lines = snapshot(bill, share)
        if lines:
            wanted[share.rental_unit_id] = (share, lines)

    for unit, invoice in existing.items():
        if unit not in wanted:
            if invoice.is_paid:
                _refuse(invoice, "remove")
            invoice.delete()

    # Rent invoices holding this bill's lines, to bring up to date at the end.
    touched: dict[int, Invoice] = {}
    for unit, share in combined.items():
        if unit not in wanted:
            if share.invoice:
                if share.invoice.is_paid:
                    _refuse(share.invoice, "remove the bill's charges from")
                touched[share.invoice.id] = share.invoice
            share.delete()

    taken: set[str] = set()
    invoices = []
    for unit, (share, lines) in wanted.items():
        if unit in combined:
            if combined[unit].invoice:
                touched[combined[unit].invoice_id] = combined[unit].invoice
            continue
        if unit is not None and unit not in existing and unit in combining and unit not in separate:
            CombinedShare.objects.create(realm=bill.realm, bill=bill, rental_unit_id=unit)
            continue
        amounts = {
            "amount_excl": sum((line.amount_excl for line in share.lines.all()), ZERO),
            "vat": sum((line.vat for line in share.lines.all()), ZERO),
            "total": sum((line.total for line in share.lines.all()), ZERO),
        }
        invoice = existing.get(unit)
        if invoice and invoice.is_paid:
            if invoice.lines != lines or invoice.total != amounts["total"]:
                _refuse(invoice, "change")
            invoices.append(invoice)
            continue
        if invoice is None:
            number = next_number(bill.realm, bill.period, taken)
            taken.add(number)
            invoice = Invoice(
                realm=bill.realm,
                bill=bill,
                rental_unit=share.rental_unit,
                number=number,
                issued_on=issued_on,
            )
        invoice.period = bill.period
        invoice.due_on = bill.due_date
        invoice.lines = lines
        for name, value in amounts.items():
            setattr(invoice, name, value)
        invoice.save()
        invoices.append(invoice)
    for invoice in touched.values():
        update_rent_invoice(invoice)
    return invoices


@receiver(bill_saved, dispatch_uid="invoices.sync_bill")
def sync_bill(sender, bill: Bill, **kwargs):
    sync_invoices(bill)


@receiver(pre_delete, sender=Bill, dispatch_uid="invoices.keep_paid")
def keep_paid(sender, instance: Bill, **kwargs):
    """A bill someone has paid an invoice of stays, so the payment keeps its record.

    Its charges come off unpaid rent invoices that carried them.
    """
    paid = (
        instance.invoices.filter(paid_on__isnull=False).first()
        or Invoice.objects.filter(combined_shares__bill=instance, paid_on__isnull=False).first()
    )
    if paid:
        raise ValidationError(
            {
                "detail": f"{paid.party}'s invoice {paid.number} is marked paid. Mark it unpaid "
                "before deleting the bill."
            }
        )
    for share in instance.combined_shares.select_related("invoice"):
        invoice = share.invoice
        share.delete()
        if invoice:
            update_rent_invoice(invoice)


@receiver(realm_created, dispatch_uid="invoices.set_up_realm")
def set_up_realm(sender, realm, **kwargs):
    InvoiceTemplate.default_for(realm)
