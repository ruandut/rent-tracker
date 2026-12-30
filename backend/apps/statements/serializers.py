from datetime import date

from django.core.exceptions import ObjectDoesNotExist
from django.core.validators import FileExtensionValidator
from rest_framework import serializers

from apps.ledger.models import Beneficiary, PaymentMethod, RentalUnit, Tag, Transaction
from apps.ledger.serializers import TransactionSerializer
from apps.realms.access import RealmScopedSerializer

from .models import StatementTemplate
from .reader import DATE_FORMATS, spoken_date
from .services import MOST_LINES

MAX_BYTES = 10 * 1024 * 1024
# date|signed amount|balance|n
KEY = r"^\d{4}-\d{2}-\d{2}\|-?\d{1,12}\.\d{2}\|-?\d{1,12}\.\d{2}\|\d{1,4}$"


def _label(required: bool = True):
    if required:
        return serializers.CharField(max_length=100)
    return serializers.CharField(max_length=100, allow_blank=True, default="")


class StatementDefinitionSerializer(serializers.Serializer):
    recognise = serializers.ListField(
        child=serializers.CharField(max_length=200), allow_empty=False, max_length=10
    )
    date_format = serializers.ChoiceField(choices=list(DATE_FORMATS))
    opening_label = _label()
    account_label = _label()
    from_label = _label(required=False)
    to_label = _label(required=False)
    payments_label = _label(required=False)
    deposits_label = _label(required=False)
    transfer_words = serializers.ListField(
        child=serializers.CharField(max_length=100), max_length=20, default=list
    )


class StatementTemplateSerializer(RealmScopedSerializer):
    realm_unique = {("name",): "There's already a template with this name."}
    definition = serializers.JSONField()

    class Meta:
        model = StatementTemplate
        fields = ["id", "name", "is_default", "definition"]
        # Saving hands the default over, so a second one isn't a conflict.
        extra_kwargs = {"is_default": {"validators": []}}

    def validate_definition(self, value):
        # Checked on its own: a partial update must still get a complete definition.
        definition = StatementDefinitionSerializer(data=value)
        definition.is_valid(raise_exception=True)
        return definition.validated_data


class _RealmInput(serializers.Serializer):
    """Its related fields only take rows of the request's realm."""

    def narrow(self, name: str, model):
        self.fields[name].queryset = model.objects.in_realm(self.context["realm"])


class StatementUploadSerializer(_RealmInput):
    file = serializers.FileField(validators=[FileExtensionValidator(allowed_extensions=["pdf"])])
    payment_method = serializers.PrimaryKeyRelatedField(
        queryset=PaymentMethod.objects.none(), required=False
    )
    template = serializers.PrimaryKeyRelatedField(
        queryset=StatementTemplate.objects.none(), required=False
    )

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.narrow("payment_method", PaymentMethod)
        self.narrow("template", StatementTemplate)

    def validate_file(self, value):
        if value.size > MAX_BYTES:
            raise serializers.ValidationError("The file is larger than 10 MB.")
        return value


class _BankLineSerializer(serializers.Serializer):
    key = serializers.RegexField(KEY, max_length=100)
    bank_text = serializers.CharField(max_length=2000, allow_blank=True, trim_whitespace=False)

    def validate_key(self, value):
        try:
            date.fromisoformat(value.split("|")[0])
        except ValueError as exc:
            raise serializers.ValidationError("This isn't a line of a statement.") from exc
        return value


class _Loaded:
    """Rows already loaded, for a related field to pick from without a query for each line."""

    def __init__(self, rows):
        self.rows = {row.pk: row for row in rows}

    def get(self, pk):
        if (row := self.rows.get(int(pk))) is None:
            raise ObjectDoesNotExist
        return row


class _EntrySerializer(TransactionSerializer):
    """A transaction whose links come from `context["loaded"]`."""

    def get_fields(self):
        fields = super().get_fields()
        loaded = self.context["loaded"]
        fields["payment_method"].queryset = loaded["accounts"]
        fields["transfer_to"].queryset = loaded["accounts"]
        fields["rental_unit"].queryset = loaded["units"]
        fields["beneficiary"].queryset = loaded["beneficiaries"]
        fields["tags"].child_relation.queryset = loaded["tags"]
        return fields


class RemovedLineSerializer(_BankLineSerializer):
    match = serializers.PrimaryKeyRelatedField(
        queryset=Transaction.objects.none(), required=False, allow_null=True
    )

    def get_fields(self):
        fields = super().get_fields()
        fields["match"].queryset = self.context["loaded"]["matches"]
        return fields


