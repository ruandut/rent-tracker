from datetime import date
from decimal import Decimal

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile

from apps.bills.models import Bill, BillTemplate
from apps.bills.serializers import TemplateDefinitionSerializer
from apps.ledger.models import RentalUnit
from apps.utilities.models import MunicipalCharge, UtilityReading

URL = "/api/bills/"


@pytest.fixture
def units(realm):
    return RentalUnit.objects.create(realm=realm, name="Main"), RentalUnit.objects.create(
        realm=realm, name="Flat"
    )


def line(section, excl, vat="0", **extra):
    return {"section": section, "amount_excl": excl, "vat": vat, **extra}


def body(units, **overrides):
    main, flat = units
    return {
        "template": BillTemplate.objects.across_realms().get(is_default=True).id,
        "period": "2026-10-23",
        "account_number": "1001",
        "stated_total": "1059.98",
        "raw_text": "the bill as it arrived",
        "units": [
            {
                "rental_unit": main.id,
                "lines": [
                    line("rates", "1000.00", description="Residential"),
                    line("rates", "-100.00", charge_type="rebate", description="Rebate"),
                    line("water", "100.00", "15.00", charge_type="basic", meter_number="W1"),
                    line(
                        "water",
                        "20.00",
                        "3.00",
                        charge_type="usage",
                        meter_number="W1",
                        meter_current="1428.000",
                        usage="14.000",
                    ),
                ],
            },
            {
                "rental_unit": flat.id,
                "lines": [line("electricity", "19.98", "2.00", charge_type="basic")],
            },
        ],
        **overrides,
    }


def test_at_0004_01_a_bill_splits_between_units_and_fills_both_tables(api, units):
    main, flat = units
    res = api.post(URL, body(units), format="json")
    assert res.status_code == 201, res.json()
    data = res.json()
    assert data["period"] == "2026-10-01"
    assert [unit["rental_unit_name"] for unit in data["units"]] == ["Main", "Flat"]
    assert [row["section"] for row in data["units"][0]["lines"]][:2] == ["rates", "rates"]
    assert data["total"] == pytest.approx(1059.98)
    assert data["units"][1]["total"] == pytest.approx(21.98)
    assert data["total_vat"] == pytest.approx(20)
    assert data["services"]["Water"]["usage"] == pytest.approx(14)

    water = UtilityReading.objects.across_realms().get(kind="water")
    assert (water.rental_unit, water.usage, water.cost) == (
        main,
        Decimal("14.00"),
        Decimal("138.00"),
    )
    assert water.meter_reading == Decimal("1428.00")
    assert water.bill_id == data["id"]

    # Prepaid electricity is billed with no usage: the row says unknown, not zero.
    electricity = UtilityReading.objects.across_realms().get(kind="electricity")
    assert (electricity.rental_unit, electricity.usage) == (flat, None)
    charge = MunicipalCharge.objects.across_realms().get()
    assert (charge.rental_unit, charge.amount) == (main, Decimal("900.00"))


def test_at_0004_02_any_number_of_units_share_a_bill(api, units, realm):
    third = RentalUnit.objects.create(realm=realm, name="Third")
    payload = body(units)
    payload["units"].append({"rental_unit": third.id, "lines": [line("water", "5.00")]})
    assert api.post(URL, payload, format="json").status_code == 201
    assert UtilityReading.objects.across_realms().filter(rental_unit=third).count() == 1


def test_at_0004_03_a_bill_needs_a_unit(api, units):
    assert api.post(URL, {**body(units), "units": []}, format="json").status_code == 400


def test_at_0004_04_a_unit_appears_once_on_a_bill(api, units):
    payload = body(units)
    payload["units"][1]["rental_unit"] = units[0].id
    res = api.post(URL, payload, format="json")
    assert res.status_code == 400
    assert "only appear once" in str(res.json())


def test_at_0004_05_a_bill_needs_an_account_number(api, units):
    assert api.post(URL, body(units, account_number=""), format="json").status_code == 400


def test_at_0004_14_a_unit_on_a_bill_cannot_be_deleted(api, units):
    api.post(URL, body(units), format="json")
    res = api.delete(f"/api/units/{units[0].id}/")
    assert res.status_code == 400
    assert "municipal bills" in res.json()["detail"]


