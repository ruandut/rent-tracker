from django.db import transaction
from django.db.models import Count, Prefetch
from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from django.utils.http import content_disposition_header
from rest_framework import status
from rest_framework.decorators import action
from rest_framework.exceptions import NotFound, ValidationError
from rest_framework.parsers import MultiPartParser
from rest_framework.response import Response

from apps.core.filters import RangeFilter
from apps.ledger.models import RentalUnit
from apps.realms.access import RealmScopedViewSet

from .models import Bill, BillAttachment, BillPayment, BillTemplate, Meter
from .payments import filter_status, link_payments, offered, refuse_delete
from .pdf_reader import ReadError, extract_text, read_bill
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


class BillTemplateViewSet(RealmScopedViewSet):
    """The bill layouts to choose from. Bills keep their own copy, so these stay safe to change."""

    serializer_class = BillTemplateSerializer
    # Annotating drops Meta.ordering, so it's spelled out again.
    queryset = BillTemplate.objects.annotate(bill_count=Count("bills")).order_by(
        "-is_default", "name"
    )

    def perform_destroy(self, instance):
        if instance.is_default:
            raise ValidationError(
                {"detail": "This is the default template. Make another one the default first."}
            )
        instance.delete()


class MeterViewSet(RealmScopedViewSet):
    """Municipal meters and the units they serve, so a bill PDF's lines find their unit."""

    serializer_class = MeterSerializer
    queryset = Meter.objects.select_related("rental_unit")


class BillViewSet(RealmScopedViewSet):
    """Logged bills. The list takes the shared date range and rental unit filters, `status`
    (settled or unsettled), or `transaction`: the bills one ledger payment went to."""

    def perform_destroy(self, instance):
        refuse_delete(instance)
        # Other apps can refuse a bill's deletion (invoices does, over a paid invoice). A
        # savepoint lets that refusal roll back cleanly instead of breaking the transaction.
        with transaction.atomic():
            instance.delete()

    def get_serializer_class(self):
        return BillSummarySerializer if self.action == "list" else BillSerializer

    def get_serializer_context(self):
        context = super().get_serializer_context()
        if self.action == "list":
            context["unit"] = RangeFilter.from_request(self.request).unit
        return context

    def get_queryset(self):
        qs = Bill.objects.prefetch_related(
            "units__rental_unit",
            "units__lines",
            Prefetch("payments", BillPayment.objects.select_related("transaction__payment_method")),
        )
        if self.action != "list":
            return qs.prefetch_related(Prefetch("attachment", BillAttachment.objects.defer("data")))
        params = self.request.query_params
        if tx := params.get("transaction"):
            if not tx.isdigit():
                raise ValidationError({"transaction": "Must be an id."})
            # One payment's bills, whatever the date range.
            return qs.filter(payments__transaction_id=tx)
        if params.get("status") in ("settled", "unsettled"):
            qs = filter_status(qs, settled=params["status"] == "settled")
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
        template = upload.validated_data["template"]
        owners = dict(
            Meter.objects.filter(realm=request.realm).values_list("number", "rental_unit_id")
        )
        try:
            text = extract_text(upload.validated_data["file"].read())
            units = set(RentalUnit.objects.filter(realm=request.realm).values_list("id", flat=True))
            draft = read_bill(text, template.definition, owners, units)
        except ReadError as exc:
            raise ValidationError({"file": [exc.message]}) from exc
        existing = Bill.objects.filter(
            realm=request.realm,
            account_number=draft["values"]["account_number"],
            period=draft["period"],
        ).first()
        return Response({**draft, "existing_bill": existing.id if existing else None})

    def _fresh(self) -> Response:
        """The bill read again, so what's paid and owed is current."""
        return Response(self.get_serializer(self.get_object()).data)

    @action(detail=True, methods=["get", "post"])
    def payments(self, request, pk=None):
        """POST links ledger payments; GET lists the ones that could be (`q` searches them)."""
        bill = self.get_object()
        if request.method == "GET":
            rows = offered(bill, request.query_params.get("q", "").strip())
            return Response(OfferedPaymentSerializer(rows, many=True).data)
        link = LinkPaymentsSerializer(data=request.data, context=self.get_serializer_context())
        link.is_valid(raise_exception=True)
        link_payments(bill, link.validated_data["payments"])
        return self._fresh()

    @action(detail=True, methods=["delete"], url_path=r"payments/(?P<payment_id>\d+)")
    def unlink_payment(self, request, pk=None, payment_id=None):
        get_object_or_404(self.get_object().payments, pk=payment_id).delete()
        return self._fresh()

    def _set_settled(self, settled_on) -> Response:
        bill = self.get_object()
        bill.settled_on = settled_on
        bill.save(update_fields=["settled_on", "updated_at"])
        return self._fresh()

    @action(detail=True, methods=["post"])
    def settle(self, request, pk=None):
        """Marks it settled by hand: paid outside the ledger, or carried onto the next bill."""
        settle = SettleSerializer(data=request.data)
        settle.is_valid(raise_exception=True)
        return self._set_settled(settle.validated_data["settled_on"])

    @action(detail=True, methods=["post"])
    def unsettle(self, request, pk=None):
        return self._set_settled(None)

    @action(detail=True, methods=["get", "post", "delete"], parser_classes=[MultiPartParser])
    def attachment(self, request, pk=None):
        """GET downloads the original file, POST replaces it, DELETE removes it."""
        bill = self.get_object()
        if request.method == "POST":
            upload = AttachmentUploadSerializer(data=request.data)
            upload.is_valid(raise_exception=True)
            file = upload.validated_data["file"]
            BillAttachment.objects.update_or_create(
                bill=bill,
                defaults={
                    "filename": file.name,
                    "content_type": attachment_type(file.name),
                    "size": file.size,
                    "data": file.read(),
                },
            )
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
