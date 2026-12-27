from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from django.utils.http import content_disposition_header
from rest_framework import status
from rest_framework.decorators import action, api_view
from rest_framework.exceptions import MethodNotAllowed, NotFound, ValidationError
from rest_framework.response import Response

from apps.bills.models import Bill
from apps.core.filters import RangeFilter
from apps.realms.access import RealmScopedViewSet

from .emailing import email_invoice
from .models import Invoice, InvoiceTemplate, RentSchedule
from .pdf import render_invoice
from .serializers import (
    CustomInvoiceSerializer,
    EmailSerializer,
    InvoiceSerializer,
    InvoiceTemplateSerializer,
    PastMonthSerializer,
    PaySerializer,
    RentInvoiceSerializer,
    RentScheduleSerializer,
    WaitingShareSerializer,
)
from .services import invoice_past_month, invoice_separately, save_rent_schedule, sync_invoices


class InvoiceViewSet(RealmScopedViewSet):
    """Invoices from bills, from rent schedules, and made by hand. Filters: date range (on the
    invoice's month), unit, `bill`, `kind` (bill, rent or custom), `status` (paid or unpaid) and
    `owner=true`. A bill's invoices change through their bill, apart from pay/unpay; an unpaid
    rent or hand-made invoice can be edited or deleted."""

    serializer_class = InvoiceSerializer
    queryset = Invoice.objects.listed()
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]

    def get_serializer_context(self):
        context = super().get_serializer_context()
        bill = self.request.query_params.get("bill", "")
        if self.action == "list" and bill.isdigit():
            context["bill_id"] = int(bill)
        return context

    def get_queryset(self):
        qs = super().get_queryset()
        if self.action != "list":
            return qs
        params = self.request.query_params
        if bill := params.get("bill"):
            if not bill.isdigit():
                raise ValidationError({"bill": "Must be an id."})
            return qs.charging(bill).order_by("number")  # whatever the date range
        f = RangeFilter.from_request(self.request)
        if f.date_from:
            # A month counts as "in range" if any part of it is: compare against the month start.
            f = RangeFilter(f.date_from.replace(day=1), f.date_to, f.unit)
        qs = qs.filter(f.q(date_field="period"))
        if params.get("status") == "paid":
            qs = qs.paid()
        elif params.get("status") == "unpaid":
            qs = qs.unpaid()
        if params.get("owner") == "true":
            qs = qs.owners()
        if params.get("kind") in Invoice.Kind.values:
            qs = qs.filter(kind=params["kind"])
        return qs

    def create(self, request, *args, **kwargs):
        """Only hand-made invoices (`kind: "custom"`); bills and rent schedules make the rest."""
        if request.data.get("kind") != Invoice.Kind.CUSTOM:
            raise MethodNotAllowed(
                "POST", detail="Invoices are made by saving a bill, or by a unit's rent schedule."
            )
        entered = CustomInvoiceSerializer(data=request.data, context=self.get_serializer_context())
        entered.is_valid(raise_exception=True)
        invoice = Invoice.objects.issue_custom(request.realm, **entered.validated_data)
        return self._answer(invoice, status.HTTP_201_CREATED)

    def _answer(self, invoice: Invoice, status_code: int = status.HTTP_200_OK) -> Response:
        return Response(self.get_serializer(invoice).data, status=status_code)

    def _editable(self, method: str) -> Invoice:
        invoice = self.get_object()
        if invoice.kind == Invoice.Kind.BILL:
            raise MethodNotAllowed(method, detail="A bill's invoices change through the bill.")
        return invoice

    def partial_update(self, request, *args, **kwargs):
        invoice = self._editable("PATCH")
        if invoice.is_custom:
            form, edit = CustomInvoiceSerializer, invoice.edit_custom
        else:
            form, edit = RentInvoiceSerializer, invoice.edit_rent
        entered = form(
            invoice, data=request.data, partial=True, context=self.get_serializer_context()
        )
        entered.is_valid(raise_exception=True)
        edit(**entered.validated_data)
        return self._answer(invoice)

    def destroy(self, request, *args, **kwargs):
        self._editable("DELETE").delete()
        return Response(status=status.HTTP_204_NO_CONTENT)

    @action(detail=True, methods=["post"])
    def email(self, request, pk=None):
        """Emails the invoice with its PDF, to `to` or the unit's tenant."""
        invoice = self.get_object()
        entered = EmailSerializer(data=request.data)
        entered.is_valid(raise_exception=True)
        email_invoice(invoice, entered.validated_data["to"])
        return self._answer(invoice)

    @action(detail=True, methods=["post"])
    def pay(self, request, pk=None):
        """Marks it paid, or corrects a payment already recorded."""
        invoice = self.get_object()
        entered = PaySerializer(data=request.data, context=self.get_serializer_context())
        entered.is_valid(raise_exception=True)
        invoice.mark_paid(**entered.validated_data)
        return self._answer(invoice)

    @action(detail=True, methods=["post"])
    def unpay(self, request, pk=None):
        invoice = self.get_object()
        invoice.mark_unpaid()
        return self._answer(invoice)

    @action(detail=True, methods=["get"])
    def pdf(self, request, pk=None):
        """The invoice as a PDF to send: its lines, totals and where to pay."""
        invoice = self.get_object()
        return HttpResponse(
            render_invoice(invoice, InvoiceTemplate.objects.for_invoice(invoice)),
            content_type="application/pdf",
            headers={"Content-Disposition": content_disposition_header(True, invoice.filename)},
        )


