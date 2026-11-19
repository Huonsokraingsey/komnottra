"""
Pricing plans and their limits. Change numbers here only; everything else reads from this file.
None means unlimited.

A plan belongs to an account (the person who owns workspaces), not to a workspace:
receipts are one allowance per billing period, shared by all of the owner's workspaces,
and the plan caps how many workspaces they can own. The users limit applies per workspace.
"""
from typing import Dict, List, Optional, TypedDict


class PlanLimits(TypedDict):
    name: str
    price: Optional[int]  # USD per month; None means "Custom" (talk to us)
    receipts: Optional[int]  # scans per billing period (one month), shared by all the owner's workspaces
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
        "receipts": None,  # set per customer: the deal (admin page, or `app.admin set-deal`)
        "workspaces": None,  # set per customer: the deal
        "users": None,
        "features": ["Everything in Growth"],
        "popular": False,
    },
}
DEFAULT_PLAN = "FREE"

# Billing (see app/services/billing.py). There is no grace period: a paid plan that
# isn't renewed by its billing date goes to Free that day.
REMIND_DAYS = 7  # the renewal banner and email start this many days before the billing date
MIN_CHARGE_CENTS = 100  # an upgrade costs at least $1.00, so nobody is asked to pay a few cents


def plan_key(subscription) -> str:
    """The plan an account is on now. Anything missing or unknown counts as Free."""
    key = (getattr(subscription, "plan", None) or DEFAULT_PLAN).upper()
    return key if key in PLANS else DEFAULT_PLAN


def plan_name(subscription) -> str:
    return PLANS[plan_key(subscription)]["name"]


def plan_rank(key: str) -> int:
    """Position in PLANS: a higher rank is a bigger plan."""
    return list(PLANS).index(key)


ENTERPRISE = "ENTERPRISE"


def _with_deal(subscription, override, plan_value: Optional[int]) -> Optional[int]:
    """
    An Enterprise deal's number wins over the plan's. Only on Enterprise: on any other plan
    a leftover number is ignored, so Smart and Growth always get exactly what they list.
    """
    if plan_key(subscription) == ENTERPRISE and override is not None:
        return max(0, int(override))
    return plan_value


def receipt_limit(subscription) -> Optional[int]:
    """Scans per billing period, shared by all the owner's workspaces."""
    return _with_deal(subscription, getattr(subscription, "receipt_limit_override", None),
                      PLANS[plan_key(subscription)]["receipts"])


def workspace_limit(subscription) -> Optional[int]:
    return _with_deal(subscription, getattr(subscription, "workspace_limit_override", None),
                      PLANS[plan_key(subscription)]["workspaces"])


def user_limit(subscription) -> Optional[int]:
    """People per workspace."""
    return PLANS[plan_key(subscription)]["users"]


def public_plans() -> List[dict]:
    """Every plan as shown on the pricing page, in display order."""
    return [{"key": key, **plan, "features": list(plan["features"])} for key, plan in PLANS.items()]


def price_cents(key: str) -> Optional[int]:
    """Monthly price in US cents; None for plans priced per customer (Enterprise)."""
    price = PLANS[key]["price"]
    return None if price is None else int(price) * 100
