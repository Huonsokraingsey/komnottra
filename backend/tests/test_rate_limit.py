from unittest.mock import patch

from app.core.rate_limit import limiter
from tests.conftest import auth_headers

READ = "/api/tray/stacks/nothing-here/read"  # reading a stack that isn't there: 404, but still counted
SIGN_IN_BODY = {"redirect_uri": "https://example.test/api/auth/callback/google", "state": "s" * 32}


def _hit(client, method, url, n, **kwargs):
    """Send n requests; return the last response."""
    res = None
    for _ in range(n):
        res = client.request(method, url, **kwargs)
    return res


def test_reading_is_limited_per_user_with_retry_after(client, make_user, make_workspace):
    alice = make_user("alice@example.test")
    make_workspace("Alice Co", alice)  
    res = _hit(client, "POST", READ, 20, headers=auth_headers(alice))
    assert res.status_code == 404  # 20th attempt still allowed

    res = client.post(READ, headers=auth_headers(alice))
    assert res.status_code == 429
    body = res.json()
    assert 1 <= body["retry_after"] <= 60
    assert res.headers["Retry-After"] == str(body["retry_after"])
    assert "try again in" in body["detail"]


def test_users_do_not_share_limits(client, make_user, make_workspace):
    alice = make_user("alice@example.test")
    bob = make_user("bob@example.test")
    make_workspace("Alice Co", alice)
    make_workspace("Bob Co", bob)
    _hit(client, "POST", READ, 21, headers=auth_headers(alice))
    assert client.post(READ, headers=auth_headers(alice)).status_code == 429
    assert client.post(READ, headers=auth_headers(bob)).status_code == 404  # Bob unaffected


def test_sign_in_is_limited_per_visitor_ip(client):
    ip_a = {"X-Forwarded-For": "203.0.113.10"}
    ip_b = {"X-Forwarded-For": "198.51.100.7"}
    url = "/api/auth/google/authorize-url"
    res = _hit(client, "POST", url, 30, json=SIGN_IN_BODY, headers=ip_a)
    assert res.status_code == 503  # Google not configured in tests, but the attempt is counted
    assert client.post(url, json=SIGN_IN_BODY, headers=ip_a).status_code == 429
    assert client.post(url, json=SIGN_IN_BODY, headers=ip_b).status_code == 503  # other visitor fine


def test_resend_cooldown_is_per_invite(client, owner_with_invites):
    owner, (invite_1, invite_2) = owner_with_invites
    headers = auth_headers(owner)

    assert client.post(f"/api/workspace/invites/{invite_1}/resend", headers=headers).status_code == 200
    blocked = client.post(f"/api/workspace/invites/{invite_1}/resend", headers=headers)
    assert blocked.status_code == 429
    assert 60 < blocked.json()["retry_after"] <= 120  # ~2-minute cooldown

    # A different invite is not blocked by the first one's cooldown
    assert client.post(f"/api/workspace/invites/{invite_2}/resend", headers=headers).status_code == 200


def test_global_safety_net_per_user(client, make_user):
    alice = make_user("alice@example.test")
    res = _hit(client, "GET", "/api/receipts", 120, headers=auth_headers(alice))
    assert res.status_code != 429
    assert client.get("/api/receipts", headers=auth_headers(alice)).status_code == 429


def test_health_and_session_checks_are_never_limited(client, make_user):
    alice = make_user("alice@example.test")
    assert _hit(client, "GET", "/healthz", 150).status_code == 200
    assert _hit(client, "GET", "/api/auth/me", 150, headers=auth_headers(alice)).status_code == 200


def test_storage_failure_lets_requests_through(client, make_user, make_workspace):
    """If Redis is down, the API keeps working (fail-open) instead of erroring."""
    alice = make_user("alice@example.test")
    make_workspace("Alice Co", alice)
    with patch.object(limiter.limiter, "hit", side_effect=ConnectionError("redis down")):
        res = _hit(client, "POST", READ, 30, headers=auth_headers(alice))
    assert res.status_code == 404  # normal response, never 429 or 500