@api_view(["GET"])
def waiting_shares(request, pk):
    """A bill's unit shares waiting for their unit's next rent invoice."""
    bill = get_object_or_404(Bill, pk=pk, realm=request.realm)
    shares = bill.combined_shares.waiting().select_related("rental_unit__rent_schedule")
    return Response(WaitingShareSerializer(shares, many=True).data)


@api_view(["POST"])
def invoice_share_now(request, pk, unit):
    """Sends a waiting share out as an invoice of its own."""
    bill = get_object_or_404(Bill, pk=pk, realm=request.realm)
    invoice = invoice_separately(bill, unit)
    if invoice is None:
        raise NotFound("That share isn't waiting for a rent invoice.")
    return Response(InvoiceSerializer(invoice).data, status=status.HTTP_201_CREATED)


@api_view(["POST"])
def create_for_bill(request, pk):
    """Makes the invoices of a bill logged before invoices existed (saving a bill does it too)."""
    bill = get_object_or_404(Bill, pk=pk, realm=request.realm)
    invoices = sync_invoices(bill)
    return Response(InvoiceSerializer(invoices, many=True).data, status=status.HTTP_201_CREATED)


class RentScheduleViewSet(RealmScopedViewSet):
    """Each unit's monthly rent. Saving one makes this month's invoice if its day has passed."""

    serializer_class = RentScheduleSerializer
    queryset = RentSchedule.objects.listed()

    def perform_create(self, serializer):
        schedule = RentSchedule(realm=self.request.realm)
        serializer.instance = save_rent_schedule(schedule, **serializer.validated_data)

    def perform_update(self, serializer):
        save_rent_schedule(serializer.instance, **serializer.validated_data)

    @action(detail=True, methods=["post"], url_path="invoice-month")
    def invoice_month(self, request, pk=None):
        """Makes the rent invoice for an earlier month, `{period}`, by hand."""
        schedule = self.get_object()
        month = PastMonthSerializer(data=request.data)
        month.is_valid(raise_exception=True)
        invoice = invoice_past_month(schedule, month.validated_data["period"])
        return Response(InvoiceSerializer(invoice).data, status=status.HTTP_201_CREATED)


class InvoiceTemplateViewSet(RealmScopedViewSet):
    """What each unit's invoices say about who they're from and where to pay."""

    serializer_class = InvoiceTemplateSerializer
    queryset = InvoiceTemplate.objects.prefetch_related("rental_units")

    def list(self, request, *args, **kwargs):
        # Every realm has a default, made on first look for realms that predate templates.
        InvoiceTemplate.objects.default_for(request.realm)
        return super().list(request, *args, **kwargs)
