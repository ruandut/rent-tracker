from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from django.utils.http import content_disposition_header
from rest_framework import status
from rest_framework.decorators import action
from rest_framework.exceptions import NotFound, ValidationError
from rest_framework.parsers import MultiPartParser
from rest_framework.response import Response

from apps.core.filters import RangeFilter
from apps.realms.access import RealmScopedViewSet

from .models import Bill, BillAttachment, BillTemplate, Meter
from .serializers import (
    AttachmentUploadSerializer,
    BillPdfSerializer,
    BillSerializer,
    BillSummarySerializer,
    BillTemplateSerializer,
    LinkPaymentsSerializer,
    MeterSerializer,
    OfferedPaymentSerializer,
    SettleSerializer,
    attachment_type,
)
from .services import delete_bill, draft_from_pdf, link_payments


class BillTemplateViewSet(RealmScopedViewSet):
    """The bill layouts to choose from. Bills keep their own copy, so these stay safe to change."""

    serializer_class = BillTemplateSerializer
    queryset = BillTemplate.objects.listed()


class MeterViewSet(RealmScopedViewSet):
    """Municipal meters and the units they serve, so a bill PDF's lines find their unit."""

    serializer_class = MeterSerializer
    queryset = Meter.objects.select_related("rental_unit")


class BillViewSet(RealmScopedViewSet):
    """Logged bills. The list takes the shared date range and rental unit filters, `status`
    (settled or unsettled), or `transaction`: the bills one ledger payment went to."""

    def perform_destroy(self, instance):
        delete_bill(instance)

    def get_serializer_class(self):
        return BillSummarySerializer if self.action == "list" else BillSerializer

    def get_serializer_context(self):
        context = super().get_serializer_context()
        if self.action == "list":
            context["unit"] = RangeFilter.from_request(self.request).unit
        return context

    def get_queryset(self):
        if self.action != "list":
            return Bill.objects.detailed()
        qs = Bill.objects.listed()
        params = self.request.query_params
        if tx := params.get("transaction"):
            if not tx.isdigit():
                raise ValidationError({"transaction": "Must be an id."})
            # One payment's bills, whatever the date range.
            return qs.filter(payments__transaction_id=tx)
        if params.get("status") == "settled":
            qs = qs.settled()
        elif params.get("status") == "unsettled":
            qs = qs.unsettled()
        f = RangeFilter.from_request(self.request)
        # A month counts as "in range" if any part of it is: compare against the month start.
        date_from = f.date_from.replace(day=1) if f.date_from else None
        in_range = RangeFilter(date_from, f.date_to, f.unit)
        return qs.filter(
            in_range.q(date_field="period", unit_field="units__rental_unit")
        ).distinct()

    @action(detail=False, methods=["post"], url_path="read-pdf", parser_classes=[MultiPartParser])
    def read_pdf(self, request):
        """Reads a bill PDF into a draft for the editor. Nothing is saved."""
        upload = BillPdfSerializer(data=request.data, context={"realm": request.realm})
        upload.is_valid(raise_exception=True)
        data = upload.validated_data
        return Response(draft_from_pdf(data["template"], data["file"].read()))

    def _fresh(self) -> Response:
        """The bill read again, so what's paid and owed is current."""
        return Response(self.get_serializer(self.get_object()).data)

    @action(detail=True, methods=["get", "post"])
    def payments(self, request, pk=None):
        """POST links ledger payments; GET lists the ones that could be (`q` searches them)."""
        bill = self.get_object()
        if request.method == "GET":
            rows = bill.offered_payments(request.query_params.get("q", "").strip())
            return Response(OfferedPaymentSerializer(rows, many=True).data)
        link = LinkPaymentsSerializer(data=request.data, context=self.get_serializer_context())
        link.is_valid(raise_exception=True)
        link_payments(bill, link.validated_data["payments"])
        return self._fresh()

    @action(detail=True, methods=["delete"], url_path=r"payments/(?P<payment_id>\d+)")
    def unlink_payment(self, request, pk=None, payment_id=None):
        get_object_or_404(self.get_object().payments, pk=payment_id).delete()
        return self._fresh()

    @action(detail=True, methods=["post"])
    def settle(self, request, pk=None):
        settle = SettleSerializer(data=request.data)
        settle.is_valid(raise_exception=True)
        self.get_object().settle(settle.validated_data["settled_on"])
        return self._fresh()

    @action(detail=True, methods=["post"])
    def unsettle(self, request, pk=None):
        self.get_object().unsettle()
        return self._fresh()

    @action(detail=True, methods=["get", "post", "delete"], parser_classes=[MultiPartParser])
    def attachment(self, request, pk=None):
        """GET downloads the original file, POST replaces it, DELETE removes it."""
        bill = self.get_object()
        if request.method == "POST":
            upload = AttachmentUploadSerializer(data=request.data)
            upload.is_valid(raise_exception=True)
            file = upload.validated_data["file"]
            bill.attach(file.name, attachment_type(file.name), file.read())
            return Response(status=status.HTTP_204_NO_CONTENT)

        attachment = BillAttachment.objects.filter(bill=bill).first()
        if attachment is None:
            raise NotFound("This bill has no attachment.")
        if request.method == "DELETE":
            attachment.delete()
            return Response(status=status.HTTP_204_NO_CONTENT)
        return HttpResponse(
            bytes(attachment.data),
            content_type=attachment.content_type,
            headers={
                "Content-Disposition": content_disposition_header(True, attachment.filename),
            },
        )
