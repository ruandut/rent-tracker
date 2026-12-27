"""Lets other domains react to a bill without this app importing them.

services.py sends these inside its transaction, with `bill=`. A receiver that raises undoes it all.
"""

from django.dispatch import Signal

# The bill and its lines are saved.
bill_saved = Signal()

# The bill is about to go, and nothing of it is gone yet. Raise a UserFacingError to keep it.
bill_deleting = Signal()
