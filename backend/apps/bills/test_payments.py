"""Settling a municipal bill with one or more outgoing ledger payments (spec 0019)."""

from datetime import date
from decimal import Decimal

import pytest
from django.utils import timezone

from apps.bills.models import Bill, BillPayment, BillTemplate
from apps.bills.services import delete_bill
from apps.core.errors import UserFacingError
from apps.ledger.models import PaymentMethod, RentalUnit, Transaction


@pytest.fixture
def units(realm):
    return [RentalUnit.objects.create(realm=realm, name=name) for name in ("House", "Flat")]


@pytest.fixture
def bank(realm):
    return PaymentMethod.objects.create(
        realm=realm, name="Rental account", opening_balance=Decimal("10000")
    )


@pytest.fixture
def pay(realm, bank):
    def make(amount, day=5, kind="expense", **extra):
        return Transaction.objects.create(
            realm=realm,
            kind=kind,
            amount=Decimal(amount),
            date=date(2026, 12, day),
            description=extra.pop("description", "Municipality"),
            payment_method=bank,
            **extra,
        )

    return make


@pytest.fixture
def log(api, units):
    def make(amount="3200", account="1001", **overrides):
        body = {
            "template": BillTemplate.objects.across_realms().get(is_default=True).id,
            "period": "2026-11-01",
            "account_number": account,
            "due_date": "2026-12-15",
            "amount_due": amount,
            "units": shares(units, amount or "3200", "0"),
            **overrides,
        }
        res = api.post("/api/bills/", body, format="json")
        assert res.status_code == 201, res.json()
        return res.json()

    return make


def shares(units, *amounts):
    return [
        {"rental_unit": unit.id, "lines": [{"section": "rates", "amount_excl": amount}]}
        for unit, amount in zip(units, amounts, strict=True)
    ]


@pytest.fixture
def bill(log):
    return log()


def link(api, bill, *payments):
    rows = [p if isinstance(p, dict) else {"transaction": p.id} for p in payments]
    return api.post(f"/api/bills/{bill['id']}/payments/", {"payments": rows}, format="json")


def get(api, bill):
    return api.get(f"/api/bills/{bill['id']}/").json()


def money(bill):
    return bill["status"], bill["amount_paid"], bill["amount_owed"]


def test_at_0019_01_several_payments_settle_a_bill(api, bill, pay):
    assert money(bill) == ("unsettled", 0, 3200)
    res = link(api, bill, pay("2000", 5), pay("1200", 12))
    assert res.status_code == 200, res.json()
    assert money(res.json()) == ("settled", 3200, 0)
    assert [(p["date"], p["amount"], p["payment_method_name"]) for p in res.json()["payments"]] == [
        ("2026-12-05", 2000, "Rental account"),
        ("2026-12-12", 1200, "Rental account"),
    ]


def test_at_0019_02_one_payment_leaves_it_part_paid(api, bill, pay):
    assert money(link(api, bill, pay("2000")).json()) == ("part_paid", 2000, 1200)


def test_at_0019_03_unlinking_a_payment(api, bill, pay):
    second = pay("1200", 12)
    linked = link(api, bill, pay("2000"), second).json()["payments"]
    res = api.delete(f"/api/bills/{bill['id']}/payments/{linked[1]['id']}/")
    assert money(res.json()) == ("part_paid", 2000, 1200)
    assert Transaction.objects.across_realms().filter(pk=second.pk).exists()


def test_at_0019_04_one_payment_shared_between_bills(api, bill, log, pay):
    other, payment = log("800", "1002"), pay("4000")
    assert money(link(api, bill, payment).json()) == ("settled", 3200, 0)
    assert money(link(api, other, payment).json()) == ("settled", 800, 0)
    rows = api.get("/api/bills/", {"transaction": payment.id, "date_from": "2030-01-01"}).json()
    assert {row["id"] for row in rows} == {bill["id"], other["id"]}
    assert api.get("/api/bills/", {"transaction": "x"}).status_code == 400


