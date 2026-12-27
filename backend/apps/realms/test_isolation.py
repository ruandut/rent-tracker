"""No endpoint shows, changes or links to another realm's data."""

from datetime import date
from decimal import Decimal

import pytest
from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile

from apps.bills.models import Bill, BillPayment, BillTemplate, Meter
from apps.bills.test_pdf_reader import STATEMENT, bill_pdf
from apps.invoices.models import CombinedShare, Invoice, InvoiceTemplate, RentSchedule
from apps.invoices.rent import make_rent_invoice
from apps.ledger.models import Beneficiary, PaymentMethod, RentalUnit, Tag, Transaction
from apps.notifications.models import DeliverySettings, SummarySchedule
from apps.realms.models import RealmMembership
from apps.realms.services import create_realm
from apps.utilities.models import MunicipalCharge, UtilityReading
from conftest import client_for


@pytest.fixture
def theirs(db):
    """Someone else's realm with one of everything in it."""
    other = get_user_model().objects.create_user("other", password="pw")
    realm = create_realm(other, "Their realm")
    unit = RentalUnit.objects.create(realm=realm, name="Their unit")
    bank = PaymentMethod.objects.create(
        realm=realm, name="Their bank", opening_balance=Decimal("5000")
    )
    savings = PaymentMethod.objects.create(realm=realm, name="Their savings")
    payee = Beneficiary.objects.create(realm=realm, name="Their payee")
    tag = Tag.objects.get(realm=realm, name="maintenance")
    tx = Transaction.objects.create(
        realm=realm,
        kind="income",
        amount=Decimal("700"),
        date=date.today(),
        description="Their rent",
        payment_method=bank,
        rental_unit=unit,
    )
    template = BillTemplate.objects.get(realm=realm, is_default=True)
    res = client_for(other).post(
        "/api/bills/",
        {
            "template": template.id,
            "period": "2026-10-01",
            "account_number": "1001",
            "units": [
                {
                    "rental_unit": unit.id,
                    "lines": [{"section": "water", "amount_excl": "50", "usage": "4"}],
                }
            ],
        },
        format="json",
    )
    assert res.status_code == 201, res.json()
    reading = UtilityReading.objects.create(
        realm=realm, rental_unit=unit, kind="electricity", period=date(2026, 9, 1), usage=10
    )
    charge = MunicipalCharge.objects.create(
        realm=realm, rental_unit=unit, category="levy", period=date(2026, 9, 1), amount=10
    )
    schedule = SummarySchedule.objects.create(
        realm=realm,
        name="Theirs",
        channel="email",
        recipient="them@example.com",
        frequency="monthly",
        start_at="2030-01-01T08:00:00Z",
    )
    # The same number as a meter on the sample bill PDF.
    meter = Meter.objects.create(realm=realm, kind="water", number="BX1", rental_unit=unit)
    settings = DeliverySettings.load(realm)
    settings.smtp_host = "their.mail"
    settings.save()
    rent = RentSchedule.objects.create(
        realm=realm,
        rental_unit=unit,
        amount=Decimal("900"),
        issue_day=1,
        starts_on=date(2026, 10, 1),
    )
    make_rent_invoice(rent.id, date(2026, 10, 1))
    template_of_theirs = InvoiceTemplate.objects.get(realm=realm)
    custom = Invoice.objects.create(
        realm=realm,
        kind="custom",
        rental_unit=unit,
        template=template_of_theirs,
        number="2026-10-09",
        period=date(2026, 10, 1),
        issued_on=date(2026, 10, 2),
        total=Decimal("50"),
        paid_on=date(2026, 10, 3),
    )
    # A share of their bill waiting for a rent invoice, as if they combined charges.
    CombinedShare.objects.create(realm=realm, bill=Bill.objects.get(realm=realm), rental_unit=unit)
    return {
        "user": other,
        "realm": realm,
        "units": unit,
        "payment-methods": bank,
        "savings": savings,
        "beneficiaries": payee,
        "tags": tag,
        "transactions": tx,
        "bill-templates": template,
        "bills": Bill.objects.get(realm=realm),
        "readings": reading,
        "charges": charge,
        "notifications/schedules": schedule,
        "meters": meter,
        "invoices": Invoice.objects.get(realm=realm, kind="bill"),
        "rent-invoices": Invoice.objects.get(realm=realm, kind="rent"),
        "rent-schedules": rent,
        "invoice-templates": template_of_theirs,
        "custom-invoices": custom,
    }


