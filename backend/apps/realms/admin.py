from django.contrib import admin, messages
from django.db import transaction
from django.shortcuts import redirect

from apps.core.errors import UserFacingError

from .models import Profile, Realm, RealmInvitation, RealmMembership
from .querysets import TenantQuerySet


class TenantAdmin(admin.ModelAdmin):
    """For rows that belong to a realm. It shows every realm's, but follows the app's rules: rows
    are deleted one at a time through delete_model, and a refusal is a message, not a server
    error."""

    def get_queryset(self, request):
        queryset = super().get_queryset(request)
        return queryset.across_realms() if isinstance(queryset, TenantQuerySet) else queryset

    def formfield_for_foreignkey(self, db_field, request, **kwargs):
        rows = db_field.remote_field.model._default_manager.all()
        if isinstance(rows, TenantQuerySet):
            kwargs.setdefault("queryset", rows.across_realms())
        return super().formfield_for_foreignkey(db_field, request, **kwargs)

    def delete_queryset(self, request, queryset):
        for row in queryset:
            self.delete_model(request, row)

    def changeform_view(self, request, object_id=None, form_url="", extra_context=None):
        view = super().changeform_view
        return self._showing_refusals(view, request, object_id, form_url, extra_context)

    def delete_view(self, request, object_id, extra_context=None):
        return self._showing_refusals(super().delete_view, request, object_id, extra_context)

    def changelist_view(self, request, extra_context=None):
        """The list, and "Delete selected", which deletes all of them or none."""
        return self._showing_refusals(super().changelist_view, request, extra_context)

    def _showing_refusals(self, view, request, *args):
        try:
            with transaction.atomic():
                return view(request, *args)
        except UserFacingError as exc:
            self.message_user(request, exc.message, messages.ERROR)
            return redirect(f"admin:{self.opts.app_label}_{self.opts.model_name}_changelist")


class ViewOnlyAdmin(TenantAdmin):
    """For rows only the app makes and changes, because other rows have to follow them."""

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False


class MembershipInline(admin.TabularInline):
    model = RealmMembership
    extra = 0


@admin.register(Realm)
class RealmAdmin(admin.ModelAdmin):
    list_display = ["name", "created_at"]
    inlines = [MembershipInline]


@admin.register(RealmInvitation)
class RealmInvitationAdmin(admin.ModelAdmin):
    list_display = ["email", "realm", "role", "status", "created_at"]
    list_filter = ["status"]


admin.site.register(Profile)
