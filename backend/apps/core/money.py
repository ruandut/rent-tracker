"""Amounts in rand."""

from decimal import Decimal

ZERO = Decimal("0.00")


def rand(amount: Decimal) -> str:
    """R 1,234.50, for messages."""
    return f"R {amount:,.2f}"
