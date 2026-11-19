"""
Billing periods: the rules, without the database.

- Each account has a billing day. A period runs from that day to the day before it
  next month (see app/core/billing_dates.py).
- Free renews by itself. A paid plan continues into the next period only if that
  period is paid (paid_until). There is no grace period: unpaid on the billing date
  means Free from that day, and the extra workspaces lock (subscriptions.sync_workspace_locks).
- A downgrade is just paying for a cheaper plan for the next period (next_plan).
- An upgrade applies at once for the difference by the day; the billing day stays.
- Enterprise is priced per customer: a deal (monthly price, receipts, workspaces) per
  period. A deal paid for the next period takes over on the billing date, and leaving
  Enterprise ends the deal.

Payments themselves are recorded in app/services/payments.py.
"""
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from typing import Optional, Tuple

from app.core.billing_dates import period_containing, period_days, period_from
from app.core.plans import (
    DEFAULT_PLAN, ENTERPRISE, MIN_CHARGE_CENTS, PLANS, REMIND_DAYS, plan_key, plan_rank, price_cents,
)
from app.models.entities import Subscription

FREE = DEFAULT_PLAN


def new_subscription(user_id: str, signup_day: Optional[date], today: date) -> Subscription:
    """A Free subscription. Free periods start on the day the person signed up."""
    billing_day = (signup_day or today).day
    start, end = period_containing(today, billing_day)
    return Subscription(
        user_id=user_id, plan=FREE, billing_day=billing_day,
        period_start=start, period_end=end, updated_at=datetime.utcnow(),
    )


def next_period(sub: Subscription) -> Tuple[date, date]:
    return period_from(sub.period_end + timedelta(days=1), sub.billing_day)


def renews_on(sub: Subscription) -> date:
    """The next billing date: the first day of the next period."""
    return sub.period_end + timedelta(days=1)


def next_period_paid(sub: Subscription) -> bool:
    return bool(sub.paid_until and sub.paid_until > sub.period_end)


def renewal_plan(sub: Subscription) -> str:
    """The plan the next period is on (or would be, if renewed as is)."""
    return sub.next_plan if sub.next_plan in PLANS else plan_key(sub)


def clear_deal(sub: Subscription, *, include_next: bool = True) -> None:
    """Ends the Enterprise deal (and, by default, one already paid for the next period)."""
    sub.receipt_limit_override = sub.workspace_limit_override = sub.deal_price_cents = None
    if include_next:
        clear_next_deal(sub)


def clear_next_deal(sub: Subscription) -> None:
    sub.next_receipt_limit = sub.next_workspace_limit = sub.next_deal_price_cents = None


def roll_forward(sub: Subscription, today: date) -> bool:
    """
    Moves the subscription up to the period containing today. A paid plan whose next
    period isn't paid goes to Free on its billing date. Returns True if anything
    changed: the caller then syncs workspace locks and commits.
    """
    changed = False
    while today > sub.period_end:
        start, end = next_period(sub)
        if plan_key(sub) != FREE and not (sub.paid_until and sub.paid_until >= end):
            sub.lapsed_plan = plan_key(sub)
            sub.lapsed_on = start
            sub.plan = FREE
            sub.paid_until = None
            sub.next_plan = None
        elif sub.next_plan:
            sub.plan = sub.next_plan  # a downgrade paid for this period
            sub.next_plan = None
        # The deal follows the plan: next period's deal takes over, or it ends with Enterprise.
        if plan_key(sub) != ENTERPRISE:
            clear_deal(sub)
        elif sub.next_receipt_limit is not None or sub.next_workspace_limit is not None:
            sub.receipt_limit_override = sub.next_receipt_limit
            sub.workspace_limit_override = sub.next_workspace_limit
            sub.deal_price_cents = sub.next_deal_price_cents
            clear_next_deal(sub)
        sub.period_start, sub.period_end = start, end
        changed = True
    if changed:
        sub.updated_at = datetime.utcnow()
    return changed


