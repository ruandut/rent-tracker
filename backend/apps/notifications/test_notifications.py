import smtplib
from datetime import datetime, timedelta
from decimal import Decimal
from unittest.mock import patch
from zoneinfo import ZoneInfo

import pytest
from django.core import mail
from django.utils import timezone

from apps.ledger.models import PaymentMethod, Transaction
from apps.notifications import delivery, services
from apps.notifications.crypto import decrypt, encrypt
from apps.notifications.delivery import DeliveryError
from apps.notifications.models import DeliverySettings, SummarySchedule, next_occurrence
from apps.notifications.summary import build_summary, money

SAST = ZoneInfo("Africa/Johannesburg")


def at(*args):
    return datetime(*args, tzinfo=SAST)


def schedule(realm, **overrides):
    values = {
        "name": "Monthly",
        "channel": "email",
        "recipient": "me@example.com",
        "frequency": "monthly",
        "start_at": timezone.now() - timedelta(days=1),
        "next_run_at": timezone.now() - timedelta(minutes=1),
    }
    return SummarySchedule.objects.create(realm=realm, **{**values, **overrides})


def test_at_0003_01_a_schedule_repeats_from_its_start():
    start = at(2026, 1, 15, 8, 0)
    assert next_occurrence(start, "daily", at(2026, 1, 15, 9, 0)) == at(2026, 1, 16, 8, 0)
    assert next_occurrence(start, "weekly", at(2026, 1, 15, 9, 0)) == at(2026, 1, 22, 8, 0)
    assert next_occurrence(start, "monthly", at(2026, 1, 15, 9, 0)) == at(2026, 2, 15, 8, 0)
    assert next_occurrence(start, "monthly", at(2026, 12, 20, 0, 0)) == at(2027, 1, 15, 8, 0)


def test_at_0003_02_a_once_only_schedule_runs_once():
    start = at(2026, 1, 15, 8, 0)
    assert next_occurrence(start, "daily", start) == at(2026, 1, 16, 8, 0)
    assert next_occurrence(start, "once", at(2026, 1, 1, 0, 0)) == start
    assert next_occurrence(start, "once", start) is None


def test_at_0003_03_monthly_on_the_31st_uses_short_months_last_day():
    start = at(2026, 1, 31, 8, 0)
    assert next_occurrence(start, "monthly", start) == at(2026, 2, 28, 8, 0)
    assert next_occurrence(start, "monthly", at(2026, 2, 28, 8, 0)) == at(2026, 3, 31, 8, 0)


def test_at_0003_17_credentials_are_encrypted_at_rest():
    stored = encrypt("hunter2")
    assert "hunter2" not in stored
    assert decrypt(stored) == "hunter2"


def test_money_format():
    assert money(Decimal("1234567.5")) == "R 1 234 567.50"
    assert money(Decimal("-20")) == "-R 20.00"


def test_at_0003_04_a_summary_covers_balance_month_and_year(realm):
    bank = PaymentMethod.objects.create(realm=realm, name="Bank", opening_balance=Decimal("1000"))
    today = timezone.localdate()
    Transaction.objects.create(
        realm=realm,
        kind="income",
        amount=Decimal("500"),
        date=today,
        description="Rent",
        payment_method=bank,
    )
    subject, body = build_summary(realm)
    assert "Rent Tracker summary" in subject
    assert "Account balance: R 1 500.00" in body
    assert "Bank: R 1 500.00" in body
    assert body.count("In:  R 500.00") == 2


def test_at_0003_05_email_goes_through_my_mail_server(realm, settings):
    DeliverySettings.objects.create(
        realm=realm, smtp_host="mail.test", from_email="rent@example.com"
    )
    settings.EMAIL_BACKEND = "django.core.mail.backends.locmem.EmailBackend"
    with patch("apps.notifications.delivery.get_connection") as connection:
        connection.return_value = mail.get_connection(
            "django.core.mail.backends.locmem.EmailBackend"
        )
        delivery.deliver(schedule(realm), "Subject", "Body")
    assert connection.call_args.kwargs["host"] == "mail.test"
    assert mail.outbox[0].to == ["me@example.com"]
    assert mail.outbox[0].from_email == "rent@example.com"


def test_at_0003_07_an_unset_channel_says_what_is_missing(realm):
    with pytest.raises(DeliveryError, match="Email isn't set up"):
        delivery.deliver(schedule(realm), "S", "B")
    with pytest.raises(DeliveryError, match="Telegram isn't set up"):
        delivery.deliver(schedule(realm, channel="telegram", recipient="123"), "S", "B")


