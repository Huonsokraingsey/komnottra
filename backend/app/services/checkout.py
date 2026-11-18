"""
Paying online. One flow for every provider:

  start_checkout()     the customer picks a plan: quote it, save a PENDING Checkout, ask the
                       provider for a QR (our Checkout id is the provider's reference)
  apply_update()       the provider says where the payment stands (webhook, or a status check
                       while the customer waits): when paid, record_payment() applies it
  handle_webhook()     a genuine webhook -> apply_update()
  refresh_checkout()   the waiting screen polls: if the webhook is late, ask the provider

Safe to repeat: a payment is applied once (Payment.provider_ref is unique). If money arrives
that can't be applied as quoted (a different amount, or the account changed meanwhile), the
Checkout becomes NEEDS_REVIEW and is fixed by hand. Money is never silently dropped.
"""
import logging
from datetime import date, datetime, timedelta
from typing import List, Mapping, Optional

from sqlalchemy.orm import Session

from app.core.billing_dates import today_kh
from app.core.plans import PLANS, plan_key, price_cents
from app.models.entities import Checkout, Payment, User
from app.services.billing import FREE, PaymentError, quote
from app.services.payments import payment_reference, record_payment
from app.services.providers import get_provider, online_payment_enabled
from app.services.providers.base import EXPIRED, FAILED, PAID, ProviderError, ProviderPayment, WebhookError
from app.services.subscriptions import get_subscription

logger = logging.getLogger(__name__)

STALE_AFTER = timedelta(hours=1)  # a PENDING checkout nobody paid: closed by the daily job
REUSE_IF_VALID_FOR = timedelta(seconds=60)  # reuse an open QR for the same thing if it has a minute left


class CheckoutError(ValueError):
    """Why a checkout can't start. Safe to show to the customer."""


def payment_options(db: Session, user: User, today: Optional[date] = None) -> List[dict]:
    """Every paid plan with what paying for it today would mean (or why it can't be paid now)."""
    today = today or today_kh()
    sub = get_subscription(db, user.id, today=today)
    current = plan_key(sub)
    options = []
    for key, plan in PLANS.items():
        if key == FREE:
            continue
        row = {"plan": key, "planName": plan["name"], "priceCents": price_cents(key), "current": key == current,
               "kind": None, "amountCents": None, "coversFrom": None, "coversTo": None, "unavailable": None}
        try:
            q = quote(sub, key, today)
            row.update(kind=q.kind, amountCents=q.amount_cents, coversFrom=q.covers_from.isoformat(),
                       coversTo=q.covers_to.isoformat())
            if q.amount_cents is None:
                row["unavailable"] = f"{plan['name']} is priced per customer. Contact us."
        except PaymentError as exc:
            row["unavailable"] = str(exc)
        options.append(row)
    return options


def start_checkout(db: Session, user: User, plan: str, today: Optional[date] = None) -> Checkout:
    """A QR to pay for `plan` now. Raises CheckoutError (quote refused) or ProviderError."""
    provider = get_provider()
    today = today or today_kh()
    sub = get_subscription(db, user.id, today=today)
    try:
        q = quote(sub, plan, today)
    except PaymentError as exc:
        raise CheckoutError(str(exc)) from exc
    if q.amount_cents is None:
        raise CheckoutError(f"{PLANS[q.plan]['name']} is priced per customer. Contact us to set it up.")

    now = datetime.utcnow()
    open_one = (
        db.query(Checkout)
        .filter(Checkout.user_id == user.id, Checkout.status == "PENDING", Checkout.provider == provider.name,
                Checkout.plan == q.plan, Checkout.kind == q.kind, Checkout.amount_cents == q.amount_cents,
                Checkout.expires_at > now + REUSE_IF_VALID_FOR)
        .order_by(Checkout.created_at.desc())
        .first()
    )
    if open_one:
        return open_one

    checkout = Checkout(user_id=user.id, plan=q.plan, kind=q.kind, amount_cents=q.amount_cents,
                        provider=provider.name, status="PENDING", created_at=now, updated_at=now)
    db.add(checkout)
    db.flush()  # the id is the provider's reference
    try:
        p = provider.create_payment(
            amount_cents=q.amount_cents, reference=checkout.id,
            metadata={"user_id": user.id, "plan": q.plan, "kind": q.kind},
        )
    except ProviderError:
        db.rollback()
        raise
    checkout.provider_payment_id = p.id
    checkout.provider_status = p.status
    checkout.qr_string = p.qr_string
    checkout.checkout_url = p.checkout_url
    checkout.expires_at = p.expires_at or now + timedelta(minutes=5)
    db.commit()
    db.refresh(checkout)
    return checkout


def _needs_review(db: Session, checkout: Checkout, problem: str) -> Checkout:
    checkout.status = "NEEDS_REVIEW"
    checkout.problem = problem[:500]
    checkout.updated_at = datetime.utcnow()
    db.commit()
    logger.error("Checkout %s needs review: %s", checkout.id, problem)
    return checkout