def test_at_0004_08_two_meters_on_a_unit_add_up(api, units):
    payload = body(units)
    payload["units"] = [
        {
            "rental_unit": units[0].id,
            "lines": [
                line("water", "10", meter_number="W1", meter_current="10", usage="14"),
                line("water", "10", meter_number="W2", meter_current="20", usage="13"),
            ],
        }
    ]
    assert api.post(URL, payload, format="json").status_code == 201
    reading = UtilityReading.objects.across_realms().get()
    assert (reading.usage, reading.meter_reading) == (Decimal("27.00"), None)


def test_at_0004_09_editing_a_bill_updates_its_rows(api, units):
    main, flat = units
    bill = api.post(URL, body(units), format="json").json()
    charge_id = MunicipalCharge.objects.across_realms().get().id

    res = api.patch(
        f"{URL}{bill['id']}/",
        {
            "period": "2026-11-01",
            "units": [
                {
                    "rental_unit": main.id,
                    "lines": [line("rates", "750.00"), line("water", "10.00")],
                }
            ],
        },
        format="json",
    )

    assert res.status_code == 200, res.json()
    assert len(res.json()["units"]) == 1
    charge = MunicipalCharge.objects.across_realms().get()
    assert (charge.id, charge.amount) == (charge_id, Decimal("750.00"))
    assert charge.period.isoformat() == "2026-11-01"
    # The flat left the bill, so its electricity reading goes too.
    assert not UtilityReading.objects.across_realms().filter(rental_unit=flat).exists()


def test_at_0004_10_a_header_only_edit_keeps_the_units(api, units):
    bill = api.post(URL, body(units), format="json").json()
    res = api.patch(f"{URL}{bill['id']}/", {"notes": "paid"}, format="json")
    assert res.status_code == 200, res.json()
    assert len(res.json()["units"]) == 2
    assert UtilityReading.objects.across_realms().count() == 2


def test_at_0004_11_deleting_a_bill_removes_only_its_rows(api, units, realm):
    main, _ = units
    manual = UtilityReading.objects.create(
        realm=realm, rental_unit=main, kind="electricity", period=date(2026, 1, 1), usage=5
    )
    bill = api.post(URL, body(units), format="json").json()
    assert api.delete(f"{URL}{bill['id']}/").status_code == 204
    assert list(UtilityReading.objects.across_realms()) == [manual]
    assert not MunicipalCharge.objects.across_realms().exists()


def test_at_0004_12_a_reading_typed_by_hand_is_never_overwritten(api, units, realm):
    main, _ = units
    manual = UtilityReading.objects.create(
        realm=realm, rental_unit=main, kind="water", period=date(2026, 10, 1), usage=5
    )
    res = api.post(URL, body(units), format="json")
    assert res.status_code == 400
    assert "already has water logged" in res.json()["detail"]
    # The failed save rolls back whole: no half-written bill.
    assert not Bill.objects.across_realms().exists()
    manual.refresh_from_db()
    assert manual.usage == 5


def test_at_0004_13_a_bills_rows_change_only_on_the_bill(api, units):
    api.post(URL, body(units), format="json")
    reading = UtilityReading.objects.across_realms().get(kind="water")
    charge = MunicipalCharge.objects.across_realms().get()
    assert api.patch(f"/api/readings/{reading.id}/", {"usage": "1"}).status_code == 400
    assert api.delete(f"/api/readings/{reading.id}/").status_code == 400
    assert api.delete(f"/api/charges/{charge.id}/").status_code == 400


def test_at_0004_06_one_bill_per_account_and_month(api, units):
    assert api.post(URL, body(units), format="json").status_code == 201
    res = api.post(URL, body(units, period="2026-10-02"), format="json")
    assert res.status_code == 400
    assert "already a bill" in str(res.json())


def test_at_0004_07_usage_only_on_metered_services(api, units):
    payload = body(units)
    payload["units"][0]["lines"] = [line("rates", "10", usage="4")]
    assert api.post(URL, payload, format="json").status_code == 400


def test_the_list_leaves_out_lines_and_raw_content(api, units):
    api.post(URL, body(units), format="json")
    api.post(URL, body(units, period="2026-03-01"), format="json")
    rows = api.get(URL, {"date_from": "2026-10-15"}).json()
    assert [row["period"] for row in rows] == ["2026-10-01"]
    assert "raw_text" not in rows[0]
    assert "lines" not in rows[0]["units"][0]
    assert rows[0]["services"]["Property rates"]["total"] == pytest.approx(900)


