"""
The live NBC exchange rate: fetched from a fake source (never the real one), stored per day,
followed by workspaces on "NBC live", never by workspaces on their own rate.
"""
from datetime import date, datetime, timedelta

import httpx
import pytest

from app.config import settings
from app.models import FxRate, Workspace
from app.services import fx_rate
from tests.conftest import auth_headers


class FakeSource:
    """Answers like Frankfurter's /v2/rate/USD/KHR?providers=NBC."""

    def __init__(self, rate=4073.0, day="2026-12-11"):
        self.rate, self.day = rate, day
        self.mode = "ok"  # ok, down, error, junk
        self.calls = 0

    def handler(self, request: httpx.Request) -> httpx.Response:
        self.calls += 1
        if self.mode == "down":
            raise httpx.ConnectError("down", request=request)
        if self.mode == "error":
            return httpx.Response(500, json={"message": "oops"})
        if self.mode == "junk":
            return httpx.Response(200, json={"rate": "a lot"})
        return httpx.Response(200, json={"date": self.day, "base": "USD", "quote": "KHR", "rate": self.rate})


@pytest.fixture
def source(monkeypatch):
    fake = FakeSource()
    monkeypatch.setattr(settings, "FX_RATE_ENABLED", True)
    monkeypatch.setattr(fx_rate, "_transport", httpx.MockTransport(fake.handler))
    fx_rate.reset_for_tests()
    yield fake
    fx_rate.reset_for_tests()


@pytest.fixture
def owner(make_user):
    return make_user("owner@acme.test")


@pytest.fixture
def ws(make_workspace, owner):
    return make_workspace("Acme", owner)


def get_ws(client, user):
    res = client.get("/api/workspace", headers=auth_headers(user))
    assert res.status_code == 200, res.text
    return res.json()["workspace"]


def patch_ws(client, user, **changes):
    return client.patch("/api/workspace", headers=auth_headers(user), json=changes)


def age_rate(db, minutes):
    row = db.query(FxRate).one()
    row.fetched_at = datetime.utcnow() - timedelta(minutes=minutes)
    db.commit()


# The source

def test_the_rate_is_fetched_stored_and_shown_with_its_date(client, db, source, owner, ws):
    w = get_ws(client, owner)
    assert w["rateMode"] == "NBC_AUTO"
    assert w["exchangeRate"] == 4073.0
    assert w["nbcRate"]["rate"] == 4073.0
    assert w["nbcRate"]["date"] == "2026-12-11"
    assert w["nbcRate"]["source"] == "NBC"
    row = db.query(FxRate).one()
    assert (row.pair, row.rate, row.rate_date) == ("USD/KHR", 4073.0, date(2026, 12, 11))


def test_a_fresh_rate_is_not_fetched_again(client, source, owner, ws):
    get_ws(client, owner)
    get_ws(client, owner)
    assert source.calls == 1


def test_a_stale_rate_is_refreshed_and_a_new_day_kept_beside_the_old(client, db, source, owner, ws):
    get_ws(client, owner)
    age_rate(db, settings.FX_REFRESH_MINUTES + 1)
    source.rate, source.day = 4068.0, "2026-12-14"
    w = get_ws(client, owner)
    assert w["exchangeRate"] == 4068.0
    assert w["nbcRate"]["date"] == "2026-12-14"
    assert db.query(FxRate).count() == 2


@pytest.mark.parametrize("mode", ["down", "error", "junk"])
def test_when_the_source_fails_the_last_rate_is_kept(client, db, source, owner, ws, mode):
    get_ws(client, owner)
    age_rate(db, settings.FX_REFRESH_MINUTES + 1)
    source.mode = mode
    w = get_ws(client, owner)
    assert w["exchangeRate"] == 4073.0
    assert w["nbcRate"]["rate"] == 4073.0


def test_a_failing_source_is_not_asked_on_every_request(client, source, owner, ws):
    source.mode = "down"
    get_ws(client, owner)
    get_ws(client, owner)
    get_ws(client, owner)
    assert source.calls == 1


def test_with_no_rate_ever_stored_the_page_still_loads(client, source, owner, ws):
    source.mode = "down"
    w = get_ws(client, owner)
    assert w["nbcRate"] is None
    assert w["exchangeRate"] == 4100.0


@pytest.mark.parametrize("rate", [12.5, 0, 41000.0])
def test_an_implausible_rate_is_never_used(client, source, owner, ws, rate):
    source.rate = rate
    w = get_ws(client, owner)
    assert w["nbcRate"] is None
    assert w["exchangeRate"] == 4100.0


def test_the_source_going_back_a_day_does_not_replace_a_newer_rate(client, db, source, owner, ws):
    source.day = "2026-12-14"
    get_ws(client, owner)
    age_rate(db, settings.FX_REFRESH_MINUTES + 1)
    source.rate, source.day = 4090.0, "2026-12-11"
    w = get_ws(client, owner)
    assert w["exchangeRate"] == 4073.0
    assert w["nbcRate"]["date"] == "2026-12-14"


def test_with_the_live_rate_off_nothing_is_fetched(client, source, owner, ws, monkeypatch):
    monkeypatch.setattr(settings, "FX_RATE_ENABLED", False)
    w = get_ws(client, owner)
    assert source.calls == 0
    assert w["nbcRate"] is None


# Modes

