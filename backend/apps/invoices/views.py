from decimal import Decimal

from django.core.exceptions import ValidationError as DjangoValidationError
from django.core.validators import validate_email
from django.db import transaction
from django.db.models import Q
from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.http import content_disposition_header
from rest_framework import status
from rest_framework.decorators import action, api_view
from rest_framework.exceptions import MethodNotAllowed, NotFound, ValidationError
from rest_framework.response import Response

from apps.bills.models import Bill
from apps.core.filters import RangeFilter
from apps.notifications.delivery import DeliveryError
from apps.realms.access import RealmScopedViewSet

from .emailing import email_invoice
from .models import Invoice, InvoiceTemplate, RentSchedule
from .pdf import render_invoice
from .rent import invoice_past_month, invoice_separately, make_rent_invoice, stop_combining
from .serializers import (
    CustomInvoiceSerializer,
    InvoiceSerializer,
    InvoiceTemplateSerializer,
    PastMonthSerializer,
    PaySerializer,
    RentInvoiceSerializer,
    RentScheduleSerializer,
)
from .services import sync_invoices


class InvoiceViewSet(RealmScopedViewSet):
    """Invoices from bills, from rent schedules, and made by hand. Filters: date range (on the
    invoice's month), unit, `bill`, `kind` (bill, rent or custom), `status` (paid or unpaid) and
    `owner=true`. A bill's invoices change through their bill, apart from pay/unpay; an unpaid
    rent or hand-made invoice can be edited or deleted."""

    serializer_class = InvoiceSerializer
    queryset = Invoice.objects.select_related("rental_unit", "transaction", "bill", "template")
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
            # One bill's invoices, whatever the date range, with rent invoices carrying it.
            return (
                qs.filter(Q(bill_id=bill) | Q(combined_shares__bill_id=bill))
                .distinct()
                .order_by("number")
            )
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
            qs = qs.filter(rental_unit__isnull=True).exclude(kind=Invoice.Kind.CUSTOM)
        if params.get("kind") in Invoice.Kind.values:
            qs = qs.filter(kind=params["kind"])
        return qs

    def create(self, request, *args, **kwargs):
        """Only hand-made invoices (`kind: "custom"`); bills and rent schedules make the rest."""
        if request.data.get("kind") != Invoice.Kind.CUSTOM:
            raise MethodNotAllowed(
                "POST", detail="Invoices are made by saving a bill, or by a unit's rent schedule."
            )
        made = CustomInvoiceSerializer(data=request.data, context=self.get_serializer_context())
        made.is_valid(raise_exception=True)
        invoice = made.save()
        data = InvoiceSerializer(invoice, context=self.get_serializer_context()).data
        return Response(data, status=status.HTTP_201_CREATED)

    def _editable(self, method: str) -> Invoice:
        invoice = self.get_object()
        if invoice.kind == Invoice.Kind.BILL:
            raise MethodNotAllowed(method, detail="A bill's invoices change through the bill.")
        if invoice.is_paid:
            raise ValidationError(
                {"detail": f"Invoice {invoice.number} is marked paid. Mark it unpaid first."}
            )
        return invoice

    def partial_update(self, request, *args, **kwargs):
        invoice = self._editable("PATCH")
        if invoice.is_custom:
            edit = CustomInvoiceSerializer(
                invoice, data=request.data, partial=True, context=self.get_serializer_context()
            )
        else:
            edit = RentInvoiceSerializer(
                invoice, data={**RentInvoiceSerializer.initial_for(invoice), **request.data}
            )
        edit.is_valid(raise_exception=True)
        edit.save()
        return Response(InvoiceSerializer(invoice, context=self.get_serializer_context()).data)

    def destroy(self, request, *args, **kwargs):
        invoice = self._editable("DELETE")
        # Municipal charges on it go back to waiting for the unit's next rent invoice.
        invoice.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)

    @action(detail=True, methods=["post"])
    def email(self, request, pk=None):
        """Emails the invoice with its PDF, to `to` or the unit's tenant."""
        invoice = self.get_object()
        to = str(request.data.get("to") or "").strip()
        if to:
            try:
                validate_email(to)
            except DjangoValidationError as exc:
                raise ValidationError({"to": "Enter an email address."}) from exc
        try:
            email_invoice(invoice, to)
        except DeliveryError as exc:
            raise ValidationError({"detail": exc.message}) from exc
        return Response(InvoiceSerializer(invoice, context=self.get_serializer_context()).data)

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


@api_view(["GET"])
def waiting_shares(request, pk):
    """A bill's unit shares waiting for their unit's next rent invoice."""
    bill = get_object_or_404(Bill, pk=pk, realm=request.realm)
    rows = []
    today = timezone.localdate()
    waiting = bill.combined_shares.filter(invoice__isnull=True).select_related(
        "rental_unit__rent_schedule"
    )
    for share in waiting:
        unit = share.rental_unit
        schedule = getattr(unit, "rent_schedule", None)
        lines = bill.units.filter(rental_unit=unit).first()
        total = sum((line.total for line in lines.lines.all()), Decimal("0.00")) if lines else 0
        rows.append(
            {
                "rental_unit": unit.id,
                "rental_unit_name": unit.name,
                "total": float(total),
                "goes_on": schedule.next_issue_date(today) if schedule else None,
            }
        )
    return Response(rows)


@api_view(["POST"])
def invoice_share_now(request, pk, unit):
    """Sends a waiting share out as an invoice of its own."""
    bill = get_object_or_404(Bill, pk=pk, realm=request.realm)
    with transaction.atomic():
        invoice = invoice_separately(bill, unit)
    if invoice is None:
        raise NotFound("That share isn't waiting for a rent invoice.")
    return Response(InvoiceSerializer(invoice).data, status=status.HTTP_201_CREATED)


@api_view(["POST"])
def create_for_bill(request, pk):
    """Makes the invoices of a bill logged before invoices existed (saving a bill does it too)."""
    bill = get_object_or_404(Bill, pk=pk, realm=request.realm)
    with transaction.atomic():
        invoices = sync_invoices(bill)
    return Response(InvoiceSerializer(invoices, many=True).data, status=status.HTTP_201_CREATED)


class RentScheduleViewSet(RealmScopedViewSet):
    """Each unit's monthly rent. Saving one makes this month's invoice if its day has passed."""

    serializer_class = RentScheduleSerializer
    queryset = RentSchedule.objects.select_related("rental_unit")

    def perform_create(self, serializer):
        schedule = serializer.save()
        make_rent_invoice(schedule.id)

    def perform_update(self, serializer):
        was_combining = serializer.instance.combine_municipal
        schedule = serializer.save()
        if was_combining and not schedule.combine_municipal:
            stop_combining(schedule)
        make_rent_invoice(schedule.id)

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
        InvoiceTemplate.default_for(request.realm)
        return super().list(request, *args, **kwargs)

    def perform_destroy(self, instance):
        if instance.is_default:
            raise ValidationError(
                {"detail": "This is the default template. Make another one the default first."}
            )
        instance.delete()
