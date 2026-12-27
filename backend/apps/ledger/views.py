from rest_framework.decorators import api_view
from rest_framework.response import Response

from apps.core.filters import RangeFilter, id_param
from apps.realms.access import RealmScopedViewSet

from .dashboard import dashboard_figures
from .models import Beneficiary, PaymentMethod, RentalUnit, Tag, Transaction
from .serializers import (
    BeneficiarySerializer,
    DashboardSerializer,
    PaymentMethodSerializer,
    RentalUnitSerializer,
    TagSerializer,
    TransactionSerializer,
)


class RentalUnitViewSet(RealmScopedViewSet):
    """Units with income/expense totals inside the active date range."""

    serializer_class = RentalUnitSerializer

    def get_queryset(self):
        f = RangeFilter.from_request(self.request)
        # The unit filter narrows the list itself rather than the totals.
        units = RentalUnit.objects.with_totals(RangeFilter(f.date_from, f.date_to))
        return units.filter(id=f.unit) if f.unit and self.action == "list" else units


class PaymentMethodViewSet(RealmScopedViewSet):
    """Cards/accounts. `balance` is all-time; the in/out and transfer totals respect the filters."""

    serializer_class = PaymentMethodSerializer

    def get_queryset(self):
        return PaymentMethod.objects.with_totals(RangeFilter.from_request(self.request))


class BeneficiaryViewSet(RealmScopedViewSet):
    serializer_class = BeneficiarySerializer

    def get_queryset(self):
        return Beneficiary.objects.with_totals(RangeFilter.from_request(self.request))


class TagViewSet(RealmScopedViewSet):
    serializer_class = TagSerializer

    def get_queryset(self):
        return Tag.objects.with_totals(RangeFilter.from_request(self.request))


class TransactionViewSet(RealmScopedViewSet):
    """All money movement. Filters: date range, unit, kind, payment_method, beneficiary, tag, q."""

    serializer_class = TransactionSerializer

    def get_queryset(self):
        qs = Transaction.objects.listed()
        if self.action != "list":
            return qs
        params = self.request.query_params
        qs = qs.filter(RangeFilter.from_request(self.request).q())
        if kind := params.get("kind"):
            qs = qs.filter(kind=kind)
        if method := id_param(self.request, "payment_method"):
            qs = qs.through(method)
        if beneficiary := id_param(self.request, "beneficiary"):
            qs = qs.filter(beneficiary_id=beneficiary)
        if tag := id_param(self.request, "tag"):
            qs = qs.filter(tags__id=tag)
        if text := params.get("q"):
            qs = qs.matching(text)
        return qs.distinct()


@api_view(["GET"])
def dashboard(request):
    figures = dashboard_figures(request.realm, RangeFilter.from_request(request))
    return Response(DashboardSerializer(figures, context={"realm": request.realm}).data)