RESOURCES = [
    "units",
    "payment-methods",
    "beneficiaries",
    "tags",
    "transactions",
    "bill-templates",
    "bills",
    "readings",
    "charges",
    "notifications/schedules",
    "meters",
    "invoice-templates",
    "rent-schedules",
]


@pytest.mark.parametrize("resource", RESOURCES)
def test_at_0006_33_lists_hide_other_realms(api, theirs, resource):
    res = api.get(f"/api/{resource}/", {"date_from": "2000-01-01"})
    assert res.status_code == 200
    ids = {row["id"] for row in res.json()}
    assert theirs[resource].id not in ids
    # Sanity check: the other realm does see its own row through the same endpoint.
    mine = client_for(theirs["user"]).get(f"/api/{resource}/", {"date_from": "2000-01-01"})
    assert theirs[resource].id in {row["id"] for row in mine.json()}


@pytest.mark.parametrize("resource", RESOURCES)
@pytest.mark.parametrize("method", ["get", "patch", "delete"])
def test_at_0006_34_other_realms_rows_are_not_found(api, theirs, resource, method):
    row = theirs[resource]
    res = getattr(api, method)(f"/api/{resource}/{row.id}/", {}, format="json")
    assert res.status_code == 404
    assert type(row).objects.filter(pk=row.pk).exists()


def test_other_realms_invoices_are_hidden_and_not_found(api, theirs):
    invoice = theirs["invoices"]
    listed = api.get("/api/invoices/", {"date_from": "2000-01-01"}).json()
    assert invoice.id not in {row["id"] for row in listed}
    assert api.get("/api/invoices/", {"bill": invoice.bill_id}).json() == []
    assert api.get(f"/api/invoices/{invoice.id}/").status_code == 404
    assert api.get(f"/api/invoices/{invoice.id}/pdf/").status_code == 404
    for action in ("pay", "unpay"):
        assert api.post(f"/api/invoices/{invoice.id}/{action}/", {}).status_code == 404
    assert api.post(f"/api/bills/{invoice.bill_id}/invoices/").status_code == 404
    invoice.refresh_from_db()
    assert invoice.paid_on is None
    # Their own client sees it, through the same endpoints.
    theirs_api = client_for(theirs["user"])
    assert theirs_api.get(f"/api/invoices/{invoice.id}/").status_code == 200


def test_invoice_templates_cannot_take_other_realms_units(api, theirs):
    body = {"name": "Mine", "rental_units": [theirs["units"].id]}
    assert api.post("/api/invoice-templates/", body, format="json").status_code == 400


def test_invoices_cannot_be_paid_with_other_realms_transactions(api, realm, theirs):
    unit = RentalUnit.objects.create(realm=realm, name="Mine")
    template = BillTemplate.objects.get(realm=realm, is_default=True)
    body = {
        "template": template.id,
        "period": "2026-10-01",
        "account_number": "77",
        "units": [{"rental_unit": unit.id, "lines": [{"section": "rates", "amount_excl": "5"}]}],
    }
    assert api.post("/api/bills/", body, format="json").status_code == 201
    mine = Invoice.objects.get(realm=realm)
    res = api.post(f"/api/invoices/{mine.id}/pay/", {"transaction": theirs["transactions"].id})
    assert res.status_code == 400
    assert "transaction" in res.json()


