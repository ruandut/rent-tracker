from apps.core.filters import RangeFilter
from apps.realms.access import RealmScopedViewSet

from .models import MunicipalCharge, UtilityReading
from .serializers import MunicipalChargeSerializer, UtilityReadingSerializer


class RangeFilteredViewSet(RealmScopedViewSet):
    """Applies the shared date range (on `period`) + unit filter to list requests."""

    def get_queryset(self):
        qs = super().get_queryset().select_related("rental_unit")
        if self.action != "list":
            return qs
        months = RangeFilter.from_request(self.request).months()
        return qs.filter(months.q(date_field="period"))


class UtilityReadingViewSet(RangeFilteredViewSet):
    queryset = UtilityReading.objects.all()
    serializer_class = UtilityReadingSerializer

    def get_queryset(self):
        qs = super().get_queryset()
        if self.action == "list" and (kind := self.request.query_params.get("kind")):
            qs = qs.filter(kind=kind)
        return qs


class MunicipalChargeViewSet(RangeFilteredViewSet):
    queryset = MunicipalCharge.objects.all()
    serializer_class = MunicipalChargeSerializer

    def get_queryset(self):
        qs = super().get_queryset()
        if self.action == "list" and (category := self.request.query_params.get("category")):
            qs = qs.filter(category=category)
        return qs
