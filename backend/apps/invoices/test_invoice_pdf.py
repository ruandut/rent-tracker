"""Invoice PDFs to send to tenants, and the invoice templates that say what's on them."""

import io

import pytest
from pypdf import PdfReader

from apps.invoices.models import InvoiceTemplate
from apps.invoices.test_invoices import bill_body, invoices
from apps.ledger.models import RentalUnit

TEMPLATES = "/api/invoice-templates/"
PAYMENT = {
    "from_name": "Sample Landlord",
    "from_address": "2 Sample Street\nGeorge",
    "email": "owner@example.com",
    "bank_name": "Sample Bank",
    "account_holder": "S Landlord",
    "account_number": "1234567890",
    "branch_code": "250655",
    "account_type": "Cheque",
    "footer": "Send proof of payment to owner@example.com.",
}


@pytest.fixture
def units(realm):
    house = RentalUnit.objects.create(
        realm=realm,
        name="House",
        address="12 Oak Street",
        tenant_name="Sam Sample",
        tenant_email="sam@example.com",
    )
    return house, RentalUnit.objects.create(realm=realm, name="Flat")


@pytest.fixture
def bill(api, units):
    res = api.post("/api/bills/", bill_body(units), format="json")
    assert res.status_code == 201, res.json()
    return res.json()


def default(api):
    return next(t for t in api.get(TEMPLATES).json() if t["is_default"])


def fill_default(api, **values):
    res = api.patch(f"{TEMPLATES}{default(api)['id']}/", {**PAYMENT, **values}, format="json")
    assert res.status_code == 200, res.json()
    return res.json()


def pdf_text(res) -> str:
    assert res.status_code == 200
    assert res["Content-Type"] == "application/pdf"
    reader = PdfReader(io.BytesIO(res.content))
    return "\n".join(page.extract_text() for page in reader.pages)


def test_at_0014_01_the_pdf_has_lines_totals_and_how_to_pay(api, bill):
    fill_default(api)
    house = invoices(api, bill)[0]
    res = api.get(f"/api/invoices/{house['id']}/pdf/")
    assert 'filename="Invoice 2026-11-01 House.pdf"' in res["Content-Disposition"]
    text = pdf_text(res)
    for expected in [
        "INVOICE",
        "Sample Landlord",
        "Sam Sample",
        "12 Oak Street",
        "sam@example.com",
        "2026-11-01",
        "20 December 2026",
        "November 2026 municipal bill",
        "Water Metered",
        "meter W1",
        "R 236.81",
        "Total due",
        "R 627.82",
        "Sample Bank",
        "1234567890",
        "250655",
        "Reference",
        "Please pay R 627.82 by 20 December 2026.",
        "Send proof of payment to owner@example.com.",
    ]:
        assert expected in text, expected


def test_at_0014_05_a_units_own_template_replaces_the_default(api, units, bill):
    _house, flat = units
    fill_default(api)
    res = api.post(
        TEMPLATES,
        {
            "name": "Flat",
            "rental_units": [flat.id],
            "from_name": "Flat Management",
            "bank_name": "Other Bank",
            "account_number": "555",
        },
        format="json",
    )
    assert res.status_code == 201, res.json()
    rows = {r["rental_unit_name"]: r for r in invoices(api, bill)}
    assert rows["Flat"]["template"]["name"] == "Flat"
    assert rows["House"]["template"]["name"] == "Default"
    flat_text = pdf_text(api.get(f"/api/invoices/{rows['Flat']['id']}/pdf/"))
    assert "Flat Management" in flat_text and "Other Bank" in flat_text
    assert "Sample Bank" not in flat_text
    house_text = pdf_text(api.get(f"/api/invoices/{rows['House']['id']}/pdf/"))
    assert "Sample Bank" in house_text
    # The owner's invoice always uses the default.
    assert rows["Owner"]["template"]["name"] == "Default"


def test_at_0014_02_without_bank_details_it_says_to_ask(api, bill):
    flat = invoices(api, bill)[1]
    assert flat["template"]["has_payment_details"] is False
    text = pdf_text(api.get(f"/api/invoices/{flat['id']}/pdf/"))
    assert "Ask for payment details." in text
    # A unit with no tenant name is billed by its own name.
    assert "Flat" in text


def test_at_0014_03_a_paid_invoice_says_paid(api, bill):
    flat = invoices(api, bill)[1]
    api.post(f"/api/invoices/{flat['id']}/pay/", {"paid_on": "2026-12-05"}, format="json")
    text = pdf_text(api.get(f"/api/invoices/{flat['id']}/pdf/"))
    assert "PAID" in text
    assert "Paid on 5 December 2026" in text
    assert "Please pay" not in text


def test_at_0014_04_the_owners_invoice_lists_its_journals(api, bill):
    owner = invoices(api, bill)[2]
    text = pdf_text(api.get(f"/api/invoices/{owner['id']}/pdf/"))
    assert "Owner's share" in text
    assert "Deposit" in text
    assert "dated 2026-11-11" in text


def test_at_0014_07_every_realm_starts_with_a_default(api, realm):
    templates = api.get(TEMPLATES).json()
    assert [(t["name"], t["is_default"], t["has_payment_details"]) for t in templates] == [
        ("Default", True, False)
    ]
    assert fill_default(api)["has_payment_details"] is True


def test_at_0014_06_a_unit_is_on_one_template_only(api, units):
    house, _flat = units
    first = {"name": "One", "rental_units": [house.id]}
    assert api.post(TEMPLATES, first, format="json").status_code == 201
    res = api.post(TEMPLATES, {"name": "Two", "rental_units": [house.id]}, format="json")
    assert res.status_code == 400
    assert "House already uses the One template" in str(res.json())


def test_at_0014_08_there_is_always_one_default(api):
    old = default(api)
    assert api.delete(f"{TEMPLATES}{old['id']}/").status_code == 400
    res = api.patch(f"{TEMPLATES}{old['id']}/", {"is_default": False}, format="json")
    assert res.status_code == 400
    new = api.post(TEMPLATES, {"name": "New", "is_default": True}, format="json").json()
    assert InvoiceTemplate.objects.get(pk=new["id"]).is_default
    assert not InvoiceTemplate.objects.get(pk=old["id"]).is_default
    assert api.delete(f"{TEMPLATES}{old['id']}/").status_code == 204


def test_at_0014_09_units_keep_their_tenant(api, units):
    house, _flat = units
    res = api.patch(f"/api/units/{house.id}/", {"tenant_name": "Alex Renter"}, format="json")
    assert res.status_code == 200, res.json()
    assert (res.json()["tenant_name"], res.json()["tenant_email"]) == (
        "Alex Renter",
        "sam@example.com",
    )
