"""Rules about many readings or charges at once. A rule about one row is a method on its model."""

from datetime import date

from apps.realms.querysets import TenantQuerySet


class ReadingQuerySet(TenantQuerySet):
    def clashing_with(self, bill, rental_unit, kind: str):
        """What's already logged for a month a bill wants to fill, by hand or by another bill."""
        month: date = bill.period
        return self.filter(rental_unit=rental_unit, kind=kind, period=month).exclude(bill=bill)
