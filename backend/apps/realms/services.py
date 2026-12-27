"""Everything that changes who is in which realm. Views only translate HTTP to these calls."""

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.mail import send_mail
from django.db import transaction
from django.utils import timezone

from apps.core.errors import UserFacingError

from .models import Profile, Realm, RealmInvitation, RealmMembership
from .signals import member_left, realm_created

Role = RealmMembership.Role


@transaction.atomic
def create_realm(user, name: str) -> Realm:
    """A new realm with `user` as its admin, set up with the defaults and focused."""
    realm = Realm.objects.create(name=name.strip())
    RealmMembership.objects.create(user=user, realm=realm, role=Role.ADMIN)
    realm_created.send(sender=Realm, realm=realm)
    Profile.of(user).focus(realm)
    return realm


def _is_last_admin(membership: RealmMembership) -> bool:
    """Call it inside the transaction that acts on the answer: it holds the realm until then, so
    two admins can't both step down at once. `no_key` lets someone accept an invitation
    meanwhile: joining only needs the realm to stay, and waiting for it could deadlock."""
    realm = Realm.objects.select_for_update(no_key=True).get(pk=membership.realm_id)
    current = realm.memberships.filter(pk=membership.pk).first()
    if current is None:
        raise UserFacingError("They're no longer a member of this realm.")
    membership.role = current.role
    return membership.is_admin and realm.memberships.admins().count() == 1


def _cancel_open_links(realm: Realm) -> None:
    """Cancels every unanswered invitation. Admins can copy all of a realm's links, so someone
    who stops being one could otherwise come back, as an admin, through any of them."""
    realm.invitations.pending().delete()


def _end(membership: RealmMembership) -> None:
    realm, user = membership.realm, membership.user
    if membership.is_admin:
        _cancel_open_links(realm)
    membership.delete()
    Profile.objects.filter(user=user, focused_realm=realm).update(focused_realm=None)
    member_left.send(sender=Realm, realm=realm, user=user)


@transaction.atomic
def set_role(membership: RealmMembership, role: str) -> RealmMembership:
    if role != Role.ADMIN:
        _refuse_if_last_admin(membership)
        if membership.is_admin:
            _cancel_open_links(membership.realm)
    membership.role = role
    membership.save(update_fields=["role"])
    return membership


def _refuse_if_last_admin(membership: RealmMembership) -> None:
    if _is_last_admin(membership):
        raise UserFacingError("A realm needs at least one admin.")


@transaction.atomic
def remove_member(membership: RealmMembership) -> None:
    _refuse_if_last_admin(membership)
    _end(membership)


@transaction.atomic
def leave(membership: RealmMembership, new_admin_id: int | None = None) -> None:
    """Leave a realm. The last admin hands over to the user `new_admin_id` first.

    The only member can't leave: that would orphan the books, so they delete the realm instead.
    """
    is_last_admin = _is_last_admin(membership)
    others = membership.realm.memberships.exclude(pk=membership.pk)
    if not others.exists():
        raise UserFacingError(
            "You're the only member. Delete the realm instead if you're done with it."
        )
    if is_last_admin:
        if new_admin_id is None:
            raise UserFacingError("Choose who takes over as admin.", field="new_admin")
        new_admin = others.filter(user_id=new_admin_id).first()
        if new_admin is None:
            raise UserFacingError("They aren't a member of this realm.", field="new_admin")
        set_role(new_admin, Role.ADMIN)
    _end(membership)


def invite_link(request, invitation: RealmInvitation) -> str:
    return request.build_absolute_uri(f"/register?invite={invitation.token}")


@transaction.atomic
def invite(realm: Realm, email: str, role: str, invited_by) -> RealmInvitation:
    email = email.strip().lower()
    if realm.memberships.filter(user__email__iexact=email).exists():
        raise UserFacingError("They're already a member.", field="email")
    earlier = realm.invitations.filter(email__iexact=email)
    if earlier.open().exists():
        raise UserFacingError("They already have a pending invitation.", field="email")
    # An expired one makes way for the new one.
    earlier.pending().delete()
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
        raise UserFacingError("This invitation was already answered, or has expired.")


@transaction.atomic
def accept(invitation: RealmInvitation, user) -> RealmMembership:
    if invitation.realm.memberships.filter(user=user).exists():
        # Left unanswered, for whoever it was meant for.
        raise UserFacingError("You're already in this realm.")
    _respond(invitation, RealmInvitation.Status.ACCEPTED)
    membership = RealmMembership.objects.create(
        user=user, realm=invitation.realm, role=invitation.role
    )
    Profile.of(user).focus(invitation.realm)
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
        raise UserFacingError("That username is taken.", field="username")
    user = users.create_user(username=username, email=invitation.email, password=password)
    accept(invitation, user)
    return user
