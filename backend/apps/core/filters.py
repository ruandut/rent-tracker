"""The date-range + rental-unit filter every list screen shares.

Query params: ?date_from=YYYY-MM-DD&date_to=YYYY-MM-DD&unit=<id>
Both dates are inclusive. Bad values raise a 400 instead of being silently ignored.
"""

from dataclasses import dataclass, replace
from datetime import date

from django.db.models import Q
from rest_framework.exceptions import ValidationError

from .dates import month_start


@dataclass(frozen=True)
class RangeFilter:
    date_from: date | None = None
    date_to: date | None = None
    unit: int | None = None

    @classmethod
    def from_request(cls, request) -> RangeFilter:
        params = request.query_params
        return cls(
            date_from=_parse_date(params.get("date_from"), "date_from"),
            date_to=_parse_date(params.get("date_to"), "date_to"),
            unit=id_param(request, "unit"),
        )

    def months(self) -> RangeFilter:
        """For rows dated by month: one counts as in range if any part of it is, so the range
        starts at the beginning of its first."""
        if self.date_from is None:
            return self
        return replace(self, date_from=month_start(self.date_from))

    def q(self, date_field: str = "date", unit_field: str = "rental_unit", prefix: str = "") -> Q:
        """Q for these filters; `prefix` targets a related model (e.g. "transactions__")."""
        q = Q()
        if self.date_from:
            q &= Q(**{f"{prefix}{date_field}__gte": self.date_from})
        if self.date_to:
            q &= Q(**{f"{prefix}{date_field}__lte": self.date_to})
        if self.unit:
            q &= Q(**{f"{prefix}{unit_field}_id": self.unit})
        return q


def _parse_date(value: str | None, name: str) -> date | None:
    if not value:
        return None
    try:
        return date.fromisoformat(value)
    except ValueError as exc:
        raise ValidationError({name: "Use YYYY-MM-DD."}) from exc


def id_param(request, name: str) -> int | None:
    """An id from the query string. Anything else is a 400, not a server error."""
    value = request.query_params.get(name)
    if not value:
        return None
    # 0 would read as "not given" where it's used, and list everything.
    if not value.isdecimal() or int(value) == 0:
        raise ValidationError({name: "Must be an id."})
    return int(value)
