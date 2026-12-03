"""Invoices made from a logged bill: one per rental unit's share, and one for the owner's.

A share's lines are copied into its invoice, so the invoice keeps saying what it said when it
was issued. Saving the bill updates unpaid invoices; a paid one can't change until it's marked
unpaid again (services.py).
"""

from __future__ import annotations

from decimal import Decimal

from django.db import models

from apps.bills.models import Bill
from apps.ledger.models import RentalUnit, Transaction
from apps.realms.models import Realm, TenantModel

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
        """The unit's template, else the realm's default."""
        if invoice.rental_unit_id:
            mine = cls.objects.filter(
                realm_id=invoice.realm_id, rental_units=invoice.rental_unit_id
            ).first()
            if mine:
                return mine
        return cls.default_for(invoice.realm)
