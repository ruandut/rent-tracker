"""Monthly rent invoices, combined with municipal charges or not, and emailing invoices (0016)."""

from datetime import date
from decimal import Decimal
from unittest.mock import patch

import pytest
from django.contrib.auth import get_user_model
from django.core import mail
from django.db import connection
from django.test import TestCase
from django.test.utils import CaptureQueriesContext
from django.utils import timezone

from apps.core.errors import UserFacingError
from apps.invoices.models import CombinedShare, RentSchedule
from apps.invoices.services import (
    invoice_past_month,
    make_due_rent_invoices,
    make_rent_invoice,
)
from apps.invoices.test_invoices import bill_body
from apps.ledger.models import RentalUnit
from apps.notifications.models import DeliverySettings
from apps.realms.services import create_realm
from conftest import client_for

URL = "/api/invoices/"
SCHEDULES = "/api/rent-schedules/"


@pytest.fixture
def today(monkeypatch):
    """Sets the date the app and the worker see."""

    def set_today(value: date):
        monkeypatch.setattr(timezone, "localdate", lambda *args, **kwargs: value)

    set_today(date(2026, 12, 5))
    return set_today


@pytest.fixture
def units(realm):
    return (
        RentalUnit.objects.create(
            realm=realm, name="Unit 24", tenant_name="A Tenant", tenant_email="tenant@example.com"
        ),
        RentalUnit.objects.create(realm=realm, name="Flat"),
    )


@pytest.fixture
def unit(units):
    return units[0]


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


def schedule(api, unit, **overrides):
    body = {
        "rental_unit": unit.id,
        "amount": "8000.00",
        "issue_day": 25,
        "due_days": 7,
        "starts_on": "2026-12-01",
        **overrides,
    }
    res = api.post(SCHEDULES, body, format="json")
    assert res.status_code == 201, res.json()
    return res.json()


def rent_invoices(unit):
    return list(unit.invoices.filter(kind="rent").order_by("period"))


def save_bill(api, units, **overrides):
    res = api.post("/api/bills/", bill_body(units, **overrides), format="json")
    assert res.status_code == 201, res.json()
    return res.json()


def run_worker(today, day: date):
    today(day)
    with TestCase.captureOnCommitCallbacks(execute=True):  # which is when it emails them
        return make_due_rent_invoices()


def test_at_0016_01_the_invoice_is_made_on_the_chosen_day(api, unit, today):
    schedule(api, unit)
    run_worker(today, date(2026, 12, 24))
    assert rent_invoices(unit) == []

    run_worker(today, date(2026, 12, 25))
    [invoice] = rent_invoices(unit)
    assert invoice.paid_on is None
    assert invoice.total == Decimal("8000.00")
    assert invoice.vat == Decimal("0.00")
    assert invoice.issued_on == date(2026, 12, 25)
    assert invoice.due_on == date(2027, 1, 1)
    assert invoice.number == "2026-12-01"
    assert [line["description"] for line in invoice.lines] == ["Rent, December 2026"]
    assert invoice.subject == "December 2026 rent"


def test_at_0016_02_only_once_a_month(api, unit, today):
    schedule(api, unit)
    for day in (25, 25, 28):
        run_worker(today, date(2026, 12, day))
    assert len(rent_invoices(unit)) == 1


def test_at_0016_21_a_deleted_rent_invoice_is_not_made_again(api, unit, today):
    schedule(api, unit)
    run_worker(today, date(2026, 12, 25))
    [invoice] = rent_invoices(unit)
    assert api.delete(f"{URL}{invoice.id}/").status_code == 204
    run_worker(today, date(2026, 12, 26))
    assert rent_invoices(unit) == []


def test_at_0016_03_last_day_follows_the_month(api, unit, today):
    schedule(api, unit, issue_day=0, starts_on="2027-02-01")
    run_worker(today, date(2027, 2, 27))
    assert rent_invoices(unit) == []
    run_worker(today, date(2027, 2, 28))
    run_worker(today, date(2027, 3, 30))
    run_worker(today, date(2027, 3, 31))
    assert [i.issued_on for i in rent_invoices(unit)] == [date(2027, 2, 28), date(2027, 3, 31)]