def test_at_0004_15_the_unit_filter_shows_that_units_share(api, units):
    main, flat = units
    api.post(URL, body(units), format="json")
    only_main = {**body(units, period="2026-03-01"), "units": body(units)["units"][:1]}
    api.post(URL, only_main, format="json")
    rows = api.get(URL, {"unit": flat.id}).json()
    assert [row["period"] for row in rows] == ["2026-10-01"]
    assert rows[0]["total"] == pytest.approx(21.98)
    assert list(rows[0]["services"]) == ["Electricity"]
    # The filter narrows the money, not the record of who shares the bill.
    assert len(rows[0]["units"]) == 2


def test_at_0004_16_the_original_file_is_kept(api, units):
    bill = api.post(URL, body(units), format="json").json()
    url = f"{URL}{bill['id']}/attachment/"
    assert api.get(url).status_code == 404

    upload = SimpleUploadedFile("bill.PDF", b"%PDF-1", content_type="text/html")
    assert api.post(url, {"file": upload}, format="multipart").status_code == 204

    detail = api.get(f"{URL}{bill['id']}/").json()
    assert detail["attachment"] == {
        "filename": "bill.PDF",
        "content_type": "application/pdf",
        "size": 6,
    }
    res = api.get(url)
    assert res.content == b"%PDF-1"
    assert res["Content-Type"] == "application/pdf"
    assert res["Content-Disposition"].startswith("attachment")

    assert api.delete(url).status_code == 204
    assert api.get(f"{URL}{bill['id']}/").json()["attachment"] is None


def test_at_0004_17_only_pdfs_and_images_are_kept(api, units):
    bill = api.post(URL, body(units), format="json").json()
    upload = SimpleUploadedFile("run.exe", b"MZ")
    res = api.post(f"{URL}{bill['id']}/attachment/", {"file": upload}, format="multipart")
    assert res.status_code == 400


def custom_definition():
    """A municipality that bills a levy and a stormwater charge, with its own fields."""
    return {
        "bill_fields": [
            {"key": "account_number", "label": "Customer ref", "type": "text", "required": True},
            {"key": "ward", "label": "Ward", "type": "number", "required": True},
        ],
        "sections": [
            {
                "key": "levy",
                "label": "City levy",
                "destination": "levy",
                "fields": [
                    {"key": "vat", "label": "VAT", "type": "money"},
                    {"key": "zone", "label": "Zone", "type": "text", "required": True},
                ],
                "items": [{"label": "Levy", "charge_type": "basic"}],
            },
            {
                "key": "stormwater",
                "label": "Stormwater",
                "destination": "none",
                "fields": [],
                "items": [],
            },
        ],
    }


def custom_template(realm):
    definition = TemplateDefinitionSerializer(data=custom_definition())
    definition.is_valid(raise_exception=True)
    return BillTemplate.objects.update_or_create(
        realm=realm, name="Other city", defaults={"definition": definition.validated_data}
    )[0]


def custom_body(units, **overrides):
    return {
        "template": custom_template(units[0].realm).id,
        "period": "2026-10-01",
        "account_number": "A1",
        "extra": {"ward": "3"},
        "units": [
            {
                "rental_unit": units[0].id,
                "lines": [
                    line("levy", "100.00", "15.00", extra={"zone": "B"}),
                    line("stormwater", "50.00"),
                ],
            }
        ],
        **overrides,
    }


def test_at_0004_18_george_is_the_default_template(api, realm):
    custom_template(realm)
    templates = api.get("/api/bill-templates/").json()
    assert [t["is_default"] for t in templates] == [True, False]
    definition = templates[0]["definition"]
    assert [s["key"] for s in definition["sections"]] == [
        "rates",
        "refuse",
        "sanitation",
        "electricity",
        "water",
        "other",
    ]
    electricity = definition["sections"][3]
    assert {"label": "Amperage", "charge_type": "capacity", "allocation": None} in electricity[
        "items"
    ]
    assert electricity["allocation"] == {"to": "split"}


def test_at_0004_19_a_custom_template_keeps_its_values_and_routes_lines(api, units):
    res = api.post(URL, custom_body(units), format="json")
    assert res.status_code == 201, res.json()
    data = res.json()
    assert data["template_name"] == "Other city"
    assert data["extra"] == {"ward": "3"}
    assert data["units"][0]["lines"][0]["extra"] == {"zone": "B"}
    assert data["services"]["Stormwater"]["total"] == pytest.approx(50)
    # The levy lands in its table; stormwater is set to stay on the bill only.
    charge = MunicipalCharge.objects.across_realms().get()
    assert (charge.category, charge.amount) == ("levy", Decimal("115.00"))


