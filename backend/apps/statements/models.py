"""Bank statement layouts, and the bank lines that have been through an import."""

from django.db import models

from apps.ledger.models import PaymentMethod, Transaction
from apps.realms.models import RealmTemplate, TenantModel

from .querysets import StatementLineQuerySet, StatementTemplateQuerySet


class StatementTemplate(RealmTemplate):
    """A bank's statement layout. `definition` is checked by StatementDefinitionSerializer."""

    name = models.CharField(max_length=100)
    definition = models.JSONField()
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    objects = StatementTemplateQuerySet.as_manager()

    class Meta:
        ordering = ["-is_default", "name"]
        constraints = [
            models.UniqueConstraint(
                fields=["realm"],
                condition=models.Q(is_default=True),
                name="one_default_statement_template_per_realm",
            ),
            models.UniqueConstraint(
                fields=["realm", "name"], name="statement_template_name_unique_in_realm"
            ),
        ]

    def __str__(self):
        return self.name


class StatementLine(TenantModel):
    """A bank line that was imported or removed, so later statements leave it alone."""

    # The ledger entry it became, or the one it duplicated. Empty for a line that was removed.
    transaction = models.ForeignKey(
        Transaction,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="statement_lines",
    )
    # The statement's account.
    payment_method = models.ForeignKey(
        PaymentMethod, on_delete=models.CASCADE, related_name="statement_lines"
    )
    # date|signed amount|balance|n, from the bank's line rather than the ledger entry, so an
    # edited entry is still recognised when the next statement overlaps.
    key = models.CharField(max_length=100)
    # The bank's text, tidied for matching.
    text = models.TextField(blank=True)
    is_deposit = models.BooleanField()
    created_at = models.DateTimeField(auto_now_add=True)

    objects = StatementLineQuerySet.as_manager()

    class Meta:
        ordering = ["-id"]
        constraints = [
            models.UniqueConstraint(
                fields=["payment_method", "key"], name="statement_line_key_unique_per_account"
            )
        ]

    def __str__(self):
        return self.key
