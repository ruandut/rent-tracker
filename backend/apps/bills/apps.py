from django.apps import AppConfig


class BillsConfig(AppConfig):
    name = "apps.bills"
    label = "bills"

    def ready(self):
        # Connects the realm_created receiver, and the one guarding payments linked to bills.
        from . import defaults, payments  # noqa: F401
