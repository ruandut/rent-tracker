from django.contrib import admin

from apps.realms.admin import TenantAdmin, ViewOnlyAdmin

from .models import StatementLine, StatementTemplate


@admin.register(StatementTemplate)
class StatementTemplateAdmin(TenantAdmin):
    list_display = ["name", "is_default", "realm"]
    # Chosen in the app, which keeps one default per realm.
    readonly_fields = ["is_default"]


@admin.register(StatementLine)
class StatementLineAdmin(ViewOnlyAdmin):
    """To look at, or delete so the next statement offers the line again."""

    list_display = ["key", "text", "payment_method", "transaction", "realm"]
    search_fields = ["text", "key"]
