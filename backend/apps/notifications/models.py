"""Scheduled account summaries, sent by email or Telegram."""

import calendar
from datetime import datetime, timedelta

from django.db import models
from django.utils import timezone

from apps.core.errors import UserFacingError
from apps.realms.models import Realm, TenantModel

from .crypto import encrypt
from .querysets import SummaryScheduleQuerySet


class DeliverySettings(models.Model):
    """How a realm reaches the outside world: one mail server and one bot per realm."""

    realm = models.OneToOneField(Realm, on_delete=models.CASCADE, related_name="+")
    smtp_host = models.CharField(max_length=255, blank=True)
    smtp_port = models.PositiveIntegerField(default=587)
    smtp_username = models.CharField(max_length=255, blank=True)
    smtp_password_encrypted = models.TextField(blank=True)
    smtp_use_tls = models.BooleanField(default=True)
    from_email = models.EmailField(blank=True)
    telegram_bot_token_encrypted = models.TextField(blank=True)

    class Meta:
        verbose_name_plural = "delivery settings"

    def __str__(self):
        return f"Delivery settings for {self.realm}"

    @classmethod
    def load(cls, realm: Realm) -> DeliverySettings:
        return cls.objects.get_or_create(realm=realm)[0]

    def change(self, smtp_password: str = "", telegram_bot_token: str = "", **fields) -> None:
        """Saves new settings. A blank credential means "leave it as it is", since the form can
        never show the saved one.

        A saved password only ever goes to the server it was saved for: otherwise anyone who can
        change the server could have it sent to theirs. Removing the server forgets it.
        """
        moved = any(
            name in fields and fields[name] != getattr(self, name)
            for name in ("smtp_host", "smtp_port", "smtp_use_tls")
        )
        for name, value in fields.items():
            setattr(self, name, value)
        if fields.get("smtp_host") == "":
            self.smtp_password_encrypted = ""
        if smtp_password:
            self.smtp_password_encrypted = encrypt(smtp_password)
        elif moved and self.smtp_host and self.smtp_password_encrypted:
            raise UserFacingError(
                "Enter the password again to change the mail server.", field="smtp_password"
            )
        if telegram_bot_token:
            self.telegram_bot_token_encrypted = encrypt(telegram_bot_token)
        self.save()


def next_occurrence(start: datetime, frequency: str, after: datetime) -> datetime | None:
    """The first run later than `after`, on the schedule set by `start`. None if there isn't one.

    Works in local time so a summary stays at the time of day it was set for. Monthly runs keep
    `start`'s day, falling back to the last day of shorter months.
    """
    local = timezone.localtime(start)
    if frequency == SummarySchedule.Frequency.ONCE:
        return start if start > after else None

    def occurrence(n: int) -> datetime:
        if frequency == SummarySchedule.Frequency.DAILY:
            return local + timedelta(days=n)
        if frequency == SummarySchedule.Frequency.WEEKLY:
            return local + timedelta(weeks=n)
        year, month = divmod(local.year * 12 + local.month - 1 + n, 12)
        month += 1
        return local.replace(
            year=year, month=month, day=min(local.day, calendar.monthrange(year, month)[1])
        )

    n = 0
    while (candidate := occurrence(n)) <= after:
        n += 1
    return candidate


class SummarySchedule(TenantModel):
    class Channel(models.TextChoices):
        EMAIL = "email", "Email"
        TELEGRAM = "telegram", "Telegram"

    class Frequency(models.TextChoices):
        ONCE = "once", "Once"
        DAILY = "daily", "Daily"
        WEEKLY = "weekly", "Weekly"
        MONTHLY = "monthly", "Monthly"

    name = models.CharField(max_length=100)
    channel = models.CharField(max_length=10, choices=Channel.choices)
    # An email address, or a Telegram chat id.
    recipient = models.CharField(max_length=255)
    frequency = models.CharField(max_length=10, choices=Frequency.choices)
    start_at = models.DateTimeField(help_text="The first send; repeats follow from this.")
    is_enabled = models.BooleanField(default=True)
    next_run_at = models.DateTimeField(null=True, blank=True, db_index=True)
    last_sent_at = models.DateTimeField(null=True, blank=True)
    last_error = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    objects = SummaryScheduleQuerySet.as_manager()

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return self.name

    def reschedule(self, after: datetime | None = None) -> None:
        """Sets the next run, from now unless told. One with nothing left to run is switched off,
        like a one-off whose time has passed."""
        self.next_run_at = next_occurrence(self.start_at, self.frequency, after or timezone.now())
        if self.next_run_at is None:
            self.is_enabled = False
        self.save(update_fields=["next_run_at", "is_enabled"])

    def record_sent(self) -> None:
        self.last_sent_at, self.last_error = timezone.now(), ""
        self.save(update_fields=["last_sent_at", "last_error"])

    def record_failure(self, reason: str) -> None:
        self.last_error = reason
        self.save(update_fields=["last_error"])
