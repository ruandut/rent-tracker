"""Reads a municipal bill PDF into a draft bill, for the editor to fill in and someone to check.

Written against George Municipality's PDFs, which carry a text layer, so the numbers are read
exactly rather than guessed: nothing here is a model or OCR. George sends two formats, and either
can be uploaded; the text says which it is:

- the tax invoice (the usual monthly bill): one row per service, plus water charges by tariff
  band, which `_meter_water` traces back to each meter;
- the detailed statement: every charge itemised and tied to its meter.

Both come out as the same kind of charges. Each becomes a line in the template section whose
destination matches it, and goes to a unit or the owner as the template's allocations say
(see allocation.py). Every sum the bill prints is checked against the numbers read, so a layout
change shows up as a failed check, not a quietly wrong bill. Nothing is saved: the result goes
back to the form.
"""

import io
import re
from datetime import date, datetime
from decimal import ROUND_HALF_UP, Decimal

from pypdf import PdfReader
from pypdf.errors import PdfReadError

from apps.core.dates import month_start
from apps.core.errors import UserFacingError
from apps.core.money import ZERO

from .allocation import OWNER, SPLIT, UNIT, allocation_for

CENT = Decimal("0.01")
VAT_RATE = Decimal("0.15")
# George pro-rates water's tariff bands and free allowance by reading days over this month.
MONTH_DAYS = Decimal("365.25") / 12
FREE_WATER_KL = Decimal(6)
# Quantities worked out as amount / rate lose a little to the amount's rounding.
KL_TOLERANCE = Decimal("0.01")

# "R 1 068.54", "R 1,068.54", "-R 130.80", "R -1.00" or "(R 144.33)". The tax invoice splits
# thousands by single spaces and columns by several, so one match never runs into the next column.
AMOUNT = r"\(?-?R\s?-?\d{1,3}(?:[ ,]\d{3})*\.\d{2}\)?"
ISO_DATE = r"\d{4}-\d{2}-\d{2}"
SLASH_DATE = r"\d{2}/\d{2}/\d{4}"

# The tax invoice's services table columns, in the order printed.
COLUMNS = ["opening", "receipts", "billed", "vat", "interest", "journals", "closing"]

# Words in a service's name -> the destination of the template section it belongs in.
DESTINATIONS = [
    ("electric", "electricity"),
    ("water", "water"),
    ("rate", "rates_taxes"),
    ("sanitation", "sewerage"),
    ("sewer", "sewerage"),
    ("waste", "refuse"),
    ("refuse", "refuse"),
    ("levy", "levy"),
    ("insurance", "insurance"),
]
# Meter types -> destination. Prepaid electricity meters have no readings on the bill.
METER_TYPES = {"water": "water", "electricity": "electricity"}

TAX_INVOICE = "George tax invoice"
DETAILED_STATEMENT = "George detailed statement"


class ReadError(UserFacingError):
    """The file can't be read as a bill. The message is for the person uploading it."""

    def __init__(self, message: str):
        super().__init__(message, field="file")


def money(text: str) -> Decimal:
    negative = text.startswith("(") or "-" in text
    value = Decimal(re.sub(r"[^\d.]", "", text))
    return -value if negative else value


def amounts(line: str) -> list[Decimal]:
    return [money(found) for found in re.findall(AMOUNT, line)]


def _slash_date(text: str) -> str:
    return datetime.strptime(text, "%d/%m/%Y").date().isoformat()


def _cents(value: Decimal) -> Decimal:
    return value.quantize(CENT, rounding=ROUND_HALF_UP)


def _vat(excl: Decimal) -> Decimal:
    return _cents(excl * VAT_RATE)


def _rand(value: Decimal) -> str:
    whole, cents = f"{abs(value):.2f}".split(".")
    grouped = f"{int(whole):,}".replace(",", " ")
    return f"{'-' if value < 0 else ''}R {grouped}.{cents}"


def _check(ok: bool, good: str, bad: str) -> dict:
    return {"ok": ok, "label": good if ok else bad}


def extract_text(data: bytes) -> str:
    """The PDF's text, laid out as printed, with trailing space and blank runs trimmed."""
    try:
        reader = PdfReader(io.BytesIO(data))
        if reader.is_encrypted:
            raise ReadError("This PDF is password protected. Save an unprotected copy first.")
        pages = [page.extract_text(extraction_mode="layout") for page in reader.pages]
    except (PdfReadError, ValueError, KeyError) as exc:
        raise ReadError("This file couldn't be read as a PDF.") from exc
    lines = [line.rstrip() for page in pages for line in page.splitlines()]
    text = re.sub(r"\n{3,}", "\n\n", "\n".join(lines)).strip()
    if not re.search(AMOUNT, text):
        raise ReadError(
            "This PDF has no readable text, so it's probably a scan. Log it by hand instead."
        )
    return text


