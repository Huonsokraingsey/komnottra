"""
Plan usage: scan counting per billing period, and team seat counting.

Receipts are one allowance per owner account, shared by all their workspaces. Every photo
read counts as one (a 3-page receipt uses 3). A read is reserved before the Gemini call with
one atomic statement on the owner's row, so two reads arriving together (even in different
workspaces or server processes) can't both pass the last slots. A per-workspace count is
kept alongside for the breakdown.
"""
from datetime import date, datetime
from typing import List, Optional

from fastapi import HTTPException, status
from sqlalchemy import case, func, or_, update
from sqlalchemy.orm import Session

from app.core.billing_dates import today_kh
from app.core.plans import PLANS, plan_key, plan_name, price_cents, receipt_limit, user_limit, workspace_limit
from app.models.entities import AccountUsage, Subscription, Workspace, WorkspaceInvite, WorkspaceMember, WorkspaceUsage
from app.services.billing import billing_status, renewal_plan, renews_on
from app.services.providers import online_payment_enabled
from app.services.subscriptions import (
    PLAN_LIMIT_CODE,
    can_choose_active,
    get_subscription,
    owned_workspaces,
)


def _day_label(d: date) -> str:
    return f"{d.day} {d.strftime('%B')}"


def _insert(db: Session):
    """INSERT ... ON CONFLICT for the database in use (Postgres in production, SQLite in tests)."""
    if db.get_bind().dialect.name == "sqlite":
        from sqlalchemy.dialects.sqlite import insert
    else:
        from sqlalchemy.dialects.postgresql import insert
    return insert


def scans_used(db: Session, owner_id: str, period: Optional[date] = None) -> int:
    """Receipts scanned in the owner's current billing period (or `period`), across all their workspaces."""
    if period is None:
        period = get_subscription(db, owner_id).period_start
    row = db.get(AccountUsage, (owner_id, period))
    return int(row.scans) if row else 0


def workspace_scans(db: Session, workspace_id: str, period: date) -> int:
    """Receipts scanned in one workspace during its owner's billing period starting on `period`."""
    row = db.get(WorkspaceUsage, (workspace_id, period))
    return int(row.scans) if row else 0


def reserve_scan(db: Session, workspace: Workspace, count: int = 1) -> date:
    """
    Counts `count` photos (the pages of one receipt) in the owner's current billing period
    against their plan, all or nothing: if there isn't room for every page, nothing is counted.
    Returns the period they were counted in (needed to refund them).
    Raises 403 with a clear message when there isn't room.
    """
    sub = get_subscription(db, workspace.owner_id)
    period = sub.period_start
    limit = receipt_limit(sub)
    now = datetime.utcnow()
    insert = _insert(db)

    if limit is not None and limit < count:
        _raise_scan_limit(sub, limit, scans_used(db, workspace.owner_id, period), count)

    stmt = insert(AccountUsage).values(user_id=workspace.owner_id, period_start=period, scans=count, updated_at=now)
    stmt = stmt.on_conflict_do_update(
        index_elements=[AccountUsage.user_id, AccountUsage.period_start],
        set_={"scans": AccountUsage.scans + count, "updated_at": now},
        where=(AccountUsage.scans <= limit - count) if limit is not None else None,
    ).returning(AccountUsage.scans)
    counted = db.execute(stmt).scalar()
    if counted is None:
        db.rollback()
        _raise_scan_limit(sub, limit or 0, scans_used(db, workspace.owner_id, period), count)

    ws_stmt = insert(WorkspaceUsage).values(workspace_id=workspace.id, period_start=period, scans=count, updated_at=now)
    ws_stmt = ws_stmt.on_conflict_do_update(
        index_elements=[WorkspaceUsage.workspace_id, WorkspaceUsage.period_start],
        set_={"scans": WorkspaceUsage.scans + count, "updated_at": now},
    )
    db.execute(ws_stmt)
    db.commit()
    return period


