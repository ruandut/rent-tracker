"""Multi-tenancy. A realm is one set of books: its own units, accounts, bills and summaries.

People join realms through memberships, as an admin or a member. Every domain row belongs to
exactly one realm (TenantModel), and every API request works inside one realm (see access.py).
"""

import uuid
from datetime import timedelta

from django.conf import settings
from django.db import models, transaction
from django.utils import timezone

from apps.core.errors import UserFacingError

from .querysets import checking_constraints


class Realm(models.Model):
    name = models.CharField(max_length=100)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["name", "id"]

    def __str__(self):
        return self.name


class TenantModel(models.Model):
    """Base for every row that belongs to a realm. Deleting the realm deletes the row.

    A link that keeps a row from being deleted while it's in use is RESTRICT, not PROTECT: that
    would keep its realm from being deleted too.
    """

    realm = models.ForeignKey(Realm, on_delete=models.CASCADE, related_name="+")

    class Meta:
        abstract = True

    def validate_constraints(self, *args, **kwargs):
        with checking_constraints():
            super().validate_constraints(*args, **kwargs)


class RealmTemplate(TenantModel):
    """Base for templates of which each realm has exactly one default: a new one takes over, and
    the last one can't step down or be deleted. The model adds the database constraint, and its
    `objects` extends TenantQuerySet.
    """

    is_default = models.BooleanField(default=False)

    class Meta:
        abstract = True

    @transaction.atomic
    def save(self, *args, **kwargs):
        defaults = type(self).objects.in_realm(self.realm_id).filter(is_default=True)
        others = defaults.exclude(pk=self.pk)
        if self.is_default:
            # The old one first: the database allows only one at a time.
            others.update(is_default=False)
        elif defaults.filter(pk=self.pk).exists():
            raise UserFacingError(
                "Make another template the default instead; there's always one.", field="is_default"
            )
        elif not others.exists():
            self.is_default = True  # A realm that has none gets one.
        super().save(*args, **kwargs)

    def delete(self, *args, **kwargs):
        if self.is_default:
            raise UserFacingError(
                "This is the default template. Make another one the default first."
            )
        return super().delete(*args, **kwargs)


class RealmMembership(models.Model):
    class Role(models.TextChoices):
        ADMIN = "admin", "Admin"
        MEMBER = "member", "Member"

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="realm_memberships"
    )
    realm = models.ForeignKey(Realm, on_delete=models.CASCADE, related_name="memberships")
    role = models.CharField(max_length=10, choices=Role.choices, default=Role.MEMBER)
    joined_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["joined_at", "id"]
        constraints = [
            models.UniqueConstraint(fields=["user", "realm"], name="one_membership_per_realm")
        ]

    def __str__(self):
        return f"{self.user} in {self.realm} ({self.role})"

    @property
    def is_admin(self) -> bool:
        return self.role == self.Role.ADMIN


class InvitationQuerySet(models.QuerySet):
    def open(self):
        """Not answered yet, and not expired: the ones whose link still works."""
        return self.filter(
            status=RealmInvitation.Status.PENDING,
            created_at__gt=timezone.now() - RealmInvitation.LIFETIME,
        )


class RealmInvitation(models.Model):
    """An invitation, answered through its link, which carries the token.

    The token is the only proof that an invitation is someone's. The email is where it was sent,
    never a reason to let an account see or accept it: nobody checks that an account's email is
    really theirs.
    """

    LIFETIME = timedelta(days=7)

    class Status(models.TextChoices):
        PENDING = "pending", "Pending"
        ACCEPTED = "accepted", "Accepted"
        REJECTED = "rejected", "Rejected"

    realm = models.ForeignKey(Realm, on_delete=models.CASCADE, related_name="invitations")
    email = models.EmailField()
    role = models.CharField(
        max_length=10, choices=RealmMembership.Role.choices, default=RealmMembership.Role.MEMBER
    )
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.PENDING)
    token = models.UUIDField(default=uuid.uuid4, unique=True, editable=False)
    invited_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="+",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    responded_at = models.DateTimeField(null=True, blank=True)

    objects = InvitationQuerySet.as_manager()

    class Meta:
        ordering = ["-created_at", "-id"]
        constraints = [
            models.UniqueConstraint(
                fields=["realm", "email"],
                condition=models.Q(status="pending"),
                name="one_pending_invite_per_realm_email",
            )
        ]

    def __str__(self):
        return f"{self.email} to {self.realm} ({self.status})"


class Profile(models.Model):
    """Per-user settings that Django's own User has no column for.

    A side table rather than a custom user model, which can't be swapped in safely once a
    database exists.
    """

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="profile"
    )
    # The realm a new session opens in. Each browser tab still says which realm it means.
    focused_realm = models.ForeignKey(
        Realm, on_delete=models.SET_NULL, null=True, blank=True, related_name="+"
    )

    def __str__(self):
        return f"Profile of {self.user}"

    @classmethod
    def of(cls, user) -> Profile:
        return cls.objects.get_or_create(user=user)[0]