def test_typing_a_rate_switches_to_your_own_and_nbc_no_longer_changes_it(client, db, source, owner, ws):
    get_ws(client, owner)
    res = patch_ws(client, owner, exchangeRate=4150)
    assert res.status_code == 200, res.text
    w = get_ws(client, owner)
    assert (w["rateMode"], w["exchangeRate"]) == ("MANUAL", 4150.0)

    age_rate(db, settings.FX_REFRESH_MINUTES + 1)
    source.rate, source.day = 4060.0, "2026-12-14"
    w = get_ws(client, owner)
    assert (w["rateMode"], w["exchangeRate"]) == ("MANUAL", 4150.0)
    assert w["nbcRate"]["rate"] == 4060.0  # still shown, for comparison


def test_switching_back_to_nbc_takes_the_latest_rate(client, source, owner, ws):
    patch_ws(client, owner, exchangeRate=4150)
    res = patch_ws(client, owner, rateMode="NBC_AUTO")
    assert res.status_code == 200, res.text
    w = get_ws(client, owner)
    assert (w["rateMode"], w["exchangeRate"]) == ("NBC_AUTO", 4073.0)


def test_nbc_wins_when_a_rate_is_sent_with_nbc_live(client, source, owner, ws):
    res = patch_ws(client, owner, rateMode="NBC_AUTO", exchangeRate=4500)
    assert res.status_code == 200
    assert get_ws(client, owner)["exchangeRate"] == 4073.0


def test_switching_to_your_own_keeps_the_current_rate(client, source, owner, ws):
    get_ws(client, owner)
    patch_ws(client, owner, rateMode="MANUAL")
    w = get_ws(client, owner)
    assert (w["rateMode"], w["exchangeRate"]) == ("MANUAL", 4073.0)


def test_nbc_live_is_refused_when_no_rate_can_be_loaded(client, source, owner, ws):
    patch_ws(client, owner, exchangeRate=4150)
    source.mode = "down"
    res = patch_ws(client, owner, rateMode="NBC_AUTO")
    assert res.status_code == 503
    w = get_ws(client, owner)
    assert (w["rateMode"], w["exchangeRate"]) == ("MANUAL", 4150.0)


@pytest.mark.parametrize("rate", [0, -5, 1, 999, 10001])
def test_an_implausible_own_rate_is_refused(client, source, owner, ws, rate):
    res = patch_ws(client, owner, exchangeRate=rate)
    assert res.status_code == 400


def test_an_unknown_mode_is_refused(client, source, owner, ws):
    assert patch_ws(client, owner, rateMode="BANK").status_code == 400


def test_members_cannot_change_the_rate(client, source, owner, ws, make_user):
    member = make_user("member@acme.test", "MEMBER", ws)
    assert patch_ws(client, member, exchangeRate=4150).status_code == 403
    assert patch_ws(client, member, rateMode="MANUAL").status_code == 403


def test_a_new_rate_moves_every_nbc_live_workspace_but_not_the_others(client, db, source, owner, ws, make_user, make_workspace):
    other_owner = make_user("other@beta.test")
    other = make_workspace("Beta", other_owner)
    get_ws(client, owner)
    patch_ws(client, other_owner, exchangeRate=4200)

    age_rate(db, settings.FX_REFRESH_MINUTES + 1)
    source.rate, source.day = 4055.0, "2026-12-14"
    get_ws(client, owner)

    db.expire_all()
    assert db.get(Workspace, ws.id).exchange_rate == 4055.0
    assert db.get(Workspace, other.id).exchange_rate == 4200.0


# New workspaces

def test_a_new_workspace_starts_on_nbc_live(client, db, source, owner):
    res = client.post("/api/workspace/create", headers=auth_headers(owner), json={"name": "New Co"})
    assert res.status_code == 200, res.text
    w = db.get(Workspace, res.json()["workspace"]["id"])
    assert (w.rate_mode, w.exchange_rate) == ("NBC_AUTO", 4073.0)


def test_a_new_workspace_with_the_suggested_rate_left_alone_starts_on_nbc_live(client, db, source, owner):
    res = client.post("/api/workspace/create", headers=auth_headers(owner), json={"name": "New Co", "exchangeRate": 4100})
    w = db.get(Workspace, res.json()["workspace"]["id"])
    assert (w.rate_mode, w.exchange_rate) == ("NBC_AUTO", 4073.0)


def test_a_new_workspace_with_a_typed_rate_keeps_it(client, db, source, owner):
    res = client.post("/api/workspace/create", headers=auth_headers(owner), json={"name": "New Co", "exchangeRate": 4050})
    w = db.get(Workspace, res.json()["workspace"]["id"])
    assert (w.rate_mode, w.exchange_rate) == ("MANUAL", 4050.0)


def test_a_new_workspace_without_any_nbc_rate_uses_the_default_and_follows_later(client, db, source, owner):
    source.mode = "down"
    res = client.post("/api/workspace/create", headers=auth_headers(owner), json={"name": "New Co"})
    w = db.get(Workspace, res.json()["workspace"]["id"])
    assert (w.rate_mode, w.exchange_rate) == ("NBC_AUTO", 4100.0)


def test_saving_other_settings_on_nbc_live_works_while_nbc_is_unavailable(client, source, owner, ws):
    source.mode = "down"
    res = patch_ws(client, owner, name="Acme Ltd", rateMode="NBC_AUTO", exchangeRate=4100)
    assert res.status_code == 200, res.text
    w = get_ws(client, owner)
    assert (w["name"], w["rateMode"]) == ("Acme Ltd", "NBC_AUTO")
