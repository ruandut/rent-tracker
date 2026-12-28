"""The strict queryset: rows that belong to a realm can't be reached without saying which."""

import pytest
from django.db.models import Count

from apps.invoices.models import InvoiceTemplate
from apps.ledger.models import RentalUnit
from apps.realms.querysets import UnscopedQuery
from apps.realms.services import create_realm

# Everything that would read or change rows.
USES = {
    "list": list,
    "len": len,
    "bool": bool,
    "index": lambda rows: rows[0],
    "count": lambda rows: rows.count(),
    "exists": lambda rows: rows.exists(),
    "contains": lambda rows: rows.contains(InvoiceTemplate(pk=1)),
    "first": lambda rows: rows.first(),
    "get": lambda rows: rows.get(pk=1),
    "in_bulk": lambda rows: rows.in_bulk([1]),
    "iterator": lambda rows: list(rows.iterator()),
    "values": lambda rows: list(rows.values_list("name", flat=True)),
    "aggregate": lambda rows: rows.aggregate(Count("id")),
    "get_or_create": lambda rows: rows.get_or_create(name="Default"),
    "update": lambda rows: rows.update(name="Taken over"),
    "delete": lambda rows: rows.delete(),
}


@pytest.mark.parametrize("use", USES.values(), ids=USES)
def test_unscoped_rows_are_refused(realm, use):
    with pytest.raises(UnscopedQuery, match=r"Start with InvoiceTemplate\.objects\.in_realm"):
        use(InvoiceTemplate.objects.all())
    assert InvoiceTemplate.objects.in_realm(realm).get().name == "Default"


def test_a_filter_that_isnt_the_realm_doesnt_count(realm):
    for rows in (
        InvoiceTemplate.objects.filter(is_default=True),
        InvoiceTemplate.objects.exclude(realm=realm),
        InvoiceTemplate.objects.filter(realm=None),
    ):
        with pytest.raises(UnscopedQuery):
            rows.exists()


def test_a_scoped_query_cant_be_widened(realm):
    mine, everyones = InvoiceTemplate.objects.in_realm(realm), InvoiceTemplate.objects.all()
    for widen in (
        lambda: mine | everyones,
        lambda: everyones | mine,
        lambda: mine ^ everyones,
        lambda: mine.union(everyones),
    ):
        with pytest.raises(UnscopedQuery):
            widen()


def test_the_ways_into_a_realm(realm, user):
    theirs = create_realm(user, "Another realm")
    objects = InvoiceTemplate.objects
    default = objects.in_realm(realm).get()
    for rows in (
        objects.in_realm(realm.id),
        objects.filter(realm=realm),
        objects.filter(realm_id=realm.id),
        objects.filter(is_default=True).in_realm(realm).order_by("name"),
        objects.in_realm(realm) | objects.in_realm(realm).filter(name="x"),
    ):
        assert list(rows) == [default]
    assert objects.get_or_create(realm=realm, name="Default") == (default, False)
    assert {row.realm for row in objects.across_realms()} == {realm, theirs}
    assert list(objects.none()) == []


def test_rows_reached_from_another_row_need_no_realm(realm, django_assert_num_queries):
    unit = RentalUnit.objects.create(realm=realm, name="Unit")
    template = InvoiceTemplate.objects.in_realm(realm).get()
    template.rental_units.add(unit)
    assert unit.invoice_templates.get() == template
    assert unit.invoice_templates.filter(is_default=True).update(footer="Thanks") == 1
    with django_assert_num_queries(2):
        [again] = RentalUnit.objects.filter(realm=realm).prefetch_related("invoice_templates")
        assert [t.footer for t in again.invoice_templates.all()] == ["Thanks"]