def test_at_0004_20_required_fields_are_required(api, units):
    assert api.post(URL, custom_body(units, extra={}), format="json").status_code == 400
    payload = custom_body(units)
    payload["units"][0]["lines"][0]["extra"] = {}
    assert api.post(URL, payload, format="json").status_code == 400


def test_at_0004_21_values_must_match_their_type(api, units):
    res = api.post(URL, custom_body(units, extra={"ward": "three"}), format="json")
    assert res.status_code == 400
    assert "Ward" in str(res.json())


def test_at_0004_22_unknown_values_are_dropped(api, units):
    res = api.post(URL, custom_body(units, extra={"ward": "3", "nope": "x"}), format="json")
    assert res.json()["extra"] == {"ward": "3"}


def test_at_0004_23_a_line_uses_a_section_of_its_template(api, units):
    payload = custom_body(units)
    payload["units"][0]["lines"] = [line("water", "1")]
    assert api.post(URL, payload, format="json").status_code == 400


def test_at_0004_24_editing_a_template_leaves_logged_bills_alone(api, units):
    bill = api.post(URL, custom_body(units), format="json").json()
    template = BillTemplate.objects.across_realms().get(pk=bill["template"])
    changed = custom_definition()
    changed["sections"] = changed["sections"][1:]
    res = api.patch(f"/api/bill-templates/{template.id}/", {"definition": changed}, format="json")
    assert res.status_code == 200, res.json()

    detail = api.get(f"{URL}{bill['id']}/").json()
    assert [s["key"] for s in detail["layout"]["sections"]] == ["levy", "stormwater"]
    res = api.patch(
        f"{URL}{bill['id']}/",
        {
            "units": [
                {"rental_unit": units[0].id, "lines": [line("levy", "1", extra={"zone": "B"})]}
            ]
        },
        format="json",
    )
    assert res.status_code == 200, res.json()


def test_at_0004_25_a_bill_keeps_its_template(api, units, realm):
    bill = api.post(URL, body(units), format="json").json()
    other = custom_template(realm)
    res = api.patch(f"{URL}{bill['id']}/", {"template": other.id}, format="json")
    assert res.status_code == 200
    assert res.json()["template"] == bill["template"]


def test_at_0004_26_deleting_a_template_keeps_its_bills(api, units):
    bill = api.post(URL, custom_body(units), format="json").json()
    assert api.delete(f"/api/bill-templates/{bill['template']}/").status_code == 204
    detail = api.get(f"{URL}{bill['id']}/").json()
    assert detail["template"] is None
    assert detail["template_name"] == "Other city"
    assert detail["units"][0]["lines"][0]["extra"] == {"zone": "B"}


def test_at_0004_27_the_default_template_cannot_be_deleted(api):
    default = BillTemplate.objects.across_realms().get(is_default=True)
    assert api.delete(f"/api/bill-templates/{default.id}/").status_code == 400


def test_at_0004_28_one_default_template_at_a_time(api):
    old = BillTemplate.objects.across_realms().get(is_default=True)
    res = api.post(
        "/api/bill-templates/",
        {"name": "New", "is_default": True, "definition": custom_definition()},
        format="json",
    )
    assert res.status_code == 201, res.json()
    old.refresh_from_db()
    assert not old.is_default


def test_at_0004_30_there_is_always_a_default_template(api, realm):
    default = BillTemplate.objects.in_realm(realm).get()
    url = f"/api/bill-templates/{default.id}/"
    res = api.patch(url, {"is_default": False}, format="json")
    assert res.status_code == 400
    assert "Make another template the default instead" in res.json()["is_default"][0]
    default.refresh_from_db()
    assert default.is_default


def test_a_realm_that_lost_its_default_gets_one_back(api, realm):
    BillTemplate.objects.in_realm(realm).update(is_default=False)
    body = {"name": "New", "definition": custom_definition()}
    assert api.post("/api/bill-templates/", body, format="json").json()["is_default"]
    body["name"] = "Newer"
    assert not api.post("/api/bill-templates/", body, format="json").json()["is_default"]


