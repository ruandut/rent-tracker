"""Money in and out of the rental bank account(s), and moves between them.

Amounts are always stored positive; `Transaction.kind` says which way the money moved.
"""

from django.db import models, transaction
from django.db.models import F, Q
from django.db.models.deletion import RestrictedError

from apps.core.errors import UserFacingError
from apps.core.money import ZERO
from apps.realms.models import TenantModel

from .querysets import (
    BeneficiaryQuerySet,
    PaymentMethodQuerySet,
    RentalUnitQuerySet,
    TagQuerySet,
    TransactionQuerySet,
)
from .signals import transaction_changing


class KeptWhileUsed(TenantModel):
    """Base for rows that others link to with RESTRICT, so they can't be deleted from under them."""

    in_use = "This is still in use."

    class Meta:
        abstract = True

    def delete(self, *args, **kwargs):
        try:
            return super().delete(*args, **kwargs)
        except RestrictedError as exc:
            raise UserFacingError(self.in_use) from exc


class RentalUnit(KeptWhileUsed):
    in_use = "This unit has a rent, invoices or municipal bills. Mark it inactive instead."

    name = models.CharField(max_length=100)
    address = models.CharField(max_length=255, blank=True)
    # Who the unit's invoices are made out to.
    tenant_name = models.CharField(max_length=150, blank=True)
    tenant_email = models.EmailField(blank=True)
    notes = models.TextField(blank=True)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    objects = RentalUnitQuerySet.as_manager()

    class Meta:
        ordering = ["name"]
        constraints = [
            models.UniqueConstraint(
                fields=["realm", "name"], name="rental_unit_name_unique_in_realm"
            )
        ]

    def __str__(self):
        return self.name


class PaymentMethod(KeptWhileUsed):
    in_use = "This payment method has transactions. Mark it inactive instead."

    class Kind(models.TextChoices):
        BANK_ACCOUNT = "bank_account", "Bank account"
        SAVINGS_ACCOUNT = "savings_account", "Savings account"
        CREDIT_CARD = "credit_card", "Credit card"
        DEBIT_CARD = "debit_card", "Debit card"
        CASH = "cash", "Cash"
        OTHER = "other", "Other"

    name = models.CharField(max_length=100)
    kind = models.CharField(max_length=20, choices=Kind.choices, default=Kind.BANK_ACCOUNT)
    institution = models.CharField(max_length=100, blank=True)
    last4 = models.CharField("last 4 digits", max_length=4, blank=True)
    # Optional: for bank accounts tenants pay into, so invoice templates can be filled from them.
    account_holder = models.CharField(max_length=150, blank=True)
    account_number = models.CharField(max_length=50, blank=True)
    branch_code = models.CharField(max_length=20, blank=True)
    # Balance on the day you started tracking; the running balance adds transactions to it.
    opening_balance = models.DecimalField(max_digits=12, decimal_places=2, default=ZERO)
    is_active = models.BooleanField(default=True)
    notes = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    objects = PaymentMethodQuerySet.as_manager()

    class Meta:
        ordering = ["name"]
        constraints = [
            models.UniqueConstraint(
                fields=["realm", "name"], name="payment_method_name_unique_in_realm"
            )
        ]

    def __str__(self):
        return self.name

    @property
    def is_savings(self) -> bool:
        return self.kind == self.Kind.SAVINGS_ACCOUNT


class Beneficiary(TenantModel):
    """Someone a payment goes to (or comes from), e.g. a partner who gets a share of the rent."""

    name = models.CharField(max_length=100)
    relationship = models.CharField(max_length=100, blank=True)
    notes = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    objects = BeneficiaryQuerySet.as_manager()

    class Meta:
        ordering = ["name"]
        verbose_name_plural = "beneficiaries"
        constraints = [
            models.UniqueConstraint(
                fields=["realm", "name"], name="beneficiary_name_unique_in_realm"
            )
        ]

    def __str__(self):
        return self.name


class Tag(TenantModel):
    name = models.CharField(max_length=50)
    color = models.CharField(max_length=20, default="slate")
    # System tags (e.g. "maintenance", made with each realm) can be renamed but not deleted.
    is_system = models.BooleanField(default=False)

    objects = TagQuerySet.as_manager()

    class Meta:
        ordering = ["name"]
        constraints = [
            models.UniqueConstraint(fields=["realm", "name"], name="tag_name_unique_in_realm")
        ]

    def __str__(self):
        return self.name

    def delete(self, *args, **kwargs):
        if self.is_system:
            raise UserFacingError(f'"{self.name}" is a system tag.')
        return super().delete(*args, **kwargs)


class Transaction(TenantModel):
    class Kind(models.TextChoices):
        INCOME = "income", "Income"
        EXPENSE = "expense", "Expense"
        # Between two of your own accounts: moves balances, but isn't money earned or spent.
        TRANSFER = "transfer", "Transfer"

    class Source(models.TextChoices):
        MANUAL = "manual", "Manual"
        # Reserved for the Hatchet email-ingestion tasks.
        EMAIL = "email", "Email"
        STATEMENT = "statement", "Bank statement"

    kind = models.CharField(max_length=10, choices=Kind.choices)
    amount = models.DecimalField(max_digits=12, decimal_places=2)
    date = models.DateField(db_index=True)
    description = models.CharField(max_length=255, blank=True)
    payment_method = models.ForeignKey(
        PaymentMethod, on_delete=models.RESTRICT, related_name="transactions"
    )
    # Where a transfer went; `payment_method` is where it came from.
    transfer_to = models.ForeignKey(
        PaymentMethod,
        on_delete=models.RESTRICT,
        null=True,
        blank=True,
        related_name="transfers_in",
    )
    rental_unit = models.ForeignKey(
        RentalUnit, on_delete=models.SET_NULL, null=True, blank=True, related_name="transactions"
    )
    beneficiary = models.ForeignKey(
        Beneficiary, on_delete=models.SET_NULL, null=True, blank=True, related_name="transactions"
    )
    tags = models.ManyToManyField(Tag, blank=True, related_name="transactions")
    reference = models.CharField(max_length=100, blank=True)
    notes = models.TextField(blank=True)
    source = models.CharField(max_length=10, choices=Source.choices, default=Source.MANUAL)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    objects = TransactionQuerySet.as_manager()

    class Meta:
        ordering = ["-date", "-id"]
        constraints = [
            models.CheckConstraint(condition=Q(amount__gt=0), name="transaction_amount_positive"),
            models.CheckConstraint(
                condition=Q(kind="transfer", transfer_to__isnull=False)
                | (~Q(kind="transfer") & Q(transfer_to__isnull=True)),
                name="transaction_transfer_has_target",
            ),
            models.CheckConstraint(
                condition=Q(transfer_to__isnull=True) | ~Q(transfer_to=F("payment_method")),
                name="transaction_transfer_between_accounts",
            ),
        ]

    def __str__(self):
        return f"{self.date} {self.kind} {self.amount} {self.description}"

    @transaction.atomic
    def save(self, *args, **kwargs):
        if self.pk:
            # Held while it changes, so what's linked to it can't grow past its new amount.
            list(Transaction.objects.in_realm(self.realm_id).filter(pk=self.pk).select_for_update())
            transaction_changing.send(sender=Transaction, transaction=self)
        super().save(*args, **kwargs)
