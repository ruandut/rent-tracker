"""Realm management: creating, switching, members, leaving, deleting and invitations."""

import threading
import time
from datetime import date, timedelta
from decimal import Decimal
from unittest.mock import patch

import pytest
from django.apps import apps
from django.contrib.auth import get_user_model
from django.core import mail
from django.core.management import call_command
from django.db import connection
from django.utils import timezone
from rest_framework.test import APIClient

from apps.bills.models import BillPayment, BillTemplate
from apps.core.errors import UserFacingError
from apps.ledger.models import PaymentMethod, Tag
from apps.notifications import services as notification_services
from apps.notifications.models import DeliverySettings, SummarySchedule
from apps.realms import services
from apps.realms.models import Profile, Realm, RealmInvitation, RealmMembership
from apps.realms.services import create_realm
from conftest import client_for

User = get_user_model()


@pytest.fixture(autouse=True)
def _mail(settings):
    settings.EMAIL_BACKEND = "django.core.mail.backends.locmem.EmailBackend"


def make_user(name, email=""):
    return User.objects.create_user(name, email=email, password="pw")


def join(user, realm, role="member"):
    return RealmMembership.objects.create(user=user, realm=realm, role=role)


def register(token, username):
    body = {"invite": str(token), "username": username, "password": "a-long-passphrase"}
    return APIClient().post("/api/auth/register/", body, format="json")


# --- me ------------------------------------------------------------------------------------


def test_at_0006_01_i_see_my_realm_and_my_other_realms(api, user, realm):
    second = create_realm(user, "Another")
    data = api.get("/api/auth/me/").json()
    # Creating a realm focuses it.
    assert data["realm"] == {"id": second.id, "name": "Another", "role": "admin"}
    assert [r["name"] for r in data["realms"]] == ["Another", "Test realm"]
    data = api.get("/api/auth/me/", HTTP_X_REALM=str(realm.id)).json()
    assert data["realm"]["id"] == realm.id


def test_at_0006_02_someone_in_no_realm_is_told_so(db):
    loner = make_user("loner")
    data = client_for(loner).get("/api/auth/me/").json()
    assert data["realm"] is None and data["realms"] == []


# --- creating and changing realms ----------------------------------------------------------


def test_at_0006_03_a_new_realm_is_set_up_with_me_as_admin(api, user):
    res = api.post("/api/realms/", {"name": "  Beach house "}, format="json")
    assert res.status_code == 201
    realm = Realm.objects.get(pk=res.json()["id"])
    assert realm.name == "Beach house"
    assert res.json()["role"] == "admin"
    assert Tag.objects.filter(realm=realm, name="maintenance", is_system=True).exists()
    assert BillTemplate.objects.get(realm=realm).is_default
    assert Profile.of(user).focused_realm == realm


def test_at_0006_04_someone_in_no_realm_can_create_one(db):
    loner = make_user("loner")
    assert client_for(loner).post("/api/realms/", {"name": "Mine"}).status_code == 201
    assert client_for(loner).get("/api/units/").status_code == 200


def test_at_0006_05_i_see_only_my_realms(api, realm):
    create_realm(make_user("other"), "Not yours")
    rows = api.get("/api/realms/").json()
    assert [(r["name"], r["role"], r["member_count"]) for r in rows] == [("Test realm", "admin", 1)]


def test_at_0006_06_other_realms_are_not_found(api):
    theirs = create_realm(make_user("other"), "Not yours")
    for method, path in [
        ("get", ""),
        ("patch", ""),
        ("delete", ""),
        ("post", "switch/"),
        ("post", "leave/"),
        ("get", "members/"),
        ("get", "invitations/"),
    ]:
        res = getattr(api, method)(f"/api/realms/{theirs.id}/{path}", {}, format="json")
        assert res.status_code == 404, (method, path)


def test_at_0006_07_switching_remembers_my_realm(api, user, realm):
    other = create_realm(user, "Second")
    assert api.post(f"/api/realms/{realm.id}/switch/").status_code == 200
    assert Profile.of(user).focused_realm == realm
    assert api.post(f"/api/realms/{other.id}/switch/").status_code == 200
    assert Profile.of(user).focused_realm == other


def test_at_0006_08_only_admins_rename(api, realm):
    member = make_user("member")
    join(member, realm)
    res = client_for(member).patch(f"/api/realms/{realm.id}/", {"name": "X"}, format="json")
    assert res.status_code == 403
    res = api.patch(f"/api/realms/{realm.id}/", {"name": "Renamed"}, format="json")
    assert res.json()["name"] == "Renamed"


# --- members -------------------------------------------------------------------------------


