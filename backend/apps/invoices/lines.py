"""The lines on an invoice, kept on it as JSON (Invoice.lines) so it goes on saying what it said
when it was issued. Every line has the same keys; amounts are text, so none are rounded."""

from datetime import date
from decimal import ROUND_HALF_UP, Decimal

from apps.bills.models import BillUnit
from apps.core.money import ZERO

CENTS = Decimal("0.01")


def totals(lines: list[dict]) -> dict[str, Decimal]:
    """The lines added up: {"amount_excl": .., "vat": .., "total": ..}."""
    return {
        name: sum((Decimal(line[name]) for line in lines), ZERO)
        for name in ("amount_excl", "vat", "total")
    }


def rent_line(description: str, period: date, amount: Decimal) -> dict:
    return {
        "section": "Rent",
        "charge_type": "rent",
        "description": f"{description}, {period:%B %Y}",
        "charged_on": None,
        "meter_number": "",
        "usage": None,
        "usage_unit": "",
        "amount_excl": f"{amount:.2f}",
        "vat": "0.00",
        "total": f"{amount:.2f}",
    }


def custom_line(description: str, quantity: Decimal, unit_price: Decimal, vat_rate: int) -> dict:
    """A hand-made line. Its amounts are worked out here, whatever the browser showed."""
    excl = (quantity * unit_price).quantize(CENTS, ROUND_HALF_UP)
    vat = (excl * vat_rate / 100).quantize(CENTS, ROUND_HALF_UP)
    return {
        "section": "",
        "charge_type": "custom",
        "description": description,
        "quantity": f"{quantity.normalize():f}",
        "unit_price": f"{unit_price:.2f}",
        "vat_rate": vat_rate,
        "charged_on": None,
        "meter_number": "",
        "usage": None,
        "usage_unit": "",
        "amount_excl": f"{excl:.2f}",
        "vat": f"{vat:.2f}",
        "total": f"{excl + vat:.2f}",
    }


def bill_lines(share: BillUnit) -> list[dict]:
    """What a share of a municipal bill says now, in the bill's section order."""
    sections = {section["key"]: section for section in share.bill.layout.get("sections", [])}
    order = list(sections)
    lines = sorted(
        share.lines.all(),
        key=lambda line: (
            order.index(line.section) if line.section in order else len(order),
            line.position,
        ),
    )
    return [
        {
            "section": sections.get(line.section, {}).get("label", line.section),
            "charge_type": line.charge_type,
            "description": line.description,
            "charged_on": line.charged_on.isoformat() if line.charged_on else None,
            "meter_number": line.meter_number,
            "usage": None if line.usage is None else str(line.usage.normalize()),
            "usage_unit": sections.get(line.section, {}).get("usage_unit", ""),
            "amount_excl": str(line.amount_excl),
            "vat": str(line.vat),
            "total": str(line.total),
        }
        for line in lines
    ]
