"""George's two bill formats, read from the same month's bill.

The fixtures are the text of a real November 2026 tax invoice and detailed statement, with the
name, addresses, account, SG and meter numbers replaced. WM1001 is the house's water meter,
WM2002 the flat's; 11111111111 is a 20 A prepaid electricity meter and 22222222222 a 40 A one.
"""

from copy import deepcopy
from decimal import Decimal
from pathlib import Path

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile

from apps.bills.defaults import GEORGE
from apps.bills.models import BillTemplate, Meter
from apps.bills.pdf_reader import DETAILED_STATEMENT, TAX_INVOICE, read_bill
from apps.bills.test_pdf_reader import bill_pdf
from apps.ledger.models import RentalUnit
from apps.utilities.models import MunicipalCharge, UtilityReading

FIXTURES = Path(__file__).parent / "fixtures"
TAX = (FIXTURES / "george_tax_invoice.txt").read_text()
DETAILED = (FIXTURES / "george_detailed_statement.txt").read_text()
BOTH = pytest.mark.parametrize("text", [TAX, DETAILED], ids=["tax-invoice", "detailed"])

HOUSE, FLAT = 1, 2
OWNERS = {"WM1001": HOUSE, "WM2002": FLAT, "11111111111": HOUSE, "22222222222": FLAT}


def ruans_layout():
    """Rates and electricity are the owner's; everything else is split."""
    layout = deepcopy(GEORGE)
    for section in layout["sections"]:
        if section["key"] in ("rates", "electricity"):
            section["allocation"] = {"to": "owner"}
    return layout


def share(draft, unit=None, owner=False):
    return next(
        s for s in draft["units"] if s["owner"] == owner and (owner or s["rental_unit"] == unit)
    )


def total(lines):
    return sum((Decimal(line["amount_excl"]) + Decimal(line["vat"]) for line in lines), Decimal(0))


def water(lines):
    return {
        (line["meter_number"], line["charge_type"]): (line["amount_excl"], line["vat"])
        for line in lines
        if line["section"] == "water" and line["charge_type"] != "journal"
    }


def failed(draft):
    return [check["label"] for check in draft["checks"] if not check["ok"]]


@pytest.mark.parametrize(("text", "name"), [(TAX, TAX_INVOICE), (DETAILED, DETAILED_STATEMENT)])
def test_at_0012_05_the_format_is_told_from_the_text(text, name):
    draft = read_bill(text, GEORGE)
    assert draft["format"] == name
    assert failed(draft) == []


@BOTH
def test_at_0012_06_both_formats_read_the_same_header(text):
    assert read_bill(text, GEORGE)["values"] == {
        "account_number": "000000001234",
        "invoice_number": "202611/000000001234",
        "statement_date": "2026-11-24",
        "due_date": "2026-12-20",
        "opening_balance": "0.00",
        "stated_total": "5514.49",
        "amount_due": "14456.69",
    }


@BOTH
def test_at_0012_07_water_is_charged_to_each_meter(text):
    """The detailed statement prints these per meter; the tax invoice's tariff bands trace back
    to the same figures, to the cent."""
    lines = [line for s in read_bill(text, GEORGE, OWNERS)["units"] for line in s["lines"]]
    assert water(lines) == {
        ("WM1001", "basic"): ("162.09", "24.31"),
        ("WM1001", "rebate"): ("-130.80", "-19.62"),
        ("WM1001", "usage"): ("205.92", "30.89"),
        ("WM2002", "basic"): ("162.09", "24.31"),
        ("WM2002", "rebate"): ("-207.47", "-31.12"),
        ("WM2002", "usage"): ("1529.43", "229.41"),
    }
    usage = {line["meter_number"]: line["usage"] for line in lines if line["usage"]}
    assert usage == {"WM1001": "9", "WM2002": "51"}


@BOTH
def test_at_0012_08_electricity_is_the_40_amp_meters(text):
    lines = [line for s in read_bill(text, GEORGE, OWNERS)["units"] for line in s["lines"]]
    electricity = [
        line
        for line in lines
        if line["section"] == "electricity" and line["charge_type"] != "journal"
    ]
    assert [(line["meter_number"], line["amount_excl"], line["vat"]) for line in electricity] == [
        ("22222222222", "394.78", "59.22")
    ]


