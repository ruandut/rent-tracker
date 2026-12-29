from django.urls import path
from rest_framework.routers import DefaultRouter

from . import views

router = DefaultRouter(trailing_slash=True)
router.register(
    "statement-templates", views.StatementTemplateViewSet, basename="statement-template"
)

urlpatterns = [
    path("statements/read/", views.read_statement, name="statement-read"),
    path("statements/import/", views.import_statement, name="statement-import"),
    *router.urls,
]
