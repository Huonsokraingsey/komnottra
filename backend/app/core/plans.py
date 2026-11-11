"""
Pricing plans and their limits. Change numbers here only; everything else reads from this file.
None means unlimited.
"""
from datetime import datetime, timedelta, timezone
from typing import Dict, Optional, TypedDict


class PlanLimits(TypedDict):
    name: str
    receipts: Optional[int]  # scans per calendar month (Cambodia time)
    users: Optional[int]  # members plus pending invites


PLANS: Dict[str, PlanLimits] = {
    "FREE": {"name": "Free", "receipts": 30, "users": 1},
    "SMART": {"name": "Smart", "receipts": 500, "users": None},
    "GROWTH": {"name": "Growth", "receipts": 1000, "users": None},
    "ENTERPRISE": {"name": "Enterprise", "receipts": None, "users": None},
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


def current_month(now: Optional[datetime] = None) -> str:
    """This month as YYYY-MM in Cambodia time, so usage resets at midnight on the 1st in Phnom Penh."""
    now = now or datetime.now(CAMBODIA_TZ)
    return now.astimezone(CAMBODIA_TZ).strftime("%Y-%m")


def next_reset_date(now: Optional[datetime] = None) -> str:
    """The 1st of next month (Cambodia time) as YYYY-MM-DD."""
    now = (now or datetime.now(CAMBODIA_TZ)).astimezone(CAMBODIA_TZ)
    year, month = (now.year + 1, 1) if now.month == 12 else (now.year, now.month + 1)
    return f"{year}-{month:02d}-01"
