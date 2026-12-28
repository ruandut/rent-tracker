"""Rules about many schedules at once. A rule about one row is a method on its model."""

from datetime import datetime

from apps.realms.querysets import TenantQuerySet


class SummaryScheduleQuerySet(TenantQuerySet):
    def due(self, now: datetime):
        return self.filter(is_enabled=True, next_run_at__lte=now)

    def emailed_to(self, address: str):
        return self.filter(channel=self.model.Channel.EMAIL, recipient__iexact=address)