def test_at_0019_14_bill_payments_stay_in_their_realm(api, realm, mine, theirs):
    bill = theirs["bills"]
    paid = Transaction.objects.create(
        realm=theirs["realm"],
        kind="expense",
        amount=Decimal("20"),
        date=date(2026, 10, 5),
        payment_method=theirs["payment-methods"],
    )
    link = BillPayment.objects.create(
        realm=theirs["realm"], bill=bill, transaction=paid, amount=Decimal("20")
    )
    my_tx = Transaction.objects.create(
        realm=realm,
        kind="expense",
        amount=Decimal("30"),
        date=date(2026, 10, 5),
        payment_method=mine["bank"],
    )
    my_bill = Bill.objects.create(
        realm=realm, period=date(2026, 10, 1), account_number="77", amount_due=Decimal("50")
    )

    def body(tx):
        return {"payments": [{"transaction": tx.id}]}

    url = f"/api/bills/{bill.id}"
    assert api.get(f"{url}/payments/").status_code == 404
    assert api.post(f"{url}/payments/", body(my_tx), format="json").status_code == 404
    assert api.delete(f"{url}/payments/{link.id}/").status_code == 404
    assert api.post(f"{url}/settle/").status_code == 404
    assert api.post(f"{url}/unsettle/").status_code == 404
    assert api.get("/api/bills/", {"transaction": paid.id}).json() == []

    # Nor can their payment, or a link of theirs, be reached through my own bill.
    mine_url = f"/api/bills/{my_bill.id}/payments/"
    assert [row["id"] for row in api.get(mine_url).json()] == [my_tx.id]
    assert api.post(mine_url, body(paid), format="json").status_code == 400
    assert api.delete(f"{mine_url}{link.id}/").status_code == 404

    bill.refresh_from_db()
    assert bill.settled_on is None
    assert list(BillPayment.objects.all()) == [link]


def test_bill_attachment_of_other_realm_is_not_found(api, theirs):
    assert api.get(f"/api/bills/{theirs['bills'].id}/attachment/").status_code == 404


def test_reading_a_bill_pdf_stays_in_this_realm(api, theirs):
    # Their bill is for account 1001 in October 2026; so is this PDF.
    pdf = bill_pdf(STATEMENT.replace("000000001001", "1001"))

    def read(template):
        file = SimpleUploadedFile("bill.pdf", pdf)
        return api.post(
            "/api/bills/read-pdf/", {"file": file, "template": template.id}, format="multipart"
        )

    assert read(theirs["bill-templates"]).status_code == 400
    mine = BillTemplate.objects.exclude(realm=theirs["bills"].realm).get(is_default=True)
    res = read(mine)
    assert res.status_code == 200, res.json()
    assert (res.json()["values"]["account_number"], res.json()["period"]) == ("1001", "2026-10-01")
    assert res.json()["existing_bill"] is None
    # They have a meter BX1 too, but it isn't this realm's, so it links nothing here.
    assert {m["rental_unit"] for m in res.json()["meters"]} == {None}


def test_schedule_test_send_of_other_realm_is_not_found(api, theirs):
    url = f"/api/notifications/schedules/{theirs['notifications/schedules'].id}/test/"
    assert api.post(url).status_code == 404


def test_at_0006_42_the_dashboard_counts_only_my_realm(api, realm, theirs):
    PaymentMethod.objects.create(realm=realm, name="My bank", opening_balance=Decimal("100"))
    data = api.get("/api/dashboard/").json()
    assert data["balance"] == 100
    assert [a["name"] for a in data["accounts"]] == ["My bank"]
    assert data["range"]["income"] == 0


def test_at_0006_43_delivery_settings_are_per_realm(api, theirs):
    assert api.get("/api/notifications/settings/").json()["smtp_host"] == ""
    assert api.patch(
        "/api/notifications/settings/", {"smtp_host": "my.mail"}, format="json"
    ).json()["smtp_host"] == ("my.mail")
    assert DeliverySettings.load(theirs["realm"]).smtp_host == "their.mail"


@pytest.fixture
def mine(realm):
    return {
        "unit": RentalUnit.objects.create(realm=realm, name="My unit"),
        "bank": PaymentMethod.objects.create(realm=realm, name="My bank"),
    }


def _tx(mine, **overrides):
    return {
        "kind": "expense",
        "amount": "10",
        "date": "2026-10-01",
        "payment_method": mine["bank"].id,
        **overrides,
    }


