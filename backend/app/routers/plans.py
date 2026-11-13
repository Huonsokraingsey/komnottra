from fastapi import APIRouter

from app.core.plans import public_plans

router = APIRouter(prefix="/api/plans", tags=["Plans"])


@router.get("")
def list_plans():
    """The pricing plans and their limits, for the pricing page. Public: no sign-in needed."""
    return {"success": True, "plans": public_plans()}
