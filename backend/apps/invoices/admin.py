from django.contrib import admin

from .models import Invoice, InvoiceTemplate


@admin.register(Invoice)
class InvoiceAdmin(admin.ModelAdmin):
    list_display = ["number", "rental_unit", "total", "due_on", "paid_on", "realm"]
    list_filter = ["paid_on"]


@admin.register(InvoiceTemplate)
class InvoiceTemplateAdmin(admin.ModelAdmin):
    list_display = ["name", "is_default", "from_name", "bank_name", "realm"]
