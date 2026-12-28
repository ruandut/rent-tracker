from __future__ import annotations

from django.db import models, transaction

from apps.core.errors import UserFacingError
from apps.ledger.models import RentalUnit
from apps.realms.models import TenantModel

from ..querysets import InvoiceTemplateQuerySet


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

    objects = InvoiceTemplateQuerySet.as_manager()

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

    @transaction.atomic
    def save(self, *args, **kwargs):
        """Keeps exactly one default: a new one takes over, and the last one can't step down."""
        others = InvoiceTemplate.objects.in_realm(self.realm_id).exclude(pk=self.pk)
        if self.is_default:
            # The old one first: the database allows only one at a time.
            others.filter(is_default=True).update(is_default=False)
        elif not others.filter(is_default=True).exists():
            raise UserFacingError(
                "Make another template the default instead; there's always one.", field="is_default"
            )
        super().save(*args, **kwargs)

    def delete(self, *args, **kwargs):
        if self.is_default:
            raise UserFacingError(
                "This is the default template. Make another one the default first."
            )
        return super().delete(*args, **kwargs)
