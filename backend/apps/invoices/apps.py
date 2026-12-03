from django.apps import AppConfig


class InvoicesConfig(AppConfig):
    name = "apps.invoices"
    label = "invoices"

    def ready(self):
        from . import services  # noqa: F401  (connects the bill receivers)
