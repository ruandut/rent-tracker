"""Monthly rent invoices, made from each unit's rent schedule.

The worker (tasks.py) calls make_due_rent_invoices every hour. A schedule's invoice for the
current month is made once its day has come; earlier months are never back-filled. A unit that
combines municipal charges gets every share waiting for it (a CombinedShare) on that invoice.
"""

from __future__ import annotations

from datetime import date, timedelta

from django.db import transaction
from django.utils import timezone

from apps.bills.models import Bill
from apps.notifications.delivery import DeliveryError

from .emailing import email_invoice
from .models import ZERO, CombinedShare, Invoice, RentSchedule, month_start
from .services import next_number, sync_invoices, update_rent_invoice


def rent_line(description: str, period: date, amount) -> dict:
    """The rent line as an invoice shows it, in the same shape as a bill's lines."""
    return {
        "section": "Rent",
        "charge_type": "rent",
        "description": f"{description}, {period:%B %Y}",
        "charged_on": None,
        "meter_number": "",
        "usage": None,
        "usage_unit": "",
        "amount_excl": f"{amount:.2f}",
        "vat": "0.00",
        "total": f"{amount:.2f}",
    }


def make_rent_invoice(schedule_id: int, today: date | None = None) -> Invoice | None:
    """This month's invoice for one schedule, if it's due and not made yet; emailed if asked."""
    today = today or timezone.localdate()
    period = month_start(today)
    with transaction.atomic():
        schedule = (
            # Every realm's schedules: the worker runs outside any one realm.
            RentSchedule.objects.select_for_update(skip_locked=True, of=("self",))
            .select_related("rental_unit", "realm")
            .filter(pk=schedule_id)
            .first()
        )
        if schedule is None or not schedule.is_due(period, today):
            return None
        schedule.last_period = period
        schedule.save(update_fields=["last_period"])
        unit = schedule.rental_unit
        if Invoice.objects.filter(kind=Invoice.Kind.RENT, rental_unit=unit, period=period).exists():
            return None
        invoice = Invoice.objects.create(
            realm=schedule.realm,
            kind=Invoice.Kind.RENT,
            rent_schedule=schedule,
            rental_unit=unit,
            number=next_number(schedule.realm, period),
            period=period,
            issued_on=today,
            due_on=today + timedelta(days=schedule.due_days),
            lines=[rent_line(schedule.description, period, schedule.amount)],
            amount_excl=schedule.amount,
            vat=ZERO,
            total=schedule.amount,
        )
        CombinedShare.objects.filter(rental_unit=unit, invoice__isnull=True).update(invoice=invoice)
        update_rent_invoice(invoice)
    if schedule.email_automatically:
        try:
            email_invoice(invoice)
        except DeliveryError:
            pass  # email_invoice keeps the reason on the invoice.
    return invoice


def make_due_rent_invoices(today: date | None = None) -> dict[str, int]:
    today = today or timezone.localdate()
    made = 0
    for schedule_id in RentSchedule.objects.filter(is_enabled=True).values_list("id", flat=True):
        if make_rent_invoice(schedule_id, today):
            made += 1
    return {"made": made}


def invoice_separately(bill: Bill, rental_unit_id: int) -> Invoice | None:
    """Sends a waiting share out as an invoice of its own, instead of on the next rent invoice."""
    waiting = CombinedShare.objects.filter(
        bill=bill, rental_unit_id=rental_unit_id, invoice__isnull=True
    ).first()
    if waiting is None:
        return None
    waiting.delete()
    invoices = sync_invoices(bill, separate=frozenset({rental_unit_id}))
    return next((i for i in invoices if i.rental_unit_id == rental_unit_id), None)


def stop_combining(schedule: RentSchedule) -> None:
    """Sends every share still waiting for this unit's rent invoice out on its own."""
    waiting = CombinedShare.objects.filter(
        rental_unit=schedule.rental_unit_id, invoice__isnull=True
    ).select_related("bill")
    for share in list(waiting):
        invoice_separately(share.bill, schedule.rental_unit_id)
