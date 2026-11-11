"""
Plan usage: monthly scan counting and team seat counting.

Scans are reserved before the Gemini call with one atomic statement, so two scans
arriving together (even on different server processes) can't both pass the last slot.
"""
from datetime import datetime
from typing import Optional

from fastapi import HTTPException, status
from sqlalchemy import func, or_, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.core.plans import current_month, next_reset_date, plan_key, plan_name, receipt_limit, user_limit
from app.models.entities import User, Workspace, WorkspaceInvite, WorkspaceUsage

PLAN_LIMIT_CODE = "PLAN_LIMIT"


def _reset_label(reset_on: str) -> str:
    d = datetime.strptime(reset_on, "%Y-%m-%d")
    return f"{d.day} {d.strftime('%B')}"


def scans_used(db: Session, workspace_id: str, month: Optional[str] = None) -> int:
    row = db.get(WorkspaceUsage, (workspace_id, month or current_month()))
    return int(row.scans) if row else 0


def reserve_scan(db: Session, workspace: Workspace) -> str:
    """
    Counts one scan for this month if the workspace is under its limit.
    Returns the month it was counted in (needed to refund it).
    Raises 403 with a clear message when the limit is reached.
    """
    month = current_month()
    limit = receipt_limit(workspace)

    if limit is not None and limit <= 0:
        _raise_scan_limit(workspace, 0, month)

    stmt = insert(WorkspaceUsage).values(
        workspace_id=workspace.id, month=month, scans=1, updated_at=datetime.utcnow()
    )
    stmt = stmt.on_conflict_do_update(
        index_elements=[WorkspaceUsage.workspace_id, WorkspaceUsage.month],
        set_={"scans": WorkspaceUsage.scans + 1, "updated_at": datetime.utcnow()},
        where=(WorkspaceUsage.scans < limit) if limit is not None else None,
    ).returning(WorkspaceUsage.scans)

    counted = db.execute(stmt).scalar()
    db.commit()
    if counted is None:
        _raise_scan_limit(workspace, limit or 0, month)
    return month


def refund_scan(db: Session, workspace_id: str, month: str) -> None:
    """Gives back a scan that failed, so it doesn't count toward the limit."""
    db.execute(
        update(WorkspaceUsage)
        .where(WorkspaceUsage.workspace_id == workspace_id, WorkspaceUsage.month == month, WorkspaceUsage.scans > 0)
        .values(scans=WorkspaceUsage.scans - 1, updated_at=datetime.utcnow())
    )
    db.commit()


def _raise_scan_limit(workspace: Workspace, limit: int, month: str) -> None:
    reset = _reset_label(next_reset_date())
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail=(
            f"You've used all {limit} receipts on the {plan_name(workspace)} plan this month. "
            f"Upgrade your plan, or scanning resumes on {reset}."
        ),
        headers={"X-Komnottra-Error": PLAN_LIMIT_CODE},
    )


# ---------------------------------------------------------------------------
# Team seats: members plus pending invites that haven't expired
# ---------------------------------------------------------------------------

def member_count(db: Session, workspace_id: str) -> int:
    return db.query(func.count(User.id)).filter(User.workspace_id == workspace_id).scalar() or 0


def pending_invite_count(db: Session, workspace_id: str, exclude_invite_id: Optional[str] = None) -> int:
    q = db.query(func.count(WorkspaceInvite.id)).filter(
        WorkspaceInvite.workspace_id == workspace_id,
        WorkspaceInvite.status == "PENDING",
        or_(WorkspaceInvite.expires_at.is_(None), WorkspaceInvite.expires_at > datetime.utcnow()),
    )
    if exclude_invite_id:
        q = q.filter(WorkspaceInvite.id != exclude_invite_id)
    return q.scalar() or 0


def seats_used(db: Session, workspace_id: str) -> int:
    return member_count(db, workspace_id) + pending_invite_count(db, workspace_id)


def _raise_user_limit(workspace: Workspace, limit: int, joining: bool = False) -> None:
    who = "user" if limit == 1 else "users"
    if joining:
        detail = (
            f"{workspace.name} is full: its {plan_name(workspace)} plan includes {limit} {who}. "
            "Ask the owner to upgrade, then try again."
        )
    else:
        detail = f"Your {plan_name(workspace)} plan includes {limit} {who}. Upgrade your plan to add more people."
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail=detail,
        headers={"X-Komnottra-Error": PLAN_LIMIT_CODE},
    )


def ensure_seat_for_invite(db: Session, workspace: Workspace, exclude_invite_id: Optional[str] = None) -> None:
    """Before creating or reopening an invite. Pass the invite's id if it already holds a seat."""
    limit = user_limit(workspace)
    if limit is None:
        return
    used = member_count(db, workspace.id) + pending_invite_count(db, workspace.id, exclude_invite_id)
    if used + 1 > limit:
        _raise_user_limit(workspace, limit)


def ensure_seat_for_join(db: Session, workspace: Workspace) -> None:
    """When someone accepts: only actual members count (their invite was already holding the seat)."""
    limit = user_limit(workspace)
    if limit is not None and member_count(db, workspace.id) + 1 > limit:
        _raise_user_limit(workspace, limit, joining=True)


def usage_summary(db: Session, workspace: Workspace) -> dict:
    month = current_month()
    return {
        "plan": plan_key(workspace),
        "planName": plan_name(workspace),
        "month": month,
        "receiptsUsed": scans_used(db, workspace.id, month),
        "receiptsLimit": receipt_limit(workspace),
        "usersUsed": seats_used(db, workspace.id),
        "usersLimit": user_limit(workspace),
        "resetsOn": next_reset_date(),
    }
