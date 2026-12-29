"""Importing bank statements, as the review screen uses the API.

Every statement here is made up, laid out like Standard Bank's. Never commit a real one: it
carries a name, an address and an account number.
"""

import io
from decimal import Decimal

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from pypdf import PdfReader, PdfWriter

from apps.ledger.models import Beneficiary, PaymentMethod, RentalUnit, Tag, Transaction

READ = "/api/statements/read/"
IMPORT = "/api/statements/import/"
NUMBER = "1000004321"

# (date, bank's lines, amount). The amounts carry the direction; balances are worked out.
RENT = ("05 Oct 26", ["J SMITH - RENT", "CREDIT TRANSFER"], "8000.00")
FEE = ("31 Oct 26", ["MONTHLY MANAGEMENT FEE"], "-7.50")
THANDI = ("03 Nov 26", ["THANDI", "IB PAYMENT TO"], "-4000.00")
MOVE = ("07 Nov 26", ["*****0009876 09H15", "IB TRANSFER TO"], "-500.00")
OCTOBER = [RENT, FEE, THANDI, MOVE]


def _escape(text: str) -> str:
    return text.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")


def make_pdf(*pages: str) -> bytes:
    """A PDF with each text on a page of its own, in Courier, one line per row."""
    count = len(pages)
    kids = " ".join(f"{4 + 2 * i} 0 R" for i in range(count))
    objects = [
        "<< /Type /Catalog /Pages 2 0 R >>",
        f"<< /Type /Pages /Kids [{kids}] /Count {count} >>",
        "<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>",
    ]
    for i, text in enumerate(pages):
        stream = "BT /F1 7 Tf 9 TL 20 820 Td "
        stream += " ".join(f"({_escape(row)}) Tj T*" for row in text.splitlines()) + " ET"
        objects.append(
            "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] "
            f"/Resources << /Font << /F1 3 0 R >> >> /Contents {5 + 2 * i} 0 R >>"
        )
        objects.append(f"<< /Length {len(stream)} >>\nstream\n{stream}\nendstream")
    out, offsets = b"%PDF-1.4\n", []
    for number, body in enumerate(objects, start=1):
        offsets.append(len(out))
        out += f"{number} 0 obj\n{body}\nendobj\n".encode("latin-1")
    xref = len(out)
    out += f"xref\n0 {len(objects) + 1}\n0000000000 65535 f \n".encode()
    out += "".join(f"{offset:010d} 00000 n \n" for offset in offsets).encode()
    trailer = f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n"
    return out + trailer.encode()


def encrypted(data: bytes, user_password: str) -> bytes:
    writer = PdfWriter(clone_from=PdfReader(io.BytesIO(data)))
    writer.encrypt(user_password=user_password, owner_password="owner", algorithm="AES-128")
    out = io.BytesIO()
    writer.write(out)
    return out.getvalue()


def statement_text(entries, opening="100.00", number="10 00 004 32 1", missing=()) -> str:
    """A statement of `entries`. Those in `missing` move the balance but aren't printed."""
    balance = Decimal(opening)
    rows = [
        "Sample statement                         www.standardbank.co.za",
        f"Account number:  {number}      Address:  1 Sample Street",
        f"From:  {entries[0][0]}      To:  {entries[-1][0]}",
        "",
        "Date        Description                     Payments      Deposits      Balance",
        f"            STATEMENT OPENING BALANCE                                  {balance:,.2f}",
    ]
    paid = deposited = Decimal(0)
    for day, text, amount in entries:
        amount = Decimal(amount)
        balance += amount
        paid += min(amount, 0)
        deposited += max(amount, 0)
        if (day, text, str(amount)) in missing:
            continue
        money = f"{amount:>14,.2f}{balance:>16,.2f}"
        if len(text) == 1:
            rows.append(f"{day}   {text[0]:<28}{money}")
        else:
            rows.append(f"{day}   {text[0]}")
            rows += [f"            {line}" for line in text[1:-1]]
            rows.append(f"            {text[-1]:<28}{money}")
    rows += ["", f"Payments     -R{-paid:,.2f}", f"Deposits     R{deposited:,.2f}"]
    return "\n".join(rows)


def statement(entries=OCTOBER, **kwargs) -> bytes:
    return make_pdf(statement_text(entries, **kwargs))


def upload(api, data=None, name="statement.pdf", **fields):
    file = SimpleUploadedFile(name, statement() if data is None else data, "application/pdf")
    return api.post(READ, {"file": file, **fields}, format="multipart")


