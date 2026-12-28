"""Invoices made by hand, and reopening or changing paid invoices (0017)."""

from datetime import date
from decimal import Decimal
from unittest.mock import patch

import pytest
from django.core import mail
from django.utils import timezone

from apps.invoices.lines import custom_line
from apps.invoices.models import InvoiceTemplate, RentSchedule
from apps.invoices.services import make_rent_invoice
from apps.invoices.test_invoice_pdf import PAYMENT, pdf_text
from apps.invoices.test_invoices import bill_body
from apps.ledger.models import RentalUnit
from apps.notifications.models import DeliverySettings

URL = "/api/invoices/"


@pytest.fixture(autouse=True)
def today(monkeypatch):
    monkeypatch.setattr(timezone, "localdate", lambda *args, **kwargs: date(2026, 12, 6))


@pytest.fixture
def units(realm):
    return (
        RentalUnit.objects.create(
            realm=realm,
            name="Unit 24",
            tenant_name="A Tenant",
            tenant_email="tenant@example.com",
        ),
        RentalUnit.objects.create(realm=realm, name="Flat"),
    )


@pytest.fixture
def unit(units):
    return units[0]


@pytest.fixture
def oak_street(realm):
    InvoiceTemplate.objects.default_for(realm)  # Unit 24 is on the default
    return InvoiceTemplate.objects.create(
        realm=realm, name="Oak Street", **{**PAYMENT, "from_name": "Oak Street Rentals"}
    )


@pytest.fixture
def mail_set_up(realm, settings):
    DeliverySettings.objects.update_or_create(
        realm=realm, defaults={"smtp_host": "mail.test", "from_email": "rent@example.com"}
    )
    settings.EMAIL_BACKEND = "django.core.mail.backends.locmem.EmailBackend"
    with patch("apps.notifications.delivery.get_connection") as connection:
        connection.return_value = mail.get_connection(
            "django.core.mail.backends.locmem.EmailBackend"
        )
        yield


def line(description, unit_price, quantity="1", vat_rate=0):
    return {
        "description": description,
        "quantity": quantity,
        "unit_price": unit_price,
        "vat_rate": vat_rate,
    }


def make(api, expect=201, **overrides):
    body = {
        "kind": "custom",
        "period": "2026-12-01",
        "lines": [line("Key replacement", "350.00"), line("Call-out", "500.00")],
        **overrides,
    }
    res = api.post(URL, body, format="json")
    assert res.status_code == expect, res.json()
    return res.json()


def pay(api, invoice, paid_on):
    res = api.post(f"{URL}{invoice['id']}/pay/", {"paid_on": paid_on}, format="json")
    assert res.status_code == 200, res.json()
    return res.json()


def test_at_0017_01_make_an_invoice_by_hand(api, unit, oak_street):
    made = make(api, rental_unit=unit.id, template=oak_street.id)
    [row] = api.get(URL, {"kind": "custom"}).json()
    assert row["id"] == made["id"]
    assert row["kind"] == "custom"
    assert row["number"] == "2026-12-01"
    assert row["rental_unit_name"] == "Unit 24"
    assert row["total"] == 850.0
    assert row["paid_on"] is None
    assert row["issued_on"] == "2026-12-06"
    assert row["due_on"] == "2026-12-13"
    assert row["template"]["name"] == "Oak Street"


def test_at_0017_02_its_pdf_uses_the_chosen_template(api, unit, oak_street):
    made = make(api, rental_unit=unit.id, template=oak_street.id)
    text = pdf_text(api.get(f"{URL}{made['id']}/pdf/"))
    assert "Oak Street Rentals" in text
    assert PAYMENT["account_number"] in text
    assert "Key replacement" in text and "Call-out" in text
    assert "R 850.00" in text


def test_at_0017_03_quantities_and_vat_add_up_on_the_server(api, unit):
    body = {**line("Paint", "100.00", quantity="3", vat_rate=15), "total": "1.00"}
    made = make(api, rental_unit=unit.id, lines=[body], total="1.00", amount_excl="1.00")
    assert (made["amount_excl"], made["vat"], made["total"]) == (300.0, 45.0, 345.0)
    [saved] = made["lines"]
    assert (saved["amount_excl"], saved["vat"], saved["total"]) == ("300.00", "45.00", "345.00")
    assert (saved["quantity"], saved["unit_price"], saved["vat_rate"]) == ("3", "100.00", 15)


