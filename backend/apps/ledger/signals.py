"""Lets other domains have a say about a ledger entry without this app importing them."""

from django.dispatch import Signal

# An entry already in the ledger is about to be saved, with `transaction=` as it will be. Raise a
# UserFacingError to refuse.
transaction_changing = Signal()
