"""Invoices: from a logged bill (one per rental unit's share, and one for the owner's), and
monthly rent invoices from a unit's rent schedule.

A share's lines are copied into its invoice, so the invoice keeps saying what it said when it
was issued. Saving the bill updates unpaid invoices; a paid one can't change until it's marked
unpaid again (services.py). A unit whose schedule combines municipal charges gets its share on
its next rent invoice instead (rent.py), tracked by a CombinedShare.
"""

from __future__ import annotations

import calendar
from datetime import date, timedelta
from decimal import Decimal

from django.core.validators import MaxValueValidator
from django.db import models

from apps.bills.models import Bill
from apps.ledger.models import RentalUnit, Transaction
from apps.realms.models import Realm, TenantModel

ZERO = Decimal("0.00")


def month_start(value: date) -> date:
    return value.replace(day=1)


def next_month(period: date) -> date:
    return (period.replace(day=28) + timedelta(days=4)).replace(day=1)


class RentSchedule(TenantModel):
    """A unit's monthly rent, invoiced on a chosen day of each month."""

    LAST_DAY = 0

    rental_unit = models.OneToOneField(
        RentalUnit, on_delete=models.PROTECT, related_name="rent_schedule"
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


class Invoice(TenantModel):
    class Kind(models.TextChoices):
        BILL = "bill", "Municipal"
        RENT = "rent", "Rent"
        CUSTOM = "custom", "Other"

    kind = models.CharField(max_length=10, choices=Kind.choices, default=Kind.BILL)
    # Set on bill invoices, empty on rent ones (which may carry bills' lines; see CombinedShare).
    bill = models.ForeignKey(
        Bill, on_delete=models.CASCADE, null=True, blank=True, related_name="invoices"
    )
    rent_schedule = models.ForeignKey(
        RentSchedule, on_delete=models.SET_NULL, null=True, blank=True, related_name="invoices"
    )
    # Empty = the owner's invoice, or a hand-made one for someone who isn't a unit (party_*).
    rental_unit = models.ForeignKey(
        RentalUnit, on_delete=models.PROTECT, null=True, blank=True, related_name="invoices"
    )
    # Hand-made invoices (0017): the template chosen for it, and who it's for when not a unit.
    template = models.ForeignKey(
        "InvoiceTemplate",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="invoices",
    )
    party_name = models.CharField(max_length=150, blank=True)
    party_email = models.EmailField(blank=True)
    party_address = models.TextField(blank=True)
    # The bill's month, then a sequence: 2026-11-01.
    number = models.CharField(max_length=20)
    period = models.DateField(db_index=True)
    issued_on = models.DateField()
    due_on = models.DateField(null=True, blank=True)
    amount_excl = models.DecimalField(max_digits=12, decimal_places=2, default=ZERO)
    vat = models.DecimalField(max_digits=12, decimal_places=2, default=ZERO)
    total = models.DecimalField(max_digits=12, decimal_places=2, default=ZERO)
    # The share's lines as issued; see services.snapshot.
    lines = models.JSONField(default=list)
    paid_on = models.DateField(null=True, blank=True)
    # The payment, when it's in the ledger.
    transaction = models.ForeignKey(
        Transaction, on_delete=models.SET_NULL, null=True, blank=True, related_name="invoices"
    )
    notes = models.TextField(blank=True)
    # The last time it was emailed, or why that failed.
    emailed_at = models.DateTimeField(null=True, blank=True)
    emailed_to = models.EmailField(blank=True)
    email_error = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-period", "number"]
        constraints = [
            models.CheckConstraint(
                condition=(
                    models.Q(kind="bill", bill__isnull=False)
                    | models.Q(kind="rent", bill__isnull=True, rental_unit__isnull=False)
                    | models.Q(kind="custom", bill__isnull=True, rent_schedule__isnull=True)
                ),
                name="invoice_kind_matches_bill",
            ),
            models.CheckConstraint(
                condition=(
                    ~models.Q(kind="custom")
                    | models.Q(rental_unit__isnull=False)
                    | ~models.Q(party_name="")
                ),
                name="custom_invoice_has_party",
            ),
            models.UniqueConstraint(
                fields=["rental_unit", "period"],
                condition=models.Q(kind="rent"),
                name="one_rent_invoice_per_unit_month",
            ),
            models.UniqueConstraint(
                fields=["realm", "number"], name="invoice_number_unique_in_realm"
            ),
            models.UniqueConstraint(
                fields=["bill", "rental_unit"], name="one_invoice_per_bill_unit"
            ),
            models.UniqueConstraint(
                fields=["bill"],
                condition=models.Q(rental_unit__isnull=True),
                name="one_owner_invoice_per_bill",
            ),
        ]

    def __str__(self):
        return f"Invoice {self.number}"

    @property
    def is_paid(self) -> bool:
        return self.paid_on is not None

    @property
    def party(self) -> str:
        if self.rental_unit:
            return self.rental_unit.name
        return self.party_name or "Owner"

    @property
    def is_custom(self) -> bool:
        return self.kind == self.Kind.CUSTOM

    @property
    def is_owners(self) -> bool:
        return self.rental_unit_id is None and not self.is_custom

    @property
    def recipient_email(self) -> str:
        """Where Email sends it unless told otherwise."""
        if self.rental_unit:
            return self.rental_unit.tenant_email
        return self.party_email

    @property
    def is_rent(self) -> bool:
        return self.kind == self.Kind.RENT

    @property
    def subject(self) -> str:
        """What it's for: "December 2026 rent", "November 2026 municipal bill"."""
        if self.is_custom:
            items = " and ".join(line["description"] for line in self.lines[:2])
            if len(self.lines) > 2 or len(items) > 60:
                return f"{self.period:%B %Y} charges"
            return items or f"{self.period:%B %Y} charges"
        if not self.is_rent:
            return f"{self.period:%B %Y} municipal bill"
        if any(line.get("bill") for line in self.lines):
            return f"{self.period:%B %Y} rent and municipal charges"
        return f"{self.period:%B %Y} rent"


class CombinedShare(TenantModel):
    """A unit's share of a bill that goes on its rent invoice instead of an invoice of its own.

    `invoice` is empty while the share waits for the unit's next rent invoice. Deleting an
    unpaid rent invoice puts its shares back to waiting.
    """

    bill = models.ForeignKey(Bill, on_delete=models.CASCADE, related_name="combined_shares")
    rental_unit = models.ForeignKey(
        RentalUnit, on_delete=models.PROTECT, related_name="combined_shares"
    )
    invoice = models.ForeignKey(
        Invoice, on_delete=models.SET_NULL, null=True, blank=True, related_name="combined_shares"
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["bill__period", "id"]
        constraints = [
            models.UniqueConstraint(
                fields=["bill", "rental_unit"], name="one_combined_share_per_bill_unit"
            )
        ]

    def __str__(self):
        return f"{self.rental_unit} on {self.bill}"


class InvoiceTemplate(TenantModel):
    """What a unit's invoices say about who they're from and where to pay.

    Each realm has a default template, used for units no other template names and for the
    owner's invoice. A unit is on at most one template.
    """

    name = models.CharField(max_length=100)
    is_default = models.BooleanField(default=False)
    rental_units = models.ManyToManyField(RentalUnit, blank=True, related_name="invoice_templates")
    from_name = models.CharField("invoices from", max_length=150, blank=True)
    from_address = models.TextField(blank=True)
    email = models.EmailField(blank=True)
    phone = models.CharField(max_length=50, blank=True)
    bank_name = models.CharField(max_length=100, blank=True)
    account_holder = models.CharField(max_length=150, blank=True)
    account_number = models.CharField(max_length=50, blank=True)
    branch_code = models.CharField(max_length=20, blank=True)
    account_type = models.CharField(max_length=50, blank=True)
    # Printed under the payment details, e.g. "Send proof of payment to …".
    footer = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-is_default", "name"]
        constraints = [
            models.UniqueConstraint(
                fields=["realm", "name"], name="invoice_template_name_unique_in_realm"
            ),
            models.UniqueConstraint(
                fields=["realm"],
                condition=models.Q(is_default=True),
                name="one_default_invoice_template_per_realm",
            ),
        ]

    def __str__(self):
        return self.name

    @property
    def has_payment_details(self) -> bool:
        return bool(self.bank_name and self.account_number)

    @classmethod
    def default_for(cls, realm: Realm) -> InvoiceTemplate:
        template = cls.objects.filter(realm=realm, is_default=True).first()
        return template or cls.objects.create(realm=realm, name="Default", is_default=True)

    @classmethod
    def for_invoice(cls, invoice: Invoice) -> InvoiceTemplate:
        """The template chosen for it, else the unit's, else the realm's default."""
        if invoice.template_id:
            return invoice.template
        if invoice.rental_unit_id:
            mine = cls.objects.filter(
                realm_id=invoice.realm_id, rental_units=invoice.rental_unit_id
            ).first()
            if mine:
                return mine
        return cls.default_for(invoice.realm)
