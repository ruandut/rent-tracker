"""Emailing an invoice, with its PDF, through the realm's mail settings (0003)."""

from __future__ import annotations

from django.utils import timezone

from apps.notifications.delivery import DeliveryError, send_email
from apps.notifications.models import DeliverySettings

from .models import Invoice, InvoiceTemplate
from .pdf import day, rand, render_invoice


def _body(invoice: Invoice, template: InvoiceTemplate) -> str:
    unit = invoice.rental_unit
    name = (unit.tenant_name or unit.name) if unit else invoice.party_name
    greeting = f"Hi {name}," if name else "Hi,"
    lines = [greeting, "", f"Attached is invoice {invoice.number}, for {invoice.subject}.", ""]
    if invoice.is_paid:
        lines.append(f"It was paid on {day(invoice.paid_on)}. Thank you.")
    else:
        lines += [
            f"Amount due: {rand(invoice.total)}",
            f"Due: {day(invoice.due_on)}",
            f"Payment reference: {invoice.number}",
        ]
    if template.from_name:
        lines += ["", template.from_name]
    return "\n".join(lines)


def email_invoice(invoice: Invoice, to: str = "") -> str:
    """Sends the invoice and records it on the invoice. Returns the address it went to.

    Raises DeliveryError, after keeping the reason on the invoice, when it can't be sent.
    """
    to = to or invoice.recipient_email
    try:
        if not to:
            if invoice.rental_unit is None and invoice.is_custom:
                raise DeliveryError(f"Enter an address to send {invoice.party}'s invoice to.")
            if invoice.rental_unit is None:
                raise DeliveryError("Enter an address to send the owner's invoice to.")
            raise DeliveryError(
                f"{invoice.rental_unit.name} has no tenant email. Add one on the Units page."
            )
        settings = DeliverySettings.load(invoice.realm)
        template = InvoiceTemplate.for_invoice(invoice)
        sender = template.from_name or "Rent Tracker"
        send_email(
            settings,
            to,
            f"Invoice {invoice.number} from {sender}",
            _body(invoice, template),
            attachments=[
                (
                    f"Invoice {invoice.number} {invoice.party}.pdf",
                    render_invoice(invoice, template),
                    "application/pdf",
                )
            ],
            # A copy to the sender, as a record of what went out.
            bcc=[settings.from_email] if settings.from_email and settings.from_email != to else [],
            reply_to=[template.email] if template.email else [],
        )
    except DeliveryError as exc:
        invoice.email_error = exc.message
        invoice.save(update_fields=["email_error", "updated_at"])
        raise
    invoice.emailed_at = timezone.now()
    invoice.emailed_to = to
    invoice.email_error = ""
    invoice.save(update_fields=["emailed_at", "emailed_to", "email_error", "updated_at"])
    return to
