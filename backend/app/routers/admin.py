"""
The admin page's API (app/services/admin.py). Only for the emails in ADMIN_EMAILS: anyone
else signed in gets 404 on every route here, as if it didn't exist.
"""
from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.dependencies import require_admin
from app.database import get_db
from app.models.entities import Checkout, Payment, User
from app.services import admin as svc
from app.services.billing import PaymentError

router = APIRouter(prefix="/api/admin", tags=["Admin"], include_in_schema=False)


class PaymentRequest(BaseModel):
    plan: str = Field(max_length=20)
    when: Literal["now", "next"]  # now: start a plan or upgrade; next: next month
    gift: bool = False  # a free month: $0, no email
    priceCents: Optional[int] = None  # Enterprise: the monthly price agreed
    receipts: Optional[int] = None  # Enterprise: receipts each month
    workspaces: Optional[int] = None  # Enterprise: workspaces
    reference: Optional[str] = Field(default=None, max_length=100)  # e.g. the bank transfer's reference
    note: Optional[str] = Field(default=None, max_length=300)


class PreviewRequest(BaseModel):
    plan: str = Field(max_length=20)
    when: Literal["now", "next"]
    gift: bool = False
    priceCents: Optional[int] = None


class DealRequest(BaseModel):
    which: Literal["this", "next"]
    receipts: int
    workspaces: int


class EndPlanRequest(BaseModel):
    reason: str = Field(max_length=500)


class NoteRequest(BaseModel):
    note: str = Field(max_length=500)


def _customer(db: Session, user_id: str) -> User:
    try:
        return svc.get_customer(db, user_id)
    except LookupError:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No customer with that id.")


def _refused(exc: Exception) -> HTTPException:
    return HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))


@router.get("/overview")
def get_overview(admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    return {"success": True, **svc.overview(db)}


@router.get("/customers")
def get_customers(
    q: str = Query("", max_length=100),
    plan: str = Query("", max_length=20),
    status_: str = Query("", alias="status", max_length=20),
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    return {"success": True, "customers": svc.find_customers(db, q=q, plan=plan, status=status_)}


@router.get("/customers/{user_id}")
def get_customer(user_id: str, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    return {"success": True, **svc.customer_detail(db, _customer(db, user_id))}


@router.post("/customers/{user_id}/preview")
def preview_payment(
    user_id: str, body: PreviewRequest, admin: User = Depends(require_admin), db: Session = Depends(get_db),
):
    """What recording a payment would do and cost, without doing it."""
    user = _customer(db, user_id)
    try:
        return {"success": True, "preview": svc.preview(db, user, body.plan, body.when, body.gift, body.priceCents)}
    except (PaymentError, svc.AdminError) as exc:
        return {"success": True, "preview": None, "problem": str(exc)}


@router.post("/customers/{user_id}/payments")
def record_payment(
    user_id: str, body: PaymentRequest, admin: User = Depends(require_admin), db: Session = Depends(get_db),
):
    user = _customer(db, user_id)
    try:
        payment = svc.admin_record_payment(
            db, admin.email, user, body.plan, when=body.when, gift=body.gift, deal_price=body.priceCents,
            receipts=body.receipts, workspaces=body.workspaces, reference=body.reference, note=body.note,
        )
    except (PaymentError, svc.AdminError) as exc:
        db.rollback()
        raise _refused(exc)
    return {"success": True, "payment": svc.payment_row(db, payment, user)}


@router.post("/customers/{user_id}/deal")
def edit_deal(user_id: str, body: DealRequest, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    user = _customer(db, user_id)
    try:
        changed = svc.admin_edit_deal(db, admin.email, user, body.which, body.receipts, body.workspaces)
    except svc.AdminError as exc:
        db.rollback()
        raise _refused(exc)
    return {"success": True, "changed": changed}


@router.post("/customers/{user_id}/end-plan")
def end_plan(user_id: str, body: EndPlanRequest, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    user = _customer(db, user_id)
    try:
        message = svc.admin_end_plan(db, admin.email, user, body.reason)
    except svc.AdminError as exc:
        db.rollback()
        raise _refused(exc)
    return {"success": True, "message": message}


@router.get("/payments")
def get_payments(admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    return {
        "success": True,
        "payments": svc.recent_payments(db),
        "review": svc.checkouts_needing_review(db),
    }


@router.post("/payments/{payment_id}/resend-email")
def resend_email(payment_id: str, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    payment = db.get(Payment, payment_id)
    if payment is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No payment with that id.")
    try:
        svc.admin_resend_email(db, admin.email, payment)
    except svc.AdminError as exc:
        raise _refused(exc)
    return {"success": True}


@router.post("/payments/{payment_id}/refund")
def mark_refunded(payment_id: str, body: NoteRequest, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    """The money was sent back outside the app. The plan isn't changed (end it separately)."""
    payment = db.get(Payment, payment_id)
    if payment is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No payment with that id.")
    try:
        svc.admin_refund_payment(db, admin.email, payment, body.note)
    except svc.AdminError as exc:
        raise _refused(exc)
    return {"success": True}


@router.post("/checkouts/{checkout_id}/handled")
def mark_handled(checkout_id: str, body: NoteRequest, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    checkout = db.get(Checkout, checkout_id)
    if checkout is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No online payment with that id.")
    try:
        svc.admin_handle_checkout(db, admin.email, checkout, body.note)
    except svc.AdminError as exc:
        raise _refused(exc)
    return {"success": True}