def test_at_0016_04_a_missed_day_catches_up_but_not_earlier_months(api, unit, today):
    today(date(2026, 11, 1))
    schedule(api, unit, starts_on="2026-11-01")
    # The worker was down from 20 November to 3 December.
    run_worker(today, date(2026, 12, 3))
    assert rent_invoices(unit) == []
    run_worker(today, date(2026, 12, 25))
    assert [i.period for i in rent_invoices(unit)] == [date(2026, 12, 1)]


def test_at_0016_22_set_up_after_the_day_makes_this_months_straight_away(api, unit, today):
    today(date(2026, 12, 27))
    created = schedule(api, unit)
    [invoice] = rent_invoices(unit)
    assert invoice.issued_on == date(2026, 12, 27)
    assert invoice.due_on == date(2027, 1, 3)
    assert api.get(f"{SCHEDULES}{created['id']}/").json()["next_issue_on"] == "2027-01-25"


def test_at_0016_05_paused_and_ended_schedules_make_nothing(api, units, today):
    unit, flat = units
    schedule(api, unit, is_enabled=False)
    schedule(api, flat, starts_on="2026-09-01", ends_on="2026-11-30")
    run_worker(today, date(2026, 12, 25))
    assert rent_invoices(unit) == []
    assert rent_invoices(flat) == []


def test_at_0016_06_changing_the_rent_affects_later_months(api, unit, today):
    created = schedule(api, unit)
    run_worker(today, date(2026, 12, 25))
    res = api.patch(f"{SCHEDULES}{created['id']}/", {"amount": "8400.00"}, format="json")
    assert res.status_code == 200
    run_worker(today, date(2027, 1, 25))
    assert [i.total for i in rent_invoices(unit)] == [Decimal("8000.00"), Decimal("8400.00")]


def test_at_0016_07_emailed_automatically(api, unit, today, mail_set_up):
    schedule(api, unit, email_automatically=True)
    run_worker(today, date(2026, 12, 25))
    [invoice] = rent_invoices(unit)
    [message] = mail.outbox
    assert message.to == ["tenant@example.com"]
    assert message.bcc == ["rent@example.com"]
    assert message.subject.startswith("Invoice 2026-12-01 from ")
    assert "R 8 000.00" in message.body
    [(filename, content, mimetype)] = message.attachments
    assert filename == "Invoice 2026-12-01 Unit 24.pdf"
    assert mimetype == "application/pdf" and content.startswith(b"%PDF")
    assert invoice.emailed_to == "tenant@example.com"
    assert invoice.emailed_at is not None


def test_at_0016_08_not_emailed_unless_asked(api, unit, today, mail_set_up):
    schedule(api, unit)
    run_worker(today, date(2026, 12, 25))
    assert len(rent_invoices(unit)) == 1
    assert mail.outbox == []


def test_at_0016_09_email_any_invoice_by_hand(api, units, today, mail_set_up):
    unit = units[0]
    bill = save_bill(api, units)
    schedule(api, unit)
    run_worker(today, date(2026, 12, 25))
    municipal = api.get(URL, {"bill": bill["id"]}).json()[0]
    rent = rent_invoices(unit)[0]
    for invoice_id in (municipal["id"], rent.id):
        res = api.post(f"{URL}{invoice_id}/email/", {}, format="json")
        assert res.status_code == 200, res.json()
        assert res.json()["emailed_to"] == "tenant@example.com"
    assert [m.to for m in mail.outbox] == [["tenant@example.com"]] * 2
    owner = api.get(URL, {"bill": bill["id"], "owner": "true"}).json()
    owner_id = next(row["id"] for row in owner if row["owner"])
    res = api.post(f"{URL}{owner_id}/email/", {"to": "me@example.com"}, format="json")
    assert res.status_code == 200
    assert mail.outbox[-1].to == ["me@example.com"]


