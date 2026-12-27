"""The strict queryset for rows that belong to a realm, so one realm's never reach another.

    class InvoiceQuerySet(TenantQuerySet): ...

    class Invoice(TenantModel):
        objects = InvoiceQuerySet.as_manager()

It won't run until it's inside a realm: listing, counting, updating or deleting raises
UnscopedQuery, so a forgotten realm fails loudly instead of quietly returning everyone's rows.
What puts it inside one:
- `in_realm(realm)`, the usual way;
- a filter on `realm`, as RealmScopedViewSet, `get_or_create` and Django's uniqueness checks use;
- a related object: `bill.invoices` is one bill's rows, so one realm's;
- Django checking a model's own constraints, which only answers whether a row would clash;
- `across_realms()`, for work on every realm at once. Each use is listed, with its reason, in
  test_isolation.py.

A link followed forwards (`invoice.bill`) and a cascade use Django's plain manager: both start
from a row that was already reached.
"""

from contextlib import contextmanager
from contextvars import ContextVar
from functools import wraps

from django.db import models

REALM_LOOKUPS = {"realm", "realm_id", "realm__id", "realm__pk"}


class UnscopedQuery(RuntimeError):
    """A query on rows that belong to a realm, without saying which realm."""


_checking_constraints = ContextVar("checking_constraints", default=False)


@contextmanager
def checking_constraints():
    """For TenantModel.validate_constraints: a unit's readings needn't name the unit's realm."""
    token = _checking_constraints.set(True)
    try:
        yield
    finally:
        _checking_constraints.reset(token)


def realm_id_of(realm) -> int:
    """The id of a Realm, or the id itself."""
    return realm.pk if isinstance(realm, models.Model) else realm


def _guarded(method):
    """A QuerySet method that checks the realm first, of every queryset it's given."""

    @wraps(method)
    def guarded(self, *args, **kwargs):
        for queryset in (self, *args):
            if isinstance(queryset, TenantQuerySet):
                queryset._check_realm()
        return method(self, *args, **kwargs)

    return guarded


class TenantQuerySet(models.QuerySet):
    _in_a_realm = False

    def in_realm(self, realm):
        """That realm's rows. Takes a Realm or its id."""
        return self.filter(realm_id=realm_id_of(realm))

    def across_realms(self):
        """Every realm's rows, on purpose."""
        clone = self._chain()
        clone._in_a_realm = True
        return clone

    # --- the guard -------------------------------------------------------------------------

    def _clone(self):
        clone = super()._clone()
        clone._in_a_realm = self._in_a_realm
        return clone

    def _filter_or_exclude(self, negate, args, kwargs):
        clone = super()._filter_or_exclude(negate, args, kwargs)
        if not negate and any(kwargs.get(lookup) is not None for lookup in REALM_LOOKUPS):
            clone._in_a_realm = True
        return clone

    def _check_realm(self):
        related = self._hints.get("instance") is not None
        known = self._in_a_realm or related or self.query.is_empty()
        if known or _checking_constraints.get():
            return
        name = self.model.__name__
        raise UnscopedQuery(f"Which realm's? Start with {name}.objects.in_realm(realm).")

    def _fetch_all(self):
        if self._result_cache is None:
            self._check_realm()
        super()._fetch_all()

    aggregate = _guarded(models.QuerySet.aggregate)
    count = _guarded(models.QuerySet.count)
    delete = _guarded(models.QuerySet.delete)
    exists = _guarded(models.QuerySet.exists)
    iterator = _guarded(models.QuerySet.iterator)
    update = _guarded(models.QuerySet.update)
    # These bring back the other queryset's rows too.
    union = _guarded(models.QuerySet.union)
    __or__ = _guarded(models.QuerySet.__or__)
    __xor__ = _guarded(models.QuerySet.__xor__)
