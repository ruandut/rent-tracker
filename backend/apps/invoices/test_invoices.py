"""Invoices made from bills, and marking them paid."""

from datetime import date
from decimal import Decimal

import pytest

from apps.bills.models import BillTemplate
from apps.invoices.models import Invoice
from apps.ledger.models import PaymentMethod, RentalUnit, Transaction

URL = "/api/invoices/"


@pytest.fixture
def units(realm):
    return (
        RentalUnit.objects.create(realm=realm, name="House"),
        RentalUnit.objects.create(realm=realm, name="Flat"),
    )


def line(section, excl, vat="0", **extra):
    return {"section": section, "amount_excl": excl, "vat": vat, **extra}


def bill_body(units, **overrides):
    house, flat = units
    return {
        "template": BillTemplate.objects.across_realms().get(is_default=True).id,
        "period": "2026-11-01",
        "account_number": "1001",
        "due_date": "2026-12-20",
        "units": [
            {
                "rental_unit": house.id,
                "lines": [
                    line("refuse", "340.01", "51.00", description="Refuse"),
                    line(
                        "water",
                        "205.92",
                        "30.89",
                        charge_type="usage",
                        description="Water Metered",
                        meter_number="W1",
                        usage="9.000",
                    ),
                ],
            },
            {"rental_unit": flat.id, "lines": [line("refuse", "340.01", "51.00")]},
            {
                "owner": True,
                "rental_unit": None,
                "lines": [
                    line("rates", "1508.54", description="Property Rates"),
                    line(
                        "water",
                        "4892.00",
                        charge_type="journal",
                        description="Deposit",
                        charged_on="2026-11-11",
                    ),
                ],
            },
        ],
        **overrides,
    }


@pytest.fixture
def bill(api, units):
    res = api.post("/api/bills/", bill_body(units), format="json")
    assert res.status_code == 201, res.json()
    return res.json()


def invoices(api, bill):
    return api.get(URL, {"bill": bill["id"]}).json()


def test_at_0013_01_saving_a_bill_invoices_each_unit_and_the_owner(api, bill):
    rows = invoices(api, bill)
    assert [(r["number"], r["rental_unit_name"], r["owner"], r["total"]) for r in rows] == [
        ("2026-11-01", "House", False, 627.82),
        ("2026-11-02", "Flat", False, 391.01),
        ("2026-11-03", "Owner", True, 6400.54),
    ]
    house = rows[0]
    assert (house["due_on"], house["paid_on"], house["amount_excl"], house["vat"]) == (
        "2026-12-20",
        None,
        545.93,
        81.89,
    )
    assert house["lines"][1] == {
        "section": "Water",
        "charge_type": "usage",
        "description": "Water Metered",
        "charged_on": None,
        "meter_number": "W1",
        "usage": "9",
        "usage_unit": "kL",
        "amount_excl": "205.92",
        "vat": "30.89",
        "total": "236.81",
    }
    # Lines follow the bill's section order: rates before water.
    assert [line["description"] for line in rows[2]["lines"]] == ["Property Rates", "Deposit"]
    assert rows[2]["lines"][1]["charged_on"] == "2026-11-11"


def test_at_0013_02_invoices_add_up_to_the_amount_due(api, bill):
    total = sum(Decimal(str(r["total"])) for r in invoices(api, bill))
    saved = api.get(f"/api/bills/{bill['id']}/").json()
    assert total == Decimal(str(saved["total"])) + Decimal(str(saved["journals"]))


def test_at_0013_04_editing_the_bill_updates_unpaid_invoices(api, units, bill):
    before = {r["rental_unit_name"]: r for r in invoices(api, bill)}
    body = bill_body(units)
    body["units"][1]["lines"][0]["amount_excl"] = "400.00"
    res = api.patch(f"/api/bills/{bill['id']}/", body, format="json")
    assert res.status_code == 200, res.json()
    after = {r["rental_unit_name"]: r for r in invoices(api, bill)}
    assert (after["Flat"]["id"], after["Flat"]["number"]) == (
        before["Flat"]["id"],
        before["Flat"]["number"],
    )
    assert after["Flat"]["total"] == 451


def test_at_0013_05_a_share_taken_off_loses_its_unpaid_invoice(api, units, bill):
    body = bill_body(units)
    del body["units"][1]
    assert api.patch(f"/api/bills/{bill['id']}/", body, format="json").status_code == 200
    assert [r["rental_unit_name"] for r in invoices(api, bill)] == ["House", "Owner"]
    # Its number isn't reused by the next new invoice.
    body = bill_body(units)
    assert api.patch(f"/api/bills/{bill['id']}/", body, format="json").status_code == 200
    assert {r["rental_unit_name"]: r["number"] for r in invoices(api, bill)}["Flat"] == "2026-11-02"


def test_at_0013_03_a_share_with_no_lines_gets_no_invoice(api, units):
    body = bill_body(units)
    body["units"][1]["lines"] = []
    bill = api.post("/api/bills/", body, format="json").json()
    assert [r["rental_unit_name"] for r in invoices(api, bill)] == ["House", "Owner"]