def read(api, entries=OCTOBER, data=None, **kwargs) -> dict:
    res = upload(api, statement(entries, **kwargs) if data is None else data)
    assert res.status_code == 200, res.json()
    return res.json()


def as_sent(line) -> dict:
    return {"key": line["key"], "bank_text": line["bank_text"], **line["draft"]}


def as_removed(line) -> dict:
    return {
        "key": line["key"],
        "bank_text": line["bank_text"],
        "match": line["match"] and line["match"]["id"],
    }


def starts_kept(line) -> bool:
    return line["flag"] not in ("seen", "duplicate", "possible_duplicate")


def accept(api, review, kept=starts_kept, account=None):
    """What the review screen sends: the lines kept, and the new ones that were removed."""
    body = {
        "payment_method": account or review["payment_method"],
        "lines": [as_sent(line) for line in review["lines"] if kept(line)],
        "removed": [
            as_removed(line)
            for line in review["lines"]
            if not kept(line) and line["flag"] != "seen"
        ],
    }
    return api.post(IMPORT, body, format="json")


def imported(api, review, **kwargs) -> int:
    res = accept(api, review, **kwargs)
    assert res.status_code == 200, res.json()
    return res.json()["created"]


def line(review, text: str) -> dict:
    found = [row for row in review["lines"] if text.lower() in row["bank_text"].lower()]
    assert len(found) == 1, found
    return found[0]


def balance(api, account) -> Decimal:
    return Decimal(str(api.get(f"/api/payment-methods/{account.id}/").json()["balance"]))


def money(value) -> Decimal:
    return Decimal(str(value)).quantize(Decimal("0.01"))


@pytest.fixture
def account(realm):
    return PaymentMethod.objects.create(
        realm=realm,
        name="Rental account",
        account_number=NUMBER,
        opening_balance=Decimal("100"),
    )


@pytest.fixture
def flat(realm):
    return RentalUnit.objects.create(realm=realm, name="Flat A", tenant_name="J Smith")


def entry(realm, account, amount, day, kind="expense", **kwargs):
    return Transaction.objects.create(
        realm=realm,
        kind=kind,
        amount=Decimal(amount),
        date=day,
        payment_method=account,
        **kwargs,
    )


def entries_in_ledger(realm) -> int:
    return Transaction.objects.in_realm(realm).count()


def test_at_0020_01_reading_a_statement(api, realm, account):
    review = read(api)

    assert review["payment_method"] == account.id
    assert review["account_ending"] == "4321"
    assert [(row["date"], money(row["amount"])) for row in review["lines"]] == [
        ("2026-10-05", Decimal("8000.00")),
        ("2026-10-31", Decimal("-7.50")),
        ("2026-11-03", Decimal("-4000.00")),
        ("2026-11-07", Decimal("-500.00")),
    ]
    assert review["lines"][0]["bank_text"] == "J SMITH - RENT\nCREDIT TRANSFER"
    assert [row["draft"]["kind"] for row in review["lines"]] == [
        "income",
        "expense",
        "expense",
        "expense",
    ]
    assert review["lines"][0]["draft"]["description"] == "J SMITH - RENT"
    assert review["lines"][0]["draft"]["reference"] == "CREDIT TRANSFER"
    assert all(check["ok"] for check in review["checks"])
    assert entries_in_ledger(realm) == 0


def test_at_0020_02_the_statements_sums_are_checked(api, realm, account):
    res = upload(api, statement(missing=[FEE]))
    assert res.status_code == 400
    assert res.json() == {
        "file": ["The balance doesn't add up at the line on 3 Nov 2026, so nothing was read."]
    }


@pytest.mark.parametrize(
    "data,message",
    [
        (
            make_pdf(""),
            "This PDF has no readable text, so it's probably a scan.",
        ),
        (
            encrypted(statement(), "secret"),
            "This PDF is password protected. Save an unprotected copy first.",
        ),
        (
            make_pdf("Another Bank\n01 Oct 26   SOMETHING     5.00     105.00"),
            "No statement template fits this PDF. Add one for this bank first.",
        ),
        (b"not a pdf at all", "This file couldn't be read as a PDF."),
    ],
    ids=["scan", "password", "no template", "not a pdf"],
)
def test_at_0020_03_a_file_that_cant_be_read(api, account, data, message):
    res = upload(api, data)
    assert res.status_code == 400
    assert res.json() == {"file": [message]}