def billing_status(sub: Subscription, today: date) -> str:
    """
    free: on Free (nothing to pay)
    active: paid, and either the next period is paid too or it's more than REMIND_DAYS away
    due_soon: the next period isn't paid and starts within REMIND_DAYS
    """
    if plan_key(sub) == FREE:
        return "free"
    if next_period_paid(sub):
        return "active"
    if (renews_on(sub) - today).days <= REMIND_DAYS:
        return "due_soon"
    return "active"


# ---------------------------------------------------------------------------
# What a payment for a plan would be
# ---------------------------------------------------------------------------

@dataclass
class PaymentQuote:
    kind: str  # NEW, RENEWAL or UPGRADE
    plan: str
    amount_cents: Optional[int]  # None: priced per customer (Enterprise), the amount must be given
    covers_from: date
    covers_to: date
    note: str


class PaymentError(ValueError):
    """A payment that can't be taken, with a message for the person paying."""


def _prorate(cents: int, days_left: int, total_days: int) -> int:
    """cents × days_left ÷ total_days, rounded to the nearest cent."""
    return (cents * days_left * 2 + total_days) // (total_days * 2)


def quote(
    sub: Subscription, plan: str, today: date, *, deal_price_cents: Optional[int] = None,
    next_period_only: bool = False,
) -> PaymentQuote:
    """
    What paying for `plan` today means. Assumes roll_forward(sub, today) has run.
      NEW      on Free: the plan starts today and today becomes the billing day
      UPGRADE  a bigger plan: starts now, for the difference by the day (at least $1)
      RENEWAL  the same or a cheaper plan: the next period, at full price
    deal_price_cents: Enterprise's monthly price for this customer (it has no list price).
    next_period_only: a bigger plan from the next period instead of now (admin page).
    """
    plan = (plan or "").upper()
    if plan not in PLANS:
        raise PaymentError(f"Unknown plan {plan!r}. Choose one of: {', '.join(PLANS)}")
    if plan == FREE:
        raise PaymentError("Free doesn't need paying for. Not renewing a paid plan moves it to Free.")
    current = plan_key(sub)
    name = PLANS[plan]["name"]

    def monthly(key: str) -> Optional[int]:
        if key == ENTERPRISE:
            return deal_price_cents if key == plan else sub.deal_price_cents
        return price_cents(key)

    if current == FREE:
        start, end = period_from(today, today.day)
        return PaymentQuote("NEW", plan, monthly(plan), start, end,
                            f"{name} from {start} to {end}; billing day becomes the {today.day}.")

    if plan_rank(plan) > plan_rank(current) and not next_period_only:
        old, new = monthly(current), monthly(plan)
        amount: Optional[int] = None
        if old is not None and new is not None:
            days_left = (sub.period_end - today).days + 1
            total = period_days(sub.period_start, sub.period_end)
            amount = _prorate(new - old, days_left, total)
            if next_period_paid(sub):
                renewal = renewal_plan(sub)
                paid_for = (sub.next_deal_price_cents if renewal == ENTERPRISE else price_cents(renewal)) or 0
                amount += max(0, new - paid_for)  # the next period is already paid on the smaller plan
            amount = max(amount, MIN_CHARGE_CENTS)
        return PaymentQuote("UPGRADE", plan, amount, today, sub.paid_until or sub.period_end,
                            f"{PLANS[current]['name']} -> {name} now, until {sub.paid_until or sub.period_end}.")

    if next_period_paid(sub):
        raise PaymentError(f"Already paid until {sub.paid_until}. Payments are one month at a time.")
    start, end = next_period(sub)
    what = "Renews" if plan == current else f"Switches to {name}"
    price = deal_price_cents if plan == ENTERPRISE else price_cents(plan)
    return PaymentQuote("RENEWAL", plan, price, start, end, f"{what} for {start} to {end}.")
