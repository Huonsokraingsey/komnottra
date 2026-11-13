"""
Plan usage: monthly scan counting and team seat counting.

Receipts are one allowance per owner account, shared by all their workspaces. Each scan
is reserved before the Gemini call with one atomic statement on the owner's row, so two
scans arriving together (even in different workspaces or server processes) can't both
pass the last slot. A per-workspace count is kept alongside for the breakdown.
"""
from datetime import datetime
from typing import List, Optional

from fastapi import HTTPException, status
from sqlalchemy import func, or_, update
from sqlalchemy.orm import Session

from app.core.plans import current_month, next_reset_date, plan_key, plan_name, receipt_limit, user_limit, workspace_limit
from app.models.entities import AccountUsage, Subscription, Workspace, WorkspaceInvite, WorkspaceMember, WorkspaceUsage
from app.services.subscriptions import (
    PLAN_LIMIT_CODE,
    can_choose_active,
    get_subscription,
    owned_workspaces,
    scheduled_change,
)


def _reset_label(reset_on: str) -> str:
    d = datetime.strptime(reset_on, "%Y-%m-%d")
    return f"{d.day} {d.strftime('%B')}"


def _insert(db: Session):
    """INSERT ... ON CONFLICT for the database in use (Postgres in production, SQLite in tests)."""
    if db.get_bind().dialect.name == "sqlite":
        from sqlalchemy.dialects.sqlite import insert
    else:
        from sqlalchemy.dialects.postgresql import insert
    return insert


def scans_used(db: Session, owner_id: str, month: Optional[str] = None) -> int:
    """Receipts scanned this month across all of the owner's workspaces."""
    row = db.get(AccountUsage, (owner_id, month or current_month()))
    return int(row.scans) if row else 0


def workspace_scans(db: Session, workspace_id: str, month: Optional[str] = None) -> int:
    row = db.get(WorkspaceUsage, (workspace_id, month or current_month()))
    return int(row.scans) if row else 0


def reserve_scan(db: Session, workspace: Workspace) -> str:
    """
    Counts one scan for this month against the workspace owner's plan, if there's room.
    Returns the month it was counted in (needed to refund it).
    Raises 403 with a clear message when the limit is reached.
    """
    sub = get_subscription(db, workspace.owner_id)
    month = current_month()
    limit = receipt_limit(sub)
    now = datetime.utcnow()
    insert = _insert(db)

    if limit is not None and limit <= 0:
        _raise_scan_limit(sub, 0)

    stmt = insert(AccountUsage).values(user_id=workspace.owner_id, month=month, scans=1, updated_at=now)
    stmt = stmt.on_conflict_do_update(
        index_elements=[AccountUsage.user_id, AccountUsage.month],
        set_={"scans": AccountUsage.scans + 1, "updated_at": now},
        where=(AccountUsage.scans < limit) if limit is not None else None,
    ).returning(AccountUsage.scans)
    counted = db.execute(stmt).scalar()
    if counted is None:
        db.rollback()
        _raise_scan_limit(sub, limit or 0)

    ws_stmt = insert(WorkspaceUsage).values(workspace_id=workspace.id, month=month, scans=1, updated_at=now)
    ws_stmt = ws_stmt.on_conflict_do_update(
        index_elements=[WorkspaceUsage.workspace_id, WorkspaceUsage.month],
        set_={"scans": WorkspaceUsage.scans + 1, "updated_at": now},
    )
    db.execute(ws_stmt)
    db.commit()
    return month


def refund_scan(db: Session, workspace: Workspace, month: str) -> None:
    """Gives back a scan that failed, so it doesn't count toward the limit."""
    now = datetime.utcnow()
    db.execute(
        update(AccountUsage)
        .where(AccountUsage.user_id == workspace.owner_id, AccountUsage.month == month, AccountUsage.scans > 0)
        .values(scans=AccountUsage.scans - 1, updated_at=now)
    )
    db.execute(
        update(WorkspaceUsage)
        .where(WorkspaceUsage.workspace_id == workspace.id, WorkspaceUsage.month == month, WorkspaceUsage.scans > 0)
        .values(scans=WorkspaceUsage.scans - 1, updated_at=now)
    )
    db.commit()


