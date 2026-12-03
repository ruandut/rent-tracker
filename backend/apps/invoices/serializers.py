from django.utils import timezone
from rest_framework import serializers

from apps.ledger.models import Transaction
from apps.realms.access import RealmScopedSerializer

from .models import Invoice


class InvoiceSerializer(RealmScopedSerializer):
    """An invoice as issued. It's changed by editing its bill, apart from being paid."""

    owner = serializers.SerializerMethodField()
    rental_unit_name = serializers.SerializerMethodField()
    bill_period = serializers.DateField(source="bill.period", read_only=True)
    transaction_description = serializers.SerializerMethodField()

    class Meta:
        model = Invoice
        fields = [
            "id",
            "number",
            "bill",
            "bill_period",
            "rental_unit",
            "owner",
            "rental_unit_name",
            "period",
            "issued_on",
            "due_on",
            "amount_excl",
            "vat",
            "total",
            "lines",
            "paid_on",
            "transaction",
            "transaction_description",
            "notes",
        ]
        read_only_fields = fields

    def get_owner(self, invoice) -> bool:
        return invoice.rental_unit_id is None

    def get_rental_unit_name(self, invoice) -> str:
        return invoice.party

    def get_transaction_description(self, invoice) -> str | None:
        tx = invoice.transaction
        if tx is None:
            return None
        return f"{tx.date:%d %b %Y} · R {tx.amount:,.2f} · {tx.description}".rstrip(" ·")


class PaySerializer(RealmScopedSerializer):
    """Marks an invoice paid: when, and optionally the ledger transaction that paid it."""

    paid_on = serializers.DateField(default=timezone.localdate)
    transaction = serializers.PrimaryKeyRelatedField(
        queryset=Transaction.objects.all(), required=False, allow_null=True
    )
    notes = serializers.CharField(required=False, allow_blank=True)

    class Meta:
        model = Invoice
        fields = ["paid_on", "transaction", "notes"]
