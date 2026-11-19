"""
Paying for a plan online (see app/services/checkout.py). Everything here is about the
signed-in person's own account plan, whichever workspace they're in.
"""
import logging

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.config import settings
from app.core.dependencies import get_current_user
from app.core.rate_limit import CHECKOUT_LIMIT, limiter
from app.database import get_db
from app.core.plans import PLANS
from app.models.entities import Checkout, Payment, User
from app.services.checkout import (
    CheckoutError, ProviderError, WebhookError, apply_update, checkout_view, handle_webhook,
    online_payment_enabled, payment_options, refresh_checkout, start_checkout,
)
from app.services.payments import payment_history, payment_reference
from app.services.providers import provider_name

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/billing", tags=["Billing"])


class CheckoutRequest(BaseModel):
    plan: str


def _own_checkout(db: Session, user: User, checkout_id: str) -> Checkout:
    checkout = db.get(Checkout, checkout_id)
    if checkout is None or checkout.user_id != user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Payment not found.")
    return checkout


def _view(db: Session, checkout: Checkout) -> dict:
    payment = db.get(Payment, checkout.payment_id) if checkout.payment_id else None
    return checkout_view(checkout, payment)


@router.get("/options")
def get_options(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Each paid plan and what paying for it today would cost and cover."""
    return {"success": True, "onlinePayment": online_payment_enabled(), "options": payment_options(db, user)}


@router.post("/checkout")
@limiter.limit(CHECKOUT_LIMIT)
def create_checkout(
    request: Request,
    payload: CheckoutRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Starts paying for a plan: returns the QR to scan."""
    try:
        checkout = start_checkout(db, user, payload.plan)
    except CheckoutError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))
    except ProviderError as exc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc))
    return {"success": True, "checkout": _view(db, checkout)}


@router.get("/checkout/{checkout_id}")
def get_checkout(checkout_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Where a payment stands. The waiting screen polls this."""
    checkout = refresh_checkout(db, _own_checkout(db, user, checkout_id))
    return {"success": True, "checkout": _view(db, checkout)}


@router.get("/payments")
def get_payments(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """The signed-in person's payments, newest first."""
    rows = [p for p in payment_history(db, user.id) if p.status in ("PAID", "REFUNDED")]
    return {"success": True, "payments": [{
        "id": p.id,
        "reference": payment_reference(p),
        "paidAt": p.paid_at.isoformat() + "Z" if p.paid_at else None,
        "kind": p.kind,
        "plan": p.plan,
        "planName": PLANS[p.plan]["name"] if p.plan in PLANS else p.plan,
        "amountCents": p.amount_cents,
        "coversFrom": p.covers_from.isoformat(),
        "coversTo": p.covers_to.isoformat(),
        "refunded": p.status == "REFUNDED",
    } for p in rows]}


@router.post("/webhook/{provider}")
async def provider_webhook(provider: str, request: Request, db: Session = Depends(get_db)):
    """
    The payment provider telling us a payment changed. Public, so only a correctly signed
    request is believed. 2xx = received (the provider stops retrying).
    """
    raw = await request.body()
    try:
        checkout = handle_webhook(db, provider, raw, request.headers)
    except WebhookError as exc:
        logger.warning("Rejected %s webhook: %s", provider, exc)
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid webhook.")
    return {"success": True, "status": checkout.status if checkout else "ignored"}


# Local development only: play the customer's part with the fake provider.
@router.post("/fake/{checkout_id}/{outcome}", include_in_schema=False)
def fake_outcome(checkout_id: str, outcome: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if provider_name() != "fake" or settings.ENVIRONMENT == "production":
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Not found.")
    from app.services.providers.fake import FakeProvider
    checkout = _own_checkout(db, user, checkout_id)
    fake = FakeProvider()
    p = fake.pay(checkout.provider_payment_id) if outcome == "pay" else fake.expire(checkout.provider_payment_id)
    return {"success": True, "checkout": _view(db, apply_update(db, checkout, p))}
