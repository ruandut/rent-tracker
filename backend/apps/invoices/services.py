"""What happens across invoices, bills and rents, each as one action that all happens or none.

**A bill's invoices follow its shares.** Every save of a bill makes or updates one invoice per
share that has lines, keyed on the share's unit (none for the owner). Unpaid invoices follow the
bill. One marked paid is left alone only if the bill still says exactly the same for it;
otherwise the save is refused, so nobody quietly changes an invoice someone has paid. Deleting a
bill goes by the same rule.

A unit whose rent combines municipal charges gets no invoice of its own for them: its share waits
(a CombinedShare) for its next rent invoice.

**Rent invoices are made on their day.** The worker (tasks.py) calls make_due_rent_invoices every
hour. It never fills in earlier months, but they can be invoiced by hand.
"""

import logging
from datetime import date

from django.db import transaction
from django.dispatch import receiver
from django.utils import timezone

from apps.bills.models import Bill
from apps.bills.signals import bill_deleting, bill_saved
from apps.core.dates import month_start
from apps.notifications.delivery import DeliveryError
from apps.realms.signals import realm_created

from .emailing import email_invoice
from .lines import bill_lines
from .models import CombinedShare, Invoice, InvoiceTemplate, RentSchedule

logger = logging.getLogger(__name__)


# --- a bill's invoices ---------------------------------------------------------------------


@transaction.atomic
def sync_invoices(bill: Bill, separate: int | None = None) -> list[Invoice]:
    """Makes the bill's invoices match its shares, or refuses over a paid one. The unit
    `separate` gets an invoice of its own even if its rent combines charges."""
    shares = bill.units.select_related("rental_unit").prefetch_related("lines")
    charges = {share.rental_unit: lines for share in shares if (lines := bill_lines(share))}
    return _charge(bill, charges, separate)


def _charge(bill: Bill, charges: dict, separate: int | None = None) -> list[Invoice]:
    """Makes the bill charge exactly this: each unit's lines, with the owner's under None."""
    # Locked, so none can be marked paid between checking that and changing it.
    invoices = Invoice.objects.in_realm(bill.realm_id).select_for_update(of=("self",))
    own = {invoice.rental_unit_id: invoice for invoice in invoices.filter(bill=bill)}
    carrying = list(invoices.rent().filter(combined_shares__bill=bill))
    combined = {share.rental_unit_id: share for share in bill.combined_shares.all()}
    combining = set(
        RentSchedule.objects.in_realm(bill.realm_id)
        .combining()
        .exclude(rental_unit=separate)
        .values_list("rental_unit_id", flat=True)
    )

    charged = {unit.id if unit else None for unit in charges}
    for unit_id, row in [*own.items(), *combined.items()]:
        if unit_id not in charged:
            row.delete()

    current = []
    for unit, lines in charges.items():
        unit_id = unit.id if unit else None
        if unit_id in combined:
            continue  # on a rent invoice, brought up to date below, or waiting for one
        if invoice := own.get(unit_id):
            invoice.update_to(lines, period=bill.period, due_on=bill.due_date)
        elif unit_id in combining:
            CombinedShare.objects.create(realm_id=bill.realm_id, bill=bill, rental_unit=unit)
            continue
        else:
            invoice = Invoice.objects.issue(
                bill.realm_id,
                bill.period,
                lines,
                bill=bill,
                rental_unit=unit,
                issued_on=timezone.localdate(),
                due_on=bill.due_date,
            )
        current.append(invoice)
    for invoice in carrying:
        invoice.update_charges()
    return current


@receiver(bill_saved, dispatch_uid="invoices.follow_bill")
def follow_bill(sender, bill: Bill, **kwargs):
    sync_invoices(bill)


@receiver(bill_deleting, dispatch_uid="invoices.withdraw_bill")
def withdraw_bill(sender, bill: Bill, **kwargs):
    """A deleted bill charges nobody: its unpaid invoices go, and a paid one stops it."""
    _charge(bill, {})


