import re

import pytest
from django.test import RequestFactory
from django.urls import re_path

from apps.core.views import spa
from config.urls import SPA_ROUTE


@pytest.mark.parametrize("path", ["", "login", "transactions", "payment-methods/", "favicon.ico"])
def test_at_0002_01_every_app_page_is_served(path):
    assert re.match(SPA_ROUTE, path)


@pytest.mark.parametrize("path", ["api/nope/", "api", "admin", "admin/login/", "static/x.css"])
def test_at_0002_02_api_admin_and_static_stay_with_django(path):
    assert not re.match(SPA_ROUTE, path)


def test_at_0002_04_a_new_release_shows_on_reload(settings, tmp_path):
    settings.SPA_INDEX = tmp_path / "index.html"
    settings.SPA_INDEX.write_text("<title>Rent Tracker</title>")
    res = spa(RequestFactory().get("/transactions"))
    assert b"".join(res.streaming_content) == b"<title>Rent Tracker</title>"
    assert res["Content-Type"] == "text/html"
    assert "no-cache" in res["Cache-Control"]


@pytest.mark.parametrize("path", ["", "transactions"])
def test_at_0002_03_opening_a_page_directly_doesnt_fail(settings, tmp_path, path):
    settings.SPA_INDEX = tmp_path / "index.html"
    settings.SPA_INDEX.write_text("ok")
    match = re_path(SPA_ROUTE, spa).resolve(path)
    res = match.func(RequestFactory().get(f"/{path}"), *match.args, **match.kwargs)
    assert res.status_code == 200
