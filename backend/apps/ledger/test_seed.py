from datetime import date
from decimal import Decimal

import pytest
from django.core.management import CommandError, call_command

from apps.invoices.models import Invoice, RentSchedule
from apps.invoices.services import make_rent_invoice
from apps.ledger.models import RentalUnit, Transaction


def test_reset_starts_over_whatever_the_demo_realm_holds(db, settings):
    settings.DEBUG = True
    call_command("seed")
    flat = RentalUnit.objects.across_realms().get(name="Flat A")
    rent = RentSchedule.objects.create(
        realm=flat.realm,
        rental_unit=flat,
        amount=Decimal("9500"),
        issue_day=1,
        starts_on=date.today().replace(day=1),
    )
    make_rent_invoice(rent).mark_paid(date.today())

    call_command("seed", "--reset")
    assert not Invoice.objects.in_realm(flat.realm).exists()
    assert not RentSchedule.objects.in_realm(flat.realm).exists()
    assert RentalUnit.objects.across_realms().get(name="Flat A").pk != flat.pk
    assert Transaction.objects.filter(realm=flat.realm).exists()


def test_only_with_debug_on(db, settings):
    settings.DEBUG = False
    with pytest.raises(CommandError):
        call_command("seed")