def refund_scan(db: Session, workspace: Workspace, period: date, count: int = 1) -> None:
    """Gives back a read that failed (all its pages), so it doesn't count toward the limit."""
    now = datetime.utcnow()
    db.execute(
        update(AccountUsage)
        .where(AccountUsage.user_id == workspace.owner_id, AccountUsage.period_start == period)
        .values(scans=case((AccountUsage.scans > count, AccountUsage.scans - count), else_=0), updated_at=now)
    )
    db.execute(
        update(WorkspaceUsage)
        .where(WorkspaceUsage.workspace_id == workspace.id, WorkspaceUsage.period_start == period)
        .values(scans=case((WorkspaceUsage.scans > count, WorkspaceUsage.scans - count), else_=0), updated_at=now)
    )
    db.commit()


def _raise_scan_limit(sub: Subscription, limit: int, used: int = 0, count: int = 1) -> None:
    reset = _day_label(renews_on(sub))
    left = max(0, limit - used)
    if count > 1 and left > 0:
        # Some room, but not for every page of this receipt.
        detail = (
            f"This receipt has {count} pages, but only {left} receipt{'' if left == 1 else 's'} "
            f"{'is' if left == 1 else 'are'} left on the {plan_name(sub)} plan this billing period, "
            f"and every page counts. Remove a page, or the workspace owner can upgrade. It resets on {reset}."
        )
    else:
        detail = (
            f"All {limit} receipts on the {plan_name(sub)} plan have been used this billing period. "
            f"The workspace owner can upgrade, or scanning resumes on {reset}."
        )
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail=detail,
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
    The workspace owner's plan and usage in their current billing period. Only the owner
    sees the list of their other workspaces (members of one company shouldn't learn about
    the others) and the billing details (it's their bill).
    """
    sub = get_subscription(db, workspace.owner_id)
    period = sub.period_start
    is_owner = viewer_id == workspace.owner_id
    owned = owned_workspaces(db, workspace.owner_id)

    workspaces: Optional[List[dict]] = None
    if is_owner:
        workspaces = [
            {"id": w.id, "name": w.name, "locked": bool(w.locked), "receiptsUsed": workspace_scans(db, w.id, period)}
            for w in owned
        ]

    return {
        "plan": plan_key(sub),
        "planName": plan_name(sub),
        "periodStart": sub.period_start.isoformat(),
        "periodEnd": sub.period_end.isoformat(),
        "receiptsUsed": scans_used(db, workspace.owner_id, period),
        "receiptsLimit": receipt_limit(sub),
        "workspaceReceiptsUsed": workspace_scans(db, workspace.id, period),
        "usersUsed": seats_used(db, workspace.id),
        "usersLimit": user_limit(sub),
        "workspacesUsed": len(owned),
        "workspacesLimit": workspace_limit(sub),
        "resetsOn": renews_on(sub).isoformat(),
        "locked": bool(workspace.locked),
        "isPlanOwner": is_owner,
        "canChooseActive": is_owner and can_choose_active(sub),
        "workspaces": workspaces,
        "billing": billing_summary(sub) if is_owner else None,
    }


def billing_summary(sub: Subscription, today: Optional[date] = None) -> dict:
    """Where the owner stands with paying: shown on the plan card and the renewal banner."""
    today = today or today_kh()
    renewal = renewal_plan(sub)
    ended = sub.lapsed_plan in PLANS and sub.lapsed_on is not None and sub.lapsed_on >= sub.period_start
    return {
        "status": billing_status(sub, today),
        "onlinePayment": online_payment_enabled(),  # show "Pay" buttons, not "contact us"
        "paidUntil": sub.paid_until.isoformat() if sub.paid_until else None,
        "renewsOn": renews_on(sub).isoformat(),
        "renewalPlan": renewal,
        "renewalPlanName": PLANS[renewal]["name"],
        "renewalPriceCents": price_cents(renewal),
        "nextPlan": {"plan": sub.next_plan, "planName": PLANS[sub.next_plan]["name"]} if sub.next_plan in PLANS else None,
        # A paid plan that ended unpaid, shown for the Free period that followed it.
        "ended": {"plan": sub.lapsed_plan, "planName": PLANS[sub.lapsed_plan]["name"], "on": sub.lapsed_on.isoformat()}
        if ended else None,
    }
