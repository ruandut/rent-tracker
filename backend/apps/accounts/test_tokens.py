"""Spec 0018: revocable JWTs, with the refresh token in an HttpOnly cookie.

The behaviour is django-foundation's (its spec 0018, tests/test_tokens.py); these prove it's
wired into this app end to end: the routes under /api/auth/token/, the settings, the register
view and the worker. APIClient keeps cookies between requests like a browser, so one client is
one device (or tab); copying a cookie into another client is someone holding a copy.
"""

from datetime import timedelta

import environ
import pytest
from django.contrib.auth import get_user_model
from django.utils import timezone
from foundation import settings as foundation
from rest_framework.test import APIClient
from rest_framework_simplejwt.token_blacklist.models import BlacklistedToken, OutstandingToken
from rest_framework_simplejwt.tokens import RefreshToken

from apps.accounts.test_mfa import MFA, code, set_up_app
from apps.core.test_tasks import hatchet  # noqa: F401 (a fixture)

LOGIN = "/api/auth/token/"
REFRESH = "/api/auth/token/refresh/"
LOGOUT = "/api/auth/token/logout/"
COOKIE = "refresh_token"
# What the SPA sends to the cookie routes (stores/auth.ts).
HEADER = {"HTTP_X_REQUESTED_WITH": "rent-tracker"}


def device(username="tester", password="pw") -> APIClient:
    """A browser signed in with a password."""
    client = APIClient()
    res = client.post(LOGIN, {"username": username, "password": password}, format="json")
    assert res.status_code == 200, res.content
    return client


def refresh(client: APIClient, **extra):
    return client.post(REFRESH, **{**HEADER, **extra})


def copy_of(client: APIClient) -> APIClient:
    """Someone else holding this device's refresh token as it is now."""
    other = APIClient()
    other.cookies[COOKIE] = client.cookies[COOKIE].value
    return other


@pytest.fixture
def no_grace(settings):
    """A rotated token sent again counts as reused straight away, not after 10 seconds."""
    settings.TOKEN_REUSE_GRACE_SECONDS = 0


def test_at_0018_01_signing_in_gives_a_cookie_not_a_refresh_token(user):
    client = APIClient()
    res = client.post(LOGIN, {"username": "tester", "password": "pw"}, format="json")
    assert res.status_code == 200
    assert set(res.json()) == {"access"}
    cookie = res.cookies[COOKIE]
    assert cookie.value
    assert cookie["httponly"]
    assert cookie["samesite"] == "Strict"
    assert cookie["path"] == "/api/auth/token/"
    assert int(cookie["max-age"]) == int(timedelta(days=14).total_seconds())
    # The access token works on the API, as a bearer token.
    api = APIClient()
    api.credentials(HTTP_AUTHORIZATION=f"Bearer {res.json()['access']}")
    assert api.get("/api/auth/me/").status_code == 200


def test_at_0018_02_the_second_step_of_2fa_gives_the_cookie_too(api, realm):
    secret, _ = set_up_app(api)
    client = APIClient()
    first = client.post(LOGIN, {"username": "tester", "password": "pw"}, format="json")
    assert first.json()["mfa_required"] is True
    assert COOKIE not in first.cookies
    res = client.post(
        MFA + "login/",
        {"mfa_token": first.json()["mfa_token"], "code": code(secret)},
        format="json",
    )
    assert res.status_code == 200, res.content
    assert set(res.json()) == {"access"}
    assert res.cookies[COOKIE]["httponly"]
    assert refresh(client).status_code == 200


def test_at_0018_03_refreshing_uses_the_cookie_and_rotates_it(user, no_grace):
    laptop = device()
    before = copy_of(laptop)
    res = refresh(laptop)
    assert res.status_code == 200, res.content
    assert set(res.json()) == {"access"}
    assert res.cookies[COOKIE].value != before.cookies[COOKIE].value
    # A token in the body is never read: only the cookie counts.
    body_only = APIClient().post(
        REFRESH, {"refresh": laptop.cookies[COOKIE].value}, format="json", **HEADER
    )
    assert body_only.status_code == 401
    assert refresh(before).status_code == 401


def test_at_0018_04_a_reused_refresh_token_signs_the_account_out_everywhere(user, no_grace):
    laptop, phone = device(), device()
    stolen = copy_of(laptop)
    assert refresh(laptop).status_code == 200

    res = refresh(stolen)
    assert res.status_code == 401
    assert res.json()["code"] == "token_reused"
    assert refresh(laptop).status_code == 401
    assert refresh(phone).status_code == 401


