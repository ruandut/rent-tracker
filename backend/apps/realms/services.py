"""Everything that changes who is in which realm. Views only translate HTTP to these calls."""

from django.apps import apps
from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.mail import send_mail
from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from .models import Profile, Realm, RealmInvitation, RealmMembership
from .signals import member_left, realm_created

Role = RealmMembership.Role


def focus(user, realm: Realm | None) -> None:
    profile = Profile.of(user)
    profile.focused_realm = realm
    profile.save(update_fields=["focused_realm"])


@transaction.atomic
def create_realm(user, name: str) -> Realm:
    """A new realm with `user` as its admin, set up with the defaults and focused."""
    realm = Realm.objects.create(name=name.strip())
    RealmMembership.objects.create(user=user, realm=realm, role=Role.ADMIN)
    realm_created.send(sender=Realm, realm=realm)
    focus(user, realm)
    return realm


def _admins(realm: Realm):
    return RealmMembership.objects.filter(realm=realm, role=Role.ADMIN)


def _unfocus(user, realm: Realm) -> None:
    Profile.objects.filter(user=user, focused_realm=realm).update(focused_realm=None)


def _cancel_open_links(realm: Realm) -> None:
    """Cancels every unanswered invitation. Admins can copy all of a realm's links, so someone
    who stops being one could otherwise come back, as an admin, through any of them."""
    RealmInvitation.objects.filter(realm=realm, status=RealmInvitation.Status.PENDING).delete()


def _end(membership: RealmMembership) -> None:
    realm, user = membership.realm, membership.user
    if membership.is_admin:
        _cancel_open_links(realm)
    membership.delete()
    _unfocus(user, realm)
    member_left.send(sender=Realm, realm=realm, user=user)


@transaction.atomic
def set_role(membership: RealmMembership, role: str) -> RealmMembership:
    if membership.is_admin and role != Role.ADMIN and _admins(membership.realm).count() == 1:
        raise ValidationError({"detail": "A realm needs at least one admin."})
    if membership.is_admin and role != Role.ADMIN:
        _cancel_open_links(membership.realm)
    membership.role = role
    membership.save(update_fields=["role"])
    return membership


@transaction.atomic
def remove_member(membership: RealmMembership) -> None:
    if membership.is_admin and _admins(membership.realm).count() == 1:
        raise ValidationError({"detail": "A realm needs at least one admin."})
    _end(membership)


@transaction.atomic
def leave(membership: RealmMembership, new_admin: RealmMembership | None = None) -> None:
    """Leave a realm. The last admin hands over to `new_admin` first.

    The only member can't leave: that would orphan the books, so they delete the realm instead.
    """
    realm = membership.realm
    others = RealmMembership.objects.filter(realm=realm).exclude(pk=membership.pk)
    if not others.exists():
        raise ValidationError(
            {"detail": "You're the only member. Delete the realm instead if you're done with it."}
        )
    if membership.is_admin and _admins(realm).count() == 1:
        if new_admin is None or new_admin.realm_id != realm.id or new_admin.pk == membership.pk:
            raise ValidationError({"new_admin": "Choose who takes over as admin."})
        set_role(new_admin, Role.ADMIN)
    _end(membership)


@transaction.atomic
def delete_realm(realm: Realm) -> None:
    """Deletes the realm and all its data.

    Transactions and bill shares protect the accounts and units they point at, so they go first.
    """
    apps.get_model("bills", "Bill").objects.filter(realm=realm).delete()
    apps.get_model("ledger", "Transaction").objects.filter(realm=realm).delete()
    Profile.objects.filter(focused_realm=realm).update(focused_realm=None)
    realm.delete()


def invite_link(request, invitation: RealmInvitation) -> str:
    return request.build_absolute_uri(f"/register?invite={invitation.token}")


@transaction.atomic
def invite(realm: Realm, email: str, role: str, invited_by) -> RealmInvitation:
    email = email.strip().lower()
    if RealmMembership.objects.filter(realm=realm, user__email__iexact=email).exists():
        raise ValidationError({"email": "They're already a member."})
    earlier = RealmInvitation.objects.filter(realm=realm, email__iexact=email)
    if earlier.open().exists():
        raise ValidationError({"email": "They already have a pending invitation."})
    # An expired one makes way for the new one.
    earlier.filter(status=RealmInvitation.Status.PENDING).delete()
    return RealmInvitation.objects.create(
        realm=realm, email=email, role=role, invited_by=invited_by
    )


def send_invitation(request, invitation: RealmInvitation) -> bool:
    """Emails the invitation. False when it couldn't be sent; the link still works."""
    inviter = invitation.invited_by.username if invitation.invited_by else "Someone"
    action = (
        "Open this link to join, with your account or a new one:\n"
        f"{invite_link(request, invitation)}\n\n"
        f"It works once, for {RealmInvitation.LIFETIME.days} days."
    )
    try:
        send_mail(
            f"You're invited to {invitation.realm.name} on Rent Tracker",
            f"{inviter} invited you to {invitation.realm.name} on Rent Tracker.\n\n{action}\n",
            settings.DEFAULT_FROM_EMAIL,
            [invitation.email],
        )
    except OSError:
        return False
    return True


def _respond(invitation: RealmInvitation, status: str) -> None:
    """Answers it, in one query, so two answers sent together can't both count."""
    answered = RealmInvitation.objects.filter(pk=invitation.pk).open()
    if not answered.update(status=status, responded_at=timezone.now()):
        raise ValidationError({"detail": "This invitation was already answered, or has expired."})


@transaction.atomic
def accept(invitation: RealmInvitation, user) -> RealmMembership:
    if RealmMembership.objects.filter(user=user, realm=invitation.realm).exists():
        # Left unanswered, for whoever it was meant for.
        raise ValidationError({"detail": "You're already in this realm."})
    _respond(invitation, RealmInvitation.Status.ACCEPTED)
    membership = RealmMembership.objects.create(
        user=user, realm=invitation.realm, role=invitation.role
    )
    focus(user, invitation.realm)
    return membership


@transaction.atomic
def reject(invitation: RealmInvitation) -> None:
    _respond(invitation, RealmInvitation.Status.REJECTED)


@transaction.atomic
def register(invitation: RealmInvitation, username: str, password: str):
    """A new account for the invited address, which joins the invitation's realm. Another account
    may already claim that address, since nobody checks it: that mustn't keep its owner out."""
    users = get_user_model().objects
    if users.filter(username__iexact=username).exists():
        raise ValidationError({"username": "That username is taken."})
    user = users.create_user(username=username, email=invitation.email, password=password)
    accept(invitation, user)
    return user
