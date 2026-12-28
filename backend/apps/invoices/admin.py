from django.contrib import admin

from apps.realms.admin import TenantAdmin

from .models import Invoice, InvoiceTemplate


@admin.register(Invoice)
class InvoiceAdmin(TenantAdmin):
    """To look at. The app makes and changes invoices, so numbers and amounts stay right."""

    list_display = ["number", "rental_unit", "total", "due_on", "paid_on", "realm"]
    list_filter = ["paid_on"]

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False


@admin.register(InvoiceTemplate)
class InvoiceTemplateAdmin(TenantAdmin):
    list_display = ["name", "is_default", "from_name", "bank_name", "realm"]
    # Chosen in the app, which keeps one default per realm and each unit on one template.
    readonly_fields = ["is_default", "rental_units"]
