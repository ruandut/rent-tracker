"""The Django admin deletes bills and invoices by the app's rules, and says why when it can't."""

from datetime import date
from decimal import Decimal

import pytest
from django.contrib.admin.models import LogEntry
from django.contrib.auth import get_user_model

from apps.bills.models import Bill
from apps.invoices.models import Invoice, InvoiceTemplate, RentSchedule
from apps.invoices.services import make_rent_invoice
from apps.invoices.test_invoices import bill_body
from apps.ledger.models import RentalUnit

BILLS = "/admin/bills/bill/"
INVOICES = "/admin/invoices/invoice/"
TEMPLATES = "/admin/invoices/invoicetemplate/"


@pytest.fixture
def admin(client, db):
    client.force_login(get_user_model().objects.create_superuser("boss", password="pw"))
    return client


@pytest.fixture
def units(realm):
    return [RentalUnit.objects.create(realm=realm, name=name) for name in ("House", "Flat")]


@pytest.fixture
def bills(api, units):
    """Two of them, each with an invoice for the house, the flat and the owner."""
    for period in ("2026-10-01", "2026-11-01"):
        body = bill_body(units, period=period)
        assert api.post("/api/bills/", body, format="json").status_code == 201
    return list(Bill.objects.across_realms().order_by("period"))


def delete_selected(admin, url, rows):
    body = {"action": "delete_selected", "_selected_action": [row.pk for row in rows]}
    return admin.post(url, {**body, "post": "yes"}, follow=True)


def test_the_pages_open(admin, bills):
    pages = {BILLS: bills[0], INVOICES: bills[0].invoices.first()}
    pages[TEMPLATES] = InvoiceTemplate.objects.in_realm(bills[0].realm).get()
    for url, row in pages.items():
        for path in ("", f"{row.pk}/change/", f"{row.pk}/delete/"):
            assert admin.get(f"{url}{path}").status_code == 200, (url, path)
    assert admin.get(f"{TEMPLATES}add/").status_code == 200


def test_a_bill_someone_has_paid_stays(admin, bills):
    october, november = bills
    november.invoices.get(rental_unit__name="Flat").mark_paid(date(2026, 12, 1))
    refused = "Flat&#x27;s invoice 2026-11-02 is marked paid, and this would remove it."

    res = admin.post(f"{BILLS}{november.pk}/delete/", {"post": "yes"}, follow=True)
    assert refused in res.content.decode()
    # Deleting both does neither: October's would have been fine by itself.
    res = delete_selected(admin, BILLS, bills)
    assert refused in res.content.decode()
    assert [bill.invoices.count() for bill in bills] == [3, 3]
    assert Bill.objects.across_realms().count() == 2
    assert not LogEntry.objects.exists()


def test_a_settled_bill_stays(admin, bills):
    Bill.objects.across_realms().filter(pk=bills[0].pk).update(settled_on=date(2026, 12, 1))
    res = delete_selected(admin, BILLS, bills[:1])
    assert "Mark it unsettled before deleting it." in res.content.decode()
    assert Bill.objects.across_realms().count() == 2


def test_deleting_a_bill_takes_its_charges_with_it(admin, api, units):
    """Off the rent invoice that carries them too."""
    house = units[0]
    rent = RentSchedule.objects.create(
        realm=house.realm,
        rental_unit=house,
        amount=Decimal("8000"),
        issue_day=1,
        starts_on=date(2026, 11, 1),
        combine_municipal=True,
    )
    assert api.post("/api/bills/", bill_body(units), format="json").status_code == 201
    invoice = make_rent_invoice(rent, today=date(2026, 11, 1))
    assert invoice.total == Decimal("8627.82")

    delete_selected(admin, BILLS, Bill.objects.across_realms().all())
    assert not Bill.objects.across_realms().exists()
    assert Invoice.objects.in_realm(house.realm).get() == invoice
    invoice.refresh_from_db()
    assert (invoice.total, len(invoice.lines)) == (Decimal("8000.00"), 1)


def test_invoices_are_made_and_changed_in_the_app(admin, bills):
    invoice = bills[0].invoices.first()
    assert admin.get(f"{INVOICES}add/").status_code == 403
    assert admin.post(f"{INVOICES}{invoice.pk}/change/", {"total": "1"}).status_code == 403


def test_a_paid_invoice_stays(admin, bills):
    paid = bills[0].invoices.first()
    paid.mark_paid(date(2026, 12, 1))
    res = admin.post(f"{INVOICES}{paid.pk}/delete/", {"post": "yes"}, follow=True)
    assert "is marked paid, and this would remove it." in res.content.decode()
    paid.refresh_from_db()


def test_the_default_template_stays(admin, realm):
    default = InvoiceTemplate.objects.in_realm(realm).get()
    res = delete_selected(admin, TEMPLATES, [default])
    assert "Make another one the default first." in res.content.decode()
    default.refresh_from_db()