@pytest.fixture
def member(realm):
    person = make_user("member", "member@example.com")
    join(person, realm)
    return person


def test_at_0006_09_members_see_the_member_list(api, realm, member):
    rows = client_for(member).get(f"/api/realms/{realm.id}/members/").json()
    assert [(r["username"], r["role"]) for r in rows] == [("tester", "admin"), ("member", "member")]


def test_at_0006_10_roles_change_but_one_admin_stays(api, user, realm, member):
    url = f"/api/realms/{realm.id}/members/"
    assert client_for(member).patch(f"{url}{user.id}/", {"role": "member"}).status_code == 403
    assert api.patch(f"{url}{user.id}/", {"role": "member"}).status_code == 400
    assert api.patch(f"{url}{member.id}/", {"role": "admin"}).json()["role"] == "admin"
    assert api.patch(f"{url}{user.id}/", {"role": "member"}).status_code == 200
    assert api.patch(f"{url}{member.id}/", {"role": "owner"}).status_code == 403  # no longer admin


def test_at_0006_11_admins_remove_members(api, realm, member):
    Profile.objects.update_or_create(user=member, defaults={"focused_realm": realm})
    assert api.delete(f"/api/realms/{realm.id}/members/{member.id}/").status_code == 204
    assert not RealmMembership.objects.filter(user=member).exists()
    assert Profile.of(member).focused_realm is None
    assert client_for(member).get("/api/units/").status_code == 403


def test_at_0006_12_admins_remove_themselves_by_leaving(api, user, realm):
    assert api.delete(f"/api/realms/{realm.id}/members/{user.id}/").status_code == 400


# --- leaving and deleting ------------------------------------------------------------------


def test_at_0006_13_the_only_member_cannot_leave(api, realm):
    assert api.post(f"/api/realms/{realm.id}/leave/").status_code == 400


def test_at_0006_14_members_leave(realm, member):
    assert client_for(member).post(f"/api/realms/{realm.id}/leave/").status_code == 204
    assert not RealmMembership.objects.filter(user=member, realm=realm).exists()


def test_at_0006_15_the_last_admin_hands_over_first(api, user, realm, member):
    url = f"/api/realms/{realm.id}/leave/"
    assert api.post(url).status_code == 400
    assert api.post(url, {"new_admin": 99999}).status_code == 400
    assert api.post(url, {"new_admin": "abc"}).status_code == 400
    assert api.post(url, {"new_admin": member.id}).status_code == 204
    assert RealmMembership.objects.get(realm=realm).user == member
    assert RealmMembership.objects.get(realm=realm).is_admin


def rows_in(realm) -> dict[str, int]:
    """How many rows it has in each table that belongs to realms."""
    return {
        model.__name__: model._base_manager.filter(realm=realm).count()
        for model in apps.get_models()
        if any(field.name == "realm" for field in model._meta.concrete_fields)
    }


def test_handing_over_to_nobody_says_what_to_do(api, realm, member):
    res = api.post(f"/api/realms/{realm.id}/leave/", {"new_admin": ""}, format="json")
    assert res.status_code == 400
    assert res.json() == {"new_admin": ["Choose who takes over as admin."]}


def test_removing_someone_already_gone_is_refused(realm, member):
    gone = RealmMembership.objects.get(user=member, realm=realm)
    RealmMembership.objects.filter(pk=gone.pk).delete()
    for act in (services.remove_member, services.leave):
        with pytest.raises(UserFacingError):
            act(gone)


@pytest.mark.django_db(transaction=True)
def test_accepting_while_an_admin_is_demoted(user, realm, monkeypatch):
    """Demoting cancels open invitations, and accepting holds one: neither may wait forever."""
    leaving = join(make_user("leaving"), realm, role="admin")
    joining = make_user("joining")
    invitation = services.invite(realm, "joining@example.com", "member", user)
    answered, results = threading.Event(), {}
    respond = services._respond

    def slowly(*args):
        respond(*args)
        answered.set()
        time.sleep(0.5)

    monkeypatch.setattr(services, "_respond", slowly)

    def accepting():
        services.accept(invitation, joining)

    def demoting():
        services.set_role(leaving, "member")

    def run(name, action):
        try:
            action()
            results[name] = "done"
        except Exception as exc:
            results[name] = repr(exc)
        finally:
            connection.close()

    accept = threading.Thread(target=run, args=("accept", accepting))
    demote = threading.Thread(target=run, args=("demote", demoting))
    accept.start()
    assert answered.wait(5)
    demote.start()
    accept.join(10)
    demote.join(10)
    assert results == {"accept": "done", "demote": "done"}


