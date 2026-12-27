from django.contrib import admin

from apps.core.errors import UserFacingError
from apps.realms.admin import TenantAdmin, ViewOnlyAdmin

from .models import Bill, BillLine, BillPayment, BillTemplate, BillUnit, Meter
from .services import delete_bill


class BillUnitInline(admin.TabularInline):
    model = BillUnit
    extra = 0
    show_change_link = True


class BillLineInline(admin.TabularInline):
    model = BillLine
    extra = 0


@admin.register(BillTemplate)
class BillTemplateAdmin(TenantAdmin):
    list_display = ["name", "is_default", "realm"]
    # Chosen in the app, which keeps one default per realm.
    readonly_fields = ["is_default"]


@admin.register(Meter)
class MeterAdmin(TenantAdmin):
    list_display = ["number", "kind", "rental_unit", "connection", "realm"]


@admin.register(Bill)
class BillAdmin(ViewOnlyAdmin):
    """To look at and delete. Its invoices, readings and charges follow it only in the app."""

    list_display = ["period", "account_number", "invoice_number", "stated_total", "settled_on"]
    inlines = [BillUnitInline]

    def delete_model(self, request, obj):
        delete_bill(obj)


@admin.register(BillPayment)
class BillPaymentAdmin(ViewOnlyAdmin):
    """To look at and unlink."""

    list_display = ["bill", "transaction", "amount", "realm"]


@admin.register(BillUnit)
class BillUnitAdmin(ViewOnlyAdmin):
    """To look at a share's lines."""

    list_display = ["bill", "rental_unit"]
    inlines = [BillLineInline]

    def delete_model(self, request, obj):
        # Refused here, not by permission: that would stop its bill being deleted too.
        raise UserFacingError("Remove a unit's share by editing the bill in the app.")
