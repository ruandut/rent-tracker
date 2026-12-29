"""Reading statement PDFs, matching them to the ledger, and the endpoints around that.

Every statement is made up. Never commit a real one.
"""

from decimal import Decimal
from importlib import import_module

import pytest
from django.apps import apps
from django.db import connection
from django.test.utils import CaptureQueriesContext

from apps.ledger.models import PaymentMethod, RentalUnit, Tag, Transaction
from apps.statements.defaults import STANDARD_BANK
from apps.statements.matching import tidy
from apps.statements.models import StatementTemplate
from apps.statements.reader import ReadError, extract_text, parse_amount, read_statement
from apps.statements.test_statements import (
    FEE,
    IMPORT,
    MOVE,
    NUMBER,
    OCTOBER,
    RENT,
    THANDI,
    encrypted,
    imported,
    make_pdf,
    read,
    statement,
    statement_text,
    upload,
)


@pytest.mark.parametrize(
    "cell,value",
    [
        ("1,234.50", "1234.50"),
        ("1 234.50", "1234.50"),
        ("-7.50", "-7.50"),
        ("(7.50)", "-7.50"),
        ("R1,234.50", "1234.50"),
        ("-R29,660.72", "-29660.72"),
        ("R -1.00", "-1.00"),
        ("7.50 Cr", "7.50"),
        ("7.50 Dr", "-7.50"),
    ],
)
def test_amounts(cell, value):
    assert parse_amount(cell) == Decimal(value)


@pytest.mark.parametrize("cell", ["DEC 25", "09H15", "12", "1,23.00", "R", ""])
def test_what_isnt_an_amount(cell):
    assert parse_amount(cell) is None


def _page(*rows: str) -> str:
    header = "Date        Description                     Payments      Deposits      Balance"
    return "\n".join(["www.standardbank.co.za", header, *rows])


def test_entries_of_any_length_across_pages():
    first = _page(
        "Account number:  10 00 004 32 1      Address:  1 Sample Street",
        "From:  01 Oct 26      To:  31 Dec 26",
        "            STATEMENT OPENING BALANCE                                   98.25",
        "05 Oct 26   J SMITH - RENT DEC 25",
        "            CREDIT TRANSFER                   8,000.00        8,098.25",
        "30 Dec 26",
    )
    second = _page(
        "06 Oct 26   AFTER THE BREAK 12",
        "            SECOND LINE",
        "            THIRD LINE                       -8 098.25            0.00",
        "07 Oct 26   OVERDRAWN                              -10.00          -10.00",
        "07 Oct 26   BACK                                    10.00            0.00",
        "07 Oct 26   OUT AGAIN                              -10.00          -10.00",
        "07 Oct 26   BACK AGAIN 2                            10.00            0.00",
        "Payments     -R8,118.25",
        "Deposits     R9,999.00",
    )

    found = read_statement(extract_text(make_pdf(first, second)), STANDARD_BANK)

    assert [row.text for row in found.lines[:3]] == [
        ("J SMITH - RENT DEC 25", "CREDIT TRANSFER"),
        ("AFTER THE BREAK 12", "SECOND LINE", "THIRD LINE"),
        ("OVERDRAWN",),
    ]
    assert [row.amount for row in found.lines] == [
        Decimal(value) for value in ["8000", "-8098.25", "-10", "10", "-10", "10"]
    ]
    assert (found.opening_balance, found.closing_balance) == (Decimal("98.25"), Decimal(0))
    assert found.account_number == NUMBER
    assert (str(found.date_from), str(found.date_to)) == ("2026-10-01", "2026-12-31")
    # A total that doesn't agree is only shown.
    assert [check["ok"] for check in found.checks] == [True, True, False]


def test_without_from_and_to_the_entries_give_the_dates():
    text = statement_text(OCTOBER).replace("From:", "Period").replace("To:", "until")
    found = read_statement(text, STANDARD_BANK)
    assert (str(found.date_from), str(found.date_to)) == ("2026-10-05", "2026-11-07")


@pytest.mark.parametrize(
    "text,message",
    [
        ("STATEMENT OPENING BALANCE     98.25\nnothing here", "No transactions were found"),
        ("05 Oct 26   FEE      -1.00      97.25", "No opening balance was found"),
    ],
)
def test_statements_without_what_they_need(text, message):
    with pytest.raises(ReadError, match=message):
        read_statement(text, STANDARD_BANK)


BEFORE = "STATEMENT OPENING BALANCE     100.00\n05 Nov 26   FIRST      -10.00      90.00\n"