def _first_error(errors) -> str:
    name, messages = next(iter(errors.items()))
    message = messages[0] if isinstance(messages, list) else messages
    return str(message) if name == "non_field_errors" else f"{name.replace('_', ' ')}: {message}"


class StatementImportSerializer(_RealmInput):
    payment_method = serializers.PrimaryKeyRelatedField(queryset=PaymentMethod.objects.none())
    # Each is a bank line's key and text with a transaction's fields, checked below.
    lines = serializers.ListField(child=serializers.DictField(), default=list)
    removed = serializers.ListField(child=serializers.DictField(), default=list)

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.narrow("payment_method", PaymentMethod)

    def _load(self, removed) -> dict:
        """The realm's rows that lines can link to."""
        realm = self.context["realm"]
        ids = [row.get("match") for row in removed]
        matches = Transaction.objects.in_realm(realm).filter(
            pk__in=[pk for pk in ids if isinstance(pk, int)]
        )
        return {
            "accounts": _Loaded(PaymentMethod.objects.in_realm(realm)),
            "units": _Loaded(RentalUnit.objects.in_realm(realm)),
            "beneficiaries": _Loaded(Beneficiary.objects.in_realm(realm)),
            "tags": _Loaded(Tag.objects.in_realm(realm)),
            "matches": _Loaded(matches),
        }

    def _checked(self, raw: dict, serializer_class) -> dict:
        serializer = serializer_class(data=raw, context={**self.context, "loaded": self.loaded})
        if serializer.is_valid():
            return serializer.validated_data
        day = str(raw.get("key", "")).split("|")[0]
        try:
            where = f"The line on {spoken_date(date.fromisoformat(day))}"
        except ValueError:
            where = "A line"
        raise serializers.ValidationError(f"{where}: {_first_error(serializer.errors)}")

    def validate(self, attrs):
        if len(attrs["lines"]) + len(attrs["removed"]) > MOST_LINES:
            raise serializers.ValidationError(
                f"An import takes at most {MOST_LINES:,} lines. Upload a shorter statement."
            )
        self.loaded = self._load(attrs["removed"])
        lines = [
            {
                **self._checked(raw, _BankLineSerializer),
                "entry": self._checked(raw, _EntrySerializer),
            }
            for raw in attrs["lines"]
        ]
        removed = [self._checked(raw, RemovedLineSerializer) for raw in attrs["removed"]]
        keys = [row["key"] for row in [*lines, *removed]]
        if len(set(keys)) != len(keys):
            raise serializers.ValidationError("A line was sent twice. Read the statement again.")
        return {**attrs, "lines": lines, "removed": removed}


# --- the review ----------------------------------------------------------------------------


class _DraftSerializer(serializers.Serializer):
    kind = serializers.CharField()
    amount = serializers.DecimalField(max_digits=14, decimal_places=2)
    date = serializers.DateField()
    description = serializers.CharField()
    payment_method = serializers.IntegerField()
    transfer_to = serializers.IntegerField(allow_null=True)
    rental_unit = serializers.IntegerField(allow_null=True)
    beneficiary = serializers.IntegerField(allow_null=True)
    tags = serializers.ListField(child=serializers.IntegerField())
    reference = serializers.CharField()
    notes = serializers.CharField()


class _LineSerializer(serializers.Serializer):
    key = serializers.CharField()
    bank_text = serializers.CharField()
    date = serializers.DateField()
    amount = serializers.DecimalField(max_digits=14, decimal_places=2)
    flag = serializers.CharField(allow_null=True)
    match = TransactionSerializer(allow_null=True)
    draft = _DraftSerializer()


class _TemplateNameSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    name = serializers.CharField()


class _CheckSerializer(serializers.Serializer):
    label = serializers.CharField()
    ok = serializers.BooleanField()


def _amount():
    return serializers.DecimalField(max_digits=14, decimal_places=2, allow_null=True)


class StatementReviewSerializer(serializers.Serializer):
    """services.review_statement, as the app reads it."""

    template = _TemplateNameSerializer()
    account_ending = serializers.CharField()
    payment_method = serializers.IntegerField(source="payment_method.id", default=None)
    warning = serializers.CharField()
    date_from = serializers.DateField()
    date_to = serializers.DateField()
    opening_balance = _amount()
    closing_balance = _amount()
    ledger_opening = _amount()
    ledger_closing = _amount()
    checks = _CheckSerializer(many=True)
    entries = TransactionSerializer(many=True)
    lines = _LineSerializer(many=True)
