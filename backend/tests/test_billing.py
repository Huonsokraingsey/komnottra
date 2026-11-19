"""
Billing periods and payments: each account's own billing date, paid plans that only
continue when paid, Free from the billing date when unpaid (no grace period),
upgrades for the difference by the day, downgrades at the next billing date, and the
daily reminder / plan-ended emails. Dates are fixed so the tests never depend on today.
"""
from datetime import date, datetime
from unittest.mock import patch

import pytest

from app.core.billing_dates import add_months, period_containing, period_from
from app.core.plans import receipt_limit, workspace_limit
from app.jobs.billing_daily import run_once
from app.models.entities import Payment, Subscription, Workspace
from app.services.billing import PaymentError, billing_status, new_subscription, quote, roll_forward
from app.services.payments import record_payment
from app.services.subscriptions import get_subscription
from app.services.usage import reserve_scan, scans_used

D = date


# ---------------------------------------------------------------------------
# Dates
# ---------------------------------------------------------------------------

def test_the_31st_becomes_the_last_day_of_shorter_months_then_comes_back():
    assert period_from(D(2027, 1, 31), 31) == (D(2027, 1, 31), D(2027, 2, 27))
    assert period_from(D(2027, 2, 28), 31) == (D(2027, 2, 28), D(2027, 3, 30))
    assert period_from(D(2027, 3, 31), 31) == (D(2027, 3, 31), D(2027, 4, 29))
    assert period_from(D(2027, 4, 30), 31) == (D(2027, 4, 30), D(2027, 5, 30))


def test_leap_years_and_year_ends():
    assert period_from(D(2028, 1, 31), 31) == (D(2028, 1, 31), D(2028, 2, 28))  # 29 Feb starts the next one
    assert period_from(D(2026, 12, 20), 20) == (D(2026, 12, 20), D(2027, 1, 19))
    assert add_months(D(2027, 1, 20), -1, 20) == D(2026, 12, 20)


def test_the_period_a_day_falls_in():
    assert period_containing(D(2026, 11, 14), 20) == (D(2026, 10, 20), D(2026, 11, 19))
    assert period_containing(D(2026, 11, 20), 20) == (D(2026, 11, 20), D(2026, 12, 19))


# ---------------------------------------------------------------------------
# Periods moving forward (no database)
# ---------------------------------------------------------------------------

def _growth(paid_until=D(2026, 12, 19)) -> Subscription:
    """Growth with billing day 20, in the period 20 Nov to 19 Dec 2026."""
    return Subscription(user_id="u", plan="GROWTH", billing_day=20,
                        period_start=D(2026, 11, 20), period_end=D(2026, 12, 19), paid_until=paid_until)


def test_free_starts_on_the_signup_day_and_renews_by_itself():
    sub = new_subscription("u", signup_day=D(2026, 11, 8), today=D(2026, 11, 10))
    assert (sub.billing_day, sub.period_start, sub.period_end) == (8, D(2026, 11, 8), D(2026, 12, 7))
    assert roll_forward(sub, D(2027, 1, 9))
    assert (sub.plan, sub.period_start, sub.period_end) == ("FREE", D(2027, 1, 8), D(2027, 2, 7))


def test_a_paid_plan_without_payment_goes_to_free_on_the_billing_date():
    sub = _growth()
    assert not roll_forward(sub, D(2026, 12, 19))  # last paid day: nothing changes
    assert sub.plan == "GROWTH"

    assert roll_forward(sub, D(2026, 12, 20))
    assert sub.plan == "FREE" and sub.paid_until is None
    assert (sub.lapsed_plan, sub.lapsed_on) == ("GROWTH", D(2026, 12, 20))
    assert (sub.period_start, sub.period_end, sub.billing_day) == (D(2026, 12, 20), D(2027, 1, 19), 20)


def test_a_paid_next_period_continues_and_a_paid_downgrade_switches():
    sub = _growth(paid_until=D(2027, 1, 19))
    sub.next_plan = "SMART"
    roll_forward(sub, D(2026, 12, 20))
    assert (sub.plan, sub.next_plan, sub.period_start) == ("SMART", None, D(2026, 12, 20))
    roll_forward(sub, D(2027, 1, 20))  # not paid any further
    assert sub.plan == "FREE" and sub.lapsed_plan == "SMART"