def _header(text: str, label: str, pattern: str) -> str:
    found = re.search(rf"{label}\s+({pattern})", text)
    return found.group(1) if found else ""


def _destination(name: str) -> str:
    lowered = name.lower()
    return next((dest for word, dest in DESTINATIONS if word in lowered), "other")


def _charge_type(name: str, destination: str) -> str:
    lowered = name.lower()
    if any(word in lowered for word in ("metered", "consumption", "usage")):
        return "usage"
    if any(word in lowered for word in ("basic", "fixed")):
        return "basic"
    if "rebate" in lowered:
        return "rebate"
    if destination in ("rates_taxes", "refuse", "sewerage", "levy", "insurance"):
        return "basic"
    return "other"


def _charge(destination, charge_type, description, excl, vat, meter=None, charged_on=None):
    return {
        "destination": destination,
        "charge_type": charge_type,
        "description": description,
        "excl": excl,
        "vat": vat,
        "meter": meter,
        "charged_on": charged_on,
    }


def _meter(kind, number, *, prepaid=False, tariff="", connection="", readings=None) -> dict:
    readings = readings or {}
    return {
        "kind": kind,
        "number": number,
        "prepaid": prepaid,
        "tariff": tariff,
        "connection": connection,
        "meter_previous": readings.get("previous"),
        "meter_current": readings.get("current"),
        "usage": readings.get("usage"),
        "days": readings.get("days"),
        "reading_from": readings.get("from"),
        "reading_to": readings.get("to"),
        "reading_type": readings.get("type", ""),
    }


# The tax invoice -----------------------------------------------------------------------------


def _services(text: str) -> tuple[list[dict], dict | None]:
    """The rows of the services table, and its Total row."""
    rows, total, inside = [], None, False
    for line in text.splitlines():
        stripped = line.strip()
        if stripped.startswith("Services") and "Closing" in stripped:
            inside = True
            continue
        if not inside:
            continue
        found = amounts(line)
        if len(found) != len(COLUMNS):
            continue
        name = re.sub(r"\s+", " ", line[: line.index(re.search(AMOUNT, line).group(0))]).strip()
        row = {"name": name, **dict(zip(COLUMNS, found, strict=True))}
        if name.lower() == "total":
            total = row
            break
        rows.append(row)
    return rows, total


def _due(text: str) -> tuple[list[Decimal], str]:
    """Amount excl VAT, VAT and total due, and the due date, from the line that ends in it."""
    for line in text.splitlines():
        found = re.search(rf"((?:{AMOUNT}\s+){{3}})({ISO_DATE})\s*$", line)
        if found:
            return amounts(found.group(1)), found.group(2)
    return [], ""


def _invoice_meters(text: str) -> list[dict]:
    """Every meter on a tax invoice: metered ones with their readings, then prepaid ones.

    Readings are one table of numbers, then one of dates, in the same order. Prepaid meters
    have a table of their own, with a tariff and connection size but no readings.
    """
    types = "|".join(name.capitalize() for name in METER_TYPES)
    number = r"-?\d+(?:\.\d+)?"
    readings = re.findall(
        rf"^\s*({types})\s+(\S+)\s+({number})\s+({number})\s+({number})\s+(\d+)\s*$",
        text,
        re.MULTILINE,
    )
    dates = re.findall(
        rf"^\s*({types})\s+({SLASH_DATE})\s+({SLASH_DATE})\s+\S+\s+(.+?)\s*$",
        text,
        re.MULTILINE,
    )
    meters = []
    for index, (kind, number_, previous, current, used, days) in enumerate(readings):
        when = dates[index] if index < len(dates) and dates[index][0] == kind else None
        meters.append(
            _meter(
                METER_TYPES[kind.lower()],
                number_,
                readings={
                    "previous": Decimal(previous),
                    "current": Decimal(current),
                    "usage": Decimal(used),
                    "days": int(days),
                    "from": _slash_date(when[1]) if when else None,
                    "to": _slash_date(when[2]) if when else None,
                    "type": when[3] if when else "",
                },
            )
        )
    for tariff, number_, connection in re.findall(
        r"^\s*Pre-?Paid\s+(\S+)\s+(\d+)\s+(\d+\s*Amps?)\s*$", text, re.MULTILINE | re.IGNORECASE
    ):
        meters.append(
            _meter(
                "electricity",
                number_,
                prepaid=True,
                tariff=tariff,
                connection=re.sub(r"\s+", " ", connection),
            )
        )
    return meters


