from datetime import date
from decimal import Decimal

from django.utils import timezone
from rest_framework import serializers

from apps.core.dates import month_start
from apps.core.money import rand
from apps.ledger.models import Transaction
from apps.realms.access import RealmScopedSerializer

from .lines import totals
from .models import CombinedShare, Invoice, InvoiceTemplate, RentSchedule


class InvoiceSerializer(RealmScopedSerializer):
    """An invoice as issued. A bill's changes through its bill, apart from being paid; an
    unpaid rent invoice's rent line can be edited (RentInvoiceSerializer)."""

    owner = serializers.SerializerMethodField()
    bills = serializers.SerializerMethodField()
    bill_share_total = serializers.SerializerMethodField()
    tenant_email = serializers.SerializerMethodField()
    rental_unit_name = serializers.SerializerMethodField()
    bill_period = serializers.DateField(source="bill.period", read_only=True)
    transaction_description = serializers.SerializerMethodField()
    template = serializers.SerializerMethodField()

    class Meta:
        model = Invoice
        fields = [
            "id",
            "kind",
            "number",
            "bill",
            "bill_period",
            "bills",
            "bill_share_total",
            "rent_schedule",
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
            "party_name",
            "party_email",
            "party_address",
            "notes",
            "tenant_email",
            "emailed_at",
            "emailed_to",
            "email_error",
        ]
        read_only_fields = fields

    def get_bills(self, invoice) -> list[dict]:
        """The bills whose charges are on it: its own, or those a rent invoice carries."""
        if invoice.bill_id:
            return [{"id": invoice.bill_id, "period": invoice.bill.period}]
        seen = {}
        for line in invoice.lines:
            if line.get("bill"):
                seen.setdefault(line["bill"], line.get("bill_period"))
        return [{"id": bill, "period": period} for bill, period in seen.items()]

    def get_bill_share_total(self, invoice) -> float | None:
        """When listing one bill's invoices: the part of this invoice that bill makes up."""
        bill = self.context.get("bill_id")
        if bill is None:
            return None
        if invoice.bill_id == bill:
            return float(invoice.total)
        return float(totals([line for line in invoice.lines if line.get("bill") == bill])["total"])

    def get_tenant_email(self, invoice) -> str:
        """Where Email sends it unless told otherwise."""
        return invoice.recipient_email

    def get_owner(self, invoice) -> bool:
        return invoice.is_owners

    def get_rental_unit_name(self, invoice) -> str:
        return invoice.party

    def get_template(self, invoice) -> dict:
        """The invoice template its PDF uses, and whether that says where to pay."""
        by_unit = self.context.get("invoice_templates")
        if by_unit is None:  # looked up once per response
            by_unit = InvoiceTemplate.objects.by_unit(invoice.realm_id)
            self.context["invoice_templates"] = by_unit
        template = InvoiceTemplate.objects.for_invoice(invoice, by_unit)
        return {
            "id": template.id,
            "name": template.name,
            "has_payment_details": template.has_payment_details,
        }

    def get_transaction_description(self, invoice) -> str | None:
        tx = invoice.transaction
        if tx is None:
            return None
        return f"{tx.date:%d %b %Y} · {rand(tx.amount)} · {tx.description}".rstrip(" ·")


class PaySerializer(RealmScopedSerializer):
    """Marks an invoice paid: when, and optionally the ledger transaction that paid it."""

    paid_on = serializers.DateField(default=lambda: timezone.localdate())
    transaction = serializers.PrimaryKeyRelatedField(
        queryset=Transaction.objects.all(), required=False, allow_null=True
    )
    notes = serializers.CharField(required=False, allow_blank=True)

    class Meta:
        model = Invoice
        fields = ["paid_on", "transaction", "notes"]


class EmailSerializer(serializers.Serializer):
    """Who to email an invoice to, when it isn't the unit's tenant."""

    to = serializers.EmailField(
        default="", allow_blank=True, error_messages={"invalid": "Enter an email address."}
    )


VAT_RATES = [0, 15]


class CustomLineSerializer(serializers.Serializer):
    description = serializers.CharField(max_length=200)
    quantity = serializers.DecimalField(
        max_digits=10, decimal_places=3, min_value=Decimal("0.001"), default=Decimal("1")
    )
    unit_price = serializers.DecimalField(max_digits=12, decimal_places=2)
    vat_rate = serializers.ChoiceField(choices=VAT_RATES, default=0)