def pay(api, invoice, **body):
    return api.post(f"{URL}{invoice['id']}/pay/", body, format="json")


def test_at_0013_07_marking_paid_and_unpaid(api, realm, units, bill):
    flat = invoices(api, bill)[1]
    bank = PaymentMethod.objects.create(realm=realm, name="Bank")
    tx = Transaction.objects.create(
        realm=realm,
        kind="income",
        amount=Decimal("391.01"),
        date=date(2026, 12, 1),
        description="Flat utilities",
        payment_method=bank,
        rental_unit=units[1],
    )
    res = pay(api, flat, paid_on="2026-12-01", transaction=tx.id)
    assert res.status_code == 200, res.json()
    assert (res.json()["paid_on"], res.json()["transaction"]) == ("2026-12-01", tx.id)
    assert res.json()["transaction_description"] == "01 Dec 2026 · R 391.01 · Flat utilities"
    assert api.get(URL, {"status": "paid"}).json()[0]["id"] == flat["id"]

    res = api.post(f"{URL}{flat['id']}/unpay/")
    assert (res.json()["paid_on"], res.json()["transaction"]) == (None, None)
    assert api.get(URL, {"status": "paid"}).json() == []


def test_at_0013_08_paid_today_by_default(api, bill):
    res = pay(api, invoices(api, bill)[0])
    assert res.json()["paid_on"] == date.today().isoformat()


def test_at_0013_09_a_paid_invoice_cannot_change(api, units, bill):
    flat = invoices(api, bill)[1]
    pay(api, flat)
    body = bill_body(units)
    body["units"][1]["lines"][0]["amount_excl"] = "400.00"
    res = api.patch(f"/api/bills/{bill['id']}/", body, format="json")
    assert res.status_code == 400
    assert "Flat's invoice 2026-11-02 is marked paid" in res.json()["detail"]
    # Rolled back: the bill and the invoice are as they were.
    assert invoices(api, bill)[1]["total"] == 391.01
    saved = api.get(f"/api/bills/{bill['id']}/").json()
    flat_share = next(s for s in saved["units"] if s["rental_unit_name"] == "Flat")
    assert flat_share["total"] == 391.01

    del body["units"][1]
    res = api.patch(f"/api/bills/{bill['id']}/", body, format="json")
    assert res.status_code == 400
    assert "would remove it" in res.json()["detail"]


def test_at_0013_10_the_rest_of_the_bill_can_still_change(api, units, bill):
    pay(api, invoices(api, bill)[1])
    body = bill_body(units, notes="Checked")
    body["units"][0]["lines"][0]["amount_excl"] = "300.00"
    res = api.patch(f"/api/bills/{bill['id']}/", body, format="json")
    assert res.status_code == 200, res.json()
    assert invoices(api, bill)[0]["total"] == 587.81


def test_at_0013_11_a_bill_with_a_paid_invoice_stays(api, bill):
    owner = invoices(api, bill)[2]
    pay(api, owner)
    res = api.delete(f"/api/bills/{bill['id']}/")
    assert res.status_code == 400
    assert "Owner's invoice 2026-11-03 is marked paid" in res.json()["detail"]
    api.post(f"{URL}{owner['id']}/unpay/")
    assert api.delete(f"/api/bills/{bill['id']}/").status_code == 204
    assert not Invoice.objects.across_realms().exists()


def test_at_0013_12_older_bills_can_have_invoices_made(api, bill):
    Invoice.objects.across_realms().delete()
    res = api.post(f"/api/bills/{bill['id']}/invoices/")
    assert res.status_code == 201, res.json()
    assert [r["number"] for r in res.json()] == ["2026-11-01", "2026-11-02", "2026-11-03"]
    # Running it again changes nothing.
    again = api.post(f"/api/bills/{bill['id']}/invoices/").json()
    assert [r["id"] for r in again] == [r["id"] for r in res.json()]


def test_at_0013_06_numbers_run_per_month(api, units, bill):
    later = api.post("/api/bills/", bill_body(units, period="2026-12-01"), format="json").json()
    assert [r["number"] for r in invoices(api, later)] == ["2026-12-01", "2026-12-02", "2026-12-03"]


def test_at_0013_14_the_list_filters_by_bill_status_and_owner(api, units, bill):
    house, _flat = units
    assert [r["rental_unit_name"] for r in api.get(URL, {"owner": "true"}).json()] == ["Owner"]
    assert [r["rental_unit_name"] for r in api.get(URL, {"unit": house.id}).json()] == ["House"]
    assert len(api.get(URL, {"status": "unpaid"}).json()) == 3
    assert api.get(URL, {"date_from": "2027-01-01"}).json() == []
    assert api.get(URL, {"bill": "x"}).status_code == 400


@pytest.mark.parametrize("method", ["post", "patch", "put", "delete"])
def test_at_0013_13_invoices_change_only_through_their_bill(api, bill, method):
    invoice = invoices(api, bill)[0]
    path = URL if method == "post" else f"{URL}{invoice['id']}/"
    res = getattr(api, method)(path, {"total": "1.00"}, format="json")
    assert res.status_code == 405
    assert api.get(f"{URL}{invoice['id']}/").json()["total"] == 627.82