def _water_rows(text: str) -> tuple[int, list[list[Decimal]]] | None:
    """The tax invoice's water charges table: how many Basic Fixed rows it has, and every row's
    [rate, excl, vat, incl] in print order. None when the bill has no such table."""
    start = re.search(r"^\s*Charge Type\s+Quantity", text, re.MULTILINE)
    if not start:
        return None
    block = text[start.end() :]
    end = re.search(r"^\s*(?:Page \d|Services\b|Type\s+Tariff)", block, re.MULTILINE)
    block = block[: end.start()] if end else block
    basic = re.search(r"Basic Fixed\s+(\d+(?:\.\d+)?)", block)
    rows = [found for line in block.splitlines() if len(found := amounts(line)) == 4]
    if not basic or not rows:
        return None
    return int(Decimal(basic.group(1))), rows


def _meter_water(text: str, meters: list[dict], basic_row: dict, metered_row: dict):
    """Each water meter's basic charge, free water and metered charge, from the tax invoice.

    George bills each meter on its own, its tariff bands and 6 kL free water pro-rated by its
    reading days, and prints the band rows meter by meter in the readings table's order. The
    table's Quantity and Interval cells are merged across rows, so they're ignored: each row's
    kL is its amount over its rate. VAT is 15% of each meter's total, rounded once, as the
    detailed statement shows it; the rows' own VAT can be a cent out.

    Returns (charges, checks), or (None, checks) when the bill doesn't fit, so the caller can
    fall back to splitting by kL.
    """
    table = _water_rows(text)
    water = [meter for meter in meters if meter["kind"] == "water" and meter["usage"] is not None]
    if table is None or not water:
        return None, []
    basic_count, rows = table
    basic = [row for row in rows[:basic_count] if row[1] > 0]
    usage = [row for row in rows[basic_count:] if row[1] > 0]
    free = [row for row in rows[basic_count:] if row[1] < 0]
    problems = []
    if len(basic) != len(water) or len(free) != len(water):
        problems.append(
            f"the water table has {len(basic)} basic and {len(free)} free water rows for "
            f"{len(water)} meters"
        )

    charges, index = [], 0
    for position, meter in enumerate(water):
        kl, excl = Decimal(0), ZERO
        while index < len(usage) and kl < meter["usage"] - KL_TOLERANCE:
            rate, amount = usage[index][0], usage[index][1]
            kl += amount / rate
            excl += amount
            index += 1
        if abs(kl - meter["usage"]) > KL_TOLERANCE:
            problems.append(
                f"meter {meter['number']}'s rows come to {kl:.2f} kL, not {meter['usage']}"
            )
        if position < len(free) and meter["days"]:
            allowance = FREE_WATER_KL * meter["days"] / MONTH_DAYS
            rate, amount = free[position][0], free[position][1]
            if abs(-amount / rate - allowance) > KL_TOLERANCE:
                problems.append(
                    f"meter {meter['number']}'s free water isn't 6 kL over {meter['days']} days"
                )
        if problems:
            continue
        number = meter["number"]
        charges += [
            _charge(
                "water",
                "basic",
                "Water Basic",
                basic[position][1],
                _vat(basic[position][1]),
                number,
            ),
            _charge(
                "water", "rebate", "Free water", free[position][1], _vat(free[position][1]), number
            ),
            _charge("water", "usage", "Water Metered", excl, _vat(excl), number),
        ]
    if index < len(usage) and not problems:
        problems.append(f"{len(usage) - index} water rows belong to no meter")

    if not problems:
        sums = {
            "basic": [c for c in charges if c["charge_type"] == "basic"],
            "metered": [c for c in charges if c["charge_type"] != "basic"],
        }
        for key, row in (("basic", basic_row), ("metered", metered_row)):
            excl = sum((c["excl"] for c in sums[key]), ZERO)
            vat = sum((c["vat"] for c in sums[key]), ZERO)
            if (excl, vat) != (row["billed"], row["vat"]):
                problems.append(
                    f"the meters' {row['name']} comes to {_rand(excl)} plus {_rand(vat)} VAT, "
                    f"not {_rand(row['billed'])} plus {_rand(row['vat'])}"
                )
    if problems:
        return None, [
            {
                "ok": False,
                "label": "Couldn't trace water to each meter: "
                + "; ".join(problems)
                + ". It's split by kL instead; the detailed statement has it per meter.",
            }
        ]
    return charges, [
        {"ok": True, "label": f"Water traced to each of {len(water)} meters, matching the bill"}
    ]


def _journal_parts(row: dict) -> tuple[Decimal, Decimal]:
    """A tax invoice's journal, incl VAT, as excl and VAT. Services that carry VAT this month
    carry it on their journals too."""
    if not row["vat"]:
        return row["journals"], ZERO
    excl = _cents(row["journals"] / (1 + VAT_RATE))
    return excl, row["journals"] - excl