def test_at_0006_16_deleting_needs_the_name_and_removes_everything(realm, member, theirs):
    """Whatever state it's in: here a bill is settled and its invoice paid, which both keep the
    bill from being deleted by itself."""
    doomed, bill = theirs["realm"], theirs["bills"]
    paid = theirs["transactions"]
    paid.kind = "expense"
    paid.save()
    BillPayment.objects.create(realm=doomed, bill=bill, transaction=paid, amount=paid.amount)
    theirs["invoices"].mark_paid(date.today())
    services.invite(doomed, "new@example.com", "member", theirs["user"])
    empty = [name for name, count in rows_in(doomed).items() if not count]
    assert not empty, "add one of these to `theirs` (conftest.py), so deleting it is tested"
    mine = rows_in(realm)

    join(member, doomed)
    url, admin = f"/api/realms/{doomed.id}/", client_for(theirs["user"])
    assert client_for(member).delete(url, {"confirm": doomed.name}).status_code == 403
    assert admin.delete(url, {"confirm": "wrong"}).status_code == 400
    assert admin.delete(url, {"confirm": doomed.name}).status_code == 204

    assert not Realm.objects.filter(pk=doomed.pk).exists()
    assert not any(rows_in(doomed).values())
    assert rows_in(realm) == mine
    assert Profile.of(theirs["user"]).focused_realm is None


# --- invitations ---------------------------------------------------------------------------


def test_at_0006_17_only_admins_invite(realm, member):
    url = f"/api/realms/{realm.id}/invitations/"
    assert client_for(member).post(url, {"email": "x@example.com"}).status_code == 403
    assert client_for(member).get(url).status_code == 403


def test_at_0006_18_a_new_address_gets_a_register_link(api, realm):
    res = api.post(
        f"/api/realms/{realm.id}/invitations/", {"email": "New@Example.com"}, format="json"
    )
    assert res.status_code == 201, res.json()
    data = res.json()
    invitation = RealmInvitation.objects.get()
    assert invitation.email == "new@example.com"
    assert data["email_sent"] is True
    assert data["link"].endswith(f"/register?invite={invitation.token}")
    assert mail.outbox[0].to == ["new@example.com"]
    assert data["link"] in mail.outbox[0].body
    # The admin can see it, and its link, until it's answered.
    assert api.get(f"/api/realms/{realm.id}/invitations/").json()[0]["link"] == data["link"]


def test_at_0006_19_someone_with_an_account_gets_the_same_link(api, realm):
    make_user("known", "known@example.com")
    res = api.post(f"/api/realms/{realm.id}/invitations/", {"email": "known@example.com"})
    assert res.json()["link"] in mail.outbox[0].body


def test_at_0006_20_a_failed_email_still_invites(api, realm):
    with patch("apps.realms.services.send_mail", side_effect=OSError("no server")):
        res = api.post(f"/api/realms/{realm.id}/invitations/", {"email": "x@example.com"})
    assert res.status_code == 201
    assert res.json()["email_sent"] is False
    assert res.json()["link"]


def test_at_0006_21_no_duplicate_invitations_or_members(api, realm, member):
    url = f"/api/realms/{realm.id}/invitations/"
    assert api.post(url, {"email": "member@example.com"}).status_code == 400
    assert api.post(url, {"email": "x@example.com"}).status_code == 201
    assert api.post(url, {"email": "X@example.com"}).status_code == 400


def test_at_0006_22_admins_cancel_invitations(api, realm):
    url = f"/api/realms/{realm.id}/invitations/"
    invitation_id = api.post(url, {"email": "x@example.com"}).json()["id"]
    assert api.delete(f"{url}{invitation_id}/").status_code == 204
    assert not RealmInvitation.objects.exists()


def answer(client, token, choice="accept"):
    return client.post(f"/api/realms/invitations/{token}/{choice}/")


@pytest.fixture
def invited(api, realm):
    """Someone with an account, invited by email."""
    person = make_user("invitee", "invitee@example.com")
    api.post(f"/api/realms/{realm.id}/invitations/", {"email": "invitee@example.com"})
    return person