def apply_update(db: Session, checkout: Checkout, p: ProviderPayment, today: Optional[date] = None) -> Checkout:
    """What the provider says about this checkout's payment. Applying a paid one twice does nothing."""
    if checkout.status in ("PAID", "NEEDS_REVIEW"):
        return checkout
    checkout.provider_status = p.status
    checkout.updated_at = datetime.utcnow()

    if p.status in (EXPIRED, FAILED):
        checkout.status = p.status.upper()
        db.commit()
        return checkout
    if p.status != PAID:
        db.commit()
        return checkout

    # Paid. Already applied (the webhook and a status check can race)?
    existing = db.query(Payment).filter(Payment.provider_ref == p.id).first()
    if existing:
        checkout.status, checkout.payment_id = "PAID", existing.id
        db.commit()
        return checkout

    if p.amount_cents is not None and p.amount_cents != checkout.amount_cents:
        return _needs_review(db, checkout, f"Paid {p.amount_cents} cents, expected {checkout.amount_cents}.")

    today = today or today_kh()
    sub = get_subscription(db, checkout.user_id, today=today)
    try:
        q = quote(sub, checkout.plan, today)
    except PaymentError as exc:
        return _needs_review(db, checkout, f"Paid, but can't apply now: {exc}")
    # Fine if it's still the same kind (an upgrade paid after midnight costs a few cents less now:
    # the customer paid the price they were shown), or the same price (a renewal paid just after
    # the plan lapsed on its billing date is now a NEW payment, at the same full price).
    if q.kind != checkout.kind and q.amount_cents != checkout.amount_cents:
        return _needs_review(db, checkout, f"Paid for a {checkout.kind}, but it would now be a {q.kind}.")

    try:
        payment = record_payment(db, sub, checkout.plan, amount_cents=checkout.amount_cents,
                                 provider=checkout.provider, provider_ref=p.id, today=today)
    except PaymentError as exc:
        db.rollback()
        return _needs_review(db, checkout, f"Paid, but can't apply: {exc}")
    checkout.status, checkout.payment_id = "PAID", payment.id
    checkout.updated_at = datetime.utcnow()
    db.commit()
    return checkout


def handle_webhook(db: Session, provider_name: str, raw_body: bytes, headers: Mapping[str, str]) -> Optional[Checkout]:
    """A webhook from the provider. Raises WebhookError if it isn't genuine or isn't for the provider in use."""
    try:
        provider = get_provider()
    except ProviderError as exc:
        raise WebhookError("Online payment is off.") from exc
    if provider.name.lower() != provider_name.lower():
        raise WebhookError("Not the payment provider in use.")
    p = provider.parse_webhook(raw_body, headers)
    if p is None:
        return None
    checkout = db.query(Checkout).filter(Checkout.provider_payment_id == p.id).first()
    if checkout is None and p.reference:
        checkout = db.get(Checkout, p.reference)
    if checkout is None or checkout.provider != provider.name:
        logger.warning("Webhook for unknown payment %s (reference %s)", p.id, p.reference)
        return None
    return apply_update(db, checkout, p)


def refresh_checkout(db: Session, checkout: Checkout) -> Checkout:
    """For the waiting screen: if the webhook hasn't arrived, ask the provider directly."""
    if checkout.status != "PENDING" or not checkout.provider_payment_id:
        return checkout
    try:
        provider = get_provider()
        if provider.name != checkout.provider:
            return checkout
        p = provider.get_payment(checkout.provider_payment_id)
    except (ProviderError, KeyError):
        return checkout  # try again on the next poll
    return apply_update(db, checkout, p)


def close_stale_checkouts(db: Session, now: Optional[datetime] = None) -> int:
    """PENDING checkouts long past their QR's expiry: one last check, then EXPIRED. For the daily job."""
    now = now or datetime.utcnow()
    stale = (
        db.query(Checkout)
        .filter(Checkout.status == "PENDING", Checkout.expires_at < now - STALE_AFTER)
        .all()
    )
    closed = 0
    for checkout in stale:
        refresh_checkout(db, checkout)
        if checkout.status == "PENDING":
            checkout.status, checkout.updated_at = "EXPIRED", now
            db.commit()
            closed += 1
    return closed


def checkout_view(checkout: Checkout, payment: Optional[Payment] = None) -> dict:
    """A checkout as the app shows it."""
    return {
        "id": checkout.id,
        "status": checkout.status,
        "providerStatus": checkout.provider_status,
        "plan": checkout.plan,
        "planName": PLANS[checkout.plan]["name"],
        "kind": checkout.kind,
        "amountCents": checkout.amount_cents,
        "qrString": checkout.qr_string if checkout.status == "PENDING" else None,
        "checkoutUrl": checkout.checkout_url if checkout.status == "PENDING" else None,
        "expiresAt": checkout.expires_at.isoformat() + "Z" if checkout.expires_at else None,
        "reference": payment_reference(payment) if payment else None,
    }


__all__ = [
    "CheckoutError", "ProviderError", "WebhookError", "apply_update", "checkout_view", "close_stale_checkouts",
    "handle_webhook", "online_payment_enabled", "payment_options", "refresh_checkout", "start_checkout",
]