def test_at_0016_10_a_failed_email_is_shown_and_the_invoice_stays(api, units, today):
    unit, flat = units
    schedule(api, flat, email_automatically=True)
    run_worker(today, date(2026, 12, 25))
    [invoice] = rent_invoices(flat)
    assert "Flat has no tenant email" in invoice.email_error
    assert invoice.emailed_at is None

    schedule(api, unit)
    run_worker(today, date(2026, 12, 26))
    [mine] = rent_invoices(unit)
    res = api.post(f"{URL}{mine.id}/email/", {}, format="json")
    assert res.status_code == 400
    assert "Email isn't set up yet" in res.json()["detail"]
    assert api.get(f"{URL}{mine.id}/").json()["email_error"].startswith("Email isn't set up")


def test_at_0016_11_unpaid_rent_invoices_can_be_edited_paid_ones_cannot(api, units, today):
    unit = units[0]
    bill = save_bill(api, units)
    schedule(api, unit)
    run_worker(today, date(2026, 12, 25))
    [invoice] = rent_invoices(unit)
    res = api.patch(
        f"{URL}{invoice.id}/", {"amount": "7500.00", "due_on": "2027-01-05"}, format="json"
    )
    assert res.status_code == 200, res.json()
    assert res.json()["total"] == 7500
    assert res.json()["lines"][0]["description"] == "Rent, December 2026"
    assert res.json()["due_on"] == "2027-01-05"

    api.post(f"{URL}{invoice.id}/pay/", {}, format="json")
    assert api.patch(f"{URL}{invoice.id}/", {"amount": "1"}, format="json").status_code == 400
    assert api.delete(f"{URL}{invoice.id}/").status_code == 400
    invoice.refresh_from_db()
    assert invoice.total == Decimal("7500.00")

    municipal = api.get(URL, {"bill": bill["id"]}).json()[0]["id"]
    assert api.patch(f"{URL}{municipal}/", {"amount": "1"}, format="json").status_code == 405
    assert api.delete(f"{URL}{municipal}/").status_code == 405


def test_at_0016_12_rent_invoices_are_listed_with_the_others(api, units, today):
    unit = units[0]
    save_bill(api, units)
    schedule(api, unit)
    run_worker(today, date(2026, 12, 25))
    window = {"date_from": "2026-11-01", "date_to": "2026-12-31"}
    everything = api.get(URL, window).json()
    assert {row["kind"] for row in everything} == {"bill", "rent"}
    rent = api.get(URL, {**window, "kind": "rent"}).json()
    assert [row["rental_unit_name"] for row in rent] == ["Unit 24"]
    assert all(row["kind"] == "bill" for row in api.get(URL, {**window, "kind": "bill"}).json())
    res = api.post(f"{URL}{rent[0]['id']}/pay/", {"paid_on": "2026-12-28"}, format="json")
    assert res.json()["paid_on"] == "2026-12-28"
    assert [r["id"] for r in api.get(URL, {**window, "status": "paid"}).json()] == [rent[0]["id"]]


def test_at_0016_14_separate_invoices_by_default(api, units, today):
    unit = units[0]
    schedule(api, unit)
    bill = save_bill(api, units)
    run_worker(today, date(2026, 12, 25))
    municipal = [
        r for r in api.get(URL, {"bill": bill["id"]}).json() if r["rental_unit"] == unit.id
    ]
    [rent] = rent_invoices(unit)
    assert len(municipal) == 1 and municipal[0]["kind"] == "bill"
    assert rent.number != municipal[0]["number"]
    assert rent.total == Decimal("8000.00")


@pytest.fixture
def combined(api, unit, today):
    return schedule(api, unit, combine_municipal=True)