@BOTH
def test_at_0012_09_both_formats_split_the_same_way(text):
    draft = read_bill(text, ruans_layout(), OWNERS)
    assert [(s["rental_unit"], s["owner"]) for s in draft["units"]] == [
        (HOUSE, False),
        (FLAT, False),
        (None, True),
    ]
    assert total(share(draft, HOUSE)["lines"]) == Decimal("1059.05")
    assert total(share(draft, FLAT)["lines"]) == Decimal("2492.90")
    owner = share(draft, owner=True)["lines"]
    assert total(owner) == Decimal("10904.74")
    # Journals: the previous owner's balances moved over, and the water deposit.
    assert total([line for line in owner if line["charge_type"] == "journal"]) == Decimal("8942.20")
    assert {line["section"] for line in owner if line["charge_type"] != "journal"} == {
        "rates",
        "electricity",
    }
    assert failed(draft) == []


def test_at_0012_10_the_detailed_statement_itemises_rebates_and_journals():
    owner = share(read_bill(DETAILED, ruans_layout(), OWNERS), owner=True)["lines"]
    rates = [
        (line["charge_type"], line["description"], line["amount_excl"])
        for line in owner
        if line["section"] == "rates"
    ]
    assert rates == [
        ("journal", "Journal: Property Rates - Transfer of Ownership", "1459.88"),
        ("basic", "2801 - Residential", "1638.50"),
        ("rebate", "Rebate: Valuation Rebate", "-121.48"),
        ("rebate", "Rebate: Residential Legislative Rebate", "-8.48"),
    ]
    deposit = next(line for line in owner if "Deposit" in line["description"])
    assert (deposit["section"], deposit["charged_on"], deposit["amount_excl"]) == (
        "water",
        "2026-11-11",
        "4892.00",
    )


def test_at_0012_11_the_tax_invoices_journals_split_out_vat():
    owner = share(read_bill(TAX, ruans_layout(), OWNERS), owner=True)["lines"]
    journals = {
        line["description"]: (line["amount_excl"], line["vat"])
        for line in owner
        if line["charge_type"] == "journal"
    }
    # The same split the detailed statement prints.
    assert journals == {
        "Journal: Electricity Basic": ("929.17", "139.37"),
        "Journal: Property Rates": ("1459.88", "0.00"),
        "Journal: Sanitation Basic": ("665.21", "99.78"),
        "Journal: Waste Disposal": ("658.08", "98.71"),
        "Journal: Deposit: Water Metered": ("4892.00", "0.00"),
    }


def test_at_0012_12_untraceable_water_is_split_by_kl():
    broken = TAX.replace("R 75.12         R 11.27", "R 75.00         R 11.27")
    draft = read_bill(broken, GEORGE, OWNERS)
    assert any("Couldn't trace water to each meter" in label for label in failed(draft))
    lines = [line for s in draft["units"] for line in s["lines"]]
    # The account-wide rows, shared by kL and per meter as before.
    assert ("WM1001", "rebate") not in water(lines)
    metered = {
        line["meter_number"]: line["amount_excl"]
        for line in lines
        if line["description"] == "Water Metered"
    }
    assert metered == {"WM1001": "209.56", "WM2002": "1187.52"}


def test_at_0012_13_a_statement_that_doesnt_add_up_fails():
    draft = read_bill(DETAILED.replace("R 1,638.50", "R 1,638.00", 1), GEORGE)
    labels = failed(draft)
    assert any("excl plus VAT" in label for label in labels)
    assert any("sub total of: Property Rates" in label for label in labels)


def test_at_0012_17_one_unit_gets_what_its_allocation_names():
    layout = ruans_layout()
    refuse = next(s for s in layout["sections"] if s["key"] == "refuse")
    refuse["allocation"] = {"to": "unit", "rental_unit": FLAT}
    draft = read_bill(DETAILED, layout, OWNERS, units={HOUSE, FLAT})
    refuse_lines = [
        (s["rental_unit"], line["amount_excl"])
        for s in draft["units"]
        for line in s["lines"]
        if line["section"] == "refuse" and line["charge_type"] != "journal"
    ]
    assert refuse_lines == [(FLAT, "680.02")]


def test_at_0012_18_a_gone_unit_splits_instead():
    layout = ruans_layout()
    next(s for s in layout["sections"] if s["key"] == "refuse")["allocation"] = {
        "to": "unit",
        "rental_unit": 99,
    }
    draft = read_bill(DETAILED, layout, OWNERS, units={HOUSE, FLAT})
    assert any("no longer exists" in note for note in draft["notes"])
    refuse = [
        line["amount_excl"]
        for s in draft["units"]
        for line in s["lines"]
        if line["section"] == "refuse" and line["charge_type"] != "journal"
    ]
    assert refuse == ["340.01", "340.01"]