def _read_tax_invoice(text: str) -> dict:
    rows, total = _services(text)
    if not rows or total is None:
        raise ReadError(
            "Couldn't find the services table in this PDF. Only George Municipality "
            "statements can be read so far."
        )
    meters = _invoice_meters(text)
    charges, checks, notes = [], [], []

    by_name = {row["name"]: row for row in rows}
    water, water_checks = (
        _meter_water(
            text,
            meters,
            next((row for row in rows if row["name"].lower() == "water basic"), None) or {},
            next((row for row in rows if row["name"].lower() == "water metered"), None) or {},
        )
        if {"Water Basic", "Water Metered"} <= set(by_name)
        else (None, [])
    )
    checks.extend(water_checks)

    for row in rows:
        destination = _destination(row["name"])
        charge_type = _charge_type(row["name"], destination)
        if water and row["name"] in ("Water Basic", "Water Metered"):
            if row["name"] == "Water Basic":
                charges.extend(water)
        elif row["billed"] or row["vat"]:
            charges.append(
                _charge(destination, charge_type, row["name"], row["billed"], row["vat"])
            )
        if row["interest"]:
            charge = _charge("other", "other", f"Interest: {row['name']}", row["interest"], ZERO)
            charges.append({**charge, "or_destination": destination})
        if row["journals"]:
            excl, vat = _journal_parts(row)
            charges.append(_charge(destination, "journal", f"Journal: {row['name']}", excl, vat))

    _electricity_by_amperage(charges, meters, notes)

    sums = {column: sum((row[column] for row in rows), ZERO) for column in COLUMNS}
    wrong = [column for column in COLUMNS if sums[column] != total[column]]
    checks.extend(
        {
            "ok": False,
            "label": f"The {column} column adds up to {_rand(sums[column])}, but the bill's "
            f"total is {_rand(total[column])}.",
        }
        for column in wrong
    )
    if not wrong:
        checks.append({"ok": True, "label": f"{len(rows)} services add up to the bill's totals"})

    off = [
        row["name"]
        for row in [*rows, total]
        if row["opening"]
        - abs(row["receipts"])
        + row["billed"]
        + row["vat"]
        + row["interest"]
        + row["journals"]
        != row["closing"]
    ]
    checks.append(
        _check(
            not off,
            "Every closing balance is its opening balance plus the month's movements",
            f"Closing balance doesn't follow from the movements on: {', '.join(off)}",
        )
    )

    due, due_date = _due(text)
    amount_due = total["closing"]
    if len(due) == 3:
        excl, vat, incl = due
        checks.append(
            _check(
                excl + vat == incl and incl == total["closing"],
                f"Amount due {_rand(incl)} matches the services table",
                f"Amount due {_rand(incl)} differs from the services table's "
                f"{_rand(total['closing'])}",
            )
        )
        amount_due = incl
        if total["journals"]:
            journal_vat = sum((c["vat"] for c in charges if c["charge_type"] == "journal"), ZERO)
            checks.append(
                _check(
                    journal_vat + total["vat"] == vat,
                    "The journals' VAT and the month's add up to the VAT due",
                    f"The journals' VAT ({_rand(journal_vat)}) and the month's "
                    f"({_rand(total['vat'])}) don't add up to the VAT due, {_rand(vat)}",
                )
            )
    else:
        checks.append({"ok": False, "label": "Couldn't find the amount due and due date."})

    checks.extend(_reading_checks(meters))
    statement_date = _header(text, "Statement Date", ISO_DATE)
    return {
        "format": TAX_INVOICE,
        "statement_date": statement_date,
        "values": {
            "account_number": _header(text, "Account Number", r"\d+"),
            "invoice_number": _header(text, "Tax Invoice Number", r"\S+"),
            "statement_date": statement_date or None,
            "due_date": due_date or None,
            "opening_balance": str(total["opening"]),
            "stated_total": str(total["billed"] + total["vat"] + total["interest"]),
            "amount_due": str(amount_due),
        },
        "charges": charges,
        "meters": meters,
        "checks": checks,
        "notes": notes,
    }


def _amps(meter: dict) -> int | None:
    found = re.match(r"(\d+)", meter["connection"] or "")
    return int(found.group(1)) if found else None


def _electricity_by_amperage(charges: list[dict], meters: list[dict], notes: list[str]):
    """Puts a tax invoice's one electricity basic charge on the meter it's for.

    George's prepaid tariff charges only connections over 20 A, so with one such meter the
    charge is that meter's. Otherwise it's shared per meter, as before.
    """
    electricity = [
        c
        for c in charges
        if c["destination"] == "electricity" and c["charge_type"] == "basic" and not c["meter"]
    ]
    prepaid = [m for m in meters if m["kind"] == "electricity"]
    over = [m for m in prepaid if (_amps(m) or 0) > 20]
    if len(electricity) != 1 or len(prepaid) < 2:
        return
    if len(over) == 1:
        electricity[0]["meter"] = over[0]["number"]
        notes.append(
            f"Electricity basic is the {over[0]['connection']} meter's: George charges only "
            "connections over 20 A."
        )


# The detailed statement ----------------------------------------------------------------------