def test_at_0016_15_combined_the_share_waits_for_the_rent_invoice(api, units, today, combined):
    unit, flat = units
    today(date(2026, 12, 10))
    bill = save_bill(api, units)
    listed = api.get(URL, {"bill": bill["id"]}).json()
    assert unit.id not in {row["rental_unit"] for row in listed}
    assert {row["rental_unit_name"] for row in listed} == {"Flat", "Owner"}
    [waiting] = api.get(f"/api/bills/{bill['id']}/waiting-shares/").json()
    assert waiting == {
        "rental_unit": unit.id,
        "rental_unit_name": "Unit 24",
        "total": 627.82,
        "goes_on": "2026-12-25",
    }


def test_at_0016_16_combined_one_invoice_with_rent_and_charges(api, units, today, combined):
    unit = units[0]
    bill = save_bill(api, units)
    run_worker(today, date(2026, 12, 25))
    [invoice] = rent_invoices(unit)
    assert [line["description"] for line in invoice.lines] == [
        "Rent, December 2026",
        "Refuse",
        "Water Metered",
    ]
    assert invoice.lines[1]["group"] == "Municipal charges, November 2026"
    assert invoice.total == Decimal("8627.82")
    assert invoice.vat == Decimal("81.89")
    assert invoice.due_on == date(2027, 1, 1)
    assert invoice.subject == "December 2026 rent and municipal charges"
    assert api.get(f"/api/bills/{bill['id']}/waiting-shares/").json() == []
    # The bill lists it, with the part that came from this bill.
    row = next(r for r in api.get(URL, {"bill": bill["id"]}).json() if r["kind"] == "rent")
    assert row["id"] == invoice.id
    assert row["bill_share_total"] == 627.82
    assert row["bills"] == [{"id": bill["id"], "period": "2026-11-01"}]


def test_at_0016_17_combined_a_late_bill_goes_on_next_months(api, units, today, combined):
    unit = units[0]
    run_worker(today, date(2026, 12, 25))
    today(date(2026, 12, 27))
    bill = save_bill(api, units)
    [waiting] = api.get(f"/api/bills/{bill['id']}/waiting-shares/").json()
    assert waiting["goes_on"] == "2027-01-25"
    run_worker(today, date(2027, 1, 25))
    december, january = rent_invoices(unit)
    assert december.total == Decimal("8000.00")
    assert january.total == Decimal("8627.82")


def test_at_0016_18_combined_invoice_a_waiting_share_now(api, units, today, combined):
    unit = units[0]
    bill = save_bill(api, units)
    res = api.post(f"/api/bills/{bill['id']}/waiting-shares/{unit.id}/invoice-now/")
    assert res.status_code == 201, res.json()
    assert res.json()["kind"] == "bill" and res.json()["total"] == 627.82
    assert api.get(f"/api/bills/{bill['id']}/waiting-shares/").json() == []
    # Saving the bill again keeps it separate.
    api.put(f"/api/bills/{bill['id']}/", bill_body(units), format="json")
    run_worker(today, date(2026, 12, 25))
    assert rent_invoices(unit)[0].total == Decimal("8000.00")
    assert not CombinedShare.objects.across_realms().exists()


def test_at_0016_19_combined_editing_the_bill_updates_or_is_refused(api, units, today, combined):
    unit = units[0]
    bill = save_bill(api, units)
    run_worker(today, date(2026, 12, 25))
    [invoice] = rent_invoices(unit)

    body = bill_body(units)
    body["units"][0]["lines"] = body["units"][0]["lines"][:1]
    res = api.put(f"/api/bills/{bill['id']}/", body, format="json")
    assert res.status_code == 200, res.json()
    invoice.refresh_from_db()
    assert invoice.number == "2026-12-01"
    assert invoice.total == Decimal("8391.01")

    api.post(f"{URL}{invoice.id}/pay/", {}, format="json")
    res = api.put(f"/api/bills/{bill['id']}/", bill_body(units), format="json")
    assert res.status_code == 400
    assert "Unit 24's invoice 2026-12-01 is marked paid" in res.json()["detail"]
    res = api.delete(f"/api/bills/{bill['id']}/")
    assert res.status_code == 400
    assert "Unit 24's invoice 2026-12-01 is marked paid" in res.json()["detail"]
    invoice.refresh_from_db()
    assert invoice.total == Decimal("8391.01")