def test_at_0018_05_two_tabs_refreshing_at_once_dont_sign_me_out(user):
    first_tab = device()
    second_tab = copy_of(first_tab)  # the same browser: the same cookie

    assert refresh(first_tab).status_code == 200
    raced = refresh(second_tab)
    assert raced.status_code == 401
    assert raced.json()["code"] == "token_rotated"
    # The cookie is left alone: the browser already holds the winner's new one.
    assert COOKIE not in raced.cookies

    second_tab.cookies[COOKIE] = first_tab.cookies[COOKIE].value
    assert refresh(second_tab).status_code == 200
    assert refresh(second_tab).status_code == 200


def test_at_0018_06_signing_out_ends_that_session_for_real(user):
    laptop, phone = device(), device()
    copied = copy_of(laptop)

    res = laptop.post(LOGOUT, **HEADER)
    assert res.status_code == 204
    assert res.cookies[COOKIE].value == ""
    assert int(res.cookies[COOKIE]["max-age"]) == 0

    gone = refresh(copied)
    assert gone.status_code == 401
    assert gone.json()["code"] == "token_not_valid"
    assert refresh(phone).status_code == 200


def test_at_0018_07_changing_my_password_signs_out_every_session(
    user, django_capture_on_commit_callbacks
):
    laptop, phone = device(), device()
    with django_capture_on_commit_callbacks(execute=True):
        user.set_password("a-new-long-passphrase")
        user.save()
    assert refresh(laptop).status_code == 401
    assert refresh(phone).status_code == 401
    assert device(password="a-new-long-passphrase")


def test_at_0018_08_an_inactive_account_cant_refresh(user):
    laptop = device()
    user.is_active = False
    user.save()
    res = refresh(laptop)
    assert res.status_code == 401
    assert res.json()["code"] == "no_active_account"


def test_at_0018_09_another_site_cant_use_my_cookie(user):
    laptop = device()
    for route in (REFRESH, LOGOUT):
        assert laptop.post(route, **HEADER, HTTP_ORIGIN="https://evil.example").status_code == 403
        assert laptop.post(route).status_code == 403
    # Nothing was rotated or blacklisted on the way.
    assert not BlacklistedToken.objects.exists()
    assert refresh(laptop, HTTP_ORIGIN="http://testserver").status_code == 200


def test_at_0018_10_the_cookie_is_secure_exactly_when_https_is_on(user, settings, monkeypatch):
    for https, secure in (("true", True), ("false", False)):
        monkeypatch.setenv("HTTPS", https)
        assert foundation.tokens(environ.Env(), debug=False)["REFRESH_COOKIE"]["secure"] is secure
    monkeypatch.delenv("HTTPS")
    assert foundation.tokens(environ.Env(), debug=False)["REFRESH_COOKIE"]["secure"] is True
    # Wired here as the session cookie is.
    assert settings.REFRESH_COOKIE["secure"] == settings.SESSION_COOKIE_SECURE

    for secure in (True, False):
        settings.REFRESH_COOKIE = {**settings.REFRESH_COOKIE, "secure": secure}
        res = APIClient().post(LOGIN, {"username": "tester", "password": "pw"}, format="json")
        assert bool(res.cookies[COOKIE]["secure"]) is secure


# The task closes the database connection around its work, as a worker must.
@pytest.mark.django_db(transaction=True)
def test_at_0018_11_expired_tokens_are_cleaned_up(hatchet):  # noqa: F811
    from foundation.jobs.registry import discover_tasks
    from foundation.security.tasks import FlushInput, flush_expired_tokens

    assert flush_expired_tokens in discover_tasks()
    me = get_user_model().objects.create_user("tester", password="pw")
    current = device()
    expired, gone = RefreshToken.for_user(me), RefreshToken.for_user(me)
    BlacklistedToken.objects.create(token=OutstandingToken.objects.get(jti=gone["jti"]))
    past = timezone.now() - timedelta(seconds=1)
    OutstandingToken.objects.filter(jti__in=[expired["jti"], gone["jti"]]).update(expires_at=past)

    flush_expired_tokens.mock_run(FlushInput())

    assert not OutstandingToken.objects.filter(jti__in=[expired["jti"], gone["jti"]]).exists()
    assert not BlacklistedToken.objects.exists()
    assert refresh(current).status_code == 200


def test_registering_from_an_invite_signs_in_with_the_cookie(api, realm):
    from apps.realms.models import RealmInvitation

    api.post(f"/api/realms/{realm.id}/invitations/", {"email": "fresh@example.com"})
    invitation = RealmInvitation.objects.get()
    client = APIClient()
    res = client.post(
        "/api/auth/register/",
        {"invite": str(invitation.token), "username": "fresh", "password": "a-long-passphrase"},
        format="json",
    )
    assert res.status_code == 201, res.content
    assert set(res.json()) == {"access"}
    assert res.cookies[COOKIE]["httponly"]
    assert refresh(client).status_code == 200
