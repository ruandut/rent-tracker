from datetime import date
from decimal import Decimal

import pytest
from django.contrib.auth import get_user_model

from apps.bills.models import Bill, BillTemplate, Meter
from apps.invoices.models import CombinedShare, Invoice, InvoiceTemplate, RentSchedule
from apps.invoices.services import make_rent_invoice
from apps.ledger.models import Beneficiary, PaymentMethod, RentalUnit, Tag, Transaction
from apps.notifications.models import DeliverySettings, SummarySchedule
from apps.realms.services import create_realm
from apps.statements.models import StatementLine, StatementTemplate
from apps.utilities.models import MunicipalCharge, UtilityReading
from conftest import client_for


@pytest.fixture
def theirs(db):
    """Someone else's realm with one of everything in it."""
    other = get_user_model().objects.create_user("other", password="pw")
    realm = create_realm(other, "Their realm")
    unit = RentalUnit.objects.create(realm=realm, name="Their unit")
    bank = PaymentMethod.objects.create(
        realm=realm, name="Their bank", opening_balance=Decimal("5000")
    )
    savings = PaymentMethod.objects.create(realm=realm, name="Their savings")
    payee = Beneficiary.objects.create(realm=realm, name="Their payee")
    tag = Tag.objects.get(realm=realm, name="maintenance")
    tx = Transaction.objects.create(
        realm=realm,
        kind="income",
        amount=Decimal("700"),
        date=date.today(),
        description="Their rent",
        payment_method=bank,
        rental_unit=unit,
    )
    template = BillTemplate.objects.get(realm=realm, is_default=True)
    res = client_for(other).post(
        "/api/bills/",
        {
            "template": template.id,
            "period": "2026-10-01",
            "account_number": "1001",
            "units": [
                {
                    "rental_unit": unit.id,
                    "lines": [{"section": "water", "amount_excl": "50", "usage": "4"}],
                }
            ],
        },
        format="json",
    )
    assert res.status_code == 201, res.json()
    reading = UtilityReading.objects.create(
        realm=realm, rental_unit=unit, kind="electricity", period=date(2026, 9, 1), usage=10
    )
    charge = MunicipalCharge.objects.create(
        realm=realm, rental_unit=unit, category="levy", period=date(2026, 9, 1), amount=10
    )
    schedule = SummarySchedule.objects.create(
        realm=realm,
        name="Theirs",
        channel="email",
        recipient="them@example.com",
        frequency="monthly",
        start_at="2030-01-01T08:00:00Z",
    )
    # The same number as a meter on the sample bill PDF.
    meter = Meter.objects.create(realm=realm, kind="water", number="BX1", rental_unit=unit)
    settings = DeliverySettings.load(realm)
    settings.smtp_host = "their.mail"
    settings.save()
    rent = RentSchedule.objects.create(
        realm=realm,
        rental_unit=unit,
        amount=Decimal("900"),
        issue_day=1,
        starts_on=date(2026, 10, 1),
    )
    make_rent_invoice(rent, date(2026, 10, 1))
    template_of_theirs = InvoiceTemplate.objects.get(realm=realm)
    custom = Invoice.objects.create(
        realm=realm,
        kind="custom",
        rental_unit=unit,
        template=template_of_theirs,
        number="2026-10-09",
        period=date(2026, 10, 1),
        issued_on=date(2026, 10, 2),
        total=Decimal("50"),
        paid_on=date(2026, 10, 3),
    )
    # A share of their bill waiting for a rent invoice, as if they combined charges.
    CombinedShare.objects.create(realm=realm, bill=Bill.objects.get(realm=realm), rental_unit=unit)
    statement_line = StatementLine.objects.create(
        realm=realm,
        payment_method=bank,
        transaction=tx,
        key="2026-10-05|700.00|5700.00|1",
        text="their rent",
        is_deposit=True,
    )
    return {
        "user": other,
        "statement-templates": StatementTemplate.objects.get(realm=realm),
        "statement-lines": statement_line,
        "realm": realm,
        "units": unit,
        "payment-methods": bank,
        "savings": savings,
        "beneficiaries": payee,
        "tags": tag,
        "transactions": tx,
        "bill-templates": template,
        "bills": Bill.objects.get(realm=realm),
        "readings": reading,
        "charges": charge,
        "notifications/schedules": schedule,
        "meters": meter,
        "invoices": Invoice.objects.get(realm=realm, kind="bill"),
        "rent-invoices": Invoice.objects.get(realm=realm, kind="rent"),
        "rent-schedules": rent,
        "invoice-templates": template_of_theirs,
        "custom-invoices": custom,
    }