def test_status_is_due_soon_for_the_last_seven_days_unless_paid():
    sub = _growth()
    assert billing_status(sub, D(2026, 12, 12)) == "active"
    assert billing_status(sub, D(2026, 12, 13)) == "due_soon"  # renews on the 20th, 7 days away
    sub.paid_until = D(2027, 1, 19)
    assert billing_status(sub, D(2026, 12, 13)) == "active"
    assert billing_status(Subscription(plan="FREE"), D(2026, 12, 13)) == "free"


# ---------------------------------------------------------------------------
# Payments
# ---------------------------------------------------------------------------

@pytest.fixture
def owner(make_user):
    return make_user("owner@co.test")


def _sub(db, user, today):
    return get_subscription(db, user.id, today=today)


def test_paying_from_free_starts_the_plan_today_with_a_new_billing_day(db, owner):
    p = record_payment(db, _sub(db, owner, D(2026, 11, 20)), "GROWTH", today=D(2026, 11, 20))
    sub = _sub(db, owner, D(2026, 11, 20))
    assert (p.kind, p.amount_cents, p.covers_from, p.covers_to) == ("NEW", 3000, D(2026, 11, 20), D(2026, 12, 19))
    assert (sub.plan, sub.billing_day, sub.paid_until) == ("GROWTH", 20, D(2026, 12, 19))
    assert (sub.period_start, sub.period_end) == (D(2026, 11, 20), D(2026, 12, 19))


def test_paying_early_adds_the_next_period_after_the_current_one(db, owner):
    record_payment(db, _sub(db, owner, D(2026, 11, 20)), "GROWTH", today=D(2026, 11, 20))
    p = record_payment(db, _sub(db, owner, D(2026, 12, 13)), "GROWTH", today=D(2026, 12, 13))
    assert (p.kind, p.amount_cents, p.covers_from, p.covers_to) == ("RENEWAL", 3000, D(2026, 12, 20), D(2027, 1, 19))

    sub = _sub(db, owner, D(2026, 12, 13))
    assert (sub.period_start, sub.period_end) == (D(2026, 11, 20), D(2026, 12, 19))  # the last 7 days are kept
    sub = _sub(db, owner, D(2026, 12, 20))
    assert (sub.plan, sub.period_start, sub.period_end) == ("GROWTH", D(2026, 12, 20), D(2027, 1, 19))


def test_only_one_month_can_be_paid_ahead(db, owner):
    record_payment(db, _sub(db, owner, D(2026, 11, 20)), "GROWTH", today=D(2026, 11, 20))
    record_payment(db, _sub(db, owner, D(2026, 12, 13)), "GROWTH", today=D(2026, 12, 13))
    with pytest.raises(PaymentError, match="Already paid until 2027-01-19"):
        record_payment(db, _sub(db, owner, D(2026, 12, 14)), "GROWTH", today=D(2026, 12, 14))


def test_a_cheaper_plan_is_paid_for_the_next_period_and_switches_then(db, owner):
    record_payment(db, _sub(db, owner, D(2026, 11, 20)), "GROWTH", today=D(2026, 11, 20))
    p = record_payment(db, _sub(db, owner, D(2026, 12, 15)), "SMART", today=D(2026, 12, 15))
    assert (p.kind, p.amount_cents) == ("RENEWAL", 2000)
    assert _sub(db, owner, D(2026, 12, 19)).plan == "GROWTH"
    sub = _sub(db, owner, D(2026, 12, 20))
    assert (sub.plan, sub.next_plan, sub.billing_day) == ("SMART", None, 20)