def test_at_0019_05_a_payment_cannot_be_used_twice_over(api, bill, log, pay):
    other, payment, fresh = log("5000", "1002"), pay("4000"), pay("100", 6)
    link(api, bill, payment)
    res = link(api, other, fresh, {"transaction": payment.id, "amount": "900"})
    assert res.status_code == 400
    assert "has only R 800.00 left" in res.json()["detail"]
    assert get(api, other)["payments"] == []
    link(api, other, payment)
    third = log("50", "1003")
    assert "already used up" in link(api, third, payment).json()["detail"]


def test_amounts_can_be_chosen_and_changed(api, bill, pay):
    payment, rest = pay("2000"), pay("5000", 6)
    res = link(api, bill, rest, {"transaction": payment.id, "amount": "500"})
    assert sorted(p["amount"] for p in res.json()["payments"]) == [500, 2700]
    res = link(api, bill, {"transaction": payment.id, "amount": "400"})
    assert money(res.json()) == ("part_paid", 3100, 100)
    assert len(res.json()["payments"]) == 2
    for wrong in ("0", "-5"):
        assert link(api, bill, {"transaction": rest.id, "amount": wrong}).status_code == 400
    assert link(api, bill, rest, rest).status_code == 400


def test_a_settled_bill_takes_no_more_by_default(api, bill, pay):
    link(api, bill, pay("3200"))
    res = link(api, bill, pay("10", 6))
    assert res.json()["detail"] == "This bill has nothing left to pay."


def test_at_0019_06_only_outgoing_payments_count(api, bill, pay, realm):
    savings = PaymentMethod.objects.create(realm=realm, name="Savings")
    for wrong in (pay("10", kind="income"), pay("10", kind="transfer", transfer_to=savings)):
        res = link(api, bill, wrong)
        assert res.status_code == 400
        assert res.json()["detail"] == "Choose an outgoing payment."
    assert get(api, bill)["payments"] == []


def test_at_0019_07_linking_moves_no_money(api, bill, pay):
    payments = pay("2000"), pay("1200", 12)
    before = api.get("/api/dashboard/").json()
    link(api, bill, *payments)
    assert api.get("/api/dashboard/").json() == before


def test_at_0019_08_settle_a_bill_by_hand(api, bill, pay):
    link(api, bill, pay("2000"))
    res = api.post(f"/api/bills/{bill['id']}/settle/")
    assert money(res.json()) == ("settled", 2000, 0)
    assert res.json()["settled_on"] == timezone.localdate().isoformat()
    res = api.post(f"/api/bills/{bill['id']}/settle/", {"settled_on": "2026-12-20"})
    assert res.json()["settled_on"] == "2026-12-20"
    res = api.post(f"/api/bills/{bill['id']}/unsettle/")
    assert res.json()["settled_on"] is None
    assert money(res.json()) == ("part_paid", 2000, 1200)


def test_at_0019_09_settling_and_invoices_are_separate(api, bill, pay):
    link(api, bill, pay("3200"))
    invoices = api.get("/api/invoices/", {"bill": bill["id"]}).json()
    assert invoices
    assert all(row["paid_on"] is None for row in invoices)
    before = get(api, bill)
    for row in invoices:
        assert api.post(f"/api/invoices/{row['id']}/pay/").status_code == 200
    assert get(api, bill) == before


def test_at_0019_10_a_bill_with_payments_can_still_be_corrected(api, bill, pay, units):
    linked = link(api, bill, pay("3200")).json()["payments"]
    url = f"/api/bills/{bill['id']}/"
    # The settlement sent with a save is ignored.
    body = {"units": shares(units, "3000", "200"), "settled_on": "2026-01-01", "payments": []}
    res = api.patch(url, body, format="json")
    assert res.status_code == 200, res.json()
    assert (res.json()["payments"], res.json()["settled_on"]) == (linked, None)
    res = api.patch(url, {"amount_due": "3500"}, format="json")
    assert money(res.json()) == ("part_paid", 3200, 300)


