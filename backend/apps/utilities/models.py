"""Monthly utility usage (water, electricity) and municipal charges (rates & taxes etc.) per unit.

These are records of what the municipality billed. Paying the bill is still a ledger
Transaction; link it with `transaction` if you want the two tied together.

A row with `bill` set was produced by that logged bill (see services.py) and is changed by
editing the bill. Rows without it are entered by hand.
"""

from django.db import models

from apps.bills.models import Bill
from apps.core.dates import month_start
from apps.core.errors import UserFacingError
from apps.ledger.models import RentalUnit, Transaction
from apps.realms.models import TenantModel
from apps.realms.querysets import TenantQuerySet

from .querysets import ReadingQuerySet


class BilledRow(TenantModel):
    """Base for a month's reading or charge. One made by a bill is changed by editing the bill,
    which services.py does without coming through edit() or delete()."""

    # Always the 1st of the month it's for.
    period = models.DateField()

    class Meta:
        abstract = True

    def clean(self):
        # Before the check for two in one month, which compares the dates as they'd be saved.
        if self.period:
            self.period = month_start(self.period)

    def save(self, *args, **kwargs):
        self.period = month_start(self.period)
        super().save(*args, **kwargs)

    def edit(self, **changes) -> None:
        self._refuse_if_from_bill()
        for name, value in changes.items():
            setattr(self, name, value)
        self.save()

    def delete(self, *args, **kwargs):
        self._refuse_if_from_bill()
        return super().delete(*args, **kwargs)

    def _refuse_if_from_bill(self) -> None:
        if self.bill_id:
            raise UserFacingError("This came from a municipal bill. Edit the bill.")


class UtilityReading(BilledRow):
    class Kind(models.TextChoices):
        WATER = "water", "Water"
        ELECTRICITY = "electricity", "Electricity"

    UNITS = {Kind.WATER: "kL", Kind.ELECTRICITY: "kWh"}

    rental_unit = models.ForeignKey(RentalUnit, on_delete=models.CASCADE, related_name="readings")
    kind = models.CharField(max_length=20, choices=Kind.choices)
    meter_reading = models.DecimalField(max_digits=12, decimal_places=2, null=True, blank=True)
    # Empty when the cost is known but the usage isn't, as on a prepaid electricity bill.
    usage = models.DecimalField(
        max_digits=12, decimal_places=2, null=True, blank=True, help_text="kL or kWh"
    )
    cost = models.DecimalField(max_digits=12, decimal_places=2, null=True, blank=True)
    notes = models.TextField(blank=True)
    bill = models.ForeignKey(
        Bill, on_delete=models.CASCADE, null=True, blank=True, related_name="readings"
    )
    created_at = models.DateTimeField(auto_now_add=True)

    objects = ReadingQuerySet.as_manager()

    class Meta:
        ordering = ["-period", "rental_unit__name", "kind"]
        constraints = [
            models.UniqueConstraint(
                fields=["rental_unit", "kind", "period"], name="one_reading_per_unit_kind_month"
            )
        ]

    def __str__(self):
        return f"{self.rental_unit} {self.kind} {self.period:%Y-%m}"


class MunicipalCharge(BilledRow):
    class Category(models.TextChoices):
        RATES_TAXES = "rates_taxes", "Rates & taxes"
        REFUSE = "refuse", "Refuse"
        SEWERAGE = "sewerage", "Sewerage"
        LEVY = "levy", "Levy"
        INSURANCE = "insurance", "Insurance"
        OTHER = "other", "Other"

    # Empty = the owner's cost, from the owner's share of a bill.
    rental_unit = models.ForeignKey(
        RentalUnit, on_delete=models.CASCADE, null=True, blank=True, related_name="charges"
    )
    category = models.CharField(max_length=20, choices=Category.choices)
    amount = models.DecimalField(max_digits=12, decimal_places=2)
    description = models.CharField(max_length=255, blank=True)
    transaction = models.ForeignKey(
        Transaction, on_delete=models.SET_NULL, null=True, blank=True, related_name="charges"
    )
    notes = models.TextField(blank=True)
    bill = models.ForeignKey(
        Bill, on_delete=models.CASCADE, null=True, blank=True, related_name="charges"
    )
    created_at = models.DateTimeField(auto_now_add=True)

    objects = TenantQuerySet.as_manager()

    class Meta:
        ordering = ["-period", "rental_unit__name", "category"]

    def __str__(self):
        return f"{self.rental_unit or 'Owner'} {self.category} {self.period:%Y-%m}"
