from datetime import date, timedelta
from decimal import ROUND_HALF_UP, Decimal

from django.db import transaction
from django.utils import timezone
from rest_framework import serializers

from apps.ledger.models import Transaction
from apps.realms.access import RealmScopedSerializer

from .models import ZERO, Invoice, InvoiceTemplate, RentSchedule
from .rent import past_months, rent_line
from .services import next_number, update_rent_invoice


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
        lines = (Decimal(line["total"]) for line in invoice.lines if line.get("bill") == bill)
        return float(sum(lines, Decimal("0.00")))

    def get_tenant_email(self, invoice) -> str:
        """Where Email sends it unless told otherwise."""
        return invoice.recipient_email

    def get_owner(self, invoice) -> bool:
        return invoice.is_owners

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
        template = invoice.template or by_unit.get(invoice.rental_unit_id, default)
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

    paid_on = serializers.DateField(default=lambda: timezone.localdate())
    transaction = serializers.PrimaryKeyRelatedField(
        queryset=Transaction.objects.all(), required=False, allow_null=True
    )
    notes = serializers.CharField(required=False, allow_blank=True)

    class Meta:
        model = Invoice
        fields = ["paid_on", "transaction", "notes"]


CENTS = Decimal("0.01")
VAT_RATES = [0, 15]


class CustomLineSerializer(serializers.Serializer):
    description = serializers.CharField(max_length=200)
    quantity = serializers.DecimalField(
        max_digits=10, decimal_places=3, min_value=Decimal("0.001"), default=Decimal("1")
    )
    unit_price = serializers.DecimalField(max_digits=12, decimal_places=2)
    vat_rate = serializers.ChoiceField(choices=VAT_RATES, default=0)


def custom_line(description: str, quantity: Decimal, unit_price: Decimal, vat_rate: int) -> dict:
    """A hand-made line, in the shape bill and rent lines use; amounts worked out here."""
    excl = (quantity * unit_price).quantize(CENTS, ROUND_HALF_UP)
    vat = (excl * vat_rate / 100).quantize(CENTS, ROUND_HALF_UP)
    return {
        "section": "",
        "charge_type": "custom",
        "description": description,
        "quantity": f"{quantity.normalize():f}",
        "unit_price": f"{unit_price:.2f}",
        "vat_rate": vat_rate,
        "charged_on": None,
        "meter_number": "",
        "usage": None,
        "usage_unit": "",
        "amount_excl": f"{excl:.2f}",
        "vat": f"{vat:.2f}",
        "total": f"{excl + vat:.2f}",
    }


class CustomInvoiceSerializer(RealmScopedSerializer):
    """Making or editing a hand-made invoice: who it's for, its template, dates and lines. The
    totals are always summed here from the lines."""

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
            attrs["period"] = attrs["period"].replace(day=1)
        issued = attrs.get("issued_on", getattr(self.instance, "issued_on", None))
        due = attrs.get("due_on", getattr(self.instance, "due_on", None))
        if issued and due and due < issued:
            raise serializers.ValidationError({"due_on": "Must be on or after the invoice date."})
        return attrs

    def _apply_lines(self, invoice, lines):
        invoice.lines = [
            custom_line(line["description"], line["quantity"], line["unit_price"], line["vat_rate"])
            for line in lines
        ]
        invoice.amount_excl = sum((Decimal(line["amount_excl"]) for line in invoice.lines), ZERO)
        invoice.vat = sum((Decimal(line["vat"]) for line in invoice.lines), ZERO)
        invoice.total = invoice.amount_excl + invoice.vat

    @transaction.atomic
    def create(self, validated_data):
        lines = validated_data.pop("lines")
        realm = validated_data.pop("realm")  # RealmScopedSerializer.save passes it
        issued = validated_data.setdefault("issued_on", timezone.localdate())
        validated_data.setdefault("due_on", issued + timedelta(days=7))
        invoice = Invoice(
            realm=realm,
            kind=Invoice.Kind.CUSTOM,
            number=next_number(realm, validated_data["period"]),
            **validated_data,
        )
        self._apply_lines(invoice, lines)
        invoice.save()
        return invoice

    @transaction.atomic
    def update(self, invoice, validated_data):
        lines = validated_data.pop("lines", None)
        old_month = invoice.period
        for field, value in validated_data.items():
            setattr(invoice, field, value)
        if invoice.rental_unit_id:
            invoice.party_name = invoice.party_email = invoice.party_address = ""
        if invoice.period != old_month:
            invoice.number = next_number(invoice.realm, invoice.period)
        if lines is not None:
            self._apply_lines(invoice, lines)
        invoice.save()
        return invoice


class RentInvoiceSerializer(serializers.Serializer):
    """Editing an unpaid rent invoice: its rent line, due date and notes. Municipal lines on it
    change only through their bill."""

    amount = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=Decimal("0"))
    description = serializers.CharField(max_length=100)
    due_on = serializers.DateField(allow_null=True, required=False)
    notes = serializers.CharField(allow_blank=True, required=False)

    @staticmethod
    def initial_for(invoice: Invoice) -> dict:
        rent = next((line for line in invoice.lines if line.get("charge_type") == "rent"), None)
        description = rent["description"] if rent else "Rent"
        suffix = f", {invoice.period:%B %Y}"
        return {
            "amount": rent["total"] if rent else "0.00",
            "description": description.removesuffix(suffix),
            "due_on": invoice.due_on,
            "notes": invoice.notes,
        }

    @transaction.atomic
    def update(self, invoice, validated_data):
        data = {**self.initial_for(invoice), **validated_data}
        others = [line for line in invoice.lines if line.get("charge_type") != "rent"]
        invoice.lines = [
            rent_line(data["description"], invoice.period, Decimal(data["amount"])),
            *others,
        ]
        invoice.due_on = data["due_on"]
        invoice.notes = data["notes"]
        invoice.save()
        update_rent_invoice(invoice)
        return invoice


class RentScheduleSerializer(RealmScopedSerializer):
    """A unit's monthly rent and when its invoice is made."""

    realm_unique = {("rental_unit",): "This unit already has a rent schedule."}
    rental_unit_name = serializers.CharField(source="rental_unit.name", read_only=True)
    next_issue_on = serializers.SerializerMethodField()
    past_months = serializers.SerializerMethodField()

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

    def get_next_issue_on(self, schedule):
        return schedule.next_issue_date(timezone.localdate())

    def get_past_months(self, schedule) -> list[date]:
        """Earlier months with no rent invoice yet, which can be invoiced by hand."""
        return past_months(schedule)

    def validate(self, attrs):
        starts = attrs.get("starts_on", getattr(self.instance, "starts_on", None))
        ends = attrs.get("ends_on", getattr(self.instance, "ends_on", None))
        if starts and ends and ends < starts:
            raise serializers.ValidationError({"ends_on": "Must be on or after the start."})
        return attrs


class PastMonthSerializer(serializers.Serializer):
    period = serializers.DateField()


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