READINGS = re.compile(
    rf"Reading dates:\s*Cur\s+({SLASH_DATE})\s+Prev\s+({SLASH_DATE})\s+\((\d+)\s+days\)\s*"
    r"Cur\s+([\d.]+)\s+Prev\s+([\d.]+)\s+Cons\s+([\d.]+)\s*KL\s*"
    r"Meter\s+(\S+)(?:\s+\((\w+)\))?"
)
WORKING = re.compile(r"(\d+\.\d+)\s*x\s*(\d+\.\d+)\s*=\s*(-?\d+\.\d{2})")
PHYSICAL_METER = re.compile(r"Physical Meter Nr:\s*(\S+)")
SECTIONS = ["Property Rates", "Waste Disposal", "Sanitation", "Electricity", "Water"]


def _words(text: str) -> str:
    """Details text with its runs of spaces squeezed, and words the PDF breaks after a W joined
    up again ("Ow nership", "Dw elling")."""
    text = re.sub(r"\s+", " ", text).strip()
    return re.sub(r"\b([A-Za-z]?[Ww]) (?=[a-z])", r"\1", text)


def _value_below(lines: list[str], label: str, pattern: str) -> str:
    """The last `pattern` on the first line under `label` that has one: the statement prints
    its header as labels over values."""
    for index, line in enumerate(lines):
        if line.rstrip().endswith(label):
            for below in lines[index + 1 : index + 4]:
                found = re.findall(pattern, below)
                if found:
                    return found[-1]
    return ""