def test_upgrading_costs_the_difference_by_the_day_and_keeps_the_billing_day(db, owner):
    record_payment(db, _sub(db, owner, D(2026, 11, 5)), "SMART", today=D(2026, 11, 5))  # 5 Nov to 4 Dec, 30 days
    p = record_payment(db, _sub(db, owner, D(2026, 11, 20)), "GROWTH", today=D(2026, 11, 20))  # 15 days left
    assert (p.kind, p.amount_cents, p.covers_from, p.covers_to) == ("UPGRADE", 500, D(2026, 11, 20), D(2026, 12, 4))

    sub = _sub(db, owner, D(2026, 11, 20))
    assert (sub.plan, sub.billing_day, sub.period_start) == ("GROWTH", 5, D(2026, 11, 5))
    assert receipt_limit(sub) == 1000  # the full limit straight away


def test_an_upgrade_costs_at_least_one_dollar(db, owner):
    record_payment(db, _sub(db, owner, D(2026, 11, 5)), "SMART", today=D(2026, 11, 5))
    q = quote(_sub(db, owner, D(2026, 12, 3)), "GROWTH", D(2026, 12, 3))  # 2 days left: $0.67
    assert q.amount_cents == 100


def test_upgrading_after_paying_the_next_period_also_upgrades_that_period(db, owner):
    record_payment(db, _sub(db, owner, D(2026, 11, 5)), "SMART", today=D(2026, 11, 5))
    record_payment(db, _sub(db, owner, D(2026, 11, 28)), "SMART", today=D(2026, 11, 28))  # paid until 4 Jan
    p = record_payment(db, _sub(db, owner, D(2026, 11, 30)), "GROWTH", today=D(2026, 11, 30))  # 5 days left
    assert p.amount_cents == 167 + 1000  # $10 × 5/30, plus the whole next period's $10 difference
    assert p.covers_to == D(2027, 1, 4)
    assert _sub(db, owner, D(2026, 12, 5)).plan == "GROWTH"


def test_the_same_provider_payment_counts_once(db, owner):
    first = record_payment(db, _sub(db, owner, D(2026, 11, 20)), "GROWTH", provider_ref="cutluy_123", today=D(2026, 11, 20))
    again = record_payment(db, _sub(db, owner, D(2026, 11, 21)), "GROWTH", provider_ref="cutluy_123", today=D(2026, 11, 21))
    assert again.id == first.id
    assert db.query(Payment).count() == 1
    assert _sub(db, owner, D(2026, 11, 21)).paid_until == D(2026, 12, 19)


def test_enterprise_needs_an_amount_and_free_cannot_be_bought(db, owner):
    sub = _sub(db, owner, D(2026, 11, 20))
    with pytest.raises(PaymentError, match="priced per customer"):
        record_payment(db, sub, "ENTERPRISE", today=D(2026, 11, 20))
    with pytest.raises(PaymentError, match="Free"):
        record_payment(db, sub, "FREE", today=D(2026, 11, 20))
    with pytest.raises(PaymentError, match="needs the deal"):
        record_payment(db, sub, "ENTERPRISE", deal_price_cents=25000, today=D(2026, 11, 20))
    p = record_payment(db, sub, "ENTERPRISE", deal_price_cents=25000, deal=(2000, 15), today=D(2026, 11, 20))
    assert (p.kind, p.amount_cents) == ("NEW", 25000)
    assert (receipt_limit(sub), workspace_limit(sub), sub.deal_price_cents) == (2000, 15, 25000)


# ---------------------------------------------------------------------------
# Enterprise deals: per period, and only while on Enterprise
# ---------------------------------------------------------------------------

def _enterprise(db, owner, receipts=1000, workspaces=10, price=25000, today=D(2026, 11, 20)):
    return record_payment(db, _sub(db, owner, today), "ENTERPRISE", deal_price_cents=price,
                          deal=(receipts, workspaces), today=today)


def test_a_deal_paid_for_next_month_waits_for_the_billing_date(db, owner):
    _enterprise(db, owner)  # 20 Nov - 19 Dec: 1,000 / 10 at $250
    p = record_payment(db, _sub(db, owner, D(2026, 12, 13)), "ENTERPRISE", deal_price_cents=40000,
                       deal=(2000, 15), today=D(2026, 12, 13))
    assert (p.kind, p.amount_cents) == ("RENEWAL", 40000)
    sub = _sub(db, owner, D(2026, 12, 19))
    assert (receipt_limit(sub), workspace_limit(sub)) == (1000, 10)  # this month keeps its own deal
    sub = _sub(db, owner, D(2026, 12, 20))
    assert (receipt_limit(sub), workspace_limit(sub), sub.deal_price_cents) == (2000, 15, 40000)
    assert sub.next_receipt_limit is None


