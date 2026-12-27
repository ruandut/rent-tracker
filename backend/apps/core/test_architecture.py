"""Guards for the rules in CLAUDE.md that a review could miss. Each says what to do instead."""

import ast
from pathlib import Path

import pytest
from django.apps import apps
from django.conf import settings
from django.contrib import admin
from django.db import models
from django.urls import get_resolver

from apps.realms.access import RealmScopedViewSet
from apps.realms.admin import TenantAdmin
from apps.realms.models import TenantModel
from apps.realms.querysets import TenantQuerySet

APPS = Path(settings.BASE_DIR) / "apps"
OURS = [model for model in apps.get_models() if model.__module__.startswith("apps.")]
REALM_ROWS = [model for model in OURS if issubclass(model, TenantModel)]
SOURCES = {
    str(path.relative_to(APPS)): path.read_text()
    for path in APPS.rglob("*.py")
    if "migrations" not in path.parts and not path.name.startswith(("test_", "conftest"))
}


def names_used(source: str) -> set[str]:
    """Every name, attribute and import in a file, but not its comments and strings."""
    found = set()
    for node in ast.walk(ast.parse(source)):
        if isinstance(node, ast.Name):
            found.add(node.id)
        elif isinstance(node, ast.Attribute):
            found.add(node.attr)
        elif isinstance(node, ast.alias):
            found.add(node.name)
        elif isinstance(node, ast.ImportFrom):
            found.add(node.module)
    return found


def files_using(names: set[str], *file_names: str) -> set[str]:
    return {
        path
        for path, source in SOURCES.items()
        if (not file_names or Path(path).name in file_names) and names & names_used(source)
    }


def endpoints(patterns=None):
    """The view class behind every URL."""
    for pattern in patterns or get_resolver().url_patterns:
        if hasattr(pattern, "url_patterns"):
            yield from endpoints(pattern.url_patterns)
        elif view := getattr(pattern.callback, "cls", None):
            yield view


def test_the_guards_see_the_code():
    assert len(REALM_ROWS) > 10 and len(SOURCES) > 50
    assert names_used("import a\nfrom b import c\nd.e  # f") == {"a", "b", "c", "d", "e"}
    assert RealmScopedViewSet in {base for view in endpoints() for base in view.__mro__}


@pytest.mark.parametrize("model", REALM_ROWS, ids=lambda model: model.__name__)
def test_realm_rows_have_a_strict_queryset(model):
    """Give it `objects = SomeQuerySet.as_manager()`, extending TenantQuerySet."""
    assert isinstance(model._default_manager.all(), TenantQuerySet)


@pytest.mark.parametrize("model", REALM_ROWS, ids=lambda model: model.__name__)
def test_realm_rows_in_the_admin_follow_the_rules(model):
    """Extend TenantAdmin, which deletes through the model and shows refusals as messages."""
    if admin.site.is_registered(model):
        assert isinstance(admin.site.get_model_admin(model), TenantAdmin)


def test_realm_rows_are_served_inside_a_realm():
    """Extend RealmScopedViewSet (and RealmScopedSerializer)."""
    for view in endpoints():
        serializer = getattr(view, "serializer_class", None)
        model = getattr(getattr(serializer, "Meta", None), "model", None)
        # One that picks its serializer per request can't be read here, so it has to extend it.
        ours = view.__module__.startswith("apps.")
        picks = ours and serializer is None and "get_serializer_class" in vars(view)
        if model in REALM_ROWS or picks:
            assert issubclass(view, RealmScopedViewSet), view


def test_no_link_keeps_a_realm_from_being_deleted():
    """Use RESTRICT, which gives way when the whole realm goes. PROTECT doesn't."""
    for model in OURS:
        for field in model._meta.get_fields():
            on_delete = getattr(field.remote_field, "on_delete", None) if field.concrete else None
            assert on_delete is not models.PROTECT, field


def test_rules_refuse_with_a_user_facing_error():
    """REST framework's ValidationError is for input: serializers, and parsing query strings.
    Raised anywhere else, the Django admin turns it into a server error."""
    assert files_using({"ValidationError"}) <= {
        path
        for path in SOURCES
        if Path(path).name in ("serializers.py", "access.py", "filters.py", "handlers.py")
    }


def test_rules_are_not_in_model_signals():
    """They'd also run while a whole realm is deleted. Use a method, or a signal of your own."""
    assert not files_using({"django.db.models.signals"})


def test_views_and_tasks_make_one_call():
    """A transaction or a lock in one means it holds a rule: move it to a service."""
    outer = ("views.py", "tasks.py", "serializers.py")
    assert not files_using({"atomic", "select_for_update", "on_commit"}, *outer)
