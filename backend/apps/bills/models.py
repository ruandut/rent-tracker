"""Municipal bills as they arrive: one printed bill, split between any number of rental units.

Bill is the document itself. BillUnit is one rental unit's share of it, and BillLine is a billed
item in that share. Money stays signed the way the bill means it: anything printed in brackets
(rebates, credits) is negative.

Municipalities print different things, so a BillTemplate defines which fields and services a bill
has. Built-in fields map to the columns below, because other code relies on what they mean; a
template can relabel, reorder or drop them. Custom fields are stored in `extra`. A bill copies its
template into `layout` when logged, so editing a template never changes bills already recorded.
"""

from datetime import date, timedelta
from decimal import Decimal

from django.db import models
from django.db.models import F, OuterRef, Q

from apps.core.dates import month_start
from apps.core.money import ZERO
from apps.ledger.models import RentalUnit, Transaction
from apps.realms.models import RealmTemplate, TenantModel

from .querysets import (
    BillPaymentQuerySet,
    BillQuerySet,
    BillTemplateQuerySet,
    MeterQuerySet,
    sum_of,
)

# How far either side of the due date a payment is offered without searching for it.
NEARBY = timedelta(days=60)
MAX_OFFERED = 50

# Field key -> type, for the fields with a column of their own.
BILL_FIELDS = {
    "account_number": "text",
    "invoice_number": "text",
    "statement_date": "date",
    "due_date": "date",
    "opening_balance": "money",
    "stated_total": "money",
    "amount_due": "money",
}
LINE_FIELDS = {
    "vat": "money",
    "meter_number": "text",
    "meter_previous": "number",
    "meter_current": "number",
    "reading_from": "date",
    "reading_to": "date",
    "usage": "number",
}


class Destination(models.TextChoices):
    """Where a service's cost goes once a bill is saved."""

    WATER = "water", "Water readings"
    ELECTRICITY = "electricity", "Electricity readings"
    RATES_TAXES = "rates_taxes", "Rates & taxes"
    REFUSE = "refuse", "Refuse"
    SEWERAGE = "sewerage", "Sewerage"
    LEVY = "levy", "Levy"
    INSURANCE = "insurance", "Insurance"
    OTHER = "other", "Other charges"
    NONE = "none", "Nowhere, bill only"


class BillTemplate(RealmTemplate):
    """A municipality's bill layout. `definition` is checked by TemplateDefinitionSerializer."""

    name = models.CharField(max_length=100)
    definition = models.JSONField()
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    objects = BillTemplateQuerySet.as_manager()

    class Meta:
        ordering = ["-is_default", "name"]
        constraints = [
            models.UniqueConstraint(
                fields=["realm"],
                condition=models.Q(is_default=True),
                name="one_default_bill_template_per_realm",
            ),
            models.UniqueConstraint(
                fields=["realm", "name"], name="bill_template_name_unique_in_realm"
            ),
        ]

    def __str__(self):
        return self.name

    def layout(self) -> dict:
        """A new bill's own copy of it, which later changes to the template leave alone."""
        return {"name": self.name, **self.definition}


