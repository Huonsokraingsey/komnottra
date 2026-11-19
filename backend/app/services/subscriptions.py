"""
Account plans: which plan an owner is on, and locking the workspaces their plan no
longer covers. Billing periods and what renews when are in app/services/billing.py.

- When the plan allows fewer workspaces than the owner has, the newest ones are locked:
  still viewable and exportable, but nothing new can be added. The owner can choose
  which ones stay active, once per billing period. Upgrading unlocks them straight away.
"""
from datetime import date, datetime
from typing import List, Optional

from fastapi import HTTPException, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.billing_dates import to_kh_date, today_kh
from app.core.plans import PLANS, plan_key, plan_name, workspace_limit
from app.models.entities import Subscription, User, Workspace
from app.core.plans import ENTERPRISE
from app.services.billing import FREE, clear_deal, new_subscription, renews_on, roll_forward

PLAN_LIMIT_CODE = "PLAN_LIMIT"
WORKSPACE_LOCKED_CODE = "WORKSPACE_LOCKED"


def get_subscription(db: Session, user_id: str, today: Optional[date] = None) -> Subscription:
    """
    The owner's plan, brought up to today: starts on Free the first time, moves to the
    current billing period, and drops an unpaid plan to Free (locking extra workspaces).
    """
    today = today or today_kh()
    sub = db.get(Subscription, user_id)
    if sub is None:
        user = db.get(User, user_id)
        try:
            with db.begin_nested():  # two first requests at once: the second one just reads the row
                db.add(new_subscription(user_id, to_kh_date(user.created_at) if user else None, today))
        except IntegrityError:
            pass
        sub = db.get(Subscription, user_id)
    if roll_forward(sub, today):
        sync_workspace_locks(db, sub)
        db.commit()
    return sub


def owned_workspaces(db: Session, user_id: str) -> List[Workspace]:
    """Oldest first: by default the oldest workspaces are the ones that stay active."""
    return (
        db.query(Workspace)
        .filter(Workspace.owner_id == user_id)
        .order_by(Workspace.created_at.asc(), Workspace.id.asc())
        .all()
    )


def sync_workspace_locks(db: Session, sub: Subscription) -> None:
    """
    Makes the number of active workspaces match the plan. Keeps the owner's current
    choice where it fits: locks the newest active ones when over, and unlocks the
    oldest locked ones when there's room again. Doesn't commit.
    """
    limit = workspace_limit(sub)
    workspaces = owned_workspaces(db, sub.user_id)
    active = [w for w in workspaces if not w.locked]
    locked = [w for w in workspaces if w.locked]

    if limit is None:
        for w in locked:
            w.locked = False
        return
    while len(active) > limit:
        active.pop().locked = True  # newest active first
    while len(active) < limit and locked:
        w = locked.pop(0)  # oldest locked first
        w.locked = False
        active.append(w)


# ---------------------------------------------------------------------------
# Setting a plan without a payment (admin corrections and gifts)
# ---------------------------------------------------------------------------

def set_plan_now(db: Session, sub: Subscription, new_plan: str) -> str:
    """
    Puts the account on a plan straight away, for the rest of the current period, with
    no payment recorded. Payments go through app/services/payments.py instead.
    Returns a sentence describing what happened.
    """
    new_plan = new_plan.upper()
    if new_plan not in PLANS:
        raise ValueError(f"Unknown plan {new_plan!r}. Choose one of: {', '.join(PLANS)}")
    old = plan_key(sub)
    sub.plan = new_plan
    sub.next_plan = None
    if new_plan != ENTERPRISE:
        clear_deal(sub)  # a deal only exists on Enterprise
    if new_plan == FREE:
        sub.paid_until = None
    elif not sub.paid_until or sub.paid_until < sub.period_end:
        sub.paid_until = sub.period_end
    sub.updated_at = datetime.utcnow()
    sync_workspace_locks(db, sub)
    db.commit()
    until = "" if new_plan == FREE else f", until {sub.paid_until} unless it's paid for after that"
    return f"{PLANS[old]['name']} -> {PLANS[new_plan]['name']} now{until}."


# ---------------------------------------------------------------------------
# Workspace limits
# ---------------------------------------------------------------------------

def ensure_can_create_workspace(db: Session, sub: Subscription) -> None:
    """Locked workspaces count too, or downgrading and creating new ones would get around the limit."""
    limit = workspace_limit(sub)
    if limit is None:
        return
    if len(owned_workspaces(db, sub.user_id)) >= limit:
        noun = "workspace" if limit == 1 else "workspaces"
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=(
                f"Your {plan_name(sub)} plan includes {limit} {noun}, and you've used "
                f"{'it' if limit == 1 else 'them all'}. Upgrade your plan, or delete a workspace you no longer need."
            ),
            headers={"X-Komnottra-Error": PLAN_LIMIT_CODE},
        )


def ensure_unlocked(workspace: Workspace) -> None:
    if workspace.locked:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=(
                f"{workspace.name} is locked because its owner's plan includes fewer workspaces. "
                "You can still view and export receipts here."
            ),
            headers={"X-Komnottra-Error": WORKSPACE_LOCKED_CODE},
        )


def choose_active_workspaces(db: Session, sub: Subscription, workspace_ids: List[str]) -> None:
    """
    The owner picks which of their workspaces stay active; the rest are locked.
    Allowed once per billing period, and only when the plan doesn't cover them all.
    """
    limit = workspace_limit(sub)
    workspaces = owned_workspaces(db, sub.user_id)
    if limit is None or len(workspaces) <= limit:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="All your workspaces are already active.",
        )

    chosen = set(workspace_ids)
    owned_ids = {w.id for w in workspaces}
    if not chosen <= owned_ids:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Workspace not found.")
    if len(chosen) != limit:
        noun = "workspace" if limit == 1 else "workspaces"
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Choose exactly {limit} {noun} to keep active.",
        )
    if chosen == {w.id for w in workspaces if not w.locked}:
        return  # nothing changes, so it doesn't use up this period's choice

    if not can_choose_active(sub):
        again = renews_on(sub)
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=(
                "You've already changed your active workspaces this billing period. "
                f"You can change them again on {again.day} {again.strftime('%B')}."
            ),
        )

    for w in workspaces:
        w.locked = w.id not in chosen
    sub.active_choice_period = sub.period_start
    db.commit()


def can_choose_active(sub: Subscription) -> bool:
    return sub.active_choice_period != sub.period_start
