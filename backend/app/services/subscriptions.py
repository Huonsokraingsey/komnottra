"""
Account plans: which plan an owner is on, scheduled downgrades, and locking the
workspaces their plan no longer covers.

- Upgrades apply at once. Downgrades wait until the 1st of next month (Cambodia time),
  when receipts reset too. Until payments exist, `python -m app.admin` makes the changes.
- When the plan allows fewer workspaces than the owner has, the newest ones are locked:
  still viewable and exportable, but nothing new can be added. The owner can choose
  which ones stay active, once a month. Upgrading unlocks them straight away.
"""
from datetime import datetime
from typing import List, Optional

from fastapi import HTTPException, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.plans import (
    PLANS,
    current_month,
    next_reset_date,
    plan_key,
    plan_name,
    plan_rank,
    today,
    workspace_limit,
)
from app.models.entities import Subscription, Workspace

PLAN_LIMIT_CODE = "PLAN_LIMIT"
WORKSPACE_LOCKED_CODE = "WORKSPACE_LOCKED"


def get_subscription(db: Session, user_id: str) -> Subscription:
    """The owner's plan, starting on Free the first time. A downgrade that's due is applied here."""
    sub = db.get(Subscription, user_id)
    if sub is None:
        try:
            with db.begin_nested():  # two first requests at once: the second one just reads the row
                db.add(Subscription(user_id=user_id, plan="FREE", updated_at=datetime.utcnow()))
        except IntegrityError:
            pass
        sub = db.get(Subscription, user_id)
    if sub.scheduled_plan and sub.scheduled_for and sub.scheduled_for <= today():
        sub.plan = sub.scheduled_plan
        sub.scheduled_plan = None
        sub.scheduled_for = None
        sub.updated_at = datetime.utcnow()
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
# Changing plans (admin command for now; payments later)
# ---------------------------------------------------------------------------

def change_plan(db: Session, sub: Subscription, new_plan: str, now: bool = False) -> str:
    """
    Upgrades (or anything with now=True) apply immediately; downgrades are scheduled
    for the 1st of next month. Choosing the current plan cancels a scheduled change.
    Returns a sentence describing what happened.
    """
    new_plan = new_plan.upper()
    if new_plan not in PLANS:
        raise ValueError(f"Unknown plan {new_plan!r}. Choose one of: {', '.join(PLANS)}")
    old = plan_key(sub)

    if new_plan == old and not now:
        had = sub.scheduled_plan
        sub.scheduled_plan = None
        sub.scheduled_for = None
        db.commit()
        return f"Already on {PLANS[old]['name']}." + (f" Cancelled the scheduled change to {PLANS[had]['name']}." if had else "")

    if now or plan_rank(new_plan) > plan_rank(old):
        sub.plan = new_plan
        sub.scheduled_plan = None
        sub.scheduled_for = None
        sub.updated_at = datetime.utcnow()
        sync_workspace_locks(db, sub)
        db.commit()
        return f"{PLANS[old]['name']} -> {PLANS[new_plan]['name']}, starting now."

    sub.scheduled_plan = new_plan
    sub.scheduled_for = next_reset_date()
    sub.updated_at = datetime.utcnow()
    db.commit()
    return f"{PLANS[old]['name']} -> {PLANS[new_plan]['name']} on {sub.scheduled_for}. Until then nothing changes."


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
    Allowed once per calendar month, and only when the plan doesn't cover them all.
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
        return  # nothing changes, so it doesn't use up this month's choice

    month = current_month()
    if sub.active_choice_month == month:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"You've already changed your active workspaces this month. You can change them again on {next_reset_date()}.",
        )

    for w in workspaces:
        w.locked = w.id not in chosen
    sub.active_choice_month = month
    db.commit()


def can_choose_active(sub: Subscription) -> bool:
    return sub.active_choice_month != current_month()


def scheduled_change(sub: Subscription) -> Optional[dict]:
    if not sub.scheduled_plan or sub.scheduled_plan not in PLANS:
        return None
    return {"plan": sub.scheduled_plan, "planName": PLANS[sub.scheduled_plan]["name"], "on": sub.scheduled_for}
