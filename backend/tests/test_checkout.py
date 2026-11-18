"""
Paying online: a QR from the payment provider, then its webhook (or a status check)
applies the payment through record_payment(). Uses the fake provider, plus CutLuy's
signature check and request format with the network mocked.
"""
import hashlib
import hmac
import json
import time
from datetime import date, datetime, timedelta
from unittest.mock import MagicMock, patch

import pytest

from app.config import settings
from app.models.entities import Checkout, Payment
from app.services.checkout import apply_update, close_stale_checkouts, payment_options, start_checkout
from app.services.payments import record_payment
from app.services.providers.base import WebhookError
from app.services.providers.cutluy import CutLuyProvider, verify_signature
from app.services.providers.fake import WEBHOOK_HEADER, WEBHOOK_TOKEN, FakeProvider
from app.services.subscriptions import get_subscription
from tests.conftest import auth_headers

D = date
FAKE_HOOK = {WEBHOOK_HEADER: WEBHOOK_TOKEN}


@pytest.fixture(autouse=True)
def fake_provider(monkeypatch):
    monkeypatch.setattr(settings, "PAYMENT_PROVIDER", "fake")
    FakeProvider.payments.clear()
    return FakeProvider()


@pytest.fixture
def owner(make_user):
    return make_user("owner@co.test")


def _plan(db, user):
    db.expire_all()
    return get_subscription(db, user.id).plan


def _hook(client, provider_payment_id, status="paid", amount_cents=None):
    body = {"id": provider_payment_id, "status": status}
    if amount_cents is not None:
        body["amount_cents"] = amount_cents
    return client.post("/api/billing/webhook/fake", content=json.dumps(body), headers=FAKE_HOOK)


# ---------------------------------------------------------------------------
# Choosing and starting
# ---------------------------------------------------------------------------

def test_options_show_what_each_plan_costs_today(db, owner):
    options = {o["plan"]: o for o in payment_options(db, owner, today=D(2026, 11, 20))}
    assert (options["SMART"]["kind"], options["SMART"]["amountCents"]) == ("NEW", 2000)
    assert (options["GROWTH"]["kind"], options["GROWTH"]["amountCents"]) == ("NEW", 3000)
    assert "priced per customer" in options["ENTERPRISE"]["unavailable"]
    assert "FREE" not in options


def test_options_say_why_a_plan_cant_be_paid_now(db, owner):
    sub = get_subscription(db, owner.id, today=D(2026, 11, 20))
    record_payment(db, sub, "GROWTH", today=D(2026, 11, 20))
    record_payment(db, sub, "GROWTH", today=D(2026, 12, 13))  # next month paid too
    options = {o["plan"]: o for o in payment_options(db, owner, today=D(2026, 12, 14))}
    assert options["GROWTH"]["current"] is True
    assert options["GROWTH"]["unavailable"].startswith("Already paid until")


def test_a_checkout_gives_a_qr_and_reuses_it_for_the_same_thing(client, db, owner):
    res = client.post("/api/billing/checkout", json={"plan": "SMART"}, headers=auth_headers(owner))
    assert res.status_code == 200, res.text
    first = res.json()["checkout"]
    assert (first["status"], first["kind"], first["amountCents"]) == ("PENDING", "NEW", 2000)
    assert first["qrString"].startswith("FAKE-KHQR") and first["expiresAt"].endswith("Z")

    again = client.post("/api/billing/checkout", json={"plan": "SMART"}, headers=auth_headers(owner)).json()
    assert again["checkout"]["id"] == first["id"]
    other = client.post("/api/billing/checkout", json={"plan": "GROWTH"}, headers=auth_headers(owner)).json()
    assert other["checkout"]["id"] != first["id"]


def test_a_plan_that_cant_be_paid_now_gets_no_qr(client, owner):
    res = client.post("/api/billing/checkout", json={"plan": "ENTERPRISE"}, headers=auth_headers(owner))
    assert res.status_code == 400 and "priced per customer" in res.json()["detail"]
    res = client.post("/api/billing/checkout", json={"plan": "FREE"}, headers=auth_headers(owner))
    assert res.status_code == 400


def test_with_online_payment_off_there_are_no_checkouts(client, owner, monkeypatch):
    monkeypatch.setattr(settings, "PAYMENT_PROVIDER", None)
    assert client.get("/api/billing/options", headers=auth_headers(owner)).json()["onlinePayment"] is False
    res = client.post("/api/billing/checkout", json={"plan": "SMART"}, headers=auth_headers(owner))
    assert res.status_code == 503 and "contact us" in res.json()["detail"]