def _raise_scan_limit(sub: Subscription, limit: int) -> None:
    reset = _reset_label(next_reset_date())
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail=(
            f"All {limit} receipts on the {plan_name(sub)} plan have been used this month. "
            f"The workspace owner can upgrade, or scanning resumes on {reset}."
        ),
        headers={"X-Komnottra-Error": PLAN_LIMIT_CODE},
    )


# ---------------------------------------------------------------------------
# Team seats: members plus pending invites that haven't expired, per workspace
# ---------------------------------------------------------------------------

def member_count(db: Session, workspace_id: str) -> int:
    return db.query(func.count(WorkspaceMember.id)).filter(WorkspaceMember.workspace_id == workspace_id).scalar() or 0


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


def _raise_user_limit(workspace: Workspace, sub: Subscription, limit: int, joining: bool = False) -> None:
    who = "user" if limit == 1 else "users"
    if joining:
        detail = (
            f"{workspace.name} is full: its {plan_name(sub)} plan includes {limit} {who}. "
            "Ask the owner to upgrade, then try again."
        )
    else:
        detail = f"The {plan_name(sub)} plan includes {limit} {who} per workspace. Upgrade the plan to add more people."
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail=detail,
        headers={"X-Komnottra-Error": PLAN_LIMIT_CODE},
    )


def ensure_seat_for_invite(db: Session, workspace: Workspace, exclude_invite_id: Optional[str] = None) -> None:
    """Before creating or reopening an invite. Pass the invite's id if it already holds a seat."""
    sub = get_subscription(db, workspace.owner_id)
    limit = user_limit(sub)
    if limit is None:
        return
    used = member_count(db, workspace.id) + pending_invite_count(db, workspace.id, exclude_invite_id)
    if used + 1 > limit:
        _raise_user_limit(workspace, sub, limit)


def ensure_seat_for_join(db: Session, workspace: Workspace) -> None:
    """When someone accepts: only actual members count (their invite was already holding the seat)."""
    sub = get_subscription(db, workspace.owner_id)
    limit = user_limit(sub)
    if limit is not None and member_count(db, workspace.id) + 1 > limit:
        _raise_user_limit(workspace, sub, limit, joining=True)


def usage_summary(db: Session, workspace: Workspace, viewer_id: str) -> dict:
    """
    The workspace owner's plan and this month's usage. Only the owner sees the list of
    their other workspaces: members of one company shouldn't learn about the others.
    """
    sub = get_subscription(db, workspace.owner_id)
    month = current_month()
    is_owner = viewer_id == workspace.owner_id
    owned = owned_workspaces(db, workspace.owner_id)

    workspaces: Optional[List[dict]] = None
    if is_owner:
        workspaces = [
            {"id": w.id, "name": w.name, "locked": bool(w.locked), "receiptsUsed": workspace_scans(db, w.id, month)}
            for w in owned
        ]

    return {
        "plan": plan_key(sub),
        "planName": plan_name(sub),
        "month": month,
        "receiptsUsed": scans_used(db, workspace.owner_id, month),
        "receiptsLimit": receipt_limit(sub),
        "workspaceReceiptsUsed": workspace_scans(db, workspace.id, month),
        "usersUsed": seats_used(db, workspace.id),
        "usersLimit": user_limit(sub),
        "workspacesUsed": len(owned),
        "workspacesLimit": workspace_limit(sub),
        "resetsOn": next_reset_date(),
        "scheduledChange": scheduled_change(sub),
        "locked": bool(workspace.locked),
        "isPlanOwner": is_owner,
        "canChooseActive": is_owner and can_choose_active(sub),
        "workspaces": workspaces,
    }