def _read_detailed_statement(text: str) -> dict:
    lines = text.splitlines()
    offsets, at = [], 0
    for line in lines:
        offsets.append(at)
        at += len(line) + 1

    readings = {
        found.group(7): {
            "position": found.start(),
            "to": _slash_date(found.group(1)),
            "from": _slash_date(found.group(2)),
            "days": int(found.group(3)),
            "current": Decimal(found.group(4)).normalize(),
            "previous": Decimal(found.group(5)).normalize(),
            "usage": Decimal(found.group(6)).normalize(),
            "type": found.group(8) or "Actual",
        }
        for found in READINGS.finditer(text)
    }

    rows, subtotals, section, levies, checks = [], {}, None, None, []
    for index, line in enumerate(lines):
        stripped = line.strip()
        if stripped in SECTIONS:
            section = stripped
            continue
        found = amounts(line)
        if len(found) != 3 or not re.search(AMOUNT + r"\s*$", line):
            continue
        label = line[: line.index(re.search(AMOUNT, line).group(0))]
        if "Opening Balance" in label or "Total Amount" in label:
            continue
        if "Total Levies for the Month" in label:
            levies = found
            continue
        if "Sub Total" in label:
            subtotals[section] = found
            continue
        dated = re.match(rf"\s*({ISO_DATE})\s+(.*)$", label)
        if not dated:
            continue
        rows.append(
            {
                "section": section,
                "line": index,
                "date": dated.group(1),
                "details": dated.group(2),
                "excl": found[0],
                "vat": found[1],
                "incl": found[2],
            }
        )
    if not rows or levies is None:
        raise ReadError("Couldn't find the charges in this detailed statement.")

    def following(row, stop_at_blank=True) -> list[str]:
        """The lines after a row, up to the next row or (optionally) a blank line."""
        out = []
        for line in lines[row["line"] + 1 :]:
            if not line.strip() and stop_at_blank:
                break
            if (
                re.match(rf"\s*{ISO_DATE}\s", line)
                or "Sub Total" in line
                or line.strip() in SECTIONS
            ):
                break
            out.append(line)
        return out

    charges, meters = [], {}
    for row in rows:
        details = row["details"]
        if row["section"] is None:
            # A journal: "Billing … Journal - <service> - <reason>", wrapped over two lines.
            text_ = _words(" ".join([details, *following(row)]))
            service = re.search(r"Journal - (.+?) - (.*)$", text_)
            destination = _destination(service.group(1) if service else text_)
            description = f"Journal: {service.group(1)} - {service.group(2)}" if service else text_
            charges.append(
                _charge(
                    destination, "journal", description, row["excl"], row["vat"], None, row["date"]
                )
            )
            continue

        destination = _destination(row["section"])
        position = offsets[row["line"]]
        before = text[:position]
        meter = PHYSICAL_METER.search(line := lines[row["line"]])
        previous_text = "\n".join(lines[max(0, row["line"] - 2) : row["line"]])
        if "Free Water" in previous_text:
            after = PHYSICAL_METER.search("\n".join(following(row, stop_at_blank=False)))
            number = after.group(1) if after else None
            charges.append(
                _charge(destination, "rebate", "Free water", row["excl"], row["vat"], number)
            )
        elif WORKING.search(line):
            # Metered: the readings block printed above it names the meter.
            near = [(r["position"], n) for n, r in readings.items() if r["position"] < position]
            number = max(near)[1] if near else None
            span = text[max(near)[0] if near else position : position + len(line) + 1]
            span += "\n".join(following(row, stop_at_blank=False))
            worked = sum((Decimal(w[2]) for w in WORKING.findall(span)), ZERO)
            checks.append(
                _check(
                    worked == row["excl"],
                    f"Meter {number}'s band workings add up to its {_rand(row['excl'])}",
                    f"Meter {number}'s band workings add up to {_rand(worked)}, not "
                    f"{_rand(row['excl'])}",
                )
            )
            charges.append(
                _charge(destination, "usage", "Water Metered", row["excl"], row["vat"], number)
            )
        elif meter:
            number = meter.group(1)
            connection = re.search(r"Meter Connection Size:\s*(\d+)", "\n".join(following(row)))
            if destination == "electricity":
                tariff = before.rstrip().splitlines()[-1].strip() if before.strip() else ""
                meters.setdefault(
                    number,
                    _meter(
                        "electricity",
                        number,
                        prepaid="prepaid" in tariff.lower(),
                        tariff=tariff.split(" - ")[0],
                        connection=f"{connection.group(1)} Amps" if connection else "",
                    ),
                )
                description = "Electricity Basic"
            else:
                description = "Water Basic"
            charges.append(
                _charge(destination, "basic", description, row["excl"], row["vat"], number)
            )
        else:
            description = _words(details)
            charge_type = "rebate" if description.lower().startswith("rebate") else "basic"
            charges.append(_charge(destination, charge_type, description, row["excl"], row["vat"]))

    water = [
        _meter("water", number, readings=reading)
        for number, reading in sorted(readings.items(), key=lambda item: item[1]["position"])
    ]
    meter_list = [*water, *meters.values()]

    checks.extend(
        {
            "ok": False,
            "label": f"{row['details'].strip()}: excl plus VAT isn't {_rand(row['incl'])}",
        }
        for row in rows
        if row["excl"] + row["vat"] != row["incl"]
    )
    wrong = []
    for name, subtotal in subtotals.items():
        mine = [row for row in rows if row["section"] == name]
        sums = [sum((row[key] for row in mine), ZERO) for key in ("excl", "vat", "incl")]
        if sums != subtotal:
            wrong.append(name or "Journals")
    checks.append(
        _check(
            not wrong and bool(subtotals),
            f"{len(subtotals)} sections add up to their sub totals",
            f"Lines don't add up to the sub total of: {', '.join(wrong) or 'any section'}",
        )
    )
    month = [subtotal for name, subtotal in subtotals.items() if name is not None]
    month_sum = [sum((s[i] for s in month), ZERO) for i in range(3)]
    checks.append(
        _check(
            month_sum == levies,
            f"The sections add up to the month's levies, {_rand(levies[2])}",
            f"The sections add up to {_rand(month_sum[2])}, not the month's {_rand(levies[2])}",
        )
    )
    journals = subtotals.get(None, [ZERO, ZERO, ZERO])

    due = []
    for index, line in enumerate(lines):
        if "Total Amount Due" in line:
            due = next(
                (found for below in lines[index + 1 : index + 3] if (found := amounts(below))), []
            )
            break
    amount_due = due[-1] if due else levies[2] + journals[2]
    checks.append(
        _check(
            bool(due) and journals[2] + levies[2] == amount_due,
            f"Journals and the month's levies add up to the amount due, {_rand(amount_due)}",
            f"Journals ({_rand(journals[2])}) and levies ({_rand(levies[2])}) don't add up to "
            f"the amount due" + (f", {_rand(amount_due)}" if due else " (not found)"),
        )
    )
    checks.extend(_reading_checks(water))

    opening = next((amounts(line) for line in lines if "Opening Balance" in line), [ZERO])
    statement_date = _value_below(lines, "Statement Date", ISO_DATE)
    invoice = re.search(r"\b(\d{6}/\d{6,})\b", text)
    return {
        "format": DETAILED_STATEMENT,
        "statement_date": statement_date,
        "values": {
            "account_number": _header(text, "Account Number", r"\d+"),
            "invoice_number": invoice.group(1) if invoice else "",
            "statement_date": statement_date or None,
            "due_date": _value_below(lines, "Due Date", ISO_DATE) or None,
            "opening_balance": str(opening[-1]),
            "stated_total": str(levies[2]),
            "amount_due": str(amount_due),
        },
        "charges": charges,
        "meters": meter_list,
        "checks": checks,
        "notes": [],
    }


# Both formats --------------------------------------------------------------------------------


