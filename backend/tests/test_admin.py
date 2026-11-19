"""
The admin page's API: only ADMIN_EMAILS get in (everyone else: 404, signed out: 401),
everything follows the normal billing rules, and every change is logged.
What an admin can do: record a payment or a free month (now or next month), edit an
Enterprise deal, end a plan (with a reason). Nothing else changes a plan.
"""
import json
from unittest.mock import patch

import pytest

from app.config import settings
from app.core.plans import receipt_limit, workspace_limit
from app.models.entities import AdminAction, Checkout, Payment
from app.services.subscriptions import get_subscription
from tests.conftest import auth_headers

ADMIN = "boss@komnottra.test"
CUSTOMER_ID = "00000000-0000-0000-0000-000000000000"

GETS = ["/api/admin/overview", "/api/admin/customers", f"/api/admin/customers/{CUSTOMER_ID}", "/api/admin/payments"]
POSTS = [
    (f"/api/admin/customers/{CUSTOMER_ID}/preview", {"plan": "SMART", "when": "now"}),
    (f"/api/admin/customers/{CUSTOMER_ID}/payments", {"plan": "SMART", "when": "now"}),
    (f"/api/admin/customers/{CUSTOMER_ID}/deal", {"which": "this", "receipts": 5, "workspaces": 1}),
    (f"/api/admin/customers/{CUSTOMER_ID}/end-plan", {"reason": "refunded"}),
    (f"/api/admin/payments/{CUSTOMER_ID}/resend-email", {}),
    (f"/api/admin/payments/{CUSTOMER_ID}/refund", {"note": "refunded"}),
    (f"/api/admin/checkouts/{CUSTOMER_ID}/handled", {"note": "refunded"}),
]


@pytest.fixture(autouse=True)
def admin_emails(monkeypatch):
    monkeypatch.setattr(settings, "ADMIN_EMAILS", f" {ADMIN.upper()} , other@komnottra.test")


@pytest.fixture
def admin(make_user):
    return make_user(ADMIN)


@pytest.fixture
def customer(make_user, make_workspace):
    user = make_user("sokha@shop.test")
    make_workspace("Sokha Shop", user)
    return user


@pytest.fixture
def h(admin):
    return auth_headers(admin)


def _log(db, user=None):
    db.expire_all()
    q = db.query(AdminAction)
    if user:
        q = q.filter(AdminAction.user_id == user.id)
    return q.order_by(AdminAction.created_at.asc()).all()


def _pay(client, h, user, plan, when="now", **extra):
    return client.post(f"/api/admin/customers/{user.id}/payments", headers=h, json={"plan": plan, "when": when, **extra})


def _detail(client, h, user):
    return client.get(f"/api/admin/customers/{user.id}", headers=h).json()


def _sub(db, user):
    db.expire_all()
    return get_subscription(db, user.id)


# ---------------------------------------------------------------------------
# Who gets in
# ---------------------------------------------------------------------------

def test_signed_out_gets_401_everywhere(client):
    for url in GETS:
        assert client.get(url).status_code == 401, url
    for url, body in POSTS:
        assert client.post(url, json=body).status_code == 401, url


def test_customers_get_404_everywhere_as_if_it_did_not_exist(client, db, customer):
    hc = auth_headers(customer)
    for url in GETS:
        assert client.get(url, headers=hc).status_code == 404, url
    for url, body in POSTS:
        assert client.post(url, json=body, headers=hc).status_code == 404, url
    assert _log(db) == []


def test_the_session_says_who_is_an_admin(client, admin, customer):
    def me(user):
        token = auth_headers(user)["Authorization"].split(" ", 1)[1]
        client.cookies.set(settings.COOKIE_NAME, token)
        return client.get("/api/auth/me").json()["user"]

    assert me(admin)["isAdmin"] is True  # case and spaces in ADMIN_EMAILS don't matter
    assert me(customer)["isAdmin"] is False


def test_removing_an_email_takes_access_away_at_once(client, admin, monkeypatch):
    assert client.get("/api/admin/overview", headers=auth_headers(admin)).status_code == 200
    monkeypatch.setattr(settings, "ADMIN_EMAILS", "")
    assert client.get("/api/admin/overview", headers=auth_headers(admin)).status_code == 404


def test_the_old_change_plan_and_limits_routes_are_gone(client, h, customer):
    assert client.post(f"/api/admin/customers/{customer.id}/plan", headers=h, json={"plan": "GROWTH"}).status_code in (404, 405)
    assert client.post(f"/api/admin/customers/{customer.id}/limits", headers=h, json={"receipts": 5}).status_code in (404, 405)


