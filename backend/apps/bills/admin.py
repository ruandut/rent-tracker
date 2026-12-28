from django.contrib import admin

from apps.realms.admin import TenantAdmin

from .models import Bill, BillLine, BillPayment, BillTemplate, BillUnit, Meter
from .services import delete_bill


class BillUnitInline(admin.TabularInline):
    model = BillUnit
    extra = 0
    show_change_link = True


class BillLineInline(admin.TabularInline):
    model = BillLine
    extra = 0


admin.site.register(BillTemplate)


@admin.register(Meter)
class MeterAdmin(admin.ModelAdmin):
    list_display = ["number", "kind", "rental_unit", "connection", "realm"]


@admin.register(Bill)
class BillAdmin(TenantAdmin):
    list_display = ["period", "account_number", "invoice_number", "stated_total", "settled_on"]
    inlines = [BillUnitInline]

    def delete_model(self, request, obj):
        delete_bill(obj)


@admin.register(BillPayment)
class BillPaymentAdmin(admin.ModelAdmin):
    list_display = ["bill", "transaction", "amount", "realm"]
    raw_id_fields = ["bill", "transaction"]


@admin.register(BillUnit)
class BillUnitAdmin(admin.ModelAdmin):
    list_display = ["bill", "rental_unit"]
    inlines = [BillLineInline]