@pytest.mark.parametrize(
    "change",
    [
        lambda d: d["bill_fields"].pop(0),
        lambda d: d["bill_fields"].append(dict(d["bill_fields"][0])),
        lambda d: d["sections"].clear(),
        lambda d: d["sections"].append(dict(d["sections"][0])),
        lambda d: d["sections"][0]["fields"].__setitem__(
            0, {"key": "vat", "label": "V", "type": "text"}
        ),
        lambda d: d["sections"][0].__setitem__("destination", "somewhere"),
    ],
)
def test_at_0004_29_broken_templates_are_refused(api, change):
    definition = custom_definition()
    change(definition)
    res = api.post("/api/bill-templates/", {"name": "Bad", "definition": definition}, format="json")
    assert res.status_code == 400


def owner_share(*lines):
    return {"owner": True, "rental_unit": None, "lines": list(lines)}


def test_at_0012_01_the_owner_has_a_share_of_its_own(api, units):
    data = body(units, stated_total="2059.98")
    data["units"].append(owner_share(line("rates", "1000.00", description="Owner's rates")))
    res = api.post(URL, data, format="json")
    assert res.status_code == 201, res.json()
    owner = next(share for share in res.json()["units"] if share["owner"])
    assert (owner["rental_unit"], owner["rental_unit_name"], owner["total"]) == (
        None,
        "Owner",
        1000,
    )
    charge = MunicipalCharge.objects.across_realms().get(rental_unit=None)
    assert (charge.category, charge.amount) == ("rates_taxes", Decimal("1000.00"))
    listed = api.get("/api/charges/").json()
    assert {row["rental_unit_name"] for row in listed} == {"Main", "Owner"}


@pytest.mark.parametrize(
    ("shares", "message"),
    [
        ([owner_share(), owner_share()], "only one owner's share"),
        ([{"owner": True, "rental_unit": "main", "lines": []}], "can't also be a unit's"),
        ([{"rental_unit": None, "lines": []}], "Pick a unit"),
    ],
)
def test_at_0012_02_owner_shares_are_checked(api, units, shares, message):
    for share in shares:
        if share["rental_unit"] == "main":
            share["rental_unit"] = units[0].id
    data = body(units)
    data["units"] = shares
    res = api.post(URL, data, format="json")
    assert res.status_code == 400
    assert message in str(res.json())


def test_at_0012_16_journals_are_counted_apart_from_the_month(api, units):
    data = body(units)
    data["units"].append(
        owner_share(line("water", "4892.00", charge_type="journal", charged_on="2026-11-11"))
    )
    res = api.post(URL, data, format="json")
    assert res.status_code == 201, res.json()
    bill = res.json()
    assert (bill["total"], bill["journals"]) == (1059.98, 4892)
    owner = next(share for share in bill["units"] if share["owner"])
    assert owner["lines"][0]["charged_on"] == "2026-11-11"
    listed = api.get(URL).json()[0]
    assert (listed["total"], listed["journals"]) == (1059.98, 4892)
    # Journals aren't the month's usage or charges.
    assert not MunicipalCharge.objects.across_realms().filter(amount=Decimal("4892.00")).exists()
    assert UtilityReading.objects.across_realms().get(kind="water").cost == Decimal("138.00")


def test_at_0012_03_templates_say_where_charges_go(api, units):
    definition = custom_definition()
    definition["sections"][0]["allocation"] = {"to": "unit", "rental_unit": units[1].id}
    definition["sections"][0]["items"][0]["allocation"] = {"to": "owner", "rental_unit": 5}
    res = api.post(
        "/api/bill-templates/", {"name": "Routed", "definition": definition}, format="json"
    )
    assert res.status_code == 201, res.json()
    sections = res.json()["definition"]["sections"]
    assert sections[0]["allocation"] == {"to": "unit", "rental_unit": units[1].id}
    # A unit only matters when it's the target.
    assert sections[0]["items"][0]["allocation"] == {"to": "owner"}
    # Left out, a section is split and an item follows its section.
    assert sections[1]["allocation"] == {"to": "split"}


@pytest.mark.parametrize(
    "allocation",
    [{"to": "unit"}, {"to": "unit", "rental_unit": 999999}, {"to": "landlord"}],
)
def test_at_0012_04_broken_allocations_are_refused(api, allocation):
    definition = custom_definition()
    definition["sections"][0]["allocation"] = allocation
    res = api.post("/api/bill-templates/", {"name": "Bad", "definition": definition}, format="json")
    assert res.status_code == 400
