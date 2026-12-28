"""Rules about many memberships or invitations at once. A rule about one is a method on its model.

Apart from querysets.py, which every app's strict querysets come from: these are about people, and
work across the realms someone belongs to.
"""

from django.db import models
from django.utils import timezone


class MembershipQuerySet(models.QuerySet):
    def admins(self):
        return self.filter(role=self.model.Role.ADMIN)

    def of(self, user):
        """The realms someone belongs to, longest first."""
        return self.filter(user=user).select_related("realm").order_by("id")


class InvitationQuerySet(models.QuerySet):
    def pending(self):
        """Not answered yet, though it may have expired."""
        return self.filter(status=self.model.Status.PENDING)

    def open(self):
        """Not answered yet, and not expired: the ones whose link still works."""
        return self.pending().filter(created_at__gt=timezone.now() - self.model.LIFETIME)