def _reading_checks(meters: list[dict]) -> list[dict]:
    every_meter = [meter for meter in meters if meter["usage"] is not None]
    misread = [
        meter
        for meter in every_meter
        if meter["meter_current"] - meter["meter_previous"] != meter["usage"]
    ]
    checks = [
        {
            "ok": False,
            "label": f"Meter {meter['number']}: {meter['meter_current']} minus "
            f"{meter['meter_previous']} isn't the {meter['usage']} printed.",
        }
        for meter in misread
    ]
    if every_meter and not misread:
        count = len(every_meter)
        match = "reading matches its" if count == 1 else "readings match their"
        checks.append({"ok": True, "label": f"{count} meter {match} usage"})
    return checks


def _line(charge, excl, vat, meter=None, with_readings=False) -> dict:
    line = {
        "section": charge["section"],
        "charge_type": charge["charge_type"],
        "description": charge["description"],
        "charged_on": charge.get("charged_on"),
        "amount_excl": str(excl),
        "vat": str(vat),
        "meter_number": "",
        "meter_previous": None,
        "meter_current": None,
        "reading_from": None,
        "reading_to": None,
        "usage": None,
    }
    if meter:
        line["meter_number"] = meter["number"]
    if meter and with_readings and meter["usage"] is not None:
        line.update(
            meter_previous=str(meter["meter_previous"]),
            meter_current=str(meter["meter_current"]),
            reading_from=meter["reading_from"],
            reading_to=meter["reading_to"],
            usage=str(meter["usage"]),
        )
    return line


def allocate(amount: Decimal, weights: list[Decimal]) -> list[Decimal]:
    """`amount` split in proportion to `weights`, to the cent, with the shares adding up exactly."""
    cents = int(abs(amount) * 100)
    total = sum(weights)
    exact = [cents * weight / total for weight in weights]
    shares = [int(share) for share in exact]
    by_remainder = sorted(range(len(exact)), key=lambda i: exact[i] - shares[i], reverse=True)
    for index in by_remainder[: cents - sum(shares)]:
        shares[index] += 1
    sign = -1 if amount < 0 else 1
    return [(Decimal(sign * share) / 100).quantize(CENT) for share in shares]


def lay_out(charges: list[dict], meters: list[dict], owners: dict) -> list[dict]:
    """The bill's shares: [{"rental_unit": id or None, "owner": bool, "lines": [...]}].

    Each charge carries its `allocation` (allocation.py). Owner charges go on the owner's share
    and fixed-unit ones on that unit's. Split charges go by meter: `owners` maps meter numbers
    to rental units, and until every meter on the bill has one, split charges stay on one
    share with no unit (None), for the person to split. Once they do, a charge for one meter
    goes to its unit; one printed for several meters is shared, fees equally per meter and
    usage by kL; and everything else (rates, refuse, sanitation) evenly between the units.

    Readings stay with the meter's unit whoever pays: a meter's readings go on its unit's usage
    line when that's the only one for the meter; otherwise the meter gets a line of its own
    carrying its readings but no money.
    """
    linked = bool(meters) and all(meter["number"] in owners for meter in meters)

    def unit_of(meter):
        return owners[meter["number"]] if linked else None

    by_number = {meter["number"]: meter for meter in meters}
    # In unit order, not print order: the two formats print different meters in different
    # orders, and the first unit gets a split's odd cent.
    split_units = sorted({unit_of(meter) for meter in meters}, key=lambda unit: unit or 0) or [None]
    shares: dict = {}
    placed = set()

    def put(key, charge, excl, vat, meter=None):
        # Readings go on a usage line in the meter's own unit's share.
        mine = meter and key == unit_of(meter) and meter["number"] not in placed
        with_readings = bool(mine and charge["charge_type"] == "usage")
        if with_readings and meter["usage"] is not None:
            placed.add(meter["number"])
        shares.setdefault(key, []).append(_line(charge, excl, vat, meter, with_readings))

    for unit in split_units:
        shares.setdefault(unit, [])
    for charge in charges:
        allocation = charge["allocation"]
        meter = by_number.get(charge.get("meter") or "")
        if allocation["to"] == OWNER:
            put(OWNER, charge, charge["excl"], charge["vat"], meter)
            continue
        if allocation["to"] == UNIT:
            put(allocation["rental_unit"], charge, charge["excl"], charge["vat"], meter)
            continue
        if meter:
            put(unit_of(meter), charge, charge["excl"], charge["vat"], meter)
            continue
        own = [meter for meter in meters if meter["kind"] == charge["destination"]]
        if not own:
            weights = dict.fromkeys(split_units, Decimal(1))
        else:
            weights = dict.fromkeys(split_units, Decimal(0))
            by_usage = charge["charge_type"] == "usage" and all(m["usage"] for m in own)
            for meter_ in own:
                weights[unit_of(meter_)] += meter_["usage"] if by_usage else Decimal(1)
        sharing = [unit for unit in split_units if weights[unit]]
        excls = allocate(charge["excl"], [weights[unit] for unit in sharing])
        vats = allocate(charge["vat"], [weights[unit] for unit in sharing])
        for unit, excl, vat in zip(sharing, excls, vats, strict=True):
            mine = [meter_ for meter_ in own if unit_of(meter_) == unit]
            put(unit, charge, excl, vat, mine[0] if len(mine) == 1 else None)

    for meter in meters:
        if meter["usage"] is None or meter["number"] in placed or not charges:
            continue
        section = next((c["section"] for c in charges if c["destination"] == meter["kind"]), None)
        if section is None:
            continue
        description = f"Meter {meter['number']}"
        if meter["reading_type"]:
            description += f" ({meter['reading_type']})"
        own_lines = shares.setdefault(unit_of(meter), [])
        # After the section's other lines, so the editor shows them together.
        at = max(
            (i + 1 for i, line in enumerate(own_lines) if line["section"] == section),
            default=len(own_lines),
        )
        reading = {"section": section, "charge_type": "usage", "description": description}
        own_lines.insert(at, _line(reading, ZERO, ZERO, meter, with_readings=True))

    # Units first, the owner last; a share nothing went to is dropped, but one always stays.
    ordered = [key for key in shares if key != OWNER] + ([OWNER] if OWNER in shares else [])
    kept = [key for key in ordered if shares[key]] or ordered[:1]
    return [
        {
            "rental_unit": None if key == OWNER else key,
            "owner": key == OWNER,
            "lines": shares[key],
        }
        for key in kept
    ]