def test_at_0003_08_a_due_schedule_sends_once_and_moves_on(realm):
    item = schedule(realm)
    with patch.object(services, "deliver") as send:
        assert services.send_due_summaries() == {"sent": 1, "failed": 0}
        assert services.send_due_summaries() == {"sent": 0, "failed": 0}
    assert send.call_count == 1
    item.refresh_from_db()
    assert item.last_sent_at and item.next_run_at > timezone.now()


def test_at_0003_09_missed_runs_send_one_summary(realm):
    item = schedule(realm, frequency="daily", start_at=timezone.now() - timedelta(days=30))
    with patch.object(services, "deliver") as send:
        services.send_due_summaries()
    assert send.call_count == 1
    item.refresh_from_db()
    assert item.next_run_at - timezone.now() <= timedelta(days=1)


def test_at_0003_10_a_one_off_turns_itself_off(realm):
    item = schedule(realm, frequency="once")
    with patch.object(services, "deliver"):
        services.send_due_summaries()
    item.refresh_from_db()
    assert not item.is_enabled and item.next_run_at is None


def test_at_0003_11_a_failure_is_recorded_not_retried_every_minute(realm):
    item = schedule(realm)
    with patch.object(services, "deliver", side_effect=DeliveryError("chat not found")):
        assert services.send_due_summaries() == {"sent": 0, "failed": 1}
    item.refresh_from_db()
    assert item.last_error == "chat not found"
    assert item.next_run_at > timezone.now()


def test_at_0003_12_off_and_future_schedules_wait(realm):
    schedule(realm, is_enabled=False)
    schedule(realm, next_run_at=timezone.now() + timedelta(hours=1))
    with patch.object(services, "deliver") as send:
        services.send_due_summaries()
    send.assert_not_called()


BODY = {
    "name": "Monthly",
    "channel": "email",
    "recipient": "me@example.com",
    "frequency": "monthly",
}


def test_create_sets_next_run(api):
    start = (timezone.now() + timedelta(days=2)).isoformat()
    res = api.post("/api/notifications/schedules/", {**BODY, "start_at": start}, format="json")
    assert res.status_code == 201, res.json()
    assert res.json()["next_run_at"]


def test_at_0003_13_a_past_start_rolls_forward(api):
    start = (timezone.now() - timedelta(days=40)).isoformat()
    res = api.post("/api/notifications/schedules/", {**BODY, "start_at": start}, format="json")
    item = SummarySchedule.objects.across_realms().get(pk=res.json()["id"])
    assert item.next_run_at > timezone.now()


def test_at_0003_14_a_one_off_in_the_past_is_refused(api):
    start = (timezone.now() - timedelta(hours=1)).isoformat()
    body = {**BODY, "frequency": "once", "start_at": start}
    res = api.post("/api/notifications/schedules/", body, format="json")
    assert res.status_code == 400
    assert "start_at" in res.json()


@pytest.mark.parametrize(
    "channel,recipient",
    [("email", "not-an-email"), ("telegram", "+27821234567"), ("telegram", "hello there")],
)
def test_at_0003_15_bad_recipients_are_refused(api, channel, recipient):
    body = {**BODY, "channel": channel, "recipient": recipient, "start_at": timezone.now()}
    res = api.post("/api/notifications/schedules/", body, format="json")
    assert res.status_code == 400
    assert "recipient" in res.json()


def test_at_0003_06_telegram_can_send_to_a_group(api):
    body = {
        **BODY,
        "channel": "telegram",
        "recipient": "-1001234567890",
        "start_at": timezone.now() + timedelta(days=1),
    }
    assert api.post("/api/notifications/schedules/", body, format="json").status_code == 201


def test_at_0003_16_credentials_are_never_shown_again(api, realm):
    res = api.patch(
        "/api/notifications/settings/",
        {"smtp_host": "mail.test", "smtp_password": "hunter2", "telegram_bot_token": "1:ABC"},
        format="json",
    )
    assert res.status_code == 200, res.json()
    data = api.get("/api/notifications/settings/").json()
    assert data["has_smtp_password"] and data["has_telegram_bot_token"]
    assert "hunter2" not in str(data) and "1:ABC" not in str(data)
    stored = DeliverySettings.load(realm)
    assert "hunter2" not in stored.smtp_password_encrypted
    assert decrypt(stored.telegram_bot_token_encrypted) == "1:ABC"


def test_at_0003_18_leaving_a_credential_blank_keeps_it(api, realm):
    url = "/api/notifications/settings/"
    api.patch(url, {"smtp_host": "mail.test", "smtp_password": "hunter2"}, format="json")
    # The form sends everything back, the password blank.
    body = {
        "smtp_host": "mail.test",
        "smtp_port": "587",
        "smtp_password": "",
        "from_email": "rent@example.com",
    }
    assert api.patch(url, body, format="json").status_code == 200
    assert decrypt(DeliverySettings.load(realm).smtp_password_encrypted) == "hunter2"


