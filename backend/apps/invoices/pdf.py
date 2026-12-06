"""An invoice as a PDF to send to the tenant: who it's from and to, its lines, and where to pay.

Built with ReportLab's layout engine, in its standard Helvetica, so it needs no fonts or system
libraries in the image. The payment reference is the invoice number, so a payment can be
matched back to it.
"""

from __future__ import annotations

import io
from decimal import Decimal
from xml.sax.saxutils import escape

from reportlab.lib import colors
from reportlab.lib.enums import TA_RIGHT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import KeepTogether, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from .models import Invoice, InvoiceTemplate

INK = colors.HexColor("#1f2933")
MUTED = colors.HexColor("#6b7280")
RULE = colors.HexColor("#d1d5db")
SHADE = colors.HexColor("#f3f4f6")
PAID = colors.HexColor("#047857")

_base = getSampleStyleSheet()["Normal"]
BODY = ParagraphStyle(
    "body", parent=_base, fontName="Helvetica", fontSize=9, leading=12, textColor=INK
)
SMALL = ParagraphStyle("small", parent=BODY, fontSize=8, leading=10, textColor=MUTED)
LABEL = ParagraphStyle("label", parent=SMALL, fontName="Helvetica-Bold", textColor=MUTED)
RIGHT = ParagraphStyle("right", parent=BODY, alignment=TA_RIGHT)
RIGHT_BOLD = ParagraphStyle("right-bold", parent=RIGHT, fontName="Helvetica-Bold")
NAME = ParagraphStyle("name", parent=BODY, fontName="Helvetica-Bold", fontSize=13, leading=16)
TITLE = ParagraphStyle(
    "title", parent=BODY, fontName="Helvetica-Bold", fontSize=20, leading=24, alignment=TA_RIGHT
)


def rand(value) -> str:
    """R 1 059.04, as the municipality prints amounts; credits as -R 150.42."""
    value = Decimal(str(value))
    whole, cents = f"{abs(value):.2f}".split(".")
    return f"{'-' if value < 0 else ''}R {int(whole):,}.{cents}".replace(",", " ")


def day(value) -> str:
    return f"{value:%d %B %Y}".lstrip("0") if value else "—"


def _text(value: str) -> str:
    """Escaped for a Paragraph, keeping line breaks."""
    return "<br/>".join(escape(line) for line in value.strip().splitlines())


def _lines(*parts: str) -> Paragraph:
    return Paragraph("<br/>".join(part for part in parts if part), BODY)


def _parties(invoice: Invoice, settings: InvoiceTemplate) -> Table:
    sender = [Paragraph(escape(settings.from_name or "Invoice"), NAME)]
    contact = " · ".join(escape(part) for part in (settings.email, settings.phone) if part)
    sender.append(_lines(_text(settings.from_address), contact))

    unit = invoice.rental_unit
    if unit is None and invoice.is_custom:
        to = _lines(
            f"<b>{escape(invoice.party_name)}</b>",
            _text(invoice.party_address),
            escape(invoice.party_email),
        )
    elif unit is None:
        to = _lines("<b>Owner's share</b>", escape(settings.from_name))
    else:
        to = _lines(
            f"<b>{escape(unit.tenant_name or unit.name)}</b>",
            escape(unit.name) if unit.tenant_name else "",
            _text(unit.address),
            escape(unit.tenant_email),
        )

    facts = Table(
        [
            [Paragraph("Invoice number", LABEL), Paragraph(escape(invoice.number), RIGHT_BOLD)],
            [Paragraph("Issued", LABEL), Paragraph(day(invoice.issued_on), RIGHT)],
            [Paragraph("Due", LABEL), Paragraph(day(invoice.due_on), RIGHT)],
            [Paragraph("For", LABEL), Paragraph(escape(invoice.subject), RIGHT)],
        ],
        colWidths=[28 * mm, 54 * mm],
        style=TableStyle(
            [
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("LEFTPADDING", (0, 0), (-1, -1), 0),
                ("RIGHTPADDING", (0, 0), (-1, -1), 0),
            ]
        ),
    )
    title = Paragraph("PAID" if invoice.is_paid else "INVOICE", TITLE)
    return Table(
        [
            [sender, [title, Spacer(0, 3 * mm), facts]],
            [[Spacer(0, 6 * mm), Paragraph("BILL TO", LABEL), to], ""],
        ],
        colWidths=[92 * mm, 82 * mm],
        style=TableStyle(
            [
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("LEFTPADDING", (0, 0), (-1, -1), 0),
                ("RIGHTPADDING", (0, 0), (-1, -1), 0),
                ("TEXTCOLOR", (1, 0), (1, 0), PAID if invoice.is_paid else INK),
            ]
        ),
    )


