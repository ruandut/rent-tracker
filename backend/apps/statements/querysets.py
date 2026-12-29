"""Rules about many templates or bank lines at once. Each is strict about realms."""

from datetime import timedelta

from apps.realms.querysets import TenantQuerySet


class StatementTemplateQuerySet(TenantQuerySet):
    def in_order_of_preference(self):
        """The order they're tried in when more than one fits: the default, then by name."""
        return self.order_by("-is_default", "name")


class StatementLineQuerySet(TenantQuerySet):
    def of_account(self, account):
        return self.filter(payment_method=account)

    def by_key(self, keys) -> dict:
        """{key: line} for those of `keys` that are stored, with the entry each one has."""
        return {row.key: row for row in self.filter(key__in=keys).with_entries()}

    def with_entries(self):
        """With what's shown of each one's ledger entry."""
        return self.select_related(
            "transaction__payment_method",
            "transaction__transfer_to",
            "transaction__rental_unit",
            "transaction__beneficiary",
        ).prefetch_related("transaction__tags")

    def dated(self, date_from, date_to):
        """The bank's lines between two dates. A key starts with its line's ISO date."""
        until = date_to + timedelta(days=1)
        return self.filter(key__gte=date_from.isoformat(), key__lt=until.isoformat())

    def accounted(self) -> set[int]:
        """The ids of the ledger entries these lines already account for."""
        return set(self.filter(transaction__isnull=False).values_list("transaction_id", flat=True))

    def latest_like(self, texts) -> dict:
        """{(text, is_deposit): line}: for each of `texts`, the bank's latest line that still has a
        ledger entry. A key starts with its line's date."""
        rows = (
            self.filter(text__in=texts, transaction__isnull=False)
            .order_by("text", "is_deposit", "-key", "-id")
            .distinct("text", "is_deposit")
            .select_related("transaction")
            .prefetch_related("transaction__tags")
        )
        return {(row.text, row.is_deposit): row for row in rows}