def test_at_0020_04_an_account_that_isnt_recognised(api, realm):
    other = PaymentMethod.objects.create(realm=realm, name="Rental account")
    review = read(api)
    assert review["payment_method"] is None
    assert review["lines"] == [] and review["entries"] == []

    res = upload(api, payment_method=other.id)
    assert res.status_code == 200, res.json()
    assert res.json()["payment_method"] == other.id
    assert len(res.json()["lines"]) == 4


def test_at_0020_05_importing_whats_left(api, realm, account, flat):
    review = read(api)
    line(review, "rent")["draft"]["rental_unit"] = flat.id

    created = imported(api, review, kept=lambda row: "FEE" not in row["bank_text"])

    assert created == 3 and entries_in_ledger(realm) == 3
    rows = api.get("/api/transactions/", {"date_from": "2026-01-01"}).json()
    assert {row["source"] for row in rows} == {"statement"}
    assert [row["rental_unit_name"] for row in rows if row["kind"] == "income"] == ["Flat A"]
    assert balance(api, account) == Decimal("100") + Decimal("8000") - 4000 - 500


def test_at_0020_06_editing_a_line_before_importing(api, realm, account):
    payee = Beneficiary.objects.create(realm=realm, name="Sam")
    tag = Tag.objects.create(realm=realm, name="share")
    review = read(api)
    line(review, "THANDI")["draft"].update(
        description="Her share of the rent", beneficiary=payee.id, tags=[tag.id]
    )

    imported(api, review)

    row = Transaction.objects.in_realm(realm).get(amount=4000)
    assert row.description == "Her share of the rent"
    assert row.beneficiary == payee
    assert list(row.tags.all()) == [tag]


def test_at_0020_07_something_already_typed_in_is_flagged(api, realm, account):
    rent = entry(realm, account, "8000", "2026-10-05", kind="income", description="Rent")
    fees = entry(realm, account, "7.50", "2026-11-01", description="Fees")

    review = read(api)

    assert line(review, "rent")["flag"] == "duplicate"
    assert line(review, "rent")["match"]["id"] == rent.id
    assert line(review, "FEE")["flag"] == "possible_duplicate"
    assert line(review, "FEE")["match"]["id"] == fees.id
    assert [starts_kept(row) for row in review["lines"]] == [False, False, True, True]
    assert {row["id"] for row in review["entries"]} == {rent.id, fees.id}

    created = imported(api, review, kept=lambda row: starts_kept(row) or "FEE" in row["bank_text"])
    assert created == 3 and entries_in_ledger(realm) == 5


def test_at_0020_08_one_entry_only_accounts_for_one_line(api, realm, account):
    charge = ("05 Oct 26", ["SMS FEE"], "-2.00")
    entry(realm, account, "2", "2026-10-05")
    review = read(api, [charge, charge])
    assert sorted(row["flag"] or "new" for row in review["lines"]) == ["duplicate", "new"]
    assert review["lines"][0]["key"] != review["lines"][1]["key"]

    # An entry an imported line accounts for is never matched again.
    december = ("30 Dec 26", ["PAYMENT ONE"], "-500.00")
    january = ("01 Jan 27", ["PAYMENT TWO"], "-500.00")
    imported(api, read(api, [december], opening="1000.00"))

    review = read(api, [december, january], opening="1000.00")

    assert [row["flag"] for row in review["lines"]] == ["seen", None]


def test_at_0020_09_next_months_statement_overlaps(api, realm, account, flat):
    imported(api, read(api))
    rent = Transaction.objects.in_realm(realm).get(amount=8000)
    res = api.patch(
        f"/api/transactions/{rent.id}/",
        {"date": "2026-10-06", "description": "October's rent", "rental_unit": flat.id},
        format="json",
    )
    assert res.status_code == 200, res.json()
    december = ("05 Dec 26", ["J SMITH - RENT", "CREDIT TRANSFER"], "8000.00")

    # It starts in November, so it opens where the October lines left the account.
    review = read(api, [RENT, FEE, THANDI, MOVE, december])

    assert [row["flag"] for row in review["lines"]] == ["seen"] * 4 + [None]
    assert imported(api, review) == 1
    rent.refresh_from_db()
    assert (str(rent.date), rent.description, rent.rental_unit) == (
        "2026-10-06",
        "October's rent",
        flat,
    )
    assert entries_in_ledger(realm) == 5

    later = read(api, [THANDI, MOVE, december], opening="8092.50")
    assert [row["flag"] for row in later["lines"]] == ["seen"] * 3


