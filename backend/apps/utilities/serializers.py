from rest_framework import serializers

from apps.core.dates import month_start
from apps.realms.access import RealmScopedSerializer

from .models import MunicipalCharge, UtilityReading


class BilledRowSerializer(RealmScopedSerializer):
    def to_internal_value(self, data):
        # Normalise before the uniqueness check runs, so any day in a month collides correctly.
        value = super().to_internal_value(data)
        if "period" in value:
            value["period"] = month_start(value["period"])
        return value

    def update(self, instance, validated_data):
        instance.edit(**validated_data)
        return instance


class UtilityReadingSerializer(BilledRowSerializer):
    realm_unique = {
        ("rental_unit", "kind", "period"): (
            "There is already a reading for this unit, type and month."
        )
    }
    rental_unit_name = serializers.CharField(source="rental_unit.name", read_only=True)

    class Meta:
        model = UtilityReading
        fields = [
            "id",
            "rental_unit",
            "rental_unit_name",
            "kind",
            "period",
            "meter_reading",
            "usage",
            "cost",
            "notes",
            "bill",
        ]
        read_only_fields = ["bill"]
        validators = []  # realm_unique replaces the model constraint's own


class MunicipalChargeSerializer(BilledRowSerializer):
    """A charge with no rental unit is the owner's."""

    rental_unit_name = serializers.SerializerMethodField()

    class Meta:
        model = MunicipalCharge
        fields = [
            "id",
            "rental_unit",
            "rental_unit_name",
            "category",
            "period",
            "amount",
            "description",
            "transaction",
            "notes",
            "bill",
        ]
        read_only_fields = ["bill"]

    def get_rental_unit_name(self, charge) -> str:
        return charge.rental_unit.name if charge.rental_unit else "Owner"