@pytest.mark.parametrize(
    "field,key,many",
    [
        ("payment_method", "payment-methods", False),
        ("rental_unit", "units", False),
        ("beneficiary", "beneficiaries", False),
        ("tags", "tags", True),
    ],
)
def test_at_0006_35_links_cannot_point_into_another_realm(api, mine, theirs, field, key, many):
    value = [theirs[key].id] if many else theirs[key].id
    res = api.post("/api/transactions/", _tx(mine, **{field: value}), format="json")
    assert res.status_code == 400
    assert field in res.json()


def test_transfers_cannot_go_to_other_realms(api, mine, theirs):
    body = _tx(mine, kind="transfer", transfer_to=theirs["savings"].id)
    res = api.post("/api/transactions/", body, format="json")
    assert res.status_code == 400
    assert "transfer_to" in res.json()


def test_bills_cannot_use_other_realms_templates_or_units(api, realm, mine, theirs):
    own_template = BillTemplate.objects.get(realm=realm, is_default=True)
    body = {
        "template": theirs["bill-templates"].id,
        "period": "2026-10-01",
        "account_number": "77",
        "units": [{"rental_unit": mine["unit"].id, "lines": []}],
    }
    assert api.post("/api/bills/", body, format="json").status_code == 400
    body["template"] = own_template.id
    body["units"][0]["rental_unit"] = theirs["units"].id
    assert api.post("/api/bills/", body, format="json").status_code == 400


def test_templates_cannot_send_charges_to_other_realms_units(api, mine, theirs):
    definition = BillTemplate.objects.get(pk=theirs["bill-templates"].pk).definition
    definition["sections"][0]["allocation"] = {"to": "unit", "rental_unit": theirs["units"].id}
    body = {"name": "Routed", "definition": definition}
    assert api.post("/api/bill-templates/", body, format="json").status_code == 400
    definition["sections"][0]["allocation"]["rental_unit"] = mine["unit"].id
    assert api.post("/api/bill-templates/", body, format="json").status_code == 201


def test_readings_and_charges_cannot_use_other_realms(api, theirs):
    reading = {"rental_unit": theirs["units"].id, "kind": "water", "period": "2026-01-01"}
    assert api.post("/api/readings/", reading, format="json").status_code == 400
    charge = {
        "rental_unit": theirs["units"].id,
        "category": "levy",
        "period": "2026-01-01",
        "amount": "5",
    }
    assert api.post("/api/charges/", charge, format="json").status_code == 400


def test_meters_cannot_point_at_other_realms_units(api, theirs):
    meter = {"kind": "water", "number": "M1", "rental_unit": theirs["units"].id}
    assert api.post("/api/meters/", meter, format="json").status_code == 400


def test_meter_numbers_are_unique_per_realm_not_globally(api, realm, theirs):
    unit = RentalUnit.objects.create(realm=realm, name="Mine")
    meter = {"kind": "water", "number": "BX1", "rental_unit": unit.id}
    assert api.post("/api/meters/", meter, format="json").status_code == 201
    assert api.post("/api/meters/", meter, format="json").status_code == 400


def test_charges_cannot_link_other_realms_payments(api, mine, theirs):
    charge = {
        "rental_unit": mine["unit"].id,
        "category": "levy",
        "period": "2026-01-01",
        "amount": "5",
        "transaction": theirs["transactions"].id,
    }
    res = api.post("/api/charges/", charge, format="json")
    assert res.status_code == 400
    assert "transaction" in res.json()


def test_at_0006_36_new_rows_land_in_my_realm(api, realm, theirs):
    res = api.post("/api/units/", {"name": "Fresh"}, format="json")
    assert res.status_code == 201
    assert RentalUnit.objects.get(pk=res.json()["id"]).realm == realm


def test_at_0006_37_names_are_unique_per_realm(api, theirs):
    # The other realm already has these names.
    assert api.post("/api/units/", {"name": "Their unit"}, format="json").status_code == 201
    res = api.post("/api/units/", {"name": "Their unit"}, format="json")
    assert res.status_code == 400
    assert "name" in res.json()
    assert api.post("/api/tags/", {"name": "maintenance"}, format="json").status_code == 400


