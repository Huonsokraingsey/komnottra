"""
Recording payments. record_payment() is the one way a paid plan starts, renews,
switches or upgrades: `python -m app.admin pay` calls it now, and the payment
provider's webhook (CutLuy, later ABA) will call it with its own reference.

What a payment does is decided by billing.quote():
  NEW      on Free -> the plan starts today, today becomes the billing day
  UPGRADE  bigger plan -> applies now, for the difference by the day
  RENEWAL  same or cheaper plan -> the next period (a cheaper one switches then)

Every payment is followed by a "payment received" email to the plan owner. If it
can't be sent, the payment still counts and the daily job tries the email again.
"""
import logging
from datetime import date, datetime, timedelta
from typing import List, Optional, Tuple

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.billing_dates import format_day, to_kh_date, today_kh
from app.core.plans import ENTERPRISE, PLANS, plan_key, price_cents, receipt_limit, workspace_limit
from app.models.entities import Payment, Subscription, User
from app.services.billing import (
    FREE, PaymentError, PaymentQuote, clear_deal, clear_next_deal, quote, renewal_plan, roll_forward,
)

MAX_DEAL_NUMBER = 1_000_000
from app.services.email import send_payment_received
from app.services.subscriptions import sync_workspace_locks

logger = logging.getLogger(__name__)


def record_payment(
    db: Session,
    sub: Subscription,
    plan: str,
    *,
    amount_cents: Optional[int] = None,
    provider: str = "ADMIN",
    provider_ref: Optional[str] = None,
    note: Optional[str] = None,
    today: Optional[date] = None,
    deal_price_cents: Optional[int] = None,
    deal: Optional[Tuple[int, int]] = None,
    next_period_only: bool = False,
) -> Payment:
    """
    Applies a payment for `plan` and saves it. amount_cents defaults to the quoted
    price; 0 records a gift. The same provider_ref twice returns the first payment
    without applying it again. Raises PaymentError when the payment can't be taken.

    Enterprise is priced per customer: deal_price_cents is the monthly price agreed and
    deal is (receipts each month, workspaces). Both are required, except when renewing
    an Enterprise deal unchanged. A deal for the next period takes over on the billing date.
    next_period_only: a bigger plan from the next period instead of now (admin page).
    """
    if provider_ref:
        existing = db.query(Payment).filter(Payment.provider_ref == provider_ref).first()
        if existing:
            return existing

    today = today or today_kh()
    if roll_forward(sub, today):
        sync_workspace_locks(db, sub)

    renewing_deal = (
        plan_key(sub) == ENTERPRISE and sub.receipt_limit_override is not None
        and sub.workspace_limit_override is not None
    )
    if (plan or "").upper() == ENTERPRISE and deal_price_cents is None and deal is None and renewing_deal:
        deal_price_cents = sub.deal_price_cents  # renewing Enterprise unchanged
    q: PaymentQuote = quote(sub, plan, today, deal_price_cents=deal_price_cents, next_period_only=next_period_only)
    amount = q.amount_cents if amount_cents is None else amount_cents
    if amount is None:
        raise PaymentError(f"{PLANS[q.plan]['name']} is priced per customer: give the monthly price agreed.")
    if amount < 0:
        raise PaymentError("The amount can't be negative.")

    if q.plan == ENTERPRISE:
        if deal is None and q.kind == "RENEWAL" and renewing_deal:
            deal = (sub.receipt_limit_override, sub.workspace_limit_override)
        if deal is None:
            raise PaymentError("Enterprise needs the deal: receipts each month and workspaces.")
        receipts, workspaces = deal
        for value, what in ((receipts, "Receipts each month"), (workspaces, "Workspaces")):
            if not isinstance(value, int) or not 1 <= value <= MAX_DEAL_NUMBER:
                raise PaymentError(f"{what} must be a whole number from 1 to {MAX_DEAL_NUMBER:,}.")

    if q.kind == "NEW":
        sub.billing_day = today.day
        sub.period_start, sub.period_end = q.covers_from, q.covers_to
        sub.plan = q.plan
        sub.paid_until = q.covers_to
        sub.next_plan = None
        sub.lapsed_plan = None
        sub.lapsed_on = None
    elif q.kind == "UPGRADE":
        sub.plan = q.plan
        sub.next_plan = None  # an already-paid next period moves up with it
    else:  # RENEWAL
        sub.paid_until = q.covers_to
        sub.next_plan = q.plan if q.plan != sub.plan else None

    # The Enterprise deal: from now (new plan, upgrade), or from the next period (renewal).
    if q.kind in ("NEW", "UPGRADE"):
        clear_deal(sub)
        if q.plan == ENTERPRISE:
            sub.receipt_limit_override, sub.workspace_limit_override = deal
            sub.deal_price_cents = deal_price_cents
    else:
        clear_next_deal(sub)
        if q.plan == ENTERPRISE:
            sub.next_receipt_limit, sub.next_workspace_limit = deal
            sub.next_deal_price_cents = deal_price_cents
    sub.updated_at = datetime.utcnow()
    sync_workspace_locks(db, sub)

    payment = Payment(
        user_id=sub.user_id, plan=q.plan, kind=q.kind, amount_cents=amount, currency="USD",
        status="PAID", provider=provider, provider_ref=provider_ref,
        covers_from=q.covers_from, covers_to=q.covers_to, note=note or q.note, paid_at=datetime.utcnow(),
    )
    db.add(payment)
    try:
        db.commit()
    except IntegrityError:
        # The same provider payment arrived twice at the same moment: keep the first one.
        db.rollback()
        if provider_ref:
            existing = db.query(Payment).filter(Payment.provider_ref == provider_ref).first()
            if existing:
                return existing
        raise
    db.refresh(payment)
    send_payment_email(db, payment)
    return payment