# ---------------------------------------------------------------------------
# Recording payments and free months
# ---------------------------------------------------------------------------

def test_starting_a_plan_is_logged_with_before_and_after(client, db, h, customer):
    r = _pay(client, h, customer, "SMART", reference="ABA-123", note="bank transfer")
    assert r.status_code == 200, r.text
    payment = r.json()["payment"]
    assert (payment["kind"], payment["amountCents"], payment["online"], payment["gift"]) == ("NEW", 2000, False, False)
    assert _sub(db, customer).plan == "SMART"

    [entry] = _log(db, customer)
    assert (entry.admin, entry.action) == (ADMIN, "PAYMENT")
    assert entry.summary.startswith("Recorded $20.00 for Smart (started today)")
    details = json.loads(entry.details)
    assert (details["before"]["plan"], details["after"]["plan"]) == ("FREE", "SMART")
    assert details["reference"] == "ABA-123"


def test_smart_and_growth_always_cost_their_price(client, h, customer):
    r = _pay(client, h, customer, "SMART", priceCents=500)
    assert r.status_code == 400 and "fixed price" in r.json()["detail"]
    r = _pay(client, h, customer, "GROWTH", receipts=5000, workspaces=10)
    assert r.status_code == 400 and "only Enterprise has a deal" in r.json()["detail"]


def test_now_is_only_for_starting_or_upgrading_and_next_only_for_paid_plans(client, h, customer):
    assert "start a plan now" in _pay(client, h, customer, "SMART", when="next").json()["detail"]  # on Free
    _pay(client, h, customer, "GROWTH")
    r = _pay(client, h, customer, "SMART", when="now")
    assert r.status_code == 400 and "can only start next month" in r.json()["detail"]
    assert _pay(client, h, customer, "SMART", when="next").json()["payment"]["kind"] == "RENEWAL"


def test_only_one_month_can_be_paid_ahead_from_the_admin_page_too(client, db, h, customer):
    assert _pay(client, h, customer, "SMART").status_code == 200  # this month
    assert _pay(client, h, customer, "SMART", when="next").status_code == 200  # next month
    third = _pay(client, h, customer, "SMART", when="next")
    assert third.status_code == 400 and "Already paid until" in third.json()["detail"]
    assert db.query(Payment).count() == 2

    cards = _detail(client, h, customer)
    assert cards["nextMonth"]["paid"] is True and cards["nextMonth"]["plan"] == "SMART"
    assert [p["kind"] for p in cards["nextMonth"]["payments"]] == ["RENEWAL"]
    assert [p["kind"] for p in cards["thisMonth"]["payments"]] == ["NEW"]


def test_a_free_month_is_a_zero_payment_without_an_email(client, db, h, customer):
    r = _pay(client, h, customer, "GROWTH", gift=True)
    assert (r.json()["payment"]["amountCents"], r.json()["payment"]["emailStatus"]) == (0, "none")
    assert _log(db, customer)[0].summary.startswith("Gave Growth (started today, free)")
    overview = client.get("/api/admin/overview", headers=h).json()
    assert overview["month"]["receivedCents"] == 0  # gifts aren't money received


def test_a_reference_can_only_be_used_once(client, h, customer, make_user):
    other = make_user("dara@shop.test")
    _pay(client, h, customer, "SMART", reference="ABA-1")
    again = _pay(client, h, other, "SMART", reference="ABA-1")
    assert again.status_code == 400 and "already recorded" in again.json()["detail"]


# ---------------------------------------------------------------------------
# Enterprise deals
# ---------------------------------------------------------------------------

def test_enterprise_needs_a_price_and_the_deal(client, db, h, customer):
    assert "monthly price" in _pay(client, h, customer, "ENTERPRISE", receipts=2000, workspaces=15).json()["detail"]
    assert "needs the deal" in _pay(client, h, customer, "ENTERPRISE", priceCents=25000).json()["detail"]
    assert "whole number" in _pay(client, h, customer, "ENTERPRISE", priceCents=25000, receipts=0, workspaces=15).json()["detail"]

    r = _pay(client, h, customer, "ENTERPRISE", priceCents=25000, receipts=2000, workspaces=15)
    assert r.json()["payment"]["amountCents"] == 25000
    sub = _sub(db, customer)
    assert (receipt_limit(sub), workspace_limit(sub), sub.deal_price_cents) == (2000, 15, 25000)
    assert _detail(client, h, customer)["thisMonth"]["deal"] == {"receipts": 2000, "workspaces": 15, "priceCents": 25000}
    assert _log(db, customer)[0].summary.endswith("deal: 2,000 receipts each month, 15 workspaces")


