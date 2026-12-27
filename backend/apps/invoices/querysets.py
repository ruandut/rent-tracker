"""Rules about many invoices, rents or templates at once: picking them out, and making new ones.

Each is strict about realms (realms/querysets.py). A rule about one row is a method on its model.
"""

from datetime import date, timedelta

from django.db.models import Prefetch, Q
from django.utils import timezone

from apps.realms.querysets import TenantQuerySet, realm_id_of

from .lines import custom_line, rent_line


class RentScheduleQuerySet(TenantQuerySet):
    def enabled(self):
        return self.filter(is_enabled=True)

    def combining(self):
        """Rents whose unit gets its municipal charges on the rent invoice."""
        return self.filter(combine_municipal=True)

    def listed(self):
        """With what the list shows. past_months() reads each unit's invoices, but not their
        lines, which are most of the data."""
        from .models import Invoice

        invoices = Prefetch("rental_unit__invoices", Invoice.objects.defer("lines"))
        return self.select_related("rental_unit").prefetch_related(invoices)


class InvoiceQuerySet(TenantQuerySet):
    def paid(self):
        return self.filter(paid_on__isnull=False)

    def unpaid(self):
        return self.filter(paid_on__isnull=True)

    def rent(self):
        return self.filter(kind=self.model.Kind.RENT)

    def owners(self):
        """The owner's shares of bills, which a hand-made invoice for someone else isn't."""
        return self.filter(rental_unit__isnull=True).exclude(kind=self.model.Kind.CUSTOM)

    def charging(self, bill_id):
        """A bill's own invoices, and the rent invoices that carry its charges."""
        return self.filter(Q(bill_id=bill_id) | Q(combined_shares__bill_id=bill_id)).distinct()

    def listed(self):
        """With what the list shows."""
        return self.select_related("rental_unit", "transaction", "bill", "template")

    def next_number(self, period: date) -> str:
        """The month's lowest free number, shared by every kind of invoice: 2026-12-04."""
        prefix = f"{period:%Y-%m}-"
        used = set(self.filter(number__startswith=prefix).values_list("number", flat=True))
        sequence = 1
        while f"{prefix}{sequence:02d}" in used:
            sequence += 1
        return f"{prefix}{sequence:02d}"

    def issue(self, realm, period: date, lines: list[dict], **fields):
        """A new invoice of any kind: the month's next number, and amounts that match its lines."""
        number = self.in_realm(realm).next_number(period)
        invoice = self.model(realm_id=realm_id_of(realm), number=number, period=period, **fields)
        invoice.set_lines(lines)
        invoice.save()
        return invoice

    def issue_rent(self, schedule, period: date, issued_on: date):
        """A month of a unit's rent."""
        return self.issue(
            schedule.realm_id,
            period,
            [rent_line(schedule.description, period, schedule.amount)],
            kind=self.model.Kind.RENT,
            rent_schedule=schedule,
            rental_unit=schedule.rental_unit,
            issued_on=issued_on,
            due_on=issued_on + timedelta(days=schedule.due_days),
        )

    def issue_custom(self, realm, period: date, lines: list[dict], **fields):
        """A hand-made one, from lines as entered. Unless told, dated today and due a week later."""
        issued_on = fields.pop("issued_on", timezone.localdate())
        due_on = fields.pop("due_on", issued_on + timedelta(days=7))
        return self.issue(
            realm,
            period,
            [custom_line(**line) for line in lines],
            kind=self.model.Kind.CUSTOM,
            issued_on=issued_on,
            due_on=due_on,
            **fields,
        )


class CombinedShareQuerySet(TenantQuerySet):
    def waiting(self):
        """Not on a rent invoice yet."""
        return self.filter(invoice__isnull=True)


class InvoiceTemplateQuerySet(TenantQuerySet):
    def default_for(self, realm):
        """The realm's default. Made here for a realm that predates templates."""
        default = self.in_realm(realm).filter(is_default=True).first()
        return default or self.create(realm_id=realm_id_of(realm), name="Default", is_default=True)

    def by_unit(self, realm) -> dict:
        """Which template each unit is on, by unit id, with the realm's default under None."""
        templates = {None: self.default_for(realm)}
        for template in self.in_realm(realm).prefetch_related("rental_units"):
            templates |= {unit.id: template for unit in template.rental_units.all()}
        return templates

    def for_invoice(self, invoice, by_unit: dict | None = None):
        """The one chosen for it, else its unit's, else the realm's default. For many invoices,
        look `by_unit` up once and pass it in."""
        if invoice.template_id:
            return invoice.template
        by_unit = by_unit or self.by_unit(invoice.realm_id)
        return by_unit.get(invoice.rental_unit_id) or by_unit[None]