def put_back_after_being_left_out(api, realm, account, text):
    """The line is ignored, but can be put back by hand."""
    review = read(api)
    assert [row["flag"] for row in review["lines"]] == ["seen"] * 4
    assert line(review, text)["match"] is None
    before = entries_in_ledger(realm)

    assert imported(api, review, kept=lambda row: text in row["bank_text"]) == 1

    assert entries_in_ledger(realm) == before + 1
    assert line(read(api), text)["match"] is not None


def test_at_0020_10_a_deleted_entry_stays_deleted(api, realm, account):
    imported(api, read(api))
    fee = Transaction.objects.in_realm(realm).get(amount=Decimal("7.50"))
    assert api.delete(f"/api/transactions/{fee.id}/").status_code == 204

    put_back_after_being_left_out(api, realm, account, "FEE")


def test_at_0020_11_moves_between_my_own_accounts_are_transfers(api, realm, account):
    savings = PaymentMethod.objects.create(
        realm=realm, name="Savings", kind="savings_account", account_number="2000009876"
    )
    review = read(api)
    draft = line(review, "TRANSFER TO")["draft"]
    assert (draft["kind"], draft["payment_method"], draft["transfer_to"]) == (
        "transfer",
        account.id,
        savings.id,
    )
    assert line(review, "TRANSFER TO")["flag"] is None
    assert draft["description"] == "IB TRANSFER TO"
    assert draft["reference"] == "*****0009876 09H15"

    imported(api, review)

    figures = api.get("/api/dashboard/", {"date_from": "2026-10-01"}).json()["range"]
    assert money(figures["income"]) == Decimal("8000.00")
    assert money(figures["expense"]) == Decimal("4007.50")

    theirs = [("07 Nov 26", ["*****0004321 09H15", "IB TRANSFER FROM"], "500.00")]
    side = read(api, theirs, number="200 000 987 6", opening="0.00")
    assert side["payment_method"] == savings.id
    assert [row["flag"] for row in side["lines"]] == ["duplicate"]


def test_at_0020_12_a_transfer_to_an_account_i_havent_added(api, realm, account):
    review = read(api)
    move = line(review, "TRANSFER TO")
    assert move["flag"] == "transfer"
    assert move["draft"]["kind"] == "expense" and starts_kept(move)

    cash = PaymentMethod.objects.create(realm=realm, name="Cash", kind="cash")
    move["draft"].update(kind="transfer", transfer_to=cash.id)
    imported(api, review)

    row = Transaction.objects.in_realm(realm).get(amount=500)
    assert (row.kind, row.transfer_to) == ("transfer", cash)


def test_at_0020_13_units_and_payees_are_suggested_by_name(api, realm, account, flat):
    thandi = Beneficiary.objects.create(realm=realm, name="Thandi")

    review = read(api)

    assert line(review, "rent")["draft"]["rental_unit"] == flat.id
    assert line(review, "THANDI")["draft"]["beneficiary"] == thandi.id
    assert line(review, "THANDI")["draft"]["rental_unit"] is None
    assert line(review, "FEE")["draft"]["rental_unit"] is None
    assert line(review, "FEE")["draft"]["beneficiary"] is None


def test_at_0020_14_it_remembers_what_i_chose_last_time(api, realm, account):
    house = RentalUnit.objects.create(realm=realm, name="Main house")
    tag = Tag.objects.create(realm=realm, name="bank fees")
    review = read(api, [FEE])
    review["lines"][0]["draft"].update(rental_unit=house.id, tags=[tag.id])
    imported(api, review)

    later = read(api, [("30 Nov 26", ["MONTHLY MANAGEMENT FEE"], "-7.50")], opening="92.50")

    draft = later["lines"][0]["draft"]
    assert (draft["rental_unit"], draft["tags"]) == (house.id, [tag.id])


def test_at_0020_15_all_or_nothing(api, realm, account):
    review = read(api)
    line(review, "THANDI")["draft"]["amount"] = None

    res = accept(api, review)

    assert res.status_code == 400
    assert "3 Nov 2026" in str(res.json()) and "amount" in str(res.json()).lower()
    assert entries_in_ledger(realm) == 0

    # Someone else imports the fee while the review is open.
    mine = read(api)
    imported(api, read(api, [RENT, FEE]))
    before = entries_in_ledger(realm)
    res = accept(api, mine)
    assert res.status_code == 400
    assert res.json() == {
        "detail": "The line on 5 Oct 2026 was already imported. Read the statement again."
    }
    assert entries_in_ledger(realm) == before