def test_an_enterprise_free_month_still_needs_the_deal(client, db, h, customer):
    assert "needs the deal" in _pay(client, h, customer, "ENTERPRISE", gift=True).json()["detail"]
    r = _pay(client, h, customer, "ENTERPRISE", gift=True, receipts=500, workspaces=2)
    assert r.json()["payment"]["amountCents"] == 0
    assert receipt_limit(_sub(db, customer)) == 500


def test_upgrading_to_enterprise_shows_how_the_difference_is_worked_out(client, h, customer):
    _pay(client, h, customer, "SMART")
    url = f"/api/admin/customers/{customer.id}/preview"
    no_price = client.post(url, headers=h, json={"plan": "ENTERPRISE", "when": "now"}).json()["preview"]
    assert (no_price["kind"], no_price["amountCents"], no_price["breakdown"]) == ("UPGRADE", None, [])

    p = client.post(url, headers=h, json={"plan": "ENTERPRISE", "when": "now", "priceCents": 25000}).json()["preview"]
    assert p["kind"] == "UPGRADE" and p["headline"].startswith("Smart → Enterprise now")
    assert len(p["breakdown"]) == 1 and p["breakdown"][0].startswith("This month (")
    paid = _pay(client, h, customer, "ENTERPRISE", priceCents=25000, receipts=2000, workspaces=15).json()["payment"]
    assert paid["amountCents"] == p["amountCents"]  # the preview is what gets charged

    problem = client.post(url, headers=h, json={"plan": "SMART", "when": "now"}).json()
    assert problem["preview"] is None and "next month" in problem["problem"]


def test_a_deal_for_next_month_leaves_this_month_alone(client, db, h, customer):
    _pay(client, h, customer, "ENTERPRISE", priceCents=25000, receipts=1000, workspaces=10)
    _pay(client, h, customer, "ENTERPRISE", when="next", priceCents=40000, receipts=2000, workspaces=15)
    cards = _detail(client, h, customer)
    assert cards["thisMonth"]["deal"]["receipts"] == 1000
    assert cards["nextMonth"]["deal"] == {"receipts": 2000, "workspaces": 15, "priceCents": 40000}


def test_renewing_enterprise_unchanged_needs_no_numbers(client, h, customer):
    _pay(client, h, customer, "ENTERPRISE", priceCents=25000, receipts=1000, workspaces=10)
    r = _pay(client, h, customer, "ENTERPRISE", when="next")
    assert r.json()["payment"]["amountCents"] == 25000
    assert _detail(client, h, customer)["nextMonth"]["deal"]["receipts"] == 1000


def test_editing_a_deal(client, db, h, customer, make_workspace):
    url = f"/api/admin/customers/{customer.id}/deal"
    _pay(client, h, customer, "SMART")
    assert "Only Enterprise" in client.post(url, headers=h, json={"which": "this", "receipts": 9, "workspaces": 9}).json()["detail"]

    _pay(client, h, customer, "ENTERPRISE", priceCents=25000, receipts=1000, workspaces=3)
    make_workspace("Second", customer)
    make_workspace("Third", customer)
    _pay(client, h, customer, "ENTERPRISE", when="next")  # next month: the same deal

    # This month's deal changes now; next month's paid deal keeps the old numbers.
    assert client.post(url, headers=h, json={"which": "this", "receipts": 1500, "workspaces": 2}).json()["changed"] is True
    cards = _detail(client, h, customer)
    assert (cards["thisMonth"]["deal"]["receipts"], cards["thisMonth"]["deal"]["workspaces"]) == (1500, 2)
    assert (cards["nextMonth"]["deal"]["receipts"], cards["nextMonth"]["deal"]["workspaces"]) == (1000, 3)
    assert [w["locked"] for w in cards["workspaces"]] == [False, False, True]
    assert cards["thisMonth"]["deal"]["priceCents"] == 25000  # the price never changes here

    assert client.post(url, headers=h, json={"which": "next", "receipts": 3000, "workspaces": 5}).json()["changed"] is True
    assert _detail(client, h, customer)["nextMonth"]["deal"]["receipts"] == 3000
    assert client.post(url, headers=h, json={"which": "next", "receipts": 3000, "workspaces": 5}).json()["changed"] is False
    assert client.post(url, headers=h, json={"which": "this", "receipts": 0, "workspaces": 5}).status_code == 400
    assert [e.action for e in _log(db, customer)].count("DEAL") == 2