def test_at_0012_19_an_item_overrides_its_section():
    layout = deepcopy(GEORGE)
    water_section = next(s for s in layout["sections"] if s["key"] == "water")
    free = next(i for i in water_section["items"] if i["charge_type"] == "rebate")
    free["allocation"] = {"to": "owner"}
    draft = read_bill(DETAILED, layout, OWNERS)
    owner = share(draft, owner=True)["lines"]
    assert {line["amount_excl"] for line in owner if line["charge_type"] == "rebate"} == {
        "-207.47",
        "-130.80",
    }


def test_at_0012_20_journals_can_go_elsewhere():
    layout = deepcopy(GEORGE)
    rates = next(s for s in layout["sections"] if s["key"] == "rates")
    rates["items"].append(
        {"label": "Moved in", "charge_type": "journal", "allocation": {"to": "split"}}
    )
    draft = read_bill(DETAILED, layout, OWNERS)
    rates_journals = [
        (s["owner"], line["amount_excl"])
        for s in draft["units"]
        for line in s["lines"]
        if line["section"] == "rates" and line["charge_type"] == "journal"
    ]
    assert rates_journals == [(False, "729.94"), (False, "729.94")]


@pytest.fixture
def linked(realm):
    house = RentalUnit.objects.create(realm=realm, name="House")
    flat = RentalUnit.objects.create(realm=realm, name="Flat")
    for number, kind, unit in [
        ("WM1001", "water", house),
        ("WM2002", "water", flat),
        ("11111111111", "electricity", house),
        ("22222222222", "electricity", flat),
    ]:
        Meter.objects.create(realm=realm, number=number, kind=kind, rental_unit=unit)
    template = BillTemplate.objects.get(realm=realm, is_default=True)
    template.definition = ruans_layout()
    template.save()
    return house, flat, template


def test_at_0012_14_a_detailed_statement_saves_with_the_owners_share(api, linked):
    house, flat, template = linked
    file = SimpleUploadedFile("statement.pdf", bill_pdf(DETAILED))
    res = api.post(
        "/api/bills/read-pdf/", {"file": file, "template": template.id}, format="multipart"
    )
    assert res.status_code == 200, res.json()
    draft = res.json()
    assert draft["format"] == DETAILED_STATEMENT
    assert failed(draft) == []

    body = {
        "template": template.id,
        "period": draft["period"],
        **draft["values"],
        "units": draft["units"],
    }
    res = api.post("/api/bills/", body, format="json")
    assert res.status_code == 201, res.json()
    bill = res.json()
    assert (bill["total"], bill["journals"]) == (5514.49, 8942.2)
    assert {(s["rental_unit_name"], s["owner"], s["total"]) for s in bill["units"]} == {
        ("House", False, 1059.05),
        ("Flat", False, 2492.9),
        ("Owner", True, 10904.74),
    }

    # The owner's rates are a charge with no unit; journals make no rows at all.
    charges = {
        (c.rental_unit, c.category): c.amount for c in MunicipalCharge.objects.across_realms()
    }
    assert charges[None, "rates_taxes"] == Decimal("1508.54")
    assert charges[house, "refuse"] == Decimal("391.01")
    assert not any(c.amount > Decimal("4000") for c in MunicipalCharge.objects.across_realms())
    # Each unit's water usage and cost; electricity is the owner's, so no unit has a reading.
    readings = {
        (r.rental_unit, r.kind): (r.usage, r.cost) for r in UtilityReading.objects.across_realms()
    }
    assert readings == {
        (house, "water"): (Decimal("9.00"), Decimal("272.79")),
        (flat, "water"): (Decimal("51.00"), Decimal("1706.65")),
    }


def test_at_0012_21_usage_stays_with_the_unit_when_the_owner_pays(api, linked):
    house, flat, template = linked
    layout = ruans_layout()
    next(s for s in layout["sections"] if s["key"] == "water")["allocation"] = {"to": "owner"}
    draft = read_bill(
        DETAILED, layout, {"WM1001": house.id, "WM2002": flat.id, "22222222222": flat.id}
    )
    body = {
        "template": template.id,
        "period": draft["period"],
        **draft["values"],
        "units": draft["units"],
    }
    assert api.post("/api/bills/", body, format="json").status_code == 201
    readings = {
        (r.rental_unit, r.kind): (r.usage, r.cost) for r in UtilityReading.objects.across_realms()
    }
    assert readings == {
        (house, "water"): (Decimal("9.00"), Decimal("0.00")),
        (flat, "water"): (Decimal("51.00"), Decimal("0.00")),
    }