def test_renewing_enterprise_unchanged_keeps_the_deal(db, owner):
    _enterprise(db, owner)
    p = record_payment(db, _sub(db, owner, D(2026, 12, 13)), "ENTERPRISE", today=D(2026, 12, 13))
    assert (p.kind, p.amount_cents) == ("RENEWAL", 25000)
    sub = _sub(db, owner, D(2026, 12, 20))
    assert (receipt_limit(sub), workspace_limit(sub)) == (1000, 10)


def test_an_unpaid_enterprise_plan_drops_to_free_and_the_deal_ends(db, owner):
    _enterprise(db, owner)
    sub = _sub(db, owner, D(2026, 12, 20))
    assert sub.plan == "FREE"
    assert (sub.receipt_limit_override, sub.workspace_limit_override, sub.deal_price_cents) == (None, None, None)
    assert (receipt_limit(sub), workspace_limit(sub)) == (30, 1)


def test_moving_from_enterprise_to_growth_next_month_ends_the_deal(db, owner):
    _enterprise(db, owner)
    record_payment(db, _sub(db, owner, D(2026, 12, 13)), "GROWTH", today=D(2026, 12, 13))
    sub = _sub(db, owner, D(2026, 12, 20))
    assert sub.plan == "GROWTH"
    assert sub.receipt_limit_override is None
    assert (receipt_limit(sub), workspace_limit(sub)) == (1000, 3)


def test_leftover_numbers_never_count_on_other_plans(db, owner):
    record_payment(db, _sub(db, owner, D(2026, 11, 20)), "SMART", today=D(2026, 11, 20))
    sub = _sub(db, owner, D(2026, 11, 20))
    sub.receipt_limit_override, sub.workspace_limit_override = 99999, 50
    assert (receipt_limit(sub), workspace_limit(sub)) == (500, 1)


def test_upgrading_to_enterprise_costs_the_difference_from_the_deal_price(db, owner):
    record_payment(db, _sub(db, owner, D(2026, 11, 20)), "SMART", today=D(2026, 11, 20))  # 20 Nov - 19 Dec
    sub = _sub(db, owner, D(2026, 12, 8))  # 12 of 30 days left
    assert quote(sub, "ENTERPRISE", D(2026, 12, 8)).amount_cents is None  # no price agreed yet
    with pytest.raises(PaymentError, match="priced per customer"):
        record_payment(db, sub, "ENTERPRISE", deal=(2000, 15), today=D(2026, 12, 8))
    q = quote(sub, "ENTERPRISE", D(2026, 12, 8), deal_price_cents=25000)
    assert (q.kind, q.amount_cents) == ("UPGRADE", 9200)  # ($250 - $20) x 12/30
    p = record_payment(db, sub, "ENTERPRISE", deal_price_cents=25000, deal=(2000, 15), today=D(2026, 12, 8))
    assert p.amount_cents == 9200
    assert (sub.plan, receipt_limit(sub), sub.deal_price_cents) == ("ENTERPRISE", 2000, 25000)


def test_a_bigger_plan_can_be_paid_for_next_month_instead_of_now(db, owner):
    record_payment(db, _sub(db, owner, D(2026, 11, 20)), "SMART", today=D(2026, 11, 20))
    p = record_payment(db, _sub(db, owner, D(2026, 12, 13)), "GROWTH", next_period_only=True, today=D(2026, 12, 13))
    assert (p.kind, p.amount_cents, p.covers_from) == ("RENEWAL", 3000, D(2026, 12, 20))
    assert _sub(db, owner, D(2026, 12, 19)).plan == "SMART"
    assert _sub(db, owner, D(2026, 12, 20)).plan == "GROWTH"