def test_renaming_into_a_clash_is_rejected(api, realm):
    RentalUnit.objects.create(realm=realm, name="A")
    b = RentalUnit.objects.create(realm=realm, name="B")
    assert api.patch(f"/api/units/{b.id}/", {"name": "A"}, format="json").status_code == 400
    assert api.patch(f"/api/units/{b.id}/", {"notes": "x"}, format="json").status_code == 200


def test_bill_account_months_are_unique_per_realm(api, realm, mine, theirs):
    body = {
        "template": BillTemplate.objects.get(realm=realm, is_default=True).id,
        "period": "2026-10-09",
        "account_number": "1001",
        "units": [{"rental_unit": mine["unit"].id, "lines": []}],
    }
    # The other realm has a bill for account 1001 in October too.
    assert api.post("/api/bills/", body, format="json").status_code == 201
    res = api.post("/api/bills/", body, format="json")
    assert res.status_code == 400
    assert "account_number" in res.json()


def test_each_realm_keeps_its_own_default_template(api, realm, theirs):
    custom = api.post(
        "/api/bill-templates/",
        {
            "name": "Mine",
            "is_default": True,
            "definition": BillTemplate.objects.get(realm=realm).definition,
        },
        format="json",
    )
    assert custom.status_code == 201, custom.json()
    assert BillTemplate.objects.get(realm=realm, is_default=True).name == "Mine"
    assert BillTemplate.objects.get(realm=theirs["realm"], is_default=True).is_default


# --- which realm a request works in ------------------------------------------------------


def test_at_0006_38_each_tab_works_in_its_own_realm(api, user, realm, theirs):
    RealmMembership.objects.create(user=user, realm=theirs["realm"])
    names = lambda res: {row["name"] for row in res.json()}  # noqa: E731
    assert "Their unit" not in names(api.get("/api/units/"))
    res = api.get("/api/units/", HTTP_X_REALM=str(theirs["realm"].id))
    assert names(res) == {"Their unit"}
    created = api.post(
        "/api/units/", {"name": "Added there"}, format="json", HTTP_X_REALM=str(theirs["realm"].id)
    )
    assert RentalUnit.objects.get(pk=created.json()["id"]).realm == theirs["realm"]


def test_at_0006_39_a_realm_im_not_in_is_refused(api, theirs):
    res = api.get("/api/units/", HTTP_X_REALM=str(theirs["realm"].id))
    assert res.status_code == 403
    assert res.json()["code"] == "not_member"
    assert api.get("/api/units/", HTTP_X_REALM="nonsense").status_code == 403


def test_at_0006_40_without_a_realm_the_api_says_so(db):
    loner = get_user_model().objects.create_user("loner", password="pw")
    res = client_for(loner).get("/api/units/")
    assert res.status_code == 403
    assert res.json()["code"] == "no_realm"
    assert client_for(loner).get("/api/dashboard/").status_code == 403


def test_at_0006_41_signed_out_requests_are_still_refused(db):
    from rest_framework.test import APIClient

    assert APIClient().get("/api/units/").status_code == 401


# --- two-factor sign-in: per account, across realms ------------------------------------------


def test_at_0009_05_nobody_else_sees_or_changes_my_keys(api, theirs):
    from allauth.mfa.models import Authenticator

    other = get_user_model().objects.get(username="other")
    key = Authenticator.objects.create(
        user=other, type=Authenticator.Type.WEBAUTHN, data={"name": "Their key", "credential": {}}
    )
    assert api.get("/api/auth/mfa/").json()["keys"] == []
    url = f"/api/auth/mfa/keys/{key.pk}/"
    assert api.patch(url, {"name": "Mine now"}, format="json").status_code == 404
    assert api.delete(url, {"password": "pw"}, format="json").status_code == 404
    key.refresh_from_db()
    assert key.data["name"] == "Their key"


