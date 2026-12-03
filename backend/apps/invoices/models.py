"""Invoices made from a logged bill: one per rental unit's share, and one for the owner's.

A share's lines are copied into its invoice, so the invoice keeps saying what it said when it
was issued. Saving the bill updates unpaid invoices; a paid one can't change until it's marked
unpaid again (services.py).
"""

from decimal import Decimal

from django.db import models

from apps.bills.models import Bill
from apps.ledger.models import RentalUnit, Transaction
from apps.realms.models import TenantModel

ZERO = Decimal("0.00")


class Invoice(TenantModel):
    bill = models.ForeignKey(Bill, on_delete=models.CASCADE, related_name="invoices")
    # Empty = the owner's invoice.
    rental_unit = models.ForeignKey(
        RentalUnit, on_delete=models.PROTECT, null=True, blank=True, related_name="invoices"
    )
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
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-period", "number"]
        constraints = [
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
        return self.rental_unit.name if self.rental_unit else "Owner"
