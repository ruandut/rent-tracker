from django.urls import path
from rest_framework.routers import DefaultRouter

from . import views

router = DefaultRouter(trailing_slash=True)
router.register("invoices", views.InvoiceViewSet, basename="invoice")
router.register("invoice-templates", views.InvoiceTemplateViewSet, basename="invoice-template")

urlpatterns = [
    *router.urls,
    path("bills/<int:pk>/invoices/", views.create_for_bill, name="bill-invoices"),
]