def test_receipts_are_counted_per_billing_period(db, owner, make_workspace):
    ws = make_workspace("A", owner)
    record_payment(db, _sub(db, owner, D(2026, 11, 20)), "GROWTH", today=D(2026, 11, 20))
    record_payment(db, _sub(db, owner, D(2026, 12, 13)), "GROWTH", today=D(2026, 12, 13))

    with patch("app.services.subscriptions.today_kh", return_value=D(2026, 12, 19)):
        period = reserve_scan(db, ws)
        assert period == D(2026, 11, 20) and scans_used(db, owner.id) == 1
    with patch("app.services.subscriptions.today_kh", return_value=D(2026, 12, 20)):
        assert scans_used(db, owner.id) == 0  # a new period starts at 0
        assert scans_used(db, owner.id, D(2026, 11, 20)) == 1


# ---------------------------------------------------------------------------
# The daily job
# ---------------------------------------------------------------------------

@pytest.fixture
def emails():
    with patch("app.jobs.billing_daily.send_renewal_reminder", return_value=True) as reminder, \
         patch("app.jobs.billing_daily.send_plan_ended", return_value=True) as ended:
        yield reminder, ended


def test_the_renewal_reminder_goes_once_seven_days_before(db, owner, emails):
    reminder, _ = emails
    record_payment(db, _sub(db, owner, D(2026, 11, 20)), "GROWTH", today=D(2026, 11, 20))
    run_once(D(2026, 12, 12), db=db)
    assert reminder.call_count == 0
    run_once(D(2026, 12, 13), db=db)
    run_once(D(2026, 12, 14), db=db)
    assert reminder.call_count == 1
    kwargs = reminder.call_args.kwargs
    assert (kwargs["to"], kwargs["plan_name"], kwargs["price_cents"], kwargs["renews_on"]) == \
        ("owner@co.test", "Growth", 3000, D(2026, 12, 20))


def test_no_reminder_when_the_next_period_is_paid(db, owner, emails):
    reminder, _ = emails
    record_payment(db, _sub(db, owner, D(2026, 11, 20)), "GROWTH", today=D(2026, 11, 20))
    record_payment(db, _sub(db, owner, D(2026, 12, 1)), "GROWTH", today=D(2026, 12, 1))
    run_once(D(2026, 12, 13), db=db)
    assert reminder.call_count == 0


def test_a_reminder_that_failed_to_send_is_tried_again(db, owner):
    record_payment(db, _sub(db, owner, D(2026, 11, 20)), "GROWTH", today=D(2026, 11, 20))
    with patch("app.jobs.billing_daily.send_renewal_reminder", return_value=False) as failing:
        run_once(D(2026, 12, 13), db=db)
    with patch("app.jobs.billing_daily.send_renewal_reminder", return_value=True) as working:
        run_once(D(2026, 12, 14), db=db)
    assert failing.call_count == 1 and working.call_count == 1


def test_the_plan_ended_email_goes_once_and_extra_workspaces_lock(db, owner, make_workspace, emails):
    _, ended = emails
    make_workspace("A", owner)
    make_workspace("B", owner)
    record_payment(db, _sub(db, owner, D(2026, 11, 20)), "GROWTH", today=D(2026, 11, 20))

    counts = run_once(D(2026, 12, 20), db=db)
    run_once(D(2026, 12, 21), db=db)
    assert counts["rolled"] == 1 and ended.call_count == 1
    assert ended.call_args.kwargs["plan_name"] == "Growth"
    assert ended.call_args.kwargs["locked_count"] == 1
    db.expire_all()
    assert {w.name: w.locked for w in db.query(Workspace).all()} == {"A": False, "B": True}


# ---------------------------------------------------------------------------
# "Payment received" emails
# ---------------------------------------------------------------------------

@pytest.fixture
def payment_emails():
    with patch("app.services.payments.send_payment_received", return_value=True) as sent:
        yield sent