@pytest.mark.parametrize(
    ("quantity", "price", "vat", "total"),
    [
        ("3", "100.00", 15, "345.00"),
        ("1", "0.10", 15, "0.12"),
        ("1.005", "1.00", 0, "1.01"),
        ("0.333", "19.99", 15, "7.66"),
        ("2.5", "0.01", 0, "0.03"),
        ("1.115", "100", 0, "111.50"),
        ("1", "-0.10", 15, "-0.12"),
        ("1.005", "-1.00", 0, "-1.01"),
        ("1000", "99999.99", 15, "114999988.50"),
    ],
)
def test_line_sums(quantity, price, vat, total):
    """The same cases as frontend/src/lib/money.test.ts, so the total shown while typing is the
    one saved."""
    assert custom_line("Work", Decimal(quantity), Decimal(price), vat)["total"] == total


def test_at_0017_04_an_invoice_for_someone_who_isnt_a_unit(api, mail_set_up):
    made = make(api, party_name="J Builder", party_email="j@example.com")
    assert made["rental_unit_name"] == "J Builder"
    assert made["tenant_email"] == "j@example.com"
    assert made["owner"] is False
    assert api.get(URL, {"owner": "true"}).json() == []

    res = api.post(f"{URL}{made['id']}/email/", {}, format="json")
    assert res.status_code == 200, res.json()
    [message] = mail.outbox
    assert message.to == ["j@example.com"]
    assert message.body.startswith("Hi J Builder,")
    # Neither a unit nor a name: refused.
    refused = make(api, expect=400)
    assert refused == {"party_name": ["Choose a unit or enter a name."]}


def test_at_0017_05_edit_or_delete_it_while_unpaid(api, unit):
    made = make(api, rental_unit=unit.id)
    res = api.patch(
        f"{URL}{made['id']}/", {"lines": [line("Key replacement", "400.00")]}, format="json"
    )
    assert res.status_code == 200, res.json()
    assert res.json()["total"] == 400.0
    text = pdf_text(api.get(f"{URL}{made['id']}/pdf/"))
    assert "R 400.00" in text and "Call-out" not in text

    assert api.delete(f"{URL}{made['id']}/").status_code == 204
    assert not unit.invoices.exists()


def test_at_0017_06_mark_unpaid_from_the_invoices_page(api, units, unit):
    assert api.post("/api/bills/", bill_body(units), format="json").status_code == 201
    rent = RentSchedule.objects.create(
        realm=unit.realm,
        rental_unit=unit,
        amount=Decimal("8000"),
        issue_day=1,
        starts_on=date(2026, 12, 1),
    )
    make_rent_invoice(rent)
    make(api, rental_unit=unit.id)
    rows = {
        row["kind"]: row
        for row in api.get(URL, {"date_from": "2026-01-01"}).json()
        if row["rental_unit"] == unit.id
    }
    assert set(rows) == {"bill", "rent", "custom"}
    for row in rows.values():
        pay(api, row, "2026-12-03")
        res = api.post(f"{URL}{row['id']}/unpay/")
        assert res.status_code == 200, res.json()
        assert (res.json()["paid_on"], res.json()["transaction"]) == (None, None)


def test_at_0017_07_change_a_payment(api, unit):
    made = make(api, rental_unit=unit.id)
    pay(api, made, "2026-12-03")
    changed = pay(api, made, "2026-12-05")
    assert changed["paid_on"] == "2026-12-05"


def test_at_0017_08_a_paid_invoices_contents_stay_locked(api, unit):
    made = make(api, rental_unit=unit.id)
    rent = RentSchedule.objects.create(
        realm=unit.realm,
        rental_unit=unit,
        amount=Decimal("8000"),
        issue_day=1,
        starts_on=date(2026, 12, 1),
    )
    rent_invoice = make_rent_invoice(rent)
    edits = {made["id"]: {"lines": [line("Other", "1.00")]}, rent_invoice.id: {"amount": "1"}}
    for invoice_id, edit in edits.items():
        pay(api, {"id": invoice_id}, "2026-12-03")
        number = unit.invoices.get(pk=invoice_id).number
        refused = (
            f"Unit 24's invoice {number} is marked paid, and this would {{}} it. "
            "Mark it unpaid first."
        )
        res = api.patch(f"{URL}{invoice_id}/", edit, format="json")
        assert (res.status_code, res.json()) == (400, {"detail": refused.format("change")})
        res = api.delete(f"{URL}{invoice_id}/")
        assert (res.status_code, res.json()) == (400, {"detail": refused.format("remove")})

        assert api.post(f"{URL}{invoice_id}/unpay/").status_code == 200
        assert api.patch(f"{URL}{invoice_id}/", edit, format="json").status_code == 200
        assert unit.invoices.get(pk=invoice_id).total == Decimal("1.00")


def test_at_0017_09_bills_and_rent_cant_be_made_by_hand(api, unit):
    for kind in ("bill", "rent", None):
        body = {"kind": kind, "rental_unit": unit.id, "period": "2026-12-01", "lines": []}
        res = api.post(URL, body, format="json")
        assert res.status_code == 405, kind
    assert not unit.invoices.exists()
