from django.apps import AppConfig


class StatementsConfig(AppConfig):
    name = "apps.statements"
    label = "statements"

    def ready(self):
        from . import defaults  # noqa: F401  (connects its receiver)
