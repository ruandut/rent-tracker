"""The Django admin follows the app's rules for bills, payments and what they're linked to."""

from datetime import date
from decimal import Decimal

import pytest
from django.contrib.auth import get_user_model

from apps.bills.models import BillPayment, BillTemplate
from apps.bills.services import link_payments
from apps.core.errors import UserFacingError
from apps.ledger.models import Transaction


@pytest.fixture
def admin(client, db):
    client.force_login(get_user_model().objects.create_superuser("boss", password="pw"))
    return client


@pytest.fixture
def payment(theirs):
    """R 40 of a R 60 payment, linked to a bill."""
    paid = Transaction.objects.create(
        realm=theirs["realm"],
        kind="expense",
        amount=Decimal("60"),
        date=date(2026, 10, 20),
        payment_method=theirs["payment-methods"],
    )
    link_payments(theirs["bills"], [{"transaction": paid, "amount": Decimal("40")}])
    return paid


def test_the_pages_open(admin, theirs, payment):
    rows = {
        "bills/bill": theirs["bills"],
        "bills/billunit": theirs["bills"].units.get(),
        "bills/billpayment": payment.bill_payments.get(),
        "bills/billtemplate": theirs["bill-templates"],
        "bills/meter": theirs["meters"],
        "ledger/transaction": payment,
        "ledger/rentalunit": theirs["units"],
        "ledger/paymentmethod": theirs["payment-methods"],
        "ledger/beneficiary": theirs["beneficiaries"],
        "ledger/tag": theirs["tags"],
        "utilities/utilityreading": theirs["readings"],
        "utilities/municipalcharge": theirs["charges"],
    }
    for name, row in rows.items():
        for path in ("", f"{row.pk}/change/", f"{row.pk}/delete/"):
            assert admin.get(f"/admin/{name}/{path}").status_code == 200, (name, path)
    for name in ("bills/billtemplate", "bills/meter", "utilities/utilityreading"):
        assert admin.get(f"/admin/{name}/add/").status_code == 200, name


def test_bills_are_made_and_changed_in_the_app(admin, theirs, payment):
    rows = {
        "bill": theirs["bills"],
        "billunit": theirs["bills"].units.get(),
        "billpayment": payment.bill_payments.get(),
    }
    for name, row in rows.items():
        assert admin.get(f"/admin/bills/{name}/add/").status_code == 403
        assert admin.post(f"/admin/bills/{name}/{row.pk}/change/", {}).status_code == 403


def test_a_share_is_removed_in_the_app(admin, theirs):
    share = theirs["bills"].units.get()
    url = f"/admin/bills/billunit/{share.pk}/delete/"
    res = admin.post(url, {"post": "yes"}, follow=True)
    assert "by editing the bill in the app" in res.content.decode()
    share.refresh_from_db()


def test_a_payment_can_be_unlinked(admin, payment):
    link = payment.bill_payments.get()
    admin.post(f"/admin/bills/billpayment/{link.pk}/delete/", {"post": "yes"})
    assert not BillPayment.objects.in_realm(payment.realm).exists()


def test_a_linked_payment_still_covers_its_bills(admin, payment):
    body = {
        "realm": payment.realm_id,
        "kind": "expense",
        "date": "2026-10-20",
        "payment_method": payment.payment_method_id,
        "source": "manual",
    }
    url = f"/admin/ledger/transaction/{payment.pk}/change/"
    res = admin.post(url, {**body, "amount": "39"}, follow=True)
    assert "Unlink it first." in res.content.decode()
    payment.refresh_from_db()
    assert payment.amount == 60
    admin.post(url, {**body, "amount": "40"})
    payment.refresh_from_db()
    assert payment.amount == 40


def test_the_default_template_stays(admin, realm):
    default = BillTemplate.objects.in_realm(realm).get()
    url = f"/admin/bills/billtemplate/{default.pk}/delete/"
    res = admin.post(url, {"post": "yes"}, follow=True)
    assert "Make another one the default first." in res.content.decode()
    default.refresh_from_db()


def test_an_account_with_transactions_stays(theirs, payment):
    """The admin's own page won't offer it; the rule holds wherever delete() is called."""
    with pytest.raises(UserFacingError, match="Mark it inactive instead"):
        theirs["payment-methods"].delete()


def test_what_a_bill_made_changes_through_the_bill(admin, theirs):
    from_bill = theirs["bills"].readings.get()
    for row, refused in ((from_bill, True), (theirs["readings"], False)):
        url = f"/admin/utilities/utilityreading/{row.pk}/"
        body = {
            "realm": row.realm_id,
            "rental_unit": row.rental_unit_id,
            "kind": row.kind,
            "period": row.period,
            "usage": "99",
        }
        res = admin.post(f"{url}change/", body, follow=True)
        assert ("Edit the bill." in res.content.decode()) is refused
        row.refresh_from_db()
        assert (row.usage == 99) is not refused
        admin.post(f"{url}delete/", {"post": "yes"}, follow=True)
        assert type(row).objects.in_realm(row.realm).filter(pk=row.pk).exists() is refused


def test_two_readings_for_a_month_are_refused_whatever_the_day(admin, theirs):
    reading = theirs["readings"]
    body = {
        "realm": reading.realm_id,
        "rental_unit": reading.rental_unit_id,
        "kind": reading.kind,
        "period": reading.period.replace(day=17).isoformat(),
        "usage": "1",
    }
    res = admin.post("/admin/utilities/utilityreading/add/", body)
    assert res.status_code == 200 and res.context["errors"]
