import logging

from django.db import transaction
from django.dispatch import receiver
from django.utils import timezone

from apps.realms.signals import member_left

from .delivery import DeliveryError, deliver
from .models import SummarySchedule
from .summary import build_summary

logger = logging.getLogger(__name__)


@receiver(member_left, dispatch_uid="notifications.stop_their_summaries")
def stop_their_summaries(sender, realm, user, **kwargs):
    """Someone who left a realm stops getting its figures at their account's address."""
    if user.email:
        theirs = SummarySchedule.objects.in_realm(realm).emailed_to(user.email)
        theirs.update(is_enabled=False)


def send_summary(schedule: SummarySchedule) -> None:
    subject, body = build_summary(schedule.realm)
    deliver(schedule, subject, body)


def _claim_next_due(now) -> SummarySchedule | None:
    """Moves one due schedule to its next run before sending, so a crash can't double-send."""
    with transaction.atomic():
        due = SummarySchedule.objects.across_realms().due(now).select_related("realm")
        schedule = due.select_for_update(skip_locked=True, of=("self",)).first()
        if schedule is not None:
            # Skips anything missed while the worker was down: one summary, not a backlog.
            schedule.reschedule(after=now)
        return schedule


def send_due_summaries() -> dict[str, int]:
    now = timezone.now()
    sent = failed = 0
    while schedule := _claim_next_due(now):
        try:
            send_summary(schedule)
        except DeliveryError as exc:
            schedule.record_failure(exc.message)
            failed += 1
        except Exception:
            # One realm's bad data mustn't stop everyone else's summaries.
            logger.exception("Summary schedule %s failed", schedule.pk)
            schedule.record_failure("Something went wrong making this summary.")
            failed += 1
        else:
            schedule.record_sent()
            sent += 1
    return {"sent": sent, "failed": failed}