def test_the_fake_provider_is_never_used_in_production(client, owner, monkeypatch):
    monkeypatch.setattr(settings, "ENVIRONMENT", "production")
    res = client.post("/api/billing/checkout", json={"plan": "SMART"}, headers=auth_headers(owner))
    assert res.status_code == 503


# ---------------------------------------------------------------------------
# Getting paid
# ---------------------------------------------------------------------------

def test_the_webhook_applies_the_payment_once(client, db, owner):
    chk = client.post("/api/billing/checkout", json={"plan": "SMART"}, headers=auth_headers(owner)).json()["checkout"]
    pid = db.get(Checkout, chk["id"]).provider_payment_id
    FakeProvider().pay(pid)

    with patch("app.services.payments.send_payment_received", return_value=True) as email:
        assert _hook(client, pid).json()["status"] == "PAID"
        assert _hook(client, pid).json()["status"] == "PAID"  # delivered again
    assert _plan(db, owner) == "SMART"
    payments = db.query(Payment).all()
    assert len(payments) == 1 and email.call_count == 1
    assert (payments[0].provider, payments[0].provider_ref, payments[0].amount_cents) == ("FAKE", pid, 2000)

    view = client.get(f"/api/billing/checkout/{chk['id']}", headers=auth_headers(owner)).json()["checkout"]
    assert view["status"] == "PAID" and view["reference"].startswith("KMN-") and view["qrString"] is None
    history = client.get("/api/billing/payments", headers=auth_headers(owner)).json()["payments"]
    assert [(p["planName"], p["amountCents"]) for p in history] == [("Smart", 2000)]


def test_a_late_webhook_is_covered_by_the_status_check(client, db, owner):
    chk = client.post("/api/billing/checkout", json={"plan": "GROWTH"}, headers=auth_headers(owner)).json()["checkout"]
    FakeProvider().pay(db.get(Checkout, chk["id"]).provider_payment_id)  # paid, webhook not here yet
    view = client.get(f"/api/billing/checkout/{chk['id']}", headers=auth_headers(owner)).json()["checkout"]
    assert view["status"] == "PAID"
    assert _plan(db, owner) == "GROWTH"


def test_an_expired_qr_changes_nothing(client, db, owner):
    chk = client.post("/api/billing/checkout", json={"plan": "SMART"}, headers=auth_headers(owner)).json()["checkout"]
    pid = db.get(Checkout, chk["id"]).provider_payment_id
    assert _hook(client, pid, status="expired").json()["status"] == "EXPIRED"
    assert _plan(db, owner) == "FREE" and db.query(Payment).count() == 0


def test_a_different_amount_paid_is_held_for_review(client, db, owner):
    chk = client.post("/api/billing/checkout", json={"plan": "SMART"}, headers=auth_headers(owner)).json()["checkout"]
    pid = db.get(Checkout, chk["id"]).provider_payment_id
    FakeProvider().pay(pid, amount_cents=1500)
    assert _hook(client, pid, amount_cents=1500).json()["status"] == "NEEDS_REVIEW"
    assert _plan(db, owner) == "FREE" and db.query(Payment).count() == 0
    assert "expected 2000" in db.get(Checkout, chk["id"]).problem


def test_money_for_something_that_no_longer_applies_is_held_for_review(db, owner):
    sub = get_subscription(db, owner.id, today=D(2026, 11, 5))
    record_payment(db, sub, "SMART", today=D(2026, 11, 5))
    chk = start_checkout(db, owner, "GROWTH", today=D(2026, 11, 20))  # upgrade, $5.00
    assert (chk.kind, chk.amount_cents) == ("UPGRADE", 500)
    record_payment(db, get_subscription(db, owner.id, today=D(2026, 11, 20)), "GROWTH", today=D(2026, 11, 20))

    chk = apply_update(db, chk, FakeProvider().pay(chk.provider_payment_id), today=D(2026, 11, 20))
    assert chk.status == "NEEDS_REVIEW" and "RENEWAL" in chk.problem
    assert db.query(Payment).count() == 2  # the two admin ones; the $5 waits for a person


def test_a_renewal_paid_just_after_the_plan_lapsed_still_counts(db, owner):
    sub = get_subscription(db, owner.id, today=D(2026, 11, 20))
    record_payment(db, sub, "SMART", today=D(2026, 11, 20))  # until 19 Dec
    chk = start_checkout(db, owner, "SMART", today=D(2026, 12, 19))
    assert (chk.kind, chk.amount_cents) == ("RENEWAL", 2000)
    chk = apply_update(db, chk, FakeProvider().pay(chk.provider_payment_id), today=D(2026, 12, 20))  # after midnight
    assert chk.status == "PAID"
    assert get_subscription(db, owner.id, today=D(2026, 12, 20)).plan == "SMART"