@pytest.mark.parametrize(
    "change",
    [
        lambda mine, other: {"payment_method": other},
        lambda mine, other: {"kind": "income"},
        # Money left the statement's account, so a transfer can't bring it in.
        lambda mine, other: {"kind": "transfer", "payment_method": other, "transfer_to": mine},
    ],
    ids=["another account", "money in when it went out", "a transfer the wrong way"],
)
def test_at_0020_16_a_line_stays_on_its_own_account(api, realm, account, change):
    other = PaymentMethod.objects.create(realm=realm, name="Other")
    review = read(api)
    line(review, "THANDI")["draft"].update(change(account.id, other.id))

    res = accept(api, review)

    assert res.status_code == 400
    assert res.json() == {"detail": "This line has to stay on the statement's account."}
    assert entries_in_ledger(realm) == 0


def test_at_0020_17_how_the_ledger_compares_with_the_bank(api, realm, account):
    review = read(api)
    assert money(review["ledger_opening"]) == money(review["opening_balance"]) == Decimal("100.00")
    kept = sum(money(row["amount"]) for row in review["lines"] if starts_kept(row))
    after = money(review["ledger_closing"]) + kept
    assert after == money(review["closing_balance"]) == Decimal("3592.50")

    imported(api, review, kept=lambda row: "FEE" not in row["bank_text"])

    again = read(api)
    assert money(again["ledger_closing"]) - money(again["closing_balance"]) == Decimal("7.50")


CREDIT_UNION = """\
Sample Credit Union
Acc no    55 5500 1234
Period start  01/10/2026     Period end  31/10/2026

Balance carried in                                   1 000.00
02/10/2026   COFFEE BEANS 12                25.00      975.00
03/10/2026   DEPOSIT FROM TENANT         R500.00    R1 475.00
04/10/2026   BIG PURCHASE               2 000.00    525.00 Dr
05/10/2026   TOP UP                  600.00 Cr       75.00 Cr
Total out   R2 025.00
Total in    R1 100.00
"""

OTHER_BANK = {
    "recognise": ["Sample Credit Union"],
    "date_format": "DD/MM/YYYY",
    "opening_label": "Balance carried in",
    "account_label": "Acc no",
    "from_label": "Period start",
    "to_label": "Period end",
    "payments_label": "Total out",
    "deposits_label": "Total in",
    "transfer_words": [],
}


def test_at_0020_18_a_template_for_another_bank(api, realm):
    PaymentMethod.objects.create(realm=realm, name="Union", account_number="5555001234")
    res = api.post(
        "/api/statement-templates/",
        {"name": "Credit union", "definition": OTHER_BANK},
        format="json",
    )
    assert res.status_code == 201, res.json()

    review = read(api, data=make_pdf(CREDIT_UNION))

    assert review["template"]["name"] == "Credit union"
    assert [money(row["amount"]) for row in review["lines"]] == [
        Decimal("-25.00"),
        Decimal("500.00"),
        Decimal("-2000.00"),
        Decimal("600.00"),
    ]
    assert (review["date_from"], review["date_to"]) == ("2026-10-01", "2026-10-31")
    assert money(review["closing_balance"]) == Decimal("75.00")
    assert all(check["ok"] for check in review["checks"])


def test_at_0020_19_every_realm_has_standard_banks_template(api, realm):
    made = api.post("/api/realms/", {"name": "Beach house"}, format="json")
    assert made.status_code == 201, made.json()
    api.credentials(HTTP_X_REALM=str(made.json()["id"]))

    rows = api.get("/api/statement-templates/").json()

    assert [(row["name"], row["is_default"]) for row in rows] == [("Standard Bank", True)]
    default = f"/api/statement-templates/{rows[0]['id']}/"
    assert api.delete(default).status_code == 400
    other = api.post(
        "/api/statement-templates/",
        {"name": "Mine", "is_default": True, "definition": rows[0]["definition"]},
        format="json",
    )
    assert other.status_code == 201, other.json()
    assert api.delete(default).status_code == 204


def test_at_0020_22_a_removed_line_doesnt_come_back(api, realm, account):
    imported(api, read(api), kept=lambda row: "THANDI" not in row["bank_text"])

    put_back_after_being_left_out(api, realm, account, "THANDI")


def test_at_0020_23_uploading_the_same_statement_twice(api, realm, account):
    imported(api, read(api))

    again = read(api)

    assert [row["flag"] for row in again["lines"]] == ["seen"] * 4
    assert all(row["match"] for row in again["lines"])
    res = accept(api, again)
    assert res.status_code == 400
    assert res.json() == {"detail": "There's nothing to import."}
    assert entries_in_ledger(realm) == 4