class Bill(TenantModel):
    template = models.ForeignKey(
        BillTemplate, on_delete=models.SET_NULL, null=True, blank=True, related_name="bills"
    )
    # This bill's own copy of the template, plus its name at the time.
    layout = models.JSONField(default=dict)
    # Always the 1st of the month the bill is for.
    period = models.DateField(db_index=True)
    account_number = models.CharField(max_length=50)
    invoice_number = models.CharField(max_length=50, blank=True)
    statement_date = models.DateField(null=True, blank=True)
    due_date = models.DateField(null=True, blank=True)
    opening_balance = models.DecimalField(max_digits=12, decimal_places=2, null=True, blank=True)
    # What the bill itself says, kept apart from the line total so the two can be compared.
    stated_total = models.DecimalField(
        max_digits=12,
        decimal_places=2,
        null=True,
        blank=True,
        help_text="Total levies for the month, including VAT",
    )
    amount_due = models.DecimalField(max_digits=12, decimal_places=2, null=True, blank=True)
    raw_text = models.TextField("raw bill content", blank=True)
    notes = models.TextField(blank=True)
    extra = models.JSONField(default=dict, blank=True)
    # Set only when it's marked settled by hand; otherwise its payments decide.
    settled_on = models.DateField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    objects = BillQuerySet.as_manager()

    class Meta:
        ordering = ["-period", "-id"]
        constraints = [
            models.UniqueConstraint(
                fields=["realm", "account_number", "period"], name="one_bill_per_account_month"
            )
        ]

    def __str__(self):
        return f"Bill {self.account_number} {self.period:%Y-%m}"

    def save(self, *args, **kwargs):
        self.period = month_start(self.period)
        super().save(*args, **kwargs)

    # What the municipality is owed. These read `units__lines` and `payments` with .all(), so
    # prefetching both keeps a list of bills to a few queries.

    @property
    def amount_to_pay(self) -> Decimal:
        """The amount due as printed, else everything on the bill, journals included."""
        if self.amount_due is not None:
            return self.amount_due
        return sum((line.total for share in self.units.all() for line in share.lines.all()), ZERO)

    @property
    def amount_paid(self) -> Decimal:
        return sum((payment.amount for payment in self.payments.all()), ZERO)

    @property
    def is_settled(self) -> bool:
        return self.settled_on is not None or self.amount_paid >= self.amount_to_pay

    @property
    def amount_owed(self) -> Decimal:
        return ZERO if self.is_settled else self.amount_to_pay - self.amount_paid

    @property
    def status(self) -> str:
        if self.is_settled:
            return "settled"
        return "part_paid" if self.amount_paid else "unsettled"

    def settle(self, settled_on: date) -> None:
        """Marks it settled by hand: paid outside the ledger, or carried onto the next bill."""
        self.settled_on = settled_on
        self.save(update_fields=["settled_on", "updated_at"])

    def unsettle(self) -> None:
        """Back to what its payments say."""
        self.settled_on = None
        self.save(update_fields=["settled_on", "updated_at"])

    def offered_payments(self, search: str = "") -> list[Transaction]:
        """Outgoing payments it could be linked to, each with `left` to link.

        Near the due date, or anywhere in the ledger when searching. Those for exactly what the
        bill owes come first, then the newest.
        """
        used = BillPayment.objects.filter(transaction=OuterRef("pk"))
        rows = (
            Transaction.objects.in_realm(self.realm_id)
            .expenses()
            .exclude(bill_payments__bill=self)
            .annotate(left=F("amount") - sum_of(used, "transaction", "amount"))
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
            around = self.due_date or self.period
            rows = rows.filter(date__range=(around - NEARBY, around + NEARBY))
        exact = list(rows.filter(left=self.amount_owed)[:MAX_OFFERED])
        others = rows.exclude(pk__in=[row.pk for row in exact])
        return exact + list(others[: MAX_OFFERED - len(exact)])

    def attach(self, filename: str, content_type: str, data: bytes) -> None:
        """Keeps the original file, in place of any it had."""
        BillAttachment.objects.update_or_create(
            bill=self,
            defaults={
                "filename": filename,
                "content_type": content_type,
                "size": len(data),
                "data": data,
            },
        )


class BillUnit(models.Model):
    """One share of a printed bill: a rental unit's, or with no unit, the owner's.

    The owner's share holds what the owner covers rather than the tenants, like rates.
    """

    bill = models.ForeignKey(Bill, on_delete=models.CASCADE, related_name="units")
    # Restricted: a unit's billing history shouldn't vanish with the unit. Empty = the owner.
    rental_unit = models.ForeignKey(
        RentalUnit, on_delete=models.RESTRICT, null=True, blank=True, related_name="bill_shares"
    )
    position = models.PositiveSmallIntegerField(default=0)

    class Meta:
        ordering = ["position", "id"]
        constraints = [
            models.UniqueConstraint(fields=["bill", "rental_unit"], name="one_share_per_bill_unit"),
            models.UniqueConstraint(
                fields=["bill"],
                condition=models.Q(rental_unit__isnull=True),
                name="one_owner_share_per_bill",
            ),
        ]

    def __str__(self):
        return f"{self.rental_unit or 'Owner'} on {self.bill}"

    @property
    def is_owner(self) -> bool:
        return self.rental_unit_id is None

    @property
    def party(self) -> str:
        """Whose share it is."""
        return self.rental_unit.name if self.rental_unit else "Owner"


class BillLine(models.Model):
    class ChargeType(models.TextChoices):
        BASIC = "basic", "Basic / fixed"
        CAPACITY = "capacity", "Amperage"
        USAGE = "usage", "Usage"
        REBATE = "rebate", "Rebate / free allowance"
        # A balance moved onto the account, e.g. on transfer of ownership, or a deposit. Part of
        # the amount due, but not the month's levies or usage.
        JOURNAL = "journal", "Journal / balance moved in"
        OTHER = "other", "Other"

    bill_unit = models.ForeignKey(BillUnit, on_delete=models.CASCADE, related_name="lines")
    position = models.PositiveSmallIntegerField(default=0)
    # The key of a section in the bill's layout.
    section = models.CharField(max_length=50)
    charge_type = models.CharField(
        max_length=20, choices=ChargeType.choices, default=ChargeType.OTHER
    )
    description = models.CharField(max_length=255, blank=True)
    # The line's own date when it differs from the statement's, as journals' do.
    charged_on = models.DateField(null=True, blank=True)
    meter_number = models.CharField(max_length=50, blank=True)
    meter_previous = models.DecimalField(max_digits=12, decimal_places=3, null=True, blank=True)
    meter_current = models.DecimalField(max_digits=12, decimal_places=3, null=True, blank=True)
    reading_from = models.DateField(null=True, blank=True)
    reading_to = models.DateField(null=True, blank=True)
    usage = models.DecimalField(
        max_digits=12, decimal_places=3, null=True, blank=True, help_text="kL or kWh"
    )
    amount_excl = models.DecimalField("charge excluding VAT", max_digits=12, decimal_places=2)
    vat = models.DecimalField(max_digits=12, decimal_places=2, default=ZERO)
    extra = models.JSONField(default=dict, blank=True)

    class Meta:
        ordering = ["position", "id"]

    def __str__(self):
        return f"{self.section}: {self.description}"

    @property
    def total(self) -> Decimal:
        return self.amount_excl + self.vat


class BillPayment(TenantModel):
    """How much of an outgoing ledger payment went to a bill. See link_payments for the rules."""

    bill = models.ForeignKey(Bill, on_delete=models.CASCADE, related_name="payments")
    # Deleting the payment from the ledger means the bill owes that amount again.
    transaction = models.ForeignKey(
        Transaction, on_delete=models.CASCADE, related_name="bill_payments"
    )
    amount = models.DecimalField(max_digits=12, decimal_places=2)
    created_at = models.DateTimeField(auto_now_add=True)

    objects = BillPaymentQuerySet.as_manager()

    class Meta:
        ordering = ["transaction__date", "id"]
        constraints = [
            models.UniqueConstraint(
                fields=["bill", "transaction"], name="one_link_per_bill_transaction"
            ),
            models.CheckConstraint(
                condition=models.Q(amount__gt=0), name="bill_payment_amount_positive"
            ),
        ]

    def __str__(self):
        return f"{self.amount} towards {self.bill}"


class Meter(TenantModel):
    """A municipal meter, and the rental unit it serves.

    Bill PDFs print meters by number, so this is how their readings and fees find their unit.
    """

    class Kind(models.TextChoices):
        WATER = "water", "Water"
        ELECTRICITY = "electricity", "Electricity"

    kind = models.CharField(max_length=20, choices=Kind.choices)
    number = models.CharField(max_length=50)
    # Bill lines keep the meter number as text, so a meter can go with its unit.
    rental_unit = models.ForeignKey(RentalUnit, on_delete=models.CASCADE, related_name="meters")
    prepaid = models.BooleanField(default=False)
    # As printed, e.g. "20 Amps" and "PDOM".
    connection = models.CharField("connection size", max_length=50, blank=True)
    tariff = models.CharField(max_length=50, blank=True)
    notes = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    objects = MeterQuerySet.as_manager()

    class Meta:
        ordering = ["kind", "number"]
        constraints = [
            models.UniqueConstraint(fields=["realm", "number"], name="meter_number_unique_in_realm")
        ]

    def __str__(self):
        return f"{self.get_kind_display()} meter {self.number}"


class BillAttachment(models.Model):
    """The original file.

    Stored in Postgres so it needs no media volume on the server and can only be reached through
    the authenticated API. It is a separate table so that reading bills never loads the bytes.
    """

    bill = models.OneToOneField(Bill, on_delete=models.CASCADE, related_name="attachment")
    filename = models.CharField(max_length=255)
    content_type = models.CharField(max_length=100)
    size = models.PositiveIntegerField()
    data = models.BinaryField()
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return self.filename