def test_webhooks_must_be_genuine_and_for_the_provider_in_use(client, db, owner):
    chk = client.post("/api/billing/checkout", json={"plan": "SMART"}, headers=auth_headers(owner)).json()["checkout"]
    pid = db.get(Checkout, chk["id"]).provider_payment_id
    FakeProvider().pay(pid)
    forged = client.post("/api/billing/webhook/fake", content=json.dumps({"id": pid, "status": "paid"}))
    assert forged.status_code == 400
    other = client.post("/api/billing/webhook/cutluy", content=json.dumps({"id": pid, "status": "paid"}),
                        headers=FAKE_HOOK)
    assert other.status_code == 400
    assert _plan(db, owner) == "FREE"


def test_people_only_see_their_own_checkouts(client, db, owner, make_user):
    chk = client.post("/api/billing/checkout", json={"plan": "SMART"}, headers=auth_headers(owner)).json()["checkout"]
    stranger = make_user("stranger@co.test")
    assert client.get(f"/api/billing/checkout/{chk['id']}", headers=auth_headers(stranger)).status_code == 404
    assert client.post(f"/api/billing/fake/{chk['id']}/pay", headers=auth_headers(stranger)).status_code == 404


def test_unpaid_checkouts_are_closed_by_the_daily_job(db, owner):
    chk = start_checkout(db, owner, "SMART", today=D(2026, 11, 20))
    assert close_stale_checkouts(db) == 0  # still open
    assert close_stale_checkouts(db, now=chk.expires_at + timedelta(hours=2)) == 1
    db.refresh(chk)
    assert chk.status == "EXPIRED"


# ---------------------------------------------------------------------------
# CutLuy (no network)
# ---------------------------------------------------------------------------

def _sign(body: bytes, secret: str, t: int) -> str:
    return f"t={t},v1=" + hmac.new(secret.encode(), f"{t}.".encode() + body, hashlib.sha256).hexdigest()


def test_cutluy_signatures_are_checked():
    body, now = b'{"id":"evt_1"}', 1_800_000_000
    verify_signature(body, _sign(body, "whsec", now), "whsec", now=now)
    verify_signature(body, _sign(body, "whsec", now * 1000), "whsec", now=now)  # milliseconds
    for header, why in [
        (None, "Missing"),
        ("nonsense", "Malformed"),
        (_sign(body, "wrong", now), "match"),
        (_sign(body + b" ", "whsec", now), "match"),
        (_sign(body, "whsec", now - 301), "too old"),
    ]:
        with pytest.raises(WebhookError, match=why):
            verify_signature(body, header, "whsec", now=now)


def test_cutluy_requests_and_webhooks(monkeypatch):
    monkeypatch.setattr(settings, "CUTLUY_API_KEY", "ck_live_test")
    monkeypatch.setattr(settings, "CUTLUY_WEBHOOK_SECRET", "whsec")
    reply = MagicMock(status_code=201)
    reply.json.return_value = {"id": "pay_1", "status": "pending", "amount": "2.26", "currency": "USD",
                               "reference_id": "chk_1", "qr_string": "000201…", "checkout_url": "https://x",
                               "expires_at": "2026-11-20T03:05:00Z"}
    with patch("app.services.providers.cutluy.httpx.request", return_value=reply) as request:
        p = CutLuyProvider().create_payment(amount_cents=226, reference="chk_1", metadata={"plan": "GROWTH"})
    sent = request.call_args.kwargs
    assert sent["json"] == {"amount": 2.26, "reference_id": "chk_1", "metadata": {"plan": "GROWTH"},
                            "idempotency_key": "chk_1"}
    assert sent["headers"]["Authorization"] == "Bearer ck_live_test"
    assert (p.id, p.status, p.amount_cents, p.expires_at) == ("pay_1", "pending", 226, datetime(2026, 11, 20, 3, 5))

    event = json.dumps({"id": "evt_1", "type": "payment.completed", "created": 1,
                        "data": {"payment": {"id": "pay_1", "status": "paid", "amount": "2.26",
                                             "currency": "USD", "reference_id": "chk_1"}}}).encode()
    signed = {"X-CutLuy-Signature": _sign(event, "whsec", int(time.time()))}
    p = CutLuyProvider().parse_webhook(event, signed)
    assert (p.id, p.status, p.amount_cents, p.reference) == ("pay_1", "paid", 226, "chk_1")
    with pytest.raises(WebhookError):
        CutLuyProvider().parse_webhook(event, {"X-CutLuy-Signature": _sign(event, "other", int(time.time()))})
