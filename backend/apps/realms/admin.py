from functools import partial

from django.contrib import admin, messages
from django.db import transaction
from django.shortcuts import redirect

from apps.core.errors import UserFacingError

from .models import Profile, Realm, RealmInvitation, RealmMembership, TenantModel
from .querysets import TenantQuerySet


def everyones(model):
    """A model's rows in every realm, which is what whoever runs the app sees here."""
    rows = model._default_manager.all()
    return rows.across_realms() if isinstance(rows, TenantQuerySet) else rows


def _links_to_realm_rows(field) -> bool:
    return bool(field.remote_field) and issubclass(field.remote_field.model, TenantModel)


@partial(admin.FieldListFilter.register, _links_to_realm_rows, take_priority=True)
class RealmRowFilter(admin.RelatedFieldListFilter):
    """A list's filter by a row that belongs to a realm."""

    def field_choices(self, field, request, model_admin):
        rows = everyones(field.remote_field.model)
        return [(row.pk, str(row)) for row in rows]


class TenantAdmin(admin.ModelAdmin):
    """For rows that belong to a realm. It shows every realm's, but follows the app's rules: rows
    are deleted one at a time through delete_model, and a refusal is a message, not a server
    error."""

    def get_queryset(self, request):
        return everyones(self.model)

    def formfield_for_foreignkey(self, db_field, request, **kwargs):
        kwargs.setdefault("queryset", everyones(db_field.remote_field.model))
        return super().formfield_for_foreignkey(db_field, request, **kwargs)

    def formfield_for_manytomany(self, db_field, request, **kwargs):
        kwargs.setdefault("queryset", everyones(db_field.remote_field.model))
        return super().formfield_for_manytomany(db_field, request, **kwargs)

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