# ---------------------------------------------------------------------------
# Ending a plan
# ---------------------------------------------------------------------------

def test_ending_a_plan_needs_a_reason_and_goes_to_free(client, db, h, customer, make_workspace):
    url = f"/api/admin/customers/{customer.id}/end-plan"
    assert "already on Free" in client.post(url, headers=h, json={"reason": "test"}).json()["detail"]

    _pay(client, h, customer, "ENTERPRISE", priceCents=25000, receipts=1000, workspaces=10)
    make_workspace("Second", customer)
    _pay(client, h, customer, "ENTERPRISE", when="next")
    assert "Write why" in client.post(url, headers=h, json={"reason": " "}).json()["detail"]

    r = client.post(url, headers=h, json={"reason": "Refunded $250 via ABA, customer asked"})
    assert r.status_code == 200
    sub = _sub(db, customer)
    assert (sub.plan, sub.paid_until, sub.next_plan) == ("FREE", None, None)
    assert (sub.receipt_limit_override, sub.next_receipt_limit, sub.deal_price_cents) == (None, None, None)
    cards = _detail(client, h, customer)
    assert cards["nextMonth"] is None
    assert [w["locked"] for w in cards["workspaces"]] == [False, True]
    entry = _log(db, customer)[-1]
    assert entry.action == "END_PLAN" and "Refunded $250 via ABA" in entry.summary


# ---------------------------------------------------------------------------
# Needs attention
# ---------------------------------------------------------------------------

def _review_checkout(db, user, amount=2000):
    c = Checkout(user_id=user.id, plan="SMART", kind="RENEWAL", amount_cents=amount, provider="CUTLUY",
                 provider_payment_id=f"pay_{amount}", status="NEEDS_REVIEW",
                 problem="Paid, but can't apply now: Already paid until 2026-12-19.")
    db.add(c)
    db.commit()
    return c


def test_a_checkout_needing_review_is_handled_with_a_note(client, db, h, customer):
    c = _review_checkout(db, customer)
    overview = client.get("/api/admin/overview", headers=h).json()
    assert [r["id"] for r in overview["attention"]["review"]] == [c.id]

    url = f"/api/admin/checkouts/{c.id}/handled"
    assert client.post(url, headers=h, json={"note": " "}).status_code == 400  # a note is required
    assert client.post(url, headers=h, json={"note": "refunded $20 via ABA"}).status_code == 200
    db.expire_all()
    c = db.get(Checkout, c.id)
    assert (c.status, c.handled_note, c.handled_by) == ("RESOLVED", "refunded $20 via ABA", ADMIN)
    assert client.post(url, headers=h, json={"note": "again"}).status_code == 400  # only once
    assert client.get("/api/admin/overview", headers=h).json()["attention"]["review"] == []
    assert _log(db, customer)[0].action == "CHECKOUT_HANDLED"
    assert get_subscription(db, customer.id).plan == "FREE"  # nothing applied to the plan


def test_an_unsent_payment_email_can_be_sent_again(client, db, h, customer):
    # Email isn't set up in tests, so the payment's email doesn't go out.
    payment = _pay(client, h, customer, "SMART").json()["payment"]
    assert payment["emailStatus"] == "retrying"
    unsent = client.get("/api/admin/overview", headers=h).json()["attention"]["unsentEmails"]
    assert [p["id"] for p in unsent] == [payment["id"]]

    url = f"/api/admin/payments/{payment['id']}/resend-email"
    assert "Couldn't send" in client.post(url, headers=h).json()["detail"]
    with patch("app.services.payments.send_payment_received", return_value=True):
        assert client.post(url, headers=h).status_code == 200
    assert client.get("/api/admin/overview", headers=h).json()["attention"]["unsentEmails"] == []
    assert client.post(url, headers=h).status_code == 400  # already sent
    assert _log(db, customer)[-1].action == "RESEND_EMAIL"


