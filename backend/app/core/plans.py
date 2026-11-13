"""
Pricing plans and their limits. Change numbers here only; everything else reads from this file.
None means unlimited.
"""
from datetime import datetime, timedelta, timezone
from typing import Dict, List, Optional, TypedDict


class PlanLimits(TypedDict):
    name: str
    price: Optional[int]  # USD per month; None means "Custom" (talk to us)
    receipts: Optional[int]  # scans per calendar month (Cambodia time)
    users: Optional[int]  # members plus pending invites
    features: List[str]  # extra lines on the pricing page; receipts and users are listed from the limits
    popular: bool  # highlighted on the pricing page


# Listed on the pricing page in this order.
PLANS: Dict[str, PlanLimits] = {
    "FREE": {
        "name": "Free",
        "price": 0,
        "receipts": 30,
        "users": 1,
        "features": ["Khmer & English AI reading", "KHR & USD side by side", "Excel & GDT exports"],
        "popular": False,
    },
    "SMART": {
        "name": "Smart",
        "price": 20,
        "receipts": 500,
        "users": None,
        "features": ["Invite your whole team", "Everything in Free"],
        "popular": True,
    },
    "GROWTH": {
        "name": "Growth",
        "price": 30,
        "receipts": 1000,
        "users": None,
        "features": ["Everything in Smart"],
        "popular": False,
    },
    "ENTERPRISE": {
        "name": "Enterprise",
        "price": None,
        "receipts": None,
        "users": None,
        "features": ["Everything in Growth"],
        "popular": False,
    },
}
DEFAULT_PLAN = "FREE"

CAMBODIA_TZ = timezone(timedelta(hours=7))


def plan_key(workspace) -> str:
    key = (getattr(workspace, "plan", None) or DEFAULT_PLAN).upper()
    return key if key in PLANS else DEFAULT_PLAN


def plan_name(workspace) -> str:
    return PLANS[plan_key(workspace)]["name"]


def receipt_limit(workspace) -> Optional[int]:
    """Monthly scan limit. A custom override (for deals) wins over the plan."""
    override = getattr(workspace, "receipt_limit_override", None)
    if override is not None:
        return max(0, int(override))
    return PLANS[plan_key(workspace)]["receipts"]


def user_limit(workspace) -> Optional[int]:
    return PLANS[plan_key(workspace)]["users"]


def public_plans() -> List[dict]:
    """Every plan as shown on the pricing page, in display order."""
    return [{"key": key, **plan, "features": list(plan["features"])} for key, plan in PLANS.items()]


def current_month(now: Optional[datetime] = None) -> str:
    """This month as YYYY-MM in Cambodia time, so usage resets at midnight on the 1st in Phnom Penh."""
    now = now or datetime.now(CAMBODIA_TZ)
    return now.astimezone(CAMBODIA_TZ).strftime("%Y-%m")


def next_reset_date(now: Optional[datetime] = None) -> str:
    """The 1st of next month (Cambodia time) as YYYY-MM-DD."""
    now = (now or datetime.now(CAMBODIA_TZ)).astimezone(CAMBODIA_TZ)
    year, month = (now.year + 1, 1) if now.month == 12 else (now.year, now.month + 1)
    return f"{year}-{month:02d}-01"