def test_at_0006_23_an_account_with_my_email_doesnt_get_my_invitation(api, realm):
    # Anyone can make a realm, invite someone's address and register it with the link they see.
    mallory = make_user("mallory", "mallory@example.com")
    own = create_realm(mallory, "Bait")
    link = (
        client_for(mallory)
        .post(f"/api/realms/{own.id}/invitations/", {"email": "accountant@example.com"})
        .json()["link"]
    )
    register(link.split("invite=")[1], "squatter")
    squatter = client_for(User.objects.get(username="squatter"))

    res = api.post(
        f"/api/realms/{realm.id}/invitations/",
        {"email": "accountant@example.com", "role": "admin"},
    )
    assert "Test realm" not in str(squatter.get("/api/auth/me/").json())
    invitation = RealmInvitation.objects.get(realm=realm)
    for path in (f"received/{invitation.id}/accept/", f"invitations/{invitation.id}/accept/"):
        assert squatter.post(f"/api/realms/{path}").status_code == 404
    assert squatter.get("/api/realms/received/").status_code == 404
    # The accountant still joins with their link, though the address is taken.
    assert register(res.json()["link"].split("invite=")[1], "accountant").status_code == 201
    people = RealmMembership.objects.filter(realm=realm).values_list("user__username", flat=True)
    assert set(people) == {"tester", "accountant"}


def test_at_0006_24_accepting_joins_and_opens_the_realm(realm, invited):
    client = client_for(invited)
    token = RealmInvitation.objects.get().token
    assert answer(client, token).status_code == 200
    assert RealmMembership.objects.get(user=invited).realm == realm
    assert Profile.of(invited).focused_realm == realm
    assert client.get("/api/units/").status_code == 200
    assert answer(client, token).status_code == 404


def test_at_0006_25_rejecting_doesnt_join(realm, invited):
    token = RealmInvitation.objects.get().token
    assert answer(client_for(invited), token, "reject").status_code == 204
    assert not RealmMembership.objects.filter(user=invited).exists()
    assert RealmInvitation.objects.get().status == "rejected"


def test_at_0006_26_an_invitation_cannot_be_answered_without_its_link(realm, invited):
    client = client_for(invited)
    for guess in ("00000000-0000-0000-0000-000000000000", "-" * 36):
        assert answer(client, guess).status_code == 404
        assert answer(client, guess, "reject").status_code == 404
    token = RealmInvitation.objects.get().token
    assert answer(APIClient(), token).status_code == 401
    assert RealmInvitation.objects.get().status == "pending"


def test_a_member_opening_someones_link_doesnt_use_it_up(api, invited):
    token = RealmInvitation.objects.get().token
    assert answer(api, token).status_code == 400
    assert answer(client_for(invited), token).status_code == 200


def test_two_answers_at_once_count_as_one(realm, invited):
    first, second = (RealmInvitation.objects.get() for _ in range(2))
    services.accept(first, invited)
    with pytest.raises(UserFacingError):
        services.register(second, "second", "a-long-passphrase")
    assert not User.objects.filter(username="second").exists()


def test_at_0006_44_invitations_expire(api, realm, invited):
    url = f"/api/realms/{realm.id}/invitations/"
    RealmInvitation.objects.update(created_at=timezone.now() - timedelta(days=7, minutes=1))
    token = RealmInvitation.objects.get().token
    assert APIClient().get(f"/api/auth/invitations/{token}/").status_code == 404
    assert register(token, "late").status_code == 404
    assert answer(client_for(invited), token).status_code == 404
    assert api.get(url).json() == []
    # The address can be invited again.
    assert api.post(url, {"email": "invitee@example.com"}).status_code == 201


@pytest.mark.parametrize("how", ["removed", "demoted", "leaves"])
def test_at_0006_45_links_stop_working_when_an_admin_goes(api, realm, how):
    other = make_user("other-admin", "other@example.com")
    join(other, realm, "admin")
    link = client_for(other).post(
        f"/api/realms/{realm.id}/invitations/", {"email": "way-back@example.com", "role": "admin"}
    )
    # One sent by someone else: every admin can copy it too.
    api.post(f"/api/realms/{realm.id}/invitations/", {"email": "fresh@example.com"})
    tokens = list(RealmInvitation.objects.values_list("token", flat=True))
    assert link.status_code == 201 and len(tokens) == 2

    member_url = f"/api/realms/{realm.id}/members/{other.id}/"
    if how == "removed":
        assert api.delete(member_url).status_code == 204
    elif how == "demoted":
        assert api.patch(member_url, {"role": "member"}).status_code == 200
    else:
        assert client_for(other).post(f"/api/realms/{realm.id}/leave/").status_code == 204
    for token in tokens:
        assert register(token, "back").status_code == 404


def test_a_plain_member_going_leaves_invitations_alone(api, realm, member, invited):
    assert api.delete(f"/api/realms/{realm.id}/members/{member.id}/").status_code == 204
    assert answer(client_for(invited), RealmInvitation.objects.get().token).status_code == 200