def test_at_0019_11_a_bill_with_payments_or_marked_settled_stays(api, bill, pay):
    url = f"/api/bills/{bill['id']}/"
    payment = link(api, bill, pay("3200")).json()["payments"][0]
    res = api.delete(url)
    assert res.status_code == 400
    assert "Unlink them" in res.json()["detail"]
    api.delete(f"{url}payments/{payment['id']}/")
    api.post(f"{url}settle/")
    assert "Mark it unsettled" in api.delete(url).json()["detail"]
    assert Bill.objects.across_realms().filter(pk=bill["id"]).exists()
    api.post(f"{url}unsettle/")
    assert api.delete(url).status_code == 204


def test_a_bill_is_read_again_before_it_is_deleted(api, bill, pay):
    """The one in hand may be from before a payment was linked."""
    before = Bill.objects.across_realms().prefetch_related("payments").get(pk=bill["id"])
    link(api, bill, pay("3200"))
    with pytest.raises(UserFacingError, match="Unlink them before deleting it"):
        delete_bill(before)


def test_a_realm_with_linked_payments_can_be_deleted(api, bill, pay, realm):
    link(api, bill, pay("3200"))
    realm.delete()
    assert not BillPayment.objects.across_realms().exists()


def test_at_0019_12_a_linked_payment_changes_safely(api, bill, pay):
    big, small = pay("2000"), pay("1200", 12)
    link(api, bill, big, small)
    assert api.delete(f"/api/transactions/{small.id}/").status_code == 204
    assert money(get(api, bill)) == ("part_paid", 2000, 1200)
    url = f"/api/transactions/{big.id}/"
    for change in ({"amount": "1999.99"}, {"kind": "income"}):
        res = api.patch(url, change, format="json")
        assert res.status_code == 400
        assert "Unlink it first" in res.json()["detail"]
    big.refresh_from_db()
    assert (big.amount, big.kind) == (2000, "expense")
    assert api.patch(url, {"amount": "2500", "notes": "x"}, format="json").status_code == 200


def test_at_0019_13_the_list_shows_what_is_still_owed(api, log, pay, units):
    settled, part, unsettled = log("100", "1"), log("200", "2"), log(None, "3")
    by_hand = log("300", "4")
    link(api, settled, pay("100"))
    link(api, part, pay("50"))
    api.post(f"/api/bills/{by_hand['id']}/settle/")

    def owed(**params):
        rows = api.get("/api/bills/", params).json()
        return {row["id"]: row["amount_owed"] for row in rows}

    assert owed(status="unsettled") == {part["id"]: 150, unsettled["id"]: 3200}
    assert owed(status="settled") == {settled["id"]: 0, by_hand["id"]: 0}
    # Always the whole bill's, though the flat's share of it is nothing.
    assert owed(status="unsettled", unit=units[1].id) == {part["id"]: 150, unsettled["id"]: 3200}
    assert len(owed()) == 4


def test_payments_offered_for_a_bill(api, bill, log, pay):
    exact, newer, old = pay("3200", 1), pay("70", 20), pay("60", description="Old one")
    Transaction.objects.across_realms().filter(pk=old.pk).update(date=date(2026, 1, 1))
    pay("3200", kind="income")
    used, partly = pay("500", 3), pay("900", 4)
    other = log("900", "1002")
    link(api, other, used, {"transaction": partly.id, "amount": "400"})

    def offered(**params):
        rows = api.get(f"/api/bills/{bill['id']}/payments/", params).json()
        return [(row["id"], row["left"]) for row in rows]

    assert offered() == [(exact.id, 3200), (newer.id, 70), (partly.id, 500)]
    assert offered(q="old") == [(old.id, 60)]
    link(api, bill, newer)
    assert newer.id not in dict(offered())