class CustomInvoiceSerializer(RealmScopedSerializer):
    """What's entered for a hand-made invoice: who it's for, its template, dates and lines. Any
    amounts sent are ignored: they're worked out from the lines (lines.custom_line)."""

    lines = CustomLineSerializer(many=True, allow_empty=False)

    class Meta:
        model = Invoice
        fields = [
            "rental_unit",
            "template",
            "party_name",
            "party_email",
            "party_address",
            "period",
            "issued_on",
            "due_on",
            "notes",
            "lines",
        ]
        extra_kwargs = {"issued_on": {"required": False}}

    def validate(self, attrs):
        unit = attrs.get("rental_unit", getattr(self.instance, "rental_unit", None))
        name = attrs.get("party_name", getattr(self.instance, "party_name", ""))
        if unit and name:
            raise serializers.ValidationError(
                {"party_name": "Choose a unit or enter a name, not both."}
            )
        if not unit and not name.strip():
            raise serializers.ValidationError({"party_name": "Choose a unit or enter a name."})
        if "period" in attrs:
            attrs["period"] = month_start(attrs["period"])
        issued = attrs.get("issued_on", getattr(self.instance, "issued_on", None))
        due = attrs.get("due_on", getattr(self.instance, "due_on", None))
        if issued and due and due < issued:
            raise serializers.ValidationError({"due_on": "Must be on or after the invoice date."})
        return attrs


class RentInvoiceSerializer(serializers.Serializer):
    """What can be changed on a rent invoice; its municipal lines change through their bill."""

    amount = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=Decimal("0"))
    description = serializers.CharField(max_length=100)
    due_on = serializers.DateField(allow_null=True)
    notes = serializers.CharField(allow_blank=True)


class RentScheduleSerializer(RealmScopedSerializer):
    """A unit's monthly rent and when its invoice is made."""

    realm_unique = {("rental_unit",): "This unit already has a rent schedule."}
    rental_unit_name = serializers.CharField(source="rental_unit.name", read_only=True)
    next_issue_on = serializers.SerializerMethodField()
    # Earlier months with no rent invoice yet, which can be invoiced by hand.
    past_months = serializers.ListField(child=serializers.DateField(), read_only=True)

    class Meta:
        model = RentSchedule
        fields = [
            "id",
            "rental_unit",
            "rental_unit_name",
            "amount",
            "description",
            "issue_day",
            "due_days",
            "starts_on",
            "ends_on",
            "combine_municipal",
            "email_automatically",
            "is_enabled",
            "last_period",
            "next_issue_on",
            "past_months",
        ]
        read_only_fields = ["last_period"]
        # realm_unique replaces the one-to-one's own check, which looks across realms.
        extra_kwargs = {"rental_unit": {"validators": []}, "amount": {"min_value": 0}}

    def get_next_issue_on(self, schedule) -> date | None:
        return schedule.next_issue_date(timezone.localdate())

    def validate(self, attrs):
        starts = attrs.get("starts_on", getattr(self.instance, "starts_on", None))
        ends = attrs.get("ends_on", getattr(self.instance, "ends_on", None))
        if starts and ends and ends < starts:
            raise serializers.ValidationError({"ends_on": "Must be on or after the start."})
        return attrs


class PastMonthSerializer(serializers.Serializer):
    period = serializers.DateField()


class WaitingShareSerializer(serializers.ModelSerializer):
    """A unit's share of a bill that waits for its next rent invoice, and when that's made."""

    rental_unit_name = serializers.CharField(source="rental_unit.name")
    total = serializers.SerializerMethodField()
    goes_on = serializers.SerializerMethodField()

    class Meta:
        model = CombinedShare
        fields = ["rental_unit", "rental_unit_name", "total", "goes_on"]

    def get_total(self, share) -> float:
        return float(totals(share.lines())["total"])

    def get_goes_on(self, share) -> date | None:
        schedule = getattr(share.rental_unit, "rent_schedule", None)
        return schedule.next_issue_date(timezone.localdate()) if schedule else None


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
        # InvoiceTemplate.save hands the default over, so a second one isn't a conflict.
        extra_kwargs = {"is_default": {"validators": []}}

    def validate_rental_units(self, units):
        taken = InvoiceTemplate.objects.in_realm(self.realm).filter(rental_units__in=units)
        if self.instance:
            taken = taken.exclude(pk=self.instance.pk)
        clash = taken.values_list("rental_units__name", "name").first()
        if clash:
            raise serializers.ValidationError(
                f"{clash[0]} already uses the {clash[1]} template. A unit has one template."
            )
        return units
