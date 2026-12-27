from django.apps import AppConfig


class BillsConfig(AppConfig):
    name = "apps.bills"
    label = "bills"

    def ready(self):
        from . import defaults, services  # noqa: F401  (connects their receivers)
