from __future__ import annotations

import calendar
from datetime import date, timedelta

from django.core.validators import MaxValueValidator
from django.db import models
from django.utils import timezone

from apps.core.errors import UserFacingError
from apps.ledger.models import RentalUnit
from apps.realms.models import TenantModel

from ..querysets import RentScheduleQuerySet


def month_start(value: date) -> date:
    return value.replace(day=1)


def next_month(period: date) -> date:
    return (period.replace(day=28) + timedelta(days=4)).replace(day=1)


class RentSchedule(TenantModel):
    """A unit's monthly rent, invoiced on a chosen day of each month."""

    LAST_DAY = 0

    rental_unit = models.OneToOneField(
        RentalUnit, on_delete=models.RESTRICT, related_name="rent_schedule"
    )
    amount = models.DecimalField(max_digits=12, decimal_places=2)
    # The invoice line, printed with the month: "Rent, December 2026".
    description = models.CharField(max_length=100, default="Rent")
    # 1-28, or 0 for the month's last day.
    issue_day = models.PositiveSmallIntegerField(default=1, validators=[MaxValueValidator(28)])
    due_days = models.PositiveSmallIntegerField(default=7, validators=[MaxValueValidator(120)])
    starts_on = models.DateField()
    ends_on = models.DateField(null=True, blank=True)
    # On: the unit's municipal share waits for its next rent invoice instead of its own.
    combine_municipal = models.BooleanField(default=False)
    email_automatically = models.BooleanField(default=False)
    is_enabled = models.BooleanField(default=True)
    # The last month invoiced, so deleting an invoice doesn't make the worker issue it again.
    last_period = models.DateField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    objects = RentScheduleQuerySet.as_manager()

    class Meta:
        ordering = ["rental_unit__name"]

    def __str__(self):
        return f"{self.rental_unit} rent"

    def issue_date(self, period: date) -> date:
        last = calendar.monthrange(period.year, period.month)[1]
        return period.replace(day=last if self.issue_day == self.LAST_DAY else self.issue_day)

    def covers(self, period: date) -> bool:
        if period < month_start(self.starts_on):
            return False
        return self.ends_on is None or period <= month_start(self.ends_on)

    def is_due(self, period: date, today: date) -> bool:
        """Whether this month's invoice should exist by today."""
        return (
            self.is_enabled
            and self.covers(period)
            and today >= self.issue_date(period)
            and (self.last_period is None or self.last_period < period)
        )

    def next_issue_date(self, today: date) -> date | None:
        """When the next invoice will be made: today if this month's is due and not made yet."""
        if not self.is_enabled:
            return None
        period = month_start(today)
        if self.last_period is not None and self.last_period >= period:
            period = next_month(period)
        period = max(period, month_start(self.starts_on))
        if not self.covers(period):
            return None
        return max(self.issue_date(period), today)

    def past_months(self) -> list[date]:
        """Months before this one that the rent covers and that have no rent invoice, newest
        first. Reads the unit's invoices with .all(), so prefetch them for a list (listed())."""
        this_month = month_start(timezone.localdate())
        invoiced = {
            invoice.period for invoice in self.rental_unit.invoices.all() if invoice.is_rent
        }
        months = []
        period = month_start(self.starts_on)
        while period < this_month and self.covers(period):
            if period not in invoiced:
                months.append(period)
            period = next_month(period)
        return months[::-1]

    def check_past_month(self, period: date) -> None:
        """Refuses a month that can't be invoiced by hand: only past_months() can."""
        if period in self.past_months():
            return
        if period >= month_start(timezone.localdate()):
            reason = "Only earlier months can be invoiced by hand. This month's is made on its day."
        elif self.covers(period):
            reason = f"{self.rental_unit} already has a rent invoice for {period:%B %Y}."
        else:
            until = f" to {self.ends_on:%B %Y}" if self.ends_on else ""
            reason = f"{self.rental_unit}'s rent runs from {self.starts_on:%B %Y}{until}."
        raise UserFacingError(reason, field="period")