def test_at_0016_23_deleting_the_bill_takes_its_charges_off(api, units, today, combined):
    unit = units[0]
    bill = save_bill(api, units)
    run_worker(today, date(2026, 12, 25))
    assert api.delete(f"/api/bills/{bill['id']}/").status_code == 204
    [invoice] = rent_invoices(unit)
    assert invoice.total == Decimal("8000.00")
    assert len(invoice.lines) == 1


def test_at_0016_20_switching_back_to_separate_sends_out_what_waits(api, units, today, combined):
    unit = units[0]
    bill = save_bill(api, units)
    res = api.patch(f"{SCHEDULES}{combined['id']}/", {"combine_municipal": False}, format="json")
    assert res.status_code == 200
    mine = [r for r in api.get(URL, {"bill": bill["id"]}).json() if r["rental_unit"] == unit.id]
    assert [(r["kind"], r["total"]) for r in mine] == [("bill", 627.82)]
    assert not CombinedShare.objects.across_realms().exists()


def test_a_unit_has_one_rent_schedule(api, unit, today):
    schedule(api, unit)
    body = {"rental_unit": unit.id, "amount": "1", "starts_on": "2026-12-01"}
    res = api.post(SCHEDULES, body, format="json")
    assert res.status_code == 400
    assert RentSchedule.objects.across_realms().count() == 1


def invoice_month(api, schedule_id, period):
    return api.post(f"{SCHEDULES}{schedule_id}/invoice-month/", {"period": period}, format="json")


def test_at_0016_24_invoice_a_past_month_and_mark_it_paid(api, unit, today):
    today(date(2026, 12, 6))
    rent = schedule(api, unit, starts_on="2026-09-01")
    assert rent_invoices(unit) == []
    assert rent["past_months"] == ["2026-11-01", "2026-10-01", "2026-09-01"]

    res = invoice_month(api, rent["id"], "2026-09-01")
    assert res.status_code == 201, res.json()
    [invoice] = rent_invoices(unit)
    assert invoice.number == "2026-09-01"
    assert invoice.issued_on == date(2026, 9, 25)
    assert invoice.due_on == date(2026, 10, 2)
    assert invoice.total == Decimal("8000.00")
    assert [line["description"] for line in invoice.lines] == ["Rent, September 2026"]

    paid = api.post(f"{URL}{invoice.id}/pay/", {"paid_on": "2026-09-28"}, format="json")
    assert paid.status_code == 200, paid.json()
    invoice.refresh_from_db()
    assert invoice.paid_on == date(2026, 9, 28)
    again = api.get(f"{SCHEDULES}{rent['id']}/").json()
    assert again["past_months"] == ["2026-11-01", "2026-10-01"]
    assert again["next_issue_on"] == "2026-12-25"


def test_at_0016_25_only_uninvoiced_earlier_months_the_rent_covers(api, unit, today):
    today(date(2026, 12, 6))
    rent = schedule(api, unit, starts_on="2026-09-15", ends_on="2026-10-31")
    assert rent["past_months"] == ["2026-10-01", "2026-09-01"]
    assert invoice_month(api, rent["id"], "2026-09-01").status_code == 201

    not_yet = "Only earlier months can be invoiced by hand. This month's is made on its day."
    outside = "Unit 24's rent runs from September 2026 to October 2026."
    refused = {
        "2026-09-01": "Unit 24 already has a rent invoice for September 2026.",
        "2026-12-01": not_yet,
        "2027-01-01": not_yet,
        "2026-08-01": outside,
        "2026-11-01": outside,
    }
    for period, message in refused.items():
        res = invoice_month(api, rent["id"], period)
        assert res.status_code == 400, period
        assert res.json() == {"period": [message]}
    assert [i.period for i in rent_invoices(unit)] == [date(2026, 9, 1)]