@pytest.mark.parametrize(
    "last",
    [
        "06 Nov 26   FEE      -7.50 82.50",
        "06 Nov 26   FEE      7.50-      82.50",
        "06 Nov 26   FEE\n      SECOND LINE      -7.50 82.50",
        "06 Nov 26   FEE\n" + "      MORE\n" * 8 + "      THE END      -7.50      82.50",
        "FEE      -7.50      82.50",
        "2026/11/06   FEE      -7.50      82.50",
        "06 Nov 26   OVERDRAWN      100.00      10.00-",
    ],
)
def test_a_last_line_that_cant_be_read_refuses_the_file(last):
    with pytest.raises(ReadError, match="after the last one that couldn't be read"):
        read_statement(BEFORE + last, STANDARD_BANK)


@pytest.mark.parametrize(
    "footer",
    ["30 Dec 26", "30 Dec 26   Balance      90.00", "Available balance: R1,894.42", "Page 1 of 2"],
)
def test_a_footer_isnt_a_line(footer):
    assert len(read_statement(BEFORE + footer, STANDARD_BANK).lines) == 1


def test_totals_that_arent_found_are_said_to_be_unchecked():
    checks = read_statement(BEFORE, STANDARD_BANK).checks
    assert [check["ok"] for check in checks] == [True, False, False]
    assert "wasn't found" in checks[1]["label"]


def _dates_in_text(second: str):
    text = BEFORE + f"06 Nov 26   PAYMENT FOR\n{second} INVOICE      -7.50      82.50"
    return read_statement(text, STANDARD_BANK)


def test_an_older_date_in_the_text_isnt_the_lines_date():
    found = _dates_in_text("01 Sep 26")
    assert str(found.lines[-1].date) == "2026-11-06"
    assert found.lines[-1].text == ("PAYMENT FOR", "01 Sep 26 INVOICE")


def test_a_date_that_could_be_either_is_pointed_out():
    found = _dates_in_text("08 Nov 26")
    assert str(found.lines[-1].date) == "2026-11-08"
    assert "8 Nov 2026 may have the wrong date" in found.checks[1]["label"]


def test_an_owner_encrypted_file_opens():
    assert "MONTHLY MANAGEMENT FEE" in extract_text(encrypted(statement(), ""))


def test_the_banks_text_is_tidied_for_matching():
    assert tidy("*****0009876 09H15\nIB  Transfer to") == "*****0009876 ib transfer to"


# --- the endpoints -------------------------------------------------------------------------


@pytest.fixture
def account(realm):
    return PaymentMethod.objects.create(
        realm=realm, name="Rental account", account_number=NUMBER, opening_balance=Decimal("100")
    )


@pytest.fixture
def flat(realm):
    return RentalUnit.objects.create(realm=realm, name="Flat A", tenant_name="J Smith")


def test_the_upload_must_be_a_pdf_of_at_most_10_mb(api, account):
    res = upload(api, name="statement.csv")
    assert res.status_code == 400 and "file" in res.json()
    res = upload(api, b"%PDF" + b"0" * (10 * 1024 * 1024))
    assert res.json() == {"file": ["The file is larger than 10 MB."]}


def test_a_different_account_number_is_warned_about(api, realm, account):
    other = PaymentMethod.objects.create(realm=realm, name="Other", last4="0000")
    assert read(api)["warning"] == ""
    res = upload(api, payment_method=other.id)
    assert res.json()["warning"] == (
        "This statement is for the account ending 4321, but Other has a different number."
    )


def test_an_account_is_found_by_its_last_four_digits(api, realm):
    only = PaymentMethod.objects.create(realm=realm, name="Bank", last4="4321")
    assert read(api)["payment_method"] == only.id
    PaymentMethod.objects.create(realm=realm, name="Card", last4="4321")
    assert read(api)["payment_method"] is None


def test_importing_takes_at_most_1000_lines(api, account):
    body = {"payment_method": account.id, "removed": [{}] * 1001}
    res = api.post(IMPORT, body, format="json")
    assert res.status_code == 400
    assert "at most 1,000 lines" in str(res.json())


def _queries(call) -> int:
    with CaptureQueriesContext(connection) as context:
        call()
    return len(context)


def test_reading_costs_the_same_queries_for_any_number_of_lines(api, realm, account):
    one = _queries(lambda: read(api, [FEE]))
    assert _queries(lambda: read(api, OCTOBER * 3)) == one


def test_importing_costs_the_same_queries_for_any_number_of_lines(api, realm, account):
    one = read(api, [FEE])
    many = read(api, [RENT, THANDI, MOVE], opening="92.50")
    tag = Tag.objects.create(realm=realm, name="bank")
    for row in [*one["lines"], *many["lines"]]:
        row["draft"]["tags"] = [tag.id]
    first = _queries(lambda: imported(api, one))
    assert _queries(lambda: imported(api, many)) == first
    assert Transaction.objects.in_realm(realm).filter(tags=tag).count() == 4


