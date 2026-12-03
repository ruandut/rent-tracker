from django.contrib import admin

from .models import Invoice


@admin.register(Invoice)
class InvoiceAdmin(admin.ModelAdmin):
    list_display = ["number", "rental_unit", "total", "due_on", "paid_on", "realm"]
    list_filter = ["paid_on"]