# --- sign-in tokens: per account, across realms ----------------------------------------------


def test_at_0018_12_refresh_and_sign_out_work_whatever_realm_my_tab_names(user, realm, theirs):
    from apps.accounts.test_tokens import HEADER, LOGOUT, device, refresh

    me, other = device(), device(username="other")
    # A realm I'm not in, one that doesn't exist, and none: the cookie routes don't look.
    for header in ({"HTTP_X_REALM": str(theirs["realm"].id)}, {"HTTP_X_REALM": "999999"}, {}):
        assert refresh(me, **header).status_code == 200
    assert me.post(LOGOUT, **HEADER, HTTP_X_REALM=str(theirs["realm"].id)).status_code == 204
    # Signing out ended my session, not anyone else's.
    assert refresh(me).status_code == 401
    assert refresh(other).status_code == 200


def test_at_0016_13_another_realm_cannot_see_or_use_rent_invoices(api, realm, theirs):
    invoice = theirs["rent-invoices"]
    listed = api.get("/api/invoices/", {"date_from": "2000-01-01", "kind": "rent"}).json()
    assert invoice.id not in {row["id"] for row in listed}
    assert api.get(f"/api/invoices/{invoice.id}/").status_code == 404
    assert api.patch(f"/api/invoices/{invoice.id}/", {"amount": "1"}).status_code == 404
    assert api.delete(f"/api/invoices/{invoice.id}/").status_code == 404
    for which in ("rent-invoices", "invoices"):
        res = api.post(f"/api/invoices/{theirs[which].id}/email/", {"to": "me@example.com"})
        assert res.status_code == 404
    bill = theirs["bills"].id
    unit = theirs["units"].id
    assert api.get(f"/api/bills/{bill}/waiting-shares/").status_code == 404
    assert api.post(f"/api/bills/{bill}/waiting-shares/{unit}/invoice-now/").status_code == 404
    assert CombinedShare.objects.filter(bill=bill).exists()
    rent = theirs["rent-schedules"].id
    res = api.post(f"/api/rent-schedules/{rent}/invoice-month/", {"period": "2026-09-01"})
    assert res.status_code == 404
    assert not Invoice.objects.filter(rent_schedule=rent, period=date(2026, 9, 1)).exists()
    invoice.refresh_from_db()
    assert invoice.total == Decimal("900") and invoice.emailed_at is None
    # A rent schedule can't name their unit.
    body = {"rental_unit": unit, "amount": "1", "starts_on": "2026-12-01"}
    assert api.post("/api/rent-schedules/", body, format="json").status_code == 400
    assert not RentSchedule.objects.filter(realm=realm).exists()


def test_at_0017_10_another_realm_cannot_see_or_use_hand_made_invoices(api, realm, theirs):
    mine = RentalUnit.objects.create(realm=realm, name="Mine")
    body = {
        "kind": "custom",
        "period": "2026-12-01",
        "lines": [{"description": "X", "unit_price": "1"}],
    }
    for naming in (
        {"rental_unit": theirs["units"].id},
        {"rental_unit": mine.id, "template": theirs["invoice-templates"].id},
    ):
        assert api.post("/api/invoices/", {**body, **naming}, format="json").status_code == 400
    assert not Invoice.objects.filter(realm=realm).exists()

    invoice = theirs["custom-invoices"]
    listed = api.get("/api/invoices/", {"date_from": "2000-01-01", "kind": "custom"}).json()
    assert listed == []
    url = f"/api/invoices/{invoice.id}/"
    assert api.get(url).status_code == 404
    assert api.patch(url, {"notes": "x"}, format="json").status_code == 404
    assert api.delete(url).status_code == 404
    assert api.post(f"{url}unpay/").status_code == 404
    assert api.post(f"{url}pay/", {"paid_on": "2026-12-01"}, format="json").status_code == 404
    assert api.post(f"{url}email/", {"to": "me@example.com"}, format="json").status_code == 404
    invoice.refresh_from_db()
    assert (invoice.paid_on, invoice.notes, invoice.emailed_at) == (date(2026, 10, 3), "", None)
