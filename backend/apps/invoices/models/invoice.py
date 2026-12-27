from __future__ import annotations

from datetime import date
from decimal import Decimal

from django.db import models

from apps.bills.models import Bill
from apps.core.errors import UserFacingError
from apps.core.money import ZERO
from apps.ledger.models import RentalUnit, Transaction
from apps.realms.models import TenantModel

from ..lines import bill_lines, custom_line, rent_line, totals
from ..querysets import CombinedShareQuerySet, InvoiceQuerySet
from .rent import RentSchedule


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
        RentalUnit, on_delete=models.RESTRICT, null=True, blank=True, related_name="invoices"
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
    # As issued (lines.py). A rent invoice's first line is the rent, before any municipal ones.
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

    objects = InvoiceQuerySet.as_manager()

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

    @property
    def filename(self) -> str:
        return f"Invoice {self.number} {self.party}.pdf"

    # --- being paid ------------------------------------------------------------------------

    def mark_paid(self, paid_on: date, **payment) -> None:
        """Records the payment, or corrects it: `transaction` and `notes` are optional."""
        for name, value in {"paid_on": paid_on, **payment}.items():
            setattr(self, name, value)
        self.save(update_fields=["paid_on", *payment, "updated_at"])

    def mark_unpaid(self) -> None:
        self.paid_on = self.transaction = None
        self.save(update_fields=["paid_on", "transaction", "updated_at"])

    def _refuse_if_paid(self, change: str) -> None:
        """What someone paid stays as it was when they paid it."""
        if self.is_paid:
            raise UserFacingError(
                f"{self.party}'s invoice {self.number} is marked paid, and this would {change} "
                "it. Mark it unpaid first."
            )

    # --- changing it, which only an unpaid one allows --------------------------------------

    def set_lines(self, lines: list[dict]) -> None:
        """Its lines, and the amounts they add up to. Doesn't save."""
        self.lines = lines
        for name, amount in totals(lines).items():
            setattr(self, name, amount)

    def update_to(self, lines: list[dict], **fields) -> None:
        """What its bill or rent says now. A paid one is left alone if that's what it says too."""
        if self.is_paid and self.lines == lines:
            return
        self._refuse_if_paid("change")
        self.set_lines(lines)
        for name, value in fields.items():
            setattr(self, name, value)
        self.save()

    def update_charges(self) -> None:
        """Brings the municipal charges on a rent invoice in line with their bills."""
        charges = [
            line for share in self.combined_shares.select_related("bill") for line in share.lines()
        ]
        self.update_to([self.lines[0], *charges])

    def edit_rent(self, **changes) -> None:
        """Changes the rent's `amount` or `description`, the `due_on` or the `notes`. Municipal
        charges on it change only through their bill."""
        self._refuse_if_paid("change")
        rent, *charges = self.lines
        amount = changes.pop("amount", Decimal(rent["total"]))
        month = f", {self.period:%B %Y}"
        description = changes.pop("description", rent["description"].removesuffix(month))
        self.update_to([rent_line(description, self.period, amount), *charges], **changes)

    def edit_custom(self, **changes) -> None:
        """Changes a hand-made invoice. `lines` are as entered; another month takes a new number."""
        self._refuse_if_paid("change")
        if "lines" in changes:
            self.set_lines([custom_line(**line) for line in changes.pop("lines")])
        if changes.get("period", self.period) != self.period:
            invoices = Invoice.objects.in_realm(self.realm_id)
            changes["number"] = invoices.next_number(changes["period"])
        for name, value in changes.items():
            setattr(self, name, value)
        if self.rental_unit_id:
            self.party_name = self.party_email = self.party_address = ""
        self.save()

    def delete(self, *args, **kwargs):
        """Refused once it's paid. Municipal charges on it wait for the unit's next rent invoice.

        Deleting its whole realm doesn't come through here, so that still works.
        """
        self._refuse_if_paid("remove")
        return super().delete(*args, **kwargs)


class CombinedShare(TenantModel):
    """A unit's share of a bill that goes on its rent invoice instead of an invoice of its own.

    `invoice` is empty while the share waits for the unit's next rent invoice. Deleting an
    unpaid rent invoice puts its shares back to waiting.
    """

    bill = models.ForeignKey(Bill, on_delete=models.CASCADE, related_name="combined_shares")
    rental_unit = models.ForeignKey(
        RentalUnit, on_delete=models.RESTRICT, related_name="combined_shares"
    )
    invoice = models.ForeignKey(
        Invoice, on_delete=models.SET_NULL, null=True, blank=True, related_name="combined_shares"
    )
    created_at = models.DateTimeField(auto_now_add=True)

    objects = CombinedShareQuerySet.as_manager()

    class Meta:
        ordering = ["bill__period", "id"]
        constraints = [
            models.UniqueConstraint(
                fields=["bill", "rental_unit"], name="one_combined_share_per_bill_unit"
            )
        ]

    def __str__(self):
        return f"{self.rental_unit} on {self.bill}"

    def lines(self) -> list[dict]:
        """What the bill charges the unit now, each line marked with the bill it's from."""
        share = self.bill.units.filter(rental_unit=self.rental_unit_id).first()
        origin = {
            "bill": self.bill_id,
            "bill_period": self.bill.period.isoformat(),
            "group": f"Municipal charges, {self.bill.period:%B %Y}",
        }
        return [{**line, **origin} for line in bill_lines(share)] if share else []
