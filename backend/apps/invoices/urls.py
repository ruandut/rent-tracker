from django.urls import path
from rest_framework.routers import DefaultRouter

from . import views

router = DefaultRouter(trailing_slash=True)
router.register("invoices", views.InvoiceViewSet, basename="invoice")
router.register("rent-schedules", views.RentScheduleViewSet, basename="rent-schedule")
router.register("invoice-templates", views.InvoiceTemplateViewSet, basename="invoice-template")

urlpatterns = [
    *router.urls,
    path("bills/<int:pk>/invoices/", views.create_for_bill, name="bill-invoices"),
    path("bills/<int:pk>/waiting-shares/", views.waiting_shares, name="bill-waiting-shares"),
    path(
        "bills/<int:pk>/waiting-shares/<int:unit>/invoice-now/",
        views.invoice_share_now,
        name="bill-waiting-share-invoice-now",
    ),
]
