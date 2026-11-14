"""
Recording payments. record_payment() is the one way a paid plan starts, renews,
switches or upgrades: `python -m app.admin pay` calls it now, and the payment
provider's webhook (CutLuy, later ABA) will call it with its own reference.

What a payment does is decided by billing.quote():
  NEW      on Free -> the plan starts today, today becomes the billing day
  UPGRADE  bigger plan -> applies now, for the difference by the day
  RENEWAL  same or cheaper plan -> the next period (a cheaper one switches then)
"""
from datetime import date, datetime
from typing import List, Optional

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.billing_dates import today_kh
from app.core.plans import PLANS
from app.models.entities import Payment, Subscription
from app.services.billing import PaymentError, PaymentQuote, quote, roll_forward
from app.services.subscriptions import sync_workspace_locks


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
) -> Payment:
    """
    Applies a payment for `plan` and saves it. amount_cents defaults to the quoted
    price (required for Enterprise, which is priced per customer; 0 records a gift).
    The same provider_ref twice returns the first payment without applying it again.
    Raises PaymentError when the payment can't be taken.
    """
    if provider_ref:
        existing = db.query(Payment).filter(Payment.provider_ref == provider_ref).first()
        if existing:
            return existing

    today = today or today_kh()
    if roll_forward(sub, today):
        sync_workspace_locks(db, sub)

    q: PaymentQuote = quote(sub, plan, today)
    amount = q.amount_cents if amount_cents is None else amount_cents
    if amount is None:
        raise PaymentError(f"{PLANS[q.plan]['name']} is priced per customer: give the amount paid.")
    if amount < 0:
        raise PaymentError("The amount can't be negative.")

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
    return payment


def payment_history(db: Session, user_id: str) -> List[Payment]:
    return db.query(Payment).filter(Payment.user_id == user_id).order_by(Payment.paid_at.desc()).all()


__all__ = ["PaymentError", "record_payment", "payment_history"]
