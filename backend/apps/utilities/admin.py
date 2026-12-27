from django.contrib import admin

from apps.realms.admin import TenantAdmin

from .models import MunicipalCharge, UtilityReading


class BilledRowAdmin(TenantAdmin):
    readonly_fields = ["bill"]

    def save_model(self, request, obj, form, change):
        obj.edit() if change else obj.save()


@admin.register(UtilityReading)
class UtilityReadingAdmin(BilledRowAdmin):
    list_display = ["period", "rental_unit", "kind", "usage", "cost"]
    list_filter = ["kind", "rental_unit"]


@admin.register(MunicipalCharge)
class MunicipalChargeAdmin(BilledRowAdmin):
    list_display = ["period", "rental_unit", "category", "amount"]
    list_filter = ["category", "rental_unit"]
