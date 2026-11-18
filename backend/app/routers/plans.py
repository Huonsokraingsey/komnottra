from fastapi import APIRouter

from app.core.plans import public_plans
from app.services.providers import online_payment_enabled

router = APIRouter(prefix="/api/plans", tags=["Plans"])


@router.get("")
def list_plans():
    """
    The pricing plans and their limits, for the pricing page. Public: no sign-in needed.
    onlinePayment: plans can be bought in the app (KHQR), not only by contacting us.
    """
    return {"success": True, "plans": public_plans(), "onlinePayment": online_payment_enabled()}
