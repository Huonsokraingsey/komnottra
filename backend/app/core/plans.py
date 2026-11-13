"""
Pricing plans and their limits. Change numbers here only; everything else reads from this file.
None means unlimited.

A plan belongs to an account (the person who owns workspaces), not to a workspace:
receipts are one monthly allowance shared by all of the owner's workspaces, and the
plan caps how many workspaces they can own. The users limit applies per workspace.
"""
from datetime import datetime, timedelta, timezone
from typing import Dict, List, Optional, TypedDict


class PlanLimits(TypedDict):
    name: str
    price: Optional[int]  # USD per month; None means "Custom" (talk to us)
    receipts: Optional[int]  # scans per calendar month (Cambodia time), shared by all the owner's workspaces
    workspaces: Optional[int]  # workspaces the owner can have, locked ones included
    users: Optional[int]  # per workspace: members plus pending invites
    features: List[str]  # extra lines on the pricing page; receipts and users are listed from the limits
    popular: bool  # highlighted on the pricing page


# Listed on the pricing page in this order.
PLANS: Dict[str, PlanLimits] = {
    "FREE": {
        "name": "Free",
        "price": 0,
        "receipts": 30,
        "workspaces": 1,
        "users": 1,
        "features": ["Khmer & English AI reading", "KHR & USD side by side", "Excel & GDT exports"],
        "popular": False,
    },
    "SMART": {
        "name": "Smart",
        "price": 20,
        "receipts": 500,
        "workspaces": 1,
        "users": None,
        "features": ["Invite your whole team", "Everything in Free"],
        "popular": True,
    },
    "GROWTH": {
        "name": "Growth",
        "price": 30,
        "receipts": 1000,
        "workspaces": 3,
        "users": None,
        "features": ["Everything in Smart"],
        "popular": False,
    },
    "ENTERPRISE": {
        "name": "Enterprise",
        "price": None,
        "receipts": None,  # set per customer with `app.admin set-receipts`
        "workspaces": None,  # set per customer with `app.admin set-workspaces`
        "users": None,
        "features": ["Everything in Growth"],
        "popular": False,
    },
}
DEFAULT_PLAN = "FREE"

CAMBODIA_TZ = timezone(timedelta(hours=7))


def plan_key(subscription) -> str:
    """The plan an account is on now. Anything missing or unknown counts as Free."""
    key = (getattr(subscription, "plan", None) or DEFAULT_PLAN).upper()
    return key if key in PLANS else DEFAULT_PLAN


def plan_name(subscription) -> str:
    return PLANS[plan_key(subscription)]["name"]


def plan_rank(key: str) -> int:
    """Position in PLANS: a higher rank is a bigger plan."""
    return list(PLANS).index(key)


def _with_override(override, plan_value: Optional[int]) -> Optional[int]:
    """A custom number set for one customer (deals, Enterprise) wins over the plan's."""
    if override is not None:
        return max(0, int(override))
    return plan_value


def receipt_limit(subscription) -> Optional[int]:
    """Monthly scans shared by all the owner's workspaces."""
    return _with_override(getattr(subscription, "receipt_limit_override", None),
                          PLANS[plan_key(subscription)]["receipts"])


def workspace_limit(subscription) -> Optional[int]:
    return _with_override(getattr(subscription, "workspace_limit_override", None),
                          PLANS[plan_key(subscription)]["workspaces"])


def user_limit(subscription) -> Optional[int]:
    """People per workspace."""
    return PLANS[plan_key(subscription)]["users"]


def public_plans() -> List[dict]:
    """Every plan as shown on the pricing page, in display order."""
    return [{"key": key, **plan, "features": list(plan["features"])} for key, plan in PLANS.items()]


def current_month(now: Optional[datetime] = None) -> str:
    """This month as YYYY-MM in Cambodia time, so usage resets at midnight on the 1st in Phnom Penh."""
    now = now or datetime.now(CAMBODIA_TZ)
    return now.astimezone(CAMBODIA_TZ).strftime("%Y-%m")


def today(now: Optional[datetime] = None) -> str:
    """Today as YYYY-MM-DD in Cambodia time."""
    return (now or datetime.now(CAMBODIA_TZ)).astimezone(CAMBODIA_TZ).strftime("%Y-%m-%d")


def next_reset_date(now: Optional[datetime] = None) -> str:
    """The 1st of next month (Cambodia time) as YYYY-MM-DD."""
    now = (now or datetime.now(CAMBODIA_TZ)).astimezone(CAMBODIA_TZ)
    year, month = (now.year + 1, 1) if now.month == 12 else (now.year, now.month + 1)
    return f"{year}-{month:02d}-01"
