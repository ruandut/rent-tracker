"""Monthly rent invoices, made from each unit's rent schedule.

The worker (tasks.py) calls make_due_rent_invoices every hour. A schedule's invoice for the
current month is made once its day has come; earlier months are never back-filled by the
worker, but can be invoiced by hand (invoice_past_month). A unit that combines municipal
charges gets every share waiting for it (a CombinedShare) on the worker's invoice.
"""

from __future__ import annotations

import logging
from datetime import date, timedelta

from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from apps.bills.models import Bill
from apps.notifications.delivery import DeliveryError

from .emailing import email_invoice
from .models import ZERO, CombinedShare, Invoice, RentSchedule, month_start, next_month
from .services import next_number, sync_invoices, update_rent_invoice

logger = logging.getLogger(__name__)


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


def _create(schedule: RentSchedule, period: date, issued_on: date) -> Invoice:
    return Invoice.objects.create(
        realm=schedule.realm,
        kind=Invoice.Kind.RENT,
        rent_schedule=schedule,
        rental_unit=schedule.rental_unit,
        number=next_number(schedule.realm, period),
        period=period,
        issued_on=issued_on,
        due_on=issued_on + timedelta(days=schedule.due_days),
        lines=[rent_line(schedule.description, period, schedule.amount)],
        amount_excl=schedule.amount,
        vat=ZERO,
        total=schedule.amount,
    )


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
        invoice = _create(schedule, period, issued_on=today)
        CombinedShare.objects.filter(rental_unit=unit, invoice__isnull=True).update(invoice=invoice)
        update_rent_invoice(invoice)
    if schedule.email_automatically:
        try:
            email_invoice(invoice)
        except DeliveryError:
            pass  # email_invoice keeps the reason on the invoice.
    return invoice


def past_months(schedule: RentSchedule, today: date | None = None) -> list[date]:
    """Months before this one that the rent covers and that have no rent invoice, newest first."""
    current = month_start(today or timezone.localdate())
    taken = set(
        Invoice.objects.filter(
            kind=Invoice.Kind.RENT, rental_unit=schedule.rental_unit_id
        ).values_list("period", flat=True)
    )
    months = []
    period = month_start(schedule.starts_on)
    while period < current and schedule.covers(period):
        if period not in taken:
            months.append(period)
        period = next_month(period)
    return months[::-1]


def invoice_past_month(schedule: RentSchedule, period: date, today: date | None = None) -> Invoice:
    """A rent invoice for an earlier month, made by hand: dated on that month's invoice day, with
    the rent alone (waiting municipal charges stay for the next invoice), and not emailed."""
    period = month_start(period)
    unit = schedule.rental_unit
    if period >= month_start(today or timezone.localdate()):
        raise ValidationError(
            {
                "period": [
                    "Only earlier months can be invoiced by hand. This month's is made on its day."
                ]
            }
        )
    if not schedule.covers(period):
        until = f" to {schedule.ends_on:%B %Y}" if schedule.ends_on else ""
        raise ValidationError(
            {"period": [f"{unit}'s rent runs from {schedule.starts_on:%B %Y}{until}."]}
        )
    with transaction.atomic():
        RentSchedule.objects.select_for_update().filter(pk=schedule.pk).first()
        if Invoice.objects.filter(kind=Invoice.Kind.RENT, rental_unit=unit, period=period).exists():
            raise ValidationError(
                {"period": [f"{unit} already has a rent invoice for {period:%B %Y}."]}
            )
        return _create(schedule, period, issued_on=schedule.issue_date(period))


def make_due_rent_invoices(today: date | None = None) -> dict[str, int]:
    today = today or timezone.localdate()
    made = failed = 0
    for schedule_id in RentSchedule.objects.filter(is_enabled=True).values_list("id", flat=True):
        try:
            if make_rent_invoice(schedule_id, today):
                made += 1
        except Exception:
            # One realm's bad data mustn't stop everyone else's invoices. Tried again next hour.
            logger.exception("Rent schedule %s failed", schedule_id)
            failed += 1
    return {"made": made, "failed": failed}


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
