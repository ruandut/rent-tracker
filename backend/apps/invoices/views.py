from django.db import transaction
from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from django.utils.http import content_disposition_header
from rest_framework import status
from rest_framework.decorators import action, api_view
from rest_framework.exceptions import MethodNotAllowed, ValidationError
from rest_framework.response import Response

from apps.bills.models import Bill
from apps.core.filters import RangeFilter
from apps.realms.access import RealmScopedViewSet

from .models import Invoice, InvoiceTemplate
from .pdf import render_invoice
from .serializers import InvoiceSerializer, InvoiceTemplateSerializer, PaySerializer
from .services import sync_invoices


class InvoiceViewSet(RealmScopedViewSet):
    """Invoices made from bills. Filters: date range (on the bill's month), unit, `bill`,
    `status` (paid or unpaid) and `owner=true`. They change through their bill, apart from
    pay/unpay."""

    serializer_class = InvoiceSerializer
    queryset = Invoice.objects.select_related("rental_unit", "transaction", "bill")
    http_method_names = ["get", "post", "head", "options"]

    def get_queryset(self):
        qs = super().get_queryset()
        if self.action != "list":
            return qs
        params = self.request.query_params
        if bill := params.get("bill"):
            if not bill.isdigit():
                raise ValidationError({"bill": "Must be an id."})
            # One bill's invoices, whatever the date range.
            return qs.filter(bill_id=bill).order_by("number")
        f = RangeFilter.from_request(self.request)
        if f.date_from:
            # A month counts as "in range" if any part of it is: compare against the month start.
            f = RangeFilter(f.date_from.replace(day=1), f.date_to, f.unit)
        qs = qs.filter(f.q(date_field="period"))
        if params.get("status") == "paid":
            qs = qs.filter(paid_on__isnull=False)
        elif params.get("status") == "unpaid":
            qs = qs.filter(paid_on__isnull=True)
        if params.get("owner") == "true":
            qs = qs.filter(rental_unit__isnull=True)
        return qs

    def create(self, request, *args, **kwargs):
        raise MethodNotAllowed("POST", detail="Invoices are made by saving a bill.")

    @action(detail=True, methods=["post"])
    def pay(self, request, pk=None):
        invoice = self.get_object()
        payment = PaySerializer(invoice, data=request.data, context=self.get_serializer_context())
        payment.is_valid(raise_exception=True)
        payment.save()
        return Response(InvoiceSerializer(invoice, context={}).data)

    @action(detail=True, methods=["get"])
    def pdf(self, request, pk=None):
        """The invoice as a PDF to send: its lines, totals and where to pay."""
        invoice = self.get_object()
        template = InvoiceTemplate.for_invoice(invoice)
        filename = f"Invoice {invoice.number} {invoice.party}.pdf"
        return HttpResponse(
            render_invoice(invoice, template),
            content_type="application/pdf",
            headers={"Content-Disposition": content_disposition_header(True, filename)},
        )

    @action(detail=True, methods=["post"])
    def unpay(self, request, pk=None):
        invoice = self.get_object()
        invoice.paid_on = None
        invoice.transaction = None
        invoice.save(update_fields=["paid_on", "transaction", "updated_at"])
        return Response(InvoiceSerializer(invoice).data, status=status.HTTP_200_OK)


@api_view(["POST"])
def create_for_bill(request, pk):
    """Makes the invoices of a bill logged before invoices existed (saving a bill does it too)."""
    bill = get_object_or_404(Bill, pk=pk, realm=request.realm)
    with transaction.atomic():
        invoices = sync_invoices(bill)
    return Response(InvoiceSerializer(invoices, many=True).data, status=status.HTTP_201_CREATED)


class InvoiceTemplateViewSet(RealmScopedViewSet):
    """What each unit's invoices say about who they're from and where to pay."""

    serializer_class = InvoiceTemplateSerializer
    queryset = InvoiceTemplate.objects.prefetch_related("rental_units")

    def list(self, request, *args, **kwargs):
        # Every realm has a default, made on first look for realms that predate templates.
        InvoiceTemplate.default_for(request.realm)
        return super().list(request, *args, **kwargs)

    def perform_destroy(self, instance):
        if instance.is_default:
            raise ValidationError(
                {"detail": "This is the default template. Make another one the default first."}
            )
        instance.delete()
