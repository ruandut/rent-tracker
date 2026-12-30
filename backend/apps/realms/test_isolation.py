"""No endpoint shows, changes or links to another realm's data. `theirs` is in conftest.py."""

import ast
from datetime import date
from decimal import Decimal
from pathlib import Path

import pytest
from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from rest_framework.test import APIClient

from apps.bills.models import Bill, BillPayment, BillTemplate
from apps.bills.test_pdf_reader import STATEMENT, bill_pdf
from apps.invoices.models import Invoice, RentSchedule
from apps.ledger.models import PaymentMethod, RentalUnit, Transaction
from apps.notifications.models import DeliverySettings
from apps.realms.models import RealmMembership
from apps.statements.models import StatementLine
from apps.statements.test_statements import (
    IMPORT,
    NUMBER,
    READ,
    as_removed,
    as_sent,
    line,
    read,
    upload,
)
from conftest import client_for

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
    "statement-templates",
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
    row.refresh_from_db()  # still there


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
    assert list(BillPayment.objects.across_realms().all()) == [link]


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
    mine = (
        BillTemplate.objects.across_realms()
        .exclude(realm=theirs["bills"].realm)
        .get(is_default=True)
    )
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
    definition = BillTemplate.objects.across_realms().get(pk=theirs["bill-templates"].pk).definition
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
    assert RentalUnit.objects.across_realms().get(pk=res.json()["id"]).realm == realm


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
    assert RentalUnit.objects.across_realms().get(pk=created.json()["id"]).realm == theirs["realm"]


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
    assert theirs["bills"].combined_shares.exists()
    rent = theirs["rent-schedules"].id
    res = api.post(f"/api/rent-schedules/{rent}/invoice-month/", {"period": "2026-09-01"})
    assert res.status_code == 404
    assert not theirs["rent-schedules"].invoices.filter(period=date(2026, 9, 1)).exists()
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


def test_at_0020_20_another_realm_cannot_see_or_use_statements(api, realm, mine, theirs):
    account = PaymentMethod.objects.create(
        realm=realm, name="Mine too", account_number=NUMBER, opening_balance=Decimal("100")
    )
    # Theirs has the same account number, the same entries and an imported line with a tag.
    bank = theirs["payment-methods"]
    bank.account_number = NUMBER
    bank.save()
    their_fee = Transaction.objects.create(
        realm=theirs["realm"],
        kind="expense",
        amount=Decimal("7.50"),
        date="2026-10-31",
        payment_method=bank,
        rental_unit=theirs["units"],
    )
    their_line = theirs["statement-lines"]
    their_line.text, their_line.is_deposit = "monthly management fee", False
    their_line.transaction = their_fee
    their_line.save()

    # Neither duplicates nor suggestions.
    review = read(api)
    assert review["payment_method"] == account.id
    assert review["entries"] == []
    assert [row["flag"] for row in review["lines"]] == [None, None, None, "transfer"]
    assert line(review, "FEE")["draft"]["rental_unit"] is None

    # Their template and account can't be read with.
    for field, value in (
        ("template", theirs["statement-templates"].id),
        ("payment_method", bank.id),
    ):
        res = upload(api, **{field: value})
        assert res.status_code == 400, field
        assert field in res.json()

    # Nor their account, unit, tags or entry imported with.
    for change in ({"rental_unit": theirs["units"].id}, {"tags": [theirs["tags"].id]}):
        body = as_sent(line(review, "rent")) | change
        res = api.post(IMPORT, {"payment_method": account.id, "lines": [body]}, format="json")
        assert res.status_code == 400, change
    res = api.post(
        IMPORT,
        {"payment_method": bank.id, "lines": [as_sent(line(review, "rent"))]},
        format="json",
    )
    assert res.status_code == 400
    removed = as_removed(line(review, "FEE")) | {"match": their_fee.id}
    res = api.post(IMPORT, {"payment_method": account.id, "removed": [removed]}, format="json")
    assert res.status_code == 400

    assert Transaction.objects.in_realm(theirs["realm"]).count() == 2
    assert StatementLine.objects.in_realm(theirs["realm"]).count() == 1
    assert StatementLine.objects.in_realm(realm).count() == 0
    assert not Transaction.objects.in_realm(realm).exists()


def test_statement_endpoints_need_signing_in(db):
    client = APIClient()
    assert client.post(READ).status_code == 401
    assert client.post(IMPORT).status_code == 401
    assert client.get("/api/statement-templates/").status_code == 401


# --- the strict queryset (querysets.py) ----------------------------------------------------

# Every use of across_realms() outside tests, as file::function, and why it needs every realm.
# Adding to this is a decision to review, not a way to make the test pass.
ACROSS_REALMS = {
    "invoices/services.py::make_due_rent_invoices": "the hourly job, for every realm's rents",
    "ledger/tasks.py::ledger_ping": "counts every entry, to show the worker reaches the database",
    "notifications/services.py::_claim_next_due": "the worker, for every realm's summaries",
    "realms/admin.py::everyones": "the Django admin, for whoever runs the app",
}


def across_realms_uses(tree, filename) -> set[str]:
    found = set()

    def visit(node, scope):
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
            scope = [*scope, node.name]
        elif isinstance(node, ast.Attribute) and node.attr == "across_realms":
            found.add(f"{filename}::{'.'.join(scope) or 'module'}")
        for child in ast.iter_child_nodes(node):
            visit(child, scope)

    visit(tree, [])
    return found


def test_every_use_of_across_realms_is_listed():
    apps_dir = Path(settings.BASE_DIR) / "apps"
    used = set()
    for path in apps_dir.rglob("*.py"):
        if not path.name.startswith(("test_", "conftest")):
            used |= across_realms_uses(ast.parse(path.read_text()), path.relative_to(apps_dir))
    assert used == set(ACROSS_REALMS)

    leak = ast.parse("class A:\n    def b(self):\n        return C.objects.across_realms()")
    assert across_realms_uses(leak, "x.py") == {"x.py::A.b"}