def test_each_payment_is_emailed_once_saying_what_it_did(db, owner, payment_emails):
    new = record_payment(db, _sub(db, owner, D(2026, 11, 5)), "SMART", today=D(2026, 11, 5))
    up = record_payment(db, _sub(db, owner, D(2026, 11, 20)), "GROWTH", today=D(2026, 11, 20))
    down = record_payment(db, _sub(db, owner, D(2026, 11, 28)), "SMART", today=D(2026, 11, 28))
    assert payment_emails.call_count == 3
    assert all(p.emailed_at is not None for p in (new, up, down))

    first, second, third = (c.kwargs for c in payment_emails.call_args_list)
    assert (first["to"], first["amount_cents"]) == ("owner@co.test", 2000)
    assert first["headline"] == "Your Smart plan is active from 5 November 2026 to 4 December 2026."
    assert "500 receipts per billing period and 1 workspace" in first["details"]
    assert "billing date is the 5th of each month." in first["details"]
    assert first["next_payment"].startswith("Next payment: $20.00 for Smart by 5 December 2026.")

    assert (second["amount_cents"], second["headline"]) == (500, "You're on Growth now.")
    assert "1,000 receipts per billing period and 3 workspaces" in second["details"]
    assert second["next_payment"].startswith("Next payment: $30.00 for Growth by 5 December 2026.")

    assert third["headline"] == "From 5 December 2026 you'll be on Smart."
    assert third["details"].startswith("You keep Growth until 4 December 2026.")
    assert third["next_payment"].startswith("Next payment: $20.00 for Smart by 5 January 2027.")
    assert third["reference"].startswith("KMN-") and len(third["reference"]) == 12


def test_a_renewal_of_the_same_plan_says_paid_until(db, owner, payment_emails):
    record_payment(db, _sub(db, owner, D(2026, 11, 20)), "GROWTH", today=D(2026, 11, 20))
    record_payment(db, _sub(db, owner, D(2026, 12, 13)), "GROWTH", today=D(2026, 12, 13))
    email = payment_emails.call_args.kwargs
    assert email["headline"] == "Your Growth plan is paid until 19 January 2027."
    assert email["next_payment"].startswith("Next payment: $30.00 for Growth by 20 January 2027.")


def test_the_same_provider_payment_is_emailed_once(db, owner, payment_emails):
    record_payment(db, _sub(db, owner, D(2026, 11, 20)), "GROWTH", provider_ref="cutluy_9", today=D(2026, 11, 20))
    record_payment(db, _sub(db, owner, D(2026, 11, 20)), "GROWTH", provider_ref="cutluy_9", today=D(2026, 11, 20))
    assert payment_emails.call_count == 1


def test_a_payment_email_that_failed_is_sent_by_the_daily_job_once(db, owner):
    with patch("app.services.payments.send_payment_received", return_value=False):
        p = record_payment(db, _sub(db, owner, D(2026, 11, 20)), "GROWTH", today=D(2026, 11, 20))
    assert p.emailed_at is None
    p.paid_at = datetime(2026, 11, 20, 3, 0)  # recorded on 20 Nov (UTC), whatever the real date is
    db.commit()

    with patch("app.services.payments.send_payment_received", return_value=True) as sent:
        counts = run_once(D(2026, 11, 21), db=db)
        run_once(D(2026, 11, 22), db=db)
    assert counts["payment_emails"] == 1 and sent.call_count == 1
    db.refresh(p)
    assert p.emailed_at is not None


def test_old_unsent_and_free_payments_are_not_emailed(db, owner):
    with patch("app.services.payments.send_payment_received", return_value=False):
        old = record_payment(db, _sub(db, owner, D(2026, 11, 20)), "GROWTH", today=D(2026, 11, 20))
    old.paid_at = datetime(2026, 11, 20, 3, 0)
    db.commit()
    with patch("app.services.payments.send_payment_received", return_value=True) as sent:
        run_once(D(2026, 11, 25), db=db)  # more than 3 days later: too old to send
        gift = record_payment(db, _sub(db, owner, D(2026, 12, 13)), "GROWTH", amount_cents=0, today=D(2026, 12, 13))
        run_once(D(2026, 12, 14), db=db)
    assert sent.call_count == 0 and gift.emailed_at is None