@pytest.mark.parametrize("how", ["removed", "leaves"])
def test_at_0006_46_summaries_to_someone_who_left_stop(api, realm, member, how):
    def summary(where, recipient):
        return SummarySchedule.objects.create(
            realm=where,
            name=recipient,
            channel="email",
            recipient=recipient,
            frequency="daily",
            start_at=timezone.now(),
        )

    theirs = summary(realm, "Member@example.com")
    mine = summary(realm, "tester@example.com")
    elsewhere = summary(create_realm(member, "Member's own"), "member@example.com")
    if how == "removed":
        api.delete(f"/api/realms/{realm.id}/members/{member.id}/")
    else:
        client_for(member).post(f"/api/realms/{realm.id}/leave/")
    enabled = SummarySchedule.objects.across_realms().filter(is_enabled=True)
    assert set(enabled) == {mine, elsewhere} and theirs not in enabled


@pytest.fixture
def invitation(api, realm):
    api.post(f"/api/realms/{realm.id}/invitations/", {"email": "fresh@example.com"})
    return RealmInvitation.objects.get()


def test_at_0006_27_the_invite_link_shows_who_invited_me(invitation):
    res = APIClient().get(f"/api/auth/invitations/{invitation.token}/")
    assert res.json() == {
        "realm_name": "Test realm",
        "email": "fresh@example.com",
        "invited_by": "tester",
    }


def test_at_0006_28_registering_from_an_invite_joins_only_that_realm(realm, invitation):
    res = APIClient().post(
        "/api/auth/register/",
        {"invite": str(invitation.token), "username": "fresh", "password": "a-long-passphrase"},
        format="json",
    )
    assert res.status_code == 201, res.json()
    user = User.objects.get(username="fresh")
    assert user.email == "fresh@example.com"
    assert [m.realm for m in RealmMembership.objects.filter(user=user)] == [realm]
    assert RealmMembership.objects.get(user=user).role == "member"
    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {res.json()['access']}")
    assert client.get("/api/units/").status_code == 200
    # The link only works once.
    again = APIClient().post(
        "/api/auth/register/",
        {"invite": str(invitation.token), "username": "again", "password": "a-long-passphrase"},
        format="json",
    )
    assert again.status_code == 404


def test_at_0006_29_registering_checks_the_password_and_username(realm, invitation, user):
    def post(username, password):
        return APIClient().post(
            "/api/auth/register/",
            {"invite": str(invitation.token), "username": username, "password": password},
            format="json",
        )

    assert post("fresh", "123").status_code == 400
    assert post("Tester", "a-long-passphrase").status_code == 400
    assert not User.objects.filter(username="fresh").exists()


def test_at_0006_30_there_is_no_open_sign_up(db):
    res = APIClient().post(
        "/api/auth/register/",
        {
            "invite": "00000000-0000-0000-0000-000000000000",
            "username": "x",
            "password": "a-long-passphrase",
        },
        format="json",
    )
    assert res.status_code == 404


# --- summaries and the first admin --------------------------------------------------------


def test_at_0006_31_summaries_use_their_own_realm(realm):
    other = create_realm(make_user("other"), "Other books")
    for each, balance in [(realm, "100"), (other, "999")]:
        PaymentMethod.objects.create(realm=each, name="Bank", opening_balance=Decimal(balance))
        SummarySchedule.objects.create(
            realm=each,
            name="Now",
            channel="email",
            recipient="me@example.com",
            frequency="monthly",
            start_at="2020-01-01T08:00:00Z",
            next_run_at="2020-01-01T08:00:00Z",
        )
    DeliverySettings.objects.create(realm=other, smtp_host="other.mail")
    sent = []
    with patch.object(
        notification_services,
        "deliver",
        lambda s, subj, body: sent.append(
            (s.realm.name, subj, body, DeliverySettings.load(s.realm).smtp_host)
        ),
    ):
        assert notification_services.send_due_summaries() == {"sent": 2, "failed": 0}
    by_realm = {name: (subject, body, host) for name, subject, body, host in sent}
    assert "R 100.00" in by_realm["Test realm"][1] and "999" not in by_realm["Test realm"][1]
    assert "R 999.00" in by_realm["Other books"][1]
    assert "Other books" in by_realm["Other books"][0]
    assert by_realm["Other books"][2] == "other.mail"


def test_at_0006_32_the_first_login_gets_a_realm(db, monkeypatch):
    monkeypatch.setenv("ADMIN_USERNAME", "ruan")
    monkeypatch.setenv("ADMIN_PASSWORD", "pw")
    call_command("bootstrap_admin")
    call_command("bootstrap_admin")
    membership = RealmMembership.objects.get(user__username="ruan")
    assert membership.is_admin and membership.realm.name == "My rentals"
    assert Realm.objects.count() == 1