def _detail(line: dict) -> str:
    parts = [escape(line["group"])] if line.get("group") else []
    if line.get("section"):
        parts.append(escape(line["section"]))
    if line.get("quantity") and line["quantity"] != "1":
        parts.append(f"{escape(line['quantity'])} × {rand(Decimal(line['unit_price']))}")
    if line.get("vat_rate"):
        parts.append(f"{line['vat_rate']}% VAT")
    if line.get("meter_number"):
        parts.append(f"meter {escape(line['meter_number'])}")
    if line.get("usage"):
        parts.append(f"{escape(line['usage'])} {escape(line.get('usage_unit') or '')}".strip())
    if line.get("charged_on"):
        parts.append(f"dated {escape(line['charged_on'])}")
    return " · ".join(parts)


def _charges(invoice: Invoice) -> Table:
    header = ["Description", "Excl VAT", "VAT", "Total"]
    rows = [[Paragraph(f"<b>{text}</b>", RIGHT if i else BODY) for i, text in enumerate(header)]]
    for line in invoice.lines:
        rows.append(
            [
                Paragraph(
                    f"{escape(line['description'] or line['section'])}<br/>"
                    f"<font size=7 color='#6b7280'>{_detail(line)}</font>",
                    BODY,
                ),
                Paragraph(rand(line["amount_excl"]), RIGHT),
                Paragraph(rand(line["vat"]), RIGHT),
                Paragraph(rand(line["total"]), RIGHT),
            ]
        )
    totals = [
        ("Excl VAT", rand(invoice.amount_excl), RIGHT),
        ("VAT", rand(invoice.vat), RIGHT),
        ("Total due" if not invoice.is_paid else "Total", rand(invoice.total), RIGHT_BOLD),
    ]
    first_total = len(rows)
    for label, value, style in totals:
        rows.append(["", Paragraph(label, style), "", Paragraph(value, style)])
    return Table(
        rows,
        colWidths=[94 * mm, 28 * mm, 24 * mm, 28 * mm],
        repeatRows=1,
        style=TableStyle(
            [
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("LINEBELOW", (0, 0), (-1, 0), 0.8, INK),
                ("LINEBELOW", (0, 1), (-1, first_total - 1), 0.4, RULE),
                ("SPAN", (1, first_total), (2, first_total)),
                ("SPAN", (1, first_total + 1), (2, first_total + 1)),
                ("SPAN", (1, first_total + 2), (2, first_total + 2)),
                ("LINEABOVE", (1, first_total + 2), (-1, first_total + 2), 0.8, INK),
                ("LEFTPADDING", (0, 0), (0, -1), 0),
                ("RIGHTPADDING", (-1, 0), (-1, -1), 0),
            ]
        ),
    )


def _payment(invoice: Invoice, settings: InvoiceTemplate) -> Table:
    if invoice.is_paid:
        rows = [[Paragraph(f"<b>Paid on {day(invoice.paid_on)}. Thank you.</b>", BODY)]]
        return Table(rows, colWidths=[174 * mm], style=_box())
    details = [
        ("Bank", settings.bank_name),
        ("Account holder", settings.account_holder or settings.from_name),
        ("Account number", settings.account_number),
        ("Branch code", settings.branch_code),
        ("Account type", settings.account_type),
        ("Reference", invoice.number),
    ]
    rows = [[Paragraph("HOW TO PAY", LABEL), ""]]
    if not (settings.bank_name and settings.account_number):
        rows.append([Paragraph("Ask for payment details.", BODY), ""])
    else:
        rows += [
            [Paragraph(label, SMALL), Paragraph(f"<b>{escape(value)}</b>", BODY)]
            for label, value in details
            if value
        ]
    rows.append(
        [Paragraph(f"Please pay {rand(invoice.total)} by {day(invoice.due_on)}.", BODY), ""]
    )
    return Table(rows, colWidths=[40 * mm, 134 * mm], style=_box(span_last=True))


def _box(span_last: bool = False) -> TableStyle:
    commands = [
        ("BACKGROUND", (0, 0), (-1, -1), SHADE),
        ("BOX", (0, 0), (-1, -1), 0.4, RULE),
        ("LEFTPADDING", (0, 0), (-1, -1), 4 * mm),
        ("TOPPADDING", (0, 0), (-1, 0), 3 * mm),
        ("BOTTOMPADDING", (0, -1), (-1, -1), 3 * mm),
    ]
    if span_last:
        commands += [("SPAN", (0, 0), (-1, 0)), ("SPAN", (0, -1), (-1, -1))]
    return TableStyle(commands)


def render_invoice(invoice: Invoice, settings: InvoiceTemplate) -> bytes:
    out = io.BytesIO()
    document = SimpleDocTemplate(
        out,
        pagesize=A4,
        leftMargin=18 * mm,
        rightMargin=18 * mm,
        topMargin=18 * mm,
        bottomMargin=18 * mm,
        title=f"Invoice {invoice.number}",
        author=settings.from_name or "",
        subject=invoice.subject,
    )
    story = [
        _parties(invoice, settings),
        Spacer(0, 8 * mm),
        _charges(invoice),
        Spacer(0, 8 * mm),
        KeepTogether(_payment(invoice, settings)),
    ]
    if settings.footer.strip():
        story += [Spacer(0, 5 * mm), Paragraph(_text(settings.footer), SMALL)]
    document.build(story)
    return out.getvalue()