def test_at_0016_26_a_past_month_has_the_rent_alone_and_is_not_emailed(
    api, units, today, mail_set_up
):
    unit = units[0]
    today(date(2026, 12, 6))
    rent = schedule(
        api, unit, starts_on="2026-10-01", combine_municipal=True, email_automatically=True
    )
    save_bill(api, units)
    assert invoice_month(api, rent["id"], "2026-10-01").status_code == 201
    [october] = rent_invoices(unit)
    assert [line["charge_type"] for line in october.lines] == ["rent"]
    assert october.emailed_at is None and mail.outbox == []
    assert unit.combined_shares.get().invoice is None

    run_worker(today, date(2026, 12, 25))
    _, december = rent_invoices(unit)
    assert december.period == date(2026, 12, 1)
    assert unit.combined_shares.get().invoice == december
    assert [m.subject for m in mail.outbox] == [f"Invoice {december.number} from Rent Tracker"]


def test_a_rent_is_read_again_before_it_is_invoiced(api, unit, today):
    """The one in hand may be from before someone else, or the worker, made the invoice."""
    schedule(api, unit, starts_on="2026-10-01")
    rents = RentSchedule.objects.in_realm(unit.realm).listed()
    first, second = rents.get(), rents.get()
    today(date(2026, 12, 25))
    assert make_rent_invoice(first).period == date(2026, 12, 1)
    assert make_rent_invoice(second) is None

    first, second = rents.get(), rents.get()
    october = date(2026, 10, 1)
    assert october in second.past_months()
    invoice_past_month(first, october)
    with pytest.raises(UserFacingError, match="already has a rent invoice for October 2026"):
        invoice_past_month(second, october)
    assert len(rent_invoices(unit)) == 2


def test_at_0016_27_one_broken_rent_doesnt_stop_the_others(api, units, today, caplog):
    """A total too big to store, in another realm whose unit is first in line."""
    other = create_realm(get_user_model().objects.create_user("other"), "Other")
    bad = RentalUnit.objects.create(realm=other, name="!")
    theirs = client_for(other.memberships.get().user)
    huge = "9999999999.99"
    schedule(theirs, bad, amount=huge, combine_municipal=True)
    schedule(api, units[0])
    template = theirs.get("/api/bill-templates/").json()[0]
    section = next(
        s["key"]
        for s in template["definition"]["sections"]
        if not any(field["required"] for field in s["fields"])
    )
    body = {
        "template": template["id"],
        "period": "2026-12-01",
        "account_number": "1",
        "units": [
            {
                "rental_unit": bad.id,
                "lines": [{"section": section, "charge_type": "other", "amount_excl": huge}],
            }
        ],
    }
    assert theirs.post("/api/bills/", body, format="json").status_code == 201

    today(date(2026, 12, 25))
    assert make_due_rent_invoices() == {"made": 1, "failed": 1}
    assert len(rent_invoices(units[0])) == 1 and not rent_invoices(bad)
    assert "failed" in caplog.text


@pytest.mark.parametrize("url", [URL, SCHEDULES])
def test_lists_take_as_many_queries_for_one_unit_as_for_many(api, realm, today, url):
    def queries() -> int:
        with CaptureQueriesContext(connection) as captured:
            assert api.get(url, {"date_from": "2026-01-01"}).status_code == 200
        return len(captured)

    def let(name):
        unit = RentalUnit.objects.create(realm=realm, name=name)
        rent = schedule(api, unit, issue_day=1, starts_on="2026-10-01")
        assert invoice_month(api, rent["id"], "2026-11-01").status_code == 201

    let("First")
    one = queries()
    for name in ("Second", "Third", "Fourth"):
        let(name)
    assert queries() == one
