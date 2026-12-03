from django.db import transaction
from django.utils import timezone
from rest_framework import serializers

from apps.ledger.models import Transaction
from apps.realms.access import RealmScopedSerializer

from .models import Invoice, InvoiceTemplate


class InvoiceSerializer(RealmScopedSerializer):
    """An invoice as issued. It's changed by editing its bill, apart from being paid."""

    owner = serializers.SerializerMethodField()
    rental_unit_name = serializers.SerializerMethodField()
    bill_period = serializers.DateField(source="bill.period", read_only=True)
    transaction_description = serializers.SerializerMethodField()
    template = serializers.SerializerMethodField()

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
            "template",
            "notes",
        ]
        read_only_fields = fields

    def get_owner(self, invoice) -> bool:
        return invoice.rental_unit_id is None

    def get_rental_unit_name(self, invoice) -> str:
        return invoice.party

    def _templates(self, realm) -> tuple[dict, InvoiceTemplate]:
        """Each unit's template and the default, looked up once per response."""
        cached = self.context.get("_invoice_templates")
        if cached is None:
            default = InvoiceTemplate.default_for(realm)
            by_unit = {
                unit.id: template
                for template in InvoiceTemplate.objects.filter(realm=realm).prefetch_related(
                    "rental_units"
                )
                for unit in template.rental_units.all()
            }
            cached = self.context["_invoice_templates"] = (by_unit, default)
        return cached

    def get_template(self, invoice) -> dict:
        """The invoice template its PDF uses, and whether that says where to pay."""
        by_unit, default = self._templates(invoice.realm)
        template = by_unit.get(invoice.rental_unit_id, default)
        return {
            "id": template.id,
            "name": template.name,
            "has_payment_details": template.has_payment_details,
        }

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


class InvoiceTemplateSerializer(RealmScopedSerializer):
    """Who a unit's invoices come from and where its tenant pays."""

    realm_unique = {("name",): "There's already an invoice template with this name."}
    has_payment_details = serializers.BooleanField(read_only=True)

    class Meta:
        model = InvoiceTemplate
        fields = [
            "id",
            "name",
            "is_default",
            "rental_units",
            "from_name",
            "from_address",
            "email",
            "phone",
            "bank_name",
            "account_holder",
            "account_number",
            "branch_code",
            "account_type",
            "footer",
            "has_payment_details",
        ]
        # save_template hands the default over, so a second one isn't a conflict.
        extra_kwargs = {"is_default": {"validators": []}}

    def validate_rental_units(self, units):
        taken = InvoiceTemplate.objects.filter(realm=self.realm, rental_units__in=units)
        if self.instance:
            taken = taken.exclude(pk=self.instance.pk)
        clash = taken.values_list("rental_units__name", "name").first()
        if clash:
            raise serializers.ValidationError(
                f"{clash[0]} already uses the {clash[1]} template. A unit has one template."
            )
        return units

    def validate_is_default(self, value):
        if self.instance and self.instance.is_default and not value:
            raise serializers.ValidationError(
                "Make another template the default instead; there's always one."
            )
        return value

    @transaction.atomic
    def save(self, **kwargs):
        # The old default steps down first: the database allows only one at a time.
        if self.validated_data.get("is_default"):
            others = InvoiceTemplate.objects.filter(realm=self.realm, is_default=True)
            if self.instance:
                others = others.exclude(pk=self.instance.pk)
            others.update(is_default=False)
        return super().save(**kwargs)