def test_a_back_dated_line_doesnt_bring_the_others_back(api, realm, account):
    """It changes every balance after it, and so the keys."""
    imported(api, read(api), kept=lambda row: "THANDI" not in row["bank_text"])
    Transaction.objects.in_realm(realm).filter(amount=500).update(date="2026-12-01")
    late = ("30 Oct 26", ["LATE CHARGE"], "-10.00")

    review = read(api, [RENT, late, FEE, THANDI, MOVE])

    assert [row["flag"] for row in review["lines"]] == ["seen", None, "seen", "seen", "seen"]
    assert [bool(row["match"]) for row in review["lines"]] == [True, False, True, False, True]
    assert imported(api, review) == 1
    again = read(api, [RENT, late, FEE, THANDI, MOVE])
    assert {row["flag"] for row in again["lines"]} == {"seen"}


def test_a_removed_line_typed_in_by_hand_since_cant_be_added_twice(api, realm, account):
    imported(api, read(api, [FEE]), kept=lambda row: False)
    typed = Transaction.objects.create(
        realm=realm, kind="expense", amount="7.50", date="2026-10-31", payment_method=account
    )
    later = ("02 Nov 26", ["MONTHLY MANAGEMENT FEE"], "-7.50")

    review = read(api, [FEE, later])

    # The entry belongs to the line it's for, so the later fee is new.
    assert [row["flag"] for row in review["lines"]] == ["seen", None]
    assert review["lines"][0]["match"]["id"] == typed.id


def test_the_latest_line_by_date_is_the_one_remembered(api, realm, account, flat):
    """Not the one stored last: a removed duplicate is stored after the lines that were kept."""
    Transaction.objects.create(
        realm=realm, kind="income", amount="8000", date="2026-10-05", payment_method=account
    )
    november = ("05 Nov 26", RENT[1], "8000.00")
    imported(api, read(api, [RENT, november]))

    review = read(api, [("05 Dec 26", RENT[1], "8000.00")], opening="16100.00")

    assert review["lines"][0]["draft"]["rental_unit"] == flat.id


def _remove(api, account, **row):
    body = {"payment_method": account.id, "removed": [{"bank_text": "FEE", **row}]}
    return api.post(IMPORT, body, format="json")


def test_a_removed_line_must_match_its_entry(api, realm, account):
    rent = Transaction.objects.create(
        realm=realm, kind="income", amount="8000", date="2026-10-31", payment_method=account
    )
    res = _remove(api, account, key="2026-10-31|-7.50|92.50|1", match=rent.id)
    assert res.status_code == 400
    assert "doesn't match its ledger entry" in res.json()["detail"]


def test_a_key_needs_a_real_date(api, account):
    assert _remove(api, account, key="2026-13-45|-7.50|92.50|1").status_code == 400


def test_listing_templates_costs_the_same_queries(api, realm):
    one = _queries(lambda: api.get("/api/statement-templates/"))
    for number in range(9):
        StatementTemplate.objects.create(realm=realm, name=f"T{number}", definition=STANDARD_BANK)
    assert _queries(lambda: api.get("/api/statement-templates/")) == one


@pytest.mark.parametrize(
    "change,key",
    [
        ({"recognise": []}, "recognise"),
        ({"date_format": "%d %b %y"}, "date_format"),
        ({"opening_label": ""}, "opening_label"),
    ],
)
def test_a_template_says_whats_wrong_with_it(api, realm, change, key):
    body = {"name": "Mine", "definition": STANDARD_BANK | change}
    res = api.post("/api/statement-templates/", body, format="json")
    assert res.status_code == 400
    assert key in res.json()["definition"]


def test_templates_can_be_changed_but_names_are_unique(api, realm):
    body = {"name": "Standard Bank", "definition": STANDARD_BANK}
    assert api.post("/api/statement-templates/", body, format="json").status_code == 400
    (row,) = api.get("/api/statement-templates/").json()
    assert set(row) == {"id", "name", "is_default", "definition"}
    res = api.patch(f"/api/statement-templates/{row['id']}/", {"name": "SBSA"}, format="json")
    assert res.status_code == 200 and res.json()["name"] == "SBSA"


def test_realms_from_before_statements_get_the_template(api, realm):
    migration = import_module("apps.statements.migrations.0002_default_template")
    assert migration.DEFINITION == STANDARD_BANK
    templates = StatementTemplate.objects.in_realm(realm)
    templates.delete()

    migration.create_defaults(apps, None)

    assert [(row.name, row.is_default) for row in templates] == [("Standard Bank", True)]