def payment_history(db: Session, user_id: str) -> List[Payment]:
    return db.query(Payment).filter(Payment.user_id == user_id).order_by(Payment.paid_at.desc()).all()


# ---------------------------------------------------------------------------
# The "payment received" email
# ---------------------------------------------------------------------------

def payment_reference(payment: Payment) -> str:
    """Short and readable, for the email and for matching a customer's question to a payment."""
    return f"KMN-{payment.id.replace('-', '')[:8].upper()}"


def _limits(sub: Subscription) -> str:
    receipts, workspaces = receipt_limit(sub), workspace_limit(sub)
    r = "unlimited receipts" if receipts is None else f"{receipts:,} receipts"
    w = "unlimited workspaces" if workspaces is None else f"{workspaces} workspace{'' if workspaces == 1 else 's'}"
    return f"{r} per billing period and {w}"


def _ordinal(n: int) -> str:
    suffix = "th" if 10 <= n % 100 <= 20 else {1: "st", 2: "nd", 3: "rd"}.get(n % 10, "th")
    return f"{n}{suffix}"


def payment_email_text(payment: Payment, sub: Subscription) -> Tuple[str, str, str]:
    """What the payment did, in the email's words: (headline, details, next payment)."""
    name = PLANS[payment.plan]["name"]
    start, end = format_day(payment.covers_from), format_day(payment.covers_to)

    if payment.kind == "NEW":
        shorter = " (the last day in shorter months)" if sub.billing_day > 28 else ""
        headline = f"Your {name} plan is active from {start} to {end}."
        details = f"You get {_limits(sub)}. Your billing date is the {_ordinal(sub.billing_day)} of each month{shorter}."
    elif payment.kind == "UPGRADE":
        headline = f"You're on {name} now."
        details = f"You get {_limits(sub)} from today. This payment covers the difference until {end}."
    elif sub.next_plan == payment.plan and plan_key(sub) != payment.plan:
        current = PLANS[plan_key(sub)]["name"]
        headline = f"From {start} you'll be on {name}."
        details = f"You keep {current} until {format_day(payment.covers_from - timedelta(days=1))}. This payment covers {start} to {end}."
    else:
        headline = f"Your {name} plan is paid until {end}."
        details = f"This payment covers {start} to {end}."

    if plan_key(sub) == FREE:
        return headline, details, ""
    due = format_day((sub.paid_until or sub.period_end) + timedelta(days=1))
    next_plan = renewal_plan(sub)
    price = price_cents(next_plan)
    if next_plan == ENTERPRISE:
        price = sub.next_deal_price_cents if sub.next_deal_price_cents is not None else sub.deal_price_cents
    amount = f"${price / 100:,.2f} " if price is not None else ""
    next_payment = f"Next payment: {amount}for {PLANS[next_plan]['name']} by {due}. We'll remind you 7 days before."
    return headline, details, next_payment


def send_payment_email(db: Session, payment: Payment) -> bool:
    """
    Emails the plan owner that `payment` arrived, once: emailed_at records it. Free
    (0) payments get none. Never raises; returns whether it was sent.
    """
    if payment.emailed_at is not None or payment.status != "PAID" or payment.amount_cents <= 0:
        return False
    try:
        user = db.get(User, payment.user_id)
        sub = db.get(Subscription, payment.user_id)
        if user is None or sub is None:
            return False
        headline, details, next_payment = payment_email_text(payment, sub)
        sent = send_payment_received(
            to=user.email, name=user.name, amount_cents=payment.amount_cents, headline=headline,
            details=details, next_payment=next_payment, reference=payment_reference(payment),
            paid_on=to_kh_date(payment.paid_at) or today_kh(),
        )
        if sent:
            payment.emailed_at = datetime.utcnow()
            db.commit()
        return sent
    except Exception:  # the payment is saved either way; the daily job tries again
        db.rollback()
        logger.exception("Payment email failed for payment %s", payment.id)
        return False


def unsent_payment_emails(db: Session, since: datetime) -> List[Payment]:
    """Paid since `since` (UTC) but not emailed yet."""
    return (
        db.query(Payment)
        .filter(Payment.status == "PAID", Payment.amount_cents > 0, Payment.emailed_at.is_(None),
                Payment.paid_at >= since)
        .order_by(Payment.paid_at.asc())
        .all()
    )


__all__ = ["PaymentError", "record_payment", "payment_history", "payment_reference", "send_payment_email",
           "unsent_payment_emails"]