def test_overview_counts_and_plans_ending_soon(client, db, h, customer):
    _pay(client, h, customer, "SMART")
    data = client.get("/api/admin/overview", headers=h).json()
    assert data["plans"]["SMART"] == 1 and data["plans"]["FREE"] == 1  # the admin's own account is Free
    assert data["month"]["receivedCents"] == 2000 and data["month"]["manualCents"] == 2000
    assert data["month"]["signUps"] == 2
    assert data["attention"]["endingSoon"] == []  # the month just started

    sub = get_subscription(db, customer.id)
    with patch("app.services.admin.today_kh", return_value=sub.period_end):
        ending = client.get("/api/admin/overview", headers=h).json()["attention"]["endingSoon"]
    assert [c["email"] for c in ending] == ["sokha@shop.test"]


def test_customers_can_be_searched_and_filtered(client, h, customer, make_user):
    make_user("vanna@cafe.test")
    _pay(client, h, customer, "GROWTH")
    emails = lambda **q: [c["email"] for c in client.get("/api/admin/customers", headers=h, params=q).json()["customers"]]
    assert emails(q="SOKHA") == ["sokha@shop.test"]
    assert emails(plan="growth") == ["sokha@shop.test"]
    assert sorted(emails(status="free")) == [ADMIN, "vanna@cafe.test"]
    assert client.get("/api/admin/customers/not-a-customer", headers=h).status_code == 404


def test_a_customer_page_shows_counts_but_never_receipts(client, h, customer):
    data = _detail(client, h, customer)
    assert set(data) == {"success", "customer", "today", "thisMonth", "nextMonth", "workspaces", "payments",
                         "checkouts", "actions"}
    assert set(data["workspaces"][0]) == {"id", "name", "locked", "members", "pendingInvites",
                                          "receiptsThisPeriod", "createdAt"}
    assert data["nextMonth"] is None  # on Free there's no next month to pay
    assert data["thisMonth"]["upgradeTo"] == ["SMART", "GROWTH", "ENTERPRISE"]


# ---------------------------------------------------------------------------
# Refunds
# ---------------------------------------------------------------------------

def test_a_refunded_payment_stays_in_the_history_but_isnt_money_received(client, db, h, customer):
    payment = _pay(client, h, customer, "SMART").json()["payment"]
    _pay(client, h, customer, "SMART", when="next")
    assert client.get("/api/admin/overview", headers=h).json()["month"]["receivedCents"] == 4000
    url = f"/api/admin/payments/{payment['id']}/refund"

    assert "Write how" in client.post(url, headers=h, json={"note": " "}).json()["detail"]
    assert client.post(url, headers=h, json={"note": "sent back via ABA, ref 8812"}).status_code == 200
    assert "already marked" in client.post(url, headers=h, json={"note": "again"}).json()["detail"]

    overview = client.get("/api/admin/overview", headers=h).json()
    assert overview["month"]["receivedCents"] == 2000  # only the other payment counts now
    assert payment["id"] not in [p["id"] for p in overview["attention"]["unsentEmails"]]

    detail = _detail(client, h, customer)
    row = next(p for p in detail["payments"] if p["id"] == payment["id"])
    assert (row["status"], row["refundNote"], row["refundedBy"], row["emailStatus"]) == (
        "REFUNDED", "sent back via ABA, ref 8812", ADMIN, "none")
    assert detail["thisMonth"]["payments"][0]["status"] == "REFUNDED"  # still shown on the card, marked
    assert _sub(db, customer).plan == "SMART"  # the plan isn't changed by a refund
    assert "Only paid payments" in client.post(f"/api/admin/payments/{payment['id']}/resend-email", headers=h).json()["detail"]
    entry = _log(db, customer)[-1]
    assert entry.action == "REFUND" and "sent back via ABA" in entry.summary

    mine = client.get("/api/billing/payments", headers=auth_headers(customer)).json()["payments"]
    assert {p["id"]: p["refunded"] for p in mine}[payment["id"]] is True  # the customer sees it too


def test_a_free_month_cant_be_refunded(client, h, customer):
    payment = _pay(client, h, customer, "SMART", gift=True).json()["payment"]
    r = client.post(f"/api/admin/payments/{payment['id']}/refund", headers=h, json={"note": "nothing to refund"})
    assert r.status_code == 400 and "no money" in r.json()["detail"]


def test_a_payment_is_found_by_its_reference(db, h, client, customer):
    from app.services.admin import find_payment
    payment = _pay(client, h, customer, "SMART").json()["payment"]
    assert find_payment(db, payment["reference"]).id == payment["id"]
    assert find_payment(db, payment["reference"].lower()).id == payment["id"]
    assert find_payment(db, "KMN-00000000") is None
