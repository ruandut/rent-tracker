"""Invoices: from a logged bill (one per rental unit's share, and one for the owner's), monthly
rent invoices from a unit's rent schedule, and hand-made ones.

A share's lines are copied into its invoice, so the invoice keeps saying what it said when it
was issued. Saving the bill updates unpaid invoices; a paid one can't change until it's marked
unpaid again. A unit whose schedule combines municipal charges gets its share on its next rent
invoice instead, tracked by a CombinedShare.

A rule about one row is a method here. Rules about many rows are in querysets.py, and what
happens across invoices, bills and rents is in services.py.
"""

from .invoice import CombinedShare, Invoice
from .rent import RentSchedule, month_start, next_month
from .template import InvoiceTemplate

__all__ = [
    "CombinedShare",
    "Invoice",
    "InvoiceTemplate",
    "RentSchedule",
    "month_start",
    "next_month",
]