@pytest.mark.parametrize(
    "change", [{"smtp_host": "evil.test"}, {"smtp_port": 25}, {"smtp_use_tls": False}]
)
def test_at_0003_21_a_new_mail_server_needs_the_password_again(api, realm, change):
    url = "/api/notifications/settings/"
    api.patch(url, {"smtp_host": "mail.test", "smtp_password": "hunter2"}, format="json")
    res = api.patch(url, {**change, "smtp_password": ""}, format="json")
    assert res.status_code == 400 and "smtp_password" in res.json()
    assert DeliverySettings.load(realm).smtp_host == "mail.test"
    assert api.patch(url, {**change, "smtp_password": "new"}, format="json").status_code == 200
    assert decrypt(DeliverySettings.load(realm).smtp_password_encrypted) == "new"


def test_at_0003_22_removing_the_mail_server_forgets_its_password(api, realm):
    url = "/api/notifications/settings/"
    api.patch(url, {"smtp_host": "mail.test", "smtp_password": "hunter2"}, format="json")
    assert api.patch(url, {"smtp_host": ""}, format="json").status_code == 200
    assert api.get(url).json()["has_smtp_password"] is False


def test_at_0003_23_one_broken_summary_doesnt_stop_the_others(realm):
    broken, fine = schedule(realm, name="A"), schedule(realm, name="B")

    def deliver(item, subject, body):
        if item == broken:
            raise RuntimeError("secret detail")

    with patch.object(services, "deliver", deliver):
        assert services.send_due_summaries() == {"sent": 1, "failed": 1}
    broken.refresh_from_db()
    fine.refresh_from_db()
    assert fine.last_sent_at and broken.next_run_at > timezone.now()
    assert broken.last_error and "secret" not in broken.last_error


def test_an_email_that_cannot_be_made_is_a_delivery_error(realm):
    settings = DeliverySettings.objects.create(
        realm=realm, smtp_host="a" * 70 + ".test", from_email="rent@example.com"
    )
    # Too long to be a hostname, so it's refused before anything is looked up.
    with pytest.raises(DeliveryError, match="couldn't be made"):
        delivery.deliver(schedule(realm), "Subject", "Body")
    settings.smtp_host = "mail.test"
    settings.save()
    with (
        patch("apps.notifications.delivery.get_connection") as connection,
        pytest.raises(DeliveryError, match="couldn't be made"),
    ):
        connection.return_value = mail.get_connection(
            "django.core.mail.backends.locmem.EmailBackend"
        )
        delivery.deliver(schedule(realm), "Two\nlines", "Body")


def test_at_0003_19_send_test_reports_without_touching_the_schedule(api, realm):
    item = schedule(realm, next_run_at=timezone.now() + timedelta(days=5))
    before = item.next_run_at
    res = api.post(f"/api/notifications/schedules/{item.id}/test/")
    assert res.json()["sent"] is False
    assert "isn't set up" in res.json()["error"]
    item.refresh_from_db()
    assert item.next_run_at == before


@pytest.mark.parametrize(
    ("failure", "message"),
    [
        (
            smtplib.SMTPAuthenticationError(535, b"5.7.8 internal-relay-01 auth failed"),
            "The mail server refused the username or password.",
        ),
        (
            smtplib.SMTPSenderRefused(553, b"internal-relay-01 sender denied", "rent@example.com"),
            "The mail server won't send from rent@example.com.",
        ),
        (
            smtplib.SMTPRecipientsRefused({"me@example.com": (550, b"internal-relay-01 no")}),
            "The mail server refused the recipient's address.",
        ),
        (
            smtplib.SMTPDataError(554, b"internal-relay-01 rejected"),
            "The mail server refused the email. Check the mail settings.",
        ),
        (
            smtplib.SMTPServerDisconnected("internal-relay-01 went away"),
            "Could not reach the mail server at mail.test:587.",
        ),
        (
            ConnectionRefusedError(61, "internal-relay-01 refused"),
            "Could not reach the mail server at mail.test:587.",
        ),
    ],
)
def test_at_0003_20_a_mail_server_failure_is_explained_in_plain_words(
    realm, failure, message, caplog
):
    DeliverySettings.objects.create(
        realm=realm, smtp_host="mail.test", smtp_port=587, from_email="rent@example.com"
    )
    with (
        patch("apps.notifications.delivery.EmailMessage.send", side_effect=failure),
        pytest.raises(DeliveryError) as raised,
    ):
        delivery.deliver(schedule(realm), "Subject", "Body")
    assert raised.value.message == message
    assert "internal-relay-01" not in raised.value.message
    assert "internal-relay-01" in caplog.text
