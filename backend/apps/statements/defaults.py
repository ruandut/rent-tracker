"""The Standard Bank template every new realm starts with, as its default.

statements/migrations/0002 keeps its own frozen copy, as a migration must keep meaning the same
thing.
"""

from django.dispatch import receiver

from apps.realms.signals import realm_created

from .models import StatementTemplate

STANDARD_BANK = {
    "recognise": ["standardbank.co.za", "STATEMENT OPENING BALANCE"],
    "date_format": "DD MMM YY",
    "opening_label": "STATEMENT OPENING BALANCE",
    "account_label": "Account number:",
    "from_label": "From:",
    "to_label": "To:",
    "payments_label": "Payments",
    "deposits_label": "Deposits",
    "transfer_words": ["IB TRANSFER TO", "IB TRANSFER FROM"],
}


@receiver(realm_created, dispatch_uid="statements.set_up_realm")
def set_up_realm(sender, realm, **kwargs):
    StatementTemplate.objects.create(
        realm=realm, name="Standard Bank", is_default=True, definition=STANDARD_BANK
    )