@transaction.atomic
def invoice_separately(bill: Bill, rental_unit_id: int) -> Invoice | None:
    """Sends a waiting share out as an invoice of its own, instead of on the next rent invoice.
    None if it isn't waiting."""
    waiting = bill.combined_shares.waiting().filter(rental_unit=rental_unit_id).first()
    if waiting is None:
        return None
    waiting.delete()
    invoices = sync_invoices(bill, separate=rental_unit_id)
    return next((i for i in invoices if i.rental_unit_id == rental_unit_id), None)


# --- rent ----------------------------------------------------------------------------------


@transaction.atomic
def save_rent_schedule(schedule: RentSchedule, **changes) -> RentSchedule:
    """Saves a unit's rent, and makes this month's invoice if its day has already passed.

    Charges waiting for a rent invoice go out on their own once the rent stops combining them.
    """
    was_combining = schedule.combine_municipal
    for name, value in changes.items():
        setattr(schedule, name, value)
    schedule.save()
    if was_combining and not schedule.combine_municipal:
        for share in schedule.rental_unit.combined_shares.waiting().select_related("bill"):
            invoice_separately(share.bill, share.rental_unit_id)
    make_rent_invoice(schedule)
    return schedule


@transaction.atomic
def make_rent_invoice(schedule: RentSchedule, today: date | None = None) -> Invoice | None:
    """This month's rent invoice, with the municipal charges waiting for it, emailed if the rent
    says so. None if it isn't due yet, or was already made."""
    today = today or timezone.localdate()
    period = month_start(today)
    schedules = RentSchedule.objects.in_realm(schedule.realm_id).select_related("rental_unit")
    try:
        # Skipped when locked: someone else is making it right now.
        schedule.refresh_from_db(
            from_queryset=schedules.select_for_update(skip_locked=True, of=("self",))
        )
    except RentSchedule.DoesNotExist:
        return None
    if not schedule.is_due(period, today):
        return None
    schedule.last_period = period
    schedule.save(update_fields=["last_period"])
    unit = schedule.rental_unit
    if unit.invoices.rent().filter(period=period).exists():
        return None
    invoice = Invoice.objects.issue_rent(schedule, period, issued_on=today)
    unit.combined_shares.waiting().update(invoice=invoice)
    invoice.update_charges()
    if schedule.email_automatically:
        transaction.on_commit(lambda: _email_if_possible(invoice))
    return invoice


def _email_if_possible(invoice: Invoice) -> None:
    try:
        email_invoice(invoice)
    except DeliveryError:
        pass  # email_invoice keeps the reason on the invoice.


def make_due_rent_invoices() -> dict[str, int]:
    """Every realm's rent invoices that are due today."""
    made = failed = 0
    for schedule in RentSchedule.objects.across_realms().enabled():
        try:
            if make_rent_invoice(schedule):
                made += 1
        except Exception:
            # One realm's bad data mustn't stop everyone else's invoices. Tried again next hour.
            logger.exception("Rent schedule %s failed", schedule.id)
            failed += 1
    return {"made": made, "failed": failed}


@transaction.atomic
def invoice_past_month(schedule: RentSchedule, period: date) -> Invoice:
    """A rent invoice for an earlier month, made by hand: dated on that month's invoice day, with
    the rent alone (waiting municipal charges stay for the next one), and not emailed."""
    period = month_start(period)
    # Locked and read again, so two requests can't both find the month free.
    schedules = RentSchedule.objects.in_realm(schedule.realm_id).select_for_update()
    schedule.refresh_from_db(from_queryset=schedules)
    schedule.check_past_month(period)
    return Invoice.objects.issue_rent(schedule, period, issued_on=schedule.issue_date(period))


# --- realms --------------------------------------------------------------------------------


@receiver(realm_created, dispatch_uid="invoices.set_up_realm")
def set_up_realm(sender, realm, **kwargs):
    InvoiceTemplate.objects.default_for(realm)