def read_bill(text: str, layout: dict, owners: dict | None = None, units=None) -> dict:
    """The draft bill in `text`, laid out on `layout` (a template definition).

    `owners` maps meter numbers to rental unit ids; see lay_out for how it splits the lines.
    `units` is the rental unit ids an allocation may name; any other is treated as a split.
    """
    if "Total Levies for the Month" in text:
        bill = _read_detailed_statement(text)
    else:
        bill = _read_tax_invoice(text)
    owners = owners or {}
    notes, checks = bill["notes"], bill["checks"]

    sections = {}
    for section in layout["sections"]:
        sections.setdefault(section["destination"], section)
    placed = []
    for charge in bill["charges"]:
        section = sections.get(charge["destination"])
        if section is None and charge.get("or_destination"):
            section = sections.get(charge["or_destination"])
        section = section or sections.get("other")
        if section is None:
            notes.append(
                f"The template has no section for {charge['description']} "
                f"({_rand(charge['excl'])} plus {_rand(charge['vat'])} VAT), so it was left out. "
                "Add an Other section to keep it."
            )
            continue
        allocation = allocation_for(section, charge["charge_type"])
        if (
            allocation["to"] == UNIT
            and units is not None
            and allocation.get("rental_unit") not in units
        ):
            notes.append(
                f"The template sends {section['label']} to a unit that no longer exists, so "
                f"{charge['description']} is split instead."
            )
            allocation = {"to": SPLIT}
        placed.append(
            {
                **charge,
                "section": section["key"],
                # The section's, so a service filed under Other isn't split per meter.
                "destination": section["destination"],
                "allocation": allocation,
            }
        )

    meters = bill["meters"]
    shares = lay_out(placed, meters, owners)
    lines = [line for share in shares for line in share["lines"]]

    def total(of):
        return sum((Decimal(line["amount_excl"]) + Decimal(line["vat"]) for line in of), ZERO)

    month = total([line for line in lines if line["charge_type"] != "journal"])
    stated = Decimal(bill["values"]["stated_total"])
    checks.append(
        _check(
            month == stated,
            f"The lines come to the month's {_rand(stated)} including VAT",
            f"The lines come to {_rand(month)}, not the month's {_rand(stated)}: some charges "
            "have nowhere to go.",
        )
    )
    if any(line["charge_type"] == "journal" for line in lines):
        due = Decimal(bill["values"]["amount_due"])
        checks.append(
            _check(
                total(lines) == due,
                f"With the journals, the lines come to the amount due, {_rand(due)}",
                f"With the journals, the lines come to {_rand(total(lines))}, not the amount "
                f"due, {_rand(due)}",
            )
        )
    units_on_bill = [share for share in shares if not share["owner"]]
    if len(units_on_bill) > 1:
        notes.append(
            f"Split between {len(units_on_bill)} units by their meters; the property's other "
            "charges evenly."
        )

    period = (
        month_start(date.fromisoformat(bill["statement_date"])) if bill["statement_date"] else None
    )
    return {
        "format": bill["format"],
        "period": period.isoformat() if period else None,
        "values": bill["values"],
        "units": shares,
        "meters": [
            {
                **{
                    key: meter[key] for key in ("kind", "number", "prepaid", "tariff", "connection")
                },
                "usage": None if meter["usage"] is None else str(meter["usage"]),
                "rental_unit": owners.get(meter["number"]),
            }
            for meter in meters
        ],
        "checks": checks,
        "notes": notes,
        "raw_text": text,
    }
