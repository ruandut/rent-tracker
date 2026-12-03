from apps.ledger.models import RentalUnit


def test_at_0001_09_one_reading_per_unit_kind_and_month(api, realm):
    unit = RentalUnit.objects.create(realm=realm, name="A")
    body = {"rental_unit": unit.id, "kind": "water", "period": "2026-03-17", "usage": "12.5"}
    res = api.post("/api/readings/", body, format="json")
    assert res.status_code == 201, res.json()
    assert res.json()["period"] == "2026-03-01"
    assert (
        api.post("/api/readings/", {**body, "period": "2026-03-02"}, format="json").status_code
        == 400
    )


def test_at_0001_10_charges_follow_the_unit_and_whole_months(api, realm):
    a = RentalUnit.objects.create(realm=realm, name="A")
    b = RentalUnit.objects.create(realm=realm, name="B")
    for unit, period in [(a, "2026-01-01"), (a, "2026-05-01"), (b, "2026-05-01")]:
        api.post(
            "/api/charges/",
            {"rental_unit": unit.id, "category": "rates_taxes", "period": period, "amount": "100"},
            format="json",
        )
    # A range starting mid-month still includes that month.
    rows = api.get("/api/charges/", {"unit": a.id, "date_from": "2026-05-15"}).json()
    assert [r["period"] for r in rows] == ["2026-05-01"]
