from datetime import datetime, timedelta
from fastapi import APIRouter, Depends, HTTPException, status, Request
from sqlalchemy.orm import Session
from typing import Optional, List
import json
import re

from app.core.workspace_defaults import DEFAULT_CATEGORIES, DEFAULT_DEPARTMENTS
from app.database import get_db
from app.models.entities import Workspace, WorkspaceColumn, WorkspaceInvite, WorkspaceMember, User
from app.schemas.workspace import (
    WorkspaceCreateRequest,
    WorkspaceUpdateRequest,
    WorkspaceInviteRequest,
    WorkspaceSwitchRequest,
    WorkspaceDeleteRequest,
    ActiveWorkspacesRequest,
    MemberBrief,
    InviteBrief,
    MyInvite,
    InviteDetails,
)
from app.core.dependencies import (
    WorkspaceContext,
    find_membership,
    get_current_user,
    get_workspace_context,
    require_owner,
    require_unlocked_owner,
)
from app.core.uploads import delete_workspace_images
from app.services import fx_rate
from app.core.rate_limit import (
    limiter,
    ip_key,
    invite_key,
    WORKSPACE_CREATE_LIMIT,
    INVITE_SEND_LIMIT,
    INVITE_RESEND_PER_INVITE,
    INVITE_RESEND_TOTAL,
    INVITE_VIEW_LIMIT,
    INVITE_ACCEPT_LIMIT,
)
from app.routers.auth import user_response
from app.config import settings
from app.services.email import email_enabled, send_invite_email
from app.services.subscriptions import (
    choose_active_workspaces,
    ensure_can_create_workspace,
    get_subscription,
    sync_workspace_locks,
)
from app.services.tray import clear_tray, delete_photo_files
from app.services.usage import ensure_seat_for_invite, ensure_seat_for_join, usage_summary

router = APIRouter(prefix="/api/workspace", tags=["Workspace & Settings"])

INVITE_LIFETIME = timedelta(days=7)
_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


# ---------------------------------------------------------------------------
# Invite helpers
# ---------------------------------------------------------------------------

def _invite_status(invite: WorkspaceInvite) -> str:
    """PENDING, ACCEPTED or CANCELLED as stored, or EXPIRED once a pending invite is past its date."""
    if invite.status == "PENDING" and invite.expires_at and invite.expires_at < datetime.utcnow():
        return "EXPIRED"
    return invite.status or "PENDING"


def _inviter_name(invite: WorkspaceInvite) -> Optional[str]:
    if not invite.invited_by:
        return None
    return invite.invited_by.name or invite.invited_by.email.split("@")[0]


def _mask_email(email: str) -> str:
    """sokha@gmail.com -> s***a@gmail.com, so a forwarded link doesn't reveal who was invited."""
    local, _, domain = email.partition("@")
    if len(local) <= 2:
        return f"{local[:1]}*@{domain}"
    return f"{local[0]}***{local[-1]}@{domain}"


def _optional_user(request: Request, db: Session) -> Optional[User]:
    try:
        return get_current_user(request=request, credentials=None, db=db)
    except HTTPException:
        return None


def _invite_brief(invite: WorkspaceInvite) -> InviteBrief:
    return InviteBrief(
        id=invite.id,
        email=invite.email,
        role=invite.role or "MEMBER",
        status=invite.status or "PENDING",
        invitedBy=_inviter_name(invite),
        expiresAt=invite.expires_at,
        isExpired=_invite_status(invite) == "EXPIRED",
    )


def _email_invite(invite: WorkspaceInvite, sender: User) -> bool:
    """Emails the invite link. Failure never blocks the invite: the owner can still copy the link."""
    if not email_enabled() or not invite.workspace:
        return False
    return send_invite_email(
        to=invite.email,
        invite_id=invite.id,
        workspace_name=invite.workspace.name,
        inviter_name=sender.name or sender.email,
        inviter_email=sender.email,
        role=invite.role or "MEMBER",
        expires_at=invite.expires_at,
    )


def _sent_message(email: str, sent: bool, action: str) -> str:
    if sent:
        return f"Invite {action}. We emailed {email}."
    if email_enabled():
        return f"Invite {action}, but the email to {email} couldn't be sent. Copy the link and send it yourself."
    return f"Invite {action} for {email}. Copy the link and send it to them."


def _get_invite_or_404(db: Session, invite_id: str) -> WorkspaceInvite:
    invite = db.query(WorkspaceInvite).filter(WorkspaceInvite.id == invite_id).first()
    if not invite or not invite.workspace:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="This invite doesn't exist.")
    return invite


# ---------------------------------------------------------------------------
# Workspace settings
# ---------------------------------------------------------------------------

@router.get("")
def get_workspace(
    ctx: WorkspaceContext = Depends(get_workspace_context),
    db: Session = Depends(get_db),
):
    """Settings and columns of the workspace the user is working in."""
    ws = ctx.workspace

    # The live NBC rate (refreshed if stale); an NBC-live workspace follows it.
    nbc = fx_rate.ensure_fresh(db)
    if fx_rate.follow_nbc(db, ws, nbc):
        db.commit()
        db.refresh(ws)

    columns = db.query(WorkspaceColumn).filter(
        WorkspaceColumn.workspace_id == ws.id
    ).order_by(WorkspaceColumn.order.asc()).all()

    def safe_json_load(val: str, default: List[str]) -> List[str]:
        try:
            return json.loads(val) if val else default
        except Exception:
            return default

    return {
        "success": True,
        "workspace": {
            "id": ws.id,
            "name": ws.name,
            "ownerId": ws.owner_id,
            "locked": bool(ws.locked),
            "baseCurrency": ws.base_currency,
            "exchangeRate": ws.exchange_rate,
            "rateMode": ws.rate_mode,
            "nbcRate": fx_rate.view(nbc),
            "flagMissingTin": ws.flag_missing_tin,
            "companyTin": ws.company_tin or "",
            "vatRefundBasis": ws.vat_refund_basis,
            "companyAddress": ws.company_address or "",
            "nameKm": ws.name_km or "",
            "departments": safe_json_load(ws.departments, DEFAULT_DEPARTMENTS),
            "expenseCodes": safe_json_load(ws.expense_codes, DEFAULT_CATEGORIES),
            "projects": safe_json_load(ws.projects, ["GA-2026 General admin", "TRN-09 Staff training", "BD-2026 Business dev."]),
            "columns": [
                {
                    "id": col.id,
                    "key": col.key,
                    "label": col.label,
                    "isVisible": col.is_visible,
                    "isRequired": col.is_required,
                    "order": col.order,
                }
                for col in columns
            ],
        }
    }


@router.patch("")
def update_workspace(
    payload: WorkspaceUpdateRequest,
    ctx: WorkspaceContext = Depends(require_unlocked_owner),
    db: Session = Depends(get_db),
):
    """Updates workspace settings and column definitions (Owner only)."""
    ws = ctx.workspace

    if payload.name is not None:
        ws.name = payload.name.strip()
    if payload.baseCurrency is not None:
        ws.base_currency = payload.baseCurrency.strip().upper()
    # The rate: "NBC live" follows the NBC official rate; typing a rate means using your own.
    if payload.rateMode is not None and payload.rateMode not in fx_rate.RATE_MODES:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Unknown rate mode.")
    if payload.rateMode == fx_rate.NBC_AUTO:
        nbc = fx_rate.ensure_fresh(db)
        if nbc is not None:
            ws.rate_mode = fx_rate.NBC_AUTO
            ws.exchange_rate = nbc.rate
        elif ws.rate_mode != fx_rate.NBC_AUTO:
            # Switching to NBC live with no NBC rate to switch to (already on it: nothing to do).
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="The NBC rate can't be loaded right now. Try again in a few minutes.",
            )
    elif payload.exchangeRate is not None:
        rate = float(payload.exchangeRate)
        if not fx_rate.valid_rate(rate):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="The exchange rate must be between 1,000 and 10,000 riel per dollar.",
            )
        ws.exchange_rate = rate
        ws.rate_mode = fx_rate.MANUAL
    elif payload.rateMode == fx_rate.MANUAL:
        ws.rate_mode = fx_rate.MANUAL  # keep the current rate as your own
    if payload.flagMissingTin is not None:
        ws.flag_missing_tin = payload.flagMissingTin
    if payload.companyTin is not None:
        ws.company_tin = payload.companyTin.strip() or None
    if payload.companyAddress is not None:
        ws.company_address = payload.companyAddress.strip() or None
    if payload.nameKm is not None:
        ws.name_km = payload.nameKm.strip() or None
    if payload.departments is not None:
        ws.departments = json.dumps(payload.departments)
    if payload.expenseCodes is not None:
        ws.expense_codes = json.dumps(payload.expenseCodes)
    if payload.projects is not None:
        ws.projects = json.dumps(payload.projects)

    # Update columns visibility if provided
    if payload.columns:
        for col_update in payload.columns:
            if col_update.id:
                col = db.query(WorkspaceColumn).filter(
                    WorkspaceColumn.id == col_update.id,
                    WorkspaceColumn.workspace_id == ws.id,
                ).first()
                if col:
                    col.is_visible = col_update.isVisible

    db.commit()
    db.refresh(ws)
    return {"success": True, "message": "Workspace settings saved."}


@router.post("/create")
@limiter.limit(WORKSPACE_CREATE_LIMIT)
def create_workspace(
    request: Request,
    payload: WorkspaceCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Creates a workspace on the user's own plan, makes them its OWNER and switches to it."""
    if not payload.name or not payload.name.strip():
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Workspace name is required.")
    ensure_can_create_workspace(db, get_subscription(db, current_user.id))

    departments = payload.departments or DEFAULT_DEPARTMENTS
    categories = payload.categories or payload.expenseCodes or DEFAULT_CATEGORIES

    # A new workspace follows the NBC rate, unless a different rate was typed at setup.
    own_rate = payload.exchangeRate
    if own_rate is not None and own_rate != settings.NBC_EXCHANGE_RATE and not fx_rate.valid_rate(own_rate):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="The exchange rate must be between 1,000 and 10,000 riel per dollar.",
        )
    nbc = fx_rate.ensure_fresh(db)
    if own_rate is not None and own_rate != settings.NBC_EXCHANGE_RATE:
        rate, rate_mode = float(own_rate), fx_rate.MANUAL
    else:
        rate = nbc.rate if nbc else settings.NBC_EXCHANGE_RATE
        rate_mode = fx_rate.NBC_AUTO

    new_ws = Workspace(
        name=payload.name.strip(),
        owner_id=current_user.id,
        base_currency="USD" if payload.baseCurrency == "USD" else "KHR",
        exchange_rate=rate,
        rate_mode=rate_mode,
        flag_missing_tin=True,
        departments=json.dumps(departments),
        expense_codes=json.dumps(categories),
        projects=json.dumps(["GA-2026 General admin", "TRN-09 Staff training", "BD-2026 Business dev."]),
        company_tin=(payload.companyTin or "").strip() or None,
        company_address=(payload.companyAddress or "").strip() or None,
        name_km=(payload.nameKm or "").strip() or None,
    )
    db.add(new_ws)
    db.flush()

    # Seed Default Columns
    default_columns = [
        ("date", "Date", True, True, 1),
        ("receiptNo", "Receipt no.", True, True, 2),
        ("payee", "Payee", True, True, 3),
        ("vendorTin", "Vendor TIN", True, False, 4),
        ("description", "Description", True, True, 5),
        ("claimant", "Claimant", True, True, 6),
        ("department", "Department", True, True, 7),
        ("project", "Project / budget line", True, False, 8),
        ("expenseCode", "Expense code", True, True, 9),
        ("paymentMethod", "Payment method", True, False, 10),
        ("currency", "Currency", True, True, 11),
        ("rate", "Rate", True, True, 12),
        ("amountExclVat", "Amount excl. VAT", True, True, 13),
        ("vat", "VAT", True, True, 14),
        ("total", "Total", True, True, 15),
        ("totalBaseEquiv", "Total (KHR equiv.)", True, True, 16),
        ("status", "Status", True, True, 17),
        ("approvedBy", "Approved by", True, False, 18),
    ]

    for key, label, is_vis, is_req, ord_num in default_columns:
        db.add(WorkspaceColumn(
            workspace_id=new_ws.id,
            key=key,
            label=label,
            is_visible=is_vis,
            is_required=is_req,
            order=ord_num
        ))

    db.add(WorkspaceMember(workspace_id=new_ws.id, user_id=current_user.id, role="OWNER"))
    current_user.current_workspace_id = new_ws.id
    db.commit()
    return {"success": True, "workspace": {"id": new_ws.id, "name": new_ws.name}}


# ---------------------------------------------------------------------------
# Switching, choosing active workspaces, deleting
# ---------------------------------------------------------------------------

@router.post("/switch")
def switch_workspace(
    payload: WorkspaceSwitchRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Works in another workspace the user belongs to."""
    member = find_membership(db, current_user.id, payload.workspaceId)
    if not member:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Workspace not found.")
    current_user.current_workspace_id = member.workspace_id
    db.commit()
    return {"success": True, "user": user_response(db, current_user)}


@router.post("/active")
def set_active_workspaces(
    payload: ActiveWorkspacesRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    When the plan covers fewer workspaces than the user owns: which ones stay active.
    The rest are locked (view and export only). Once per month.
    """
    choose_active_workspaces(db, get_subscription(db, current_user.id), payload.workspaceIds)
    return {"success": True, "message": "Active workspaces updated."}


@router.post("/leave")
def leave_workspace(
    ctx: WorkspaceContext = Depends(get_workspace_context),
    db: Session = Depends(get_db),
):
    """
    Leaves the current workspace. Works in locked workspaces too. The plan owner can't
    leave (the workspace runs on their plan): they delete it instead. The user moves to
    their next workspace, or to setup if this was their only one. Their unread photos in
    this workspace's tray are deleted (nobody else can see them); their receipts stay.
    """
    ws = ctx.workspace
    if ctx.is_plan_owner:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"{ws.name} runs on your plan, so you can't leave it. Delete it from Settings instead.",
        )
    name, workspace_id = ws.name, ws.id
    unread = clear_tray(db, workspace_id, ctx.user.id)
    db.delete(ctx.member)
    ctx.user.current_workspace_id = None
    db.commit()
    delete_photo_files(db, workspace_id, unread)
    return {"success": True, "message": f"You left {name}."}


@router.delete("")
def delete_workspace(
    payload: WorkspaceDeleteRequest,
    ctx: WorkspaceContext = Depends(get_workspace_context),
    db: Session = Depends(get_db),
):
    """
    Deletes the current workspace with all its receipts and photos. Only the person whose
    plan it uses, and they must type its name. Frees a slot, so a locked workspace may unlock.
    """
    ws = ctx.workspace
    if not ctx.is_plan_owner:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Only the workspace's plan owner can delete it.")
    if (payload.confirmName or "").strip() != ws.name.strip():
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Type the workspace name exactly to confirm.")

    workspace_id, name = ws.id, ws.name
    db.query(User).filter(User.current_workspace_id == workspace_id).update(
        {User.current_workspace_id: None}, synchronize_session=False
    )
    db.delete(ws)
    db.flush()
    sync_workspace_locks(db, get_subscription(db, ctx.user.id))
    db.commit()
    delete_workspace_images(workspace_id)
    return {"success": True, "message": f"{name} was deleted."}


# ---------------------------------------------------------------------------
# Plan usage
# ---------------------------------------------------------------------------

@router.get("/usage")
def get_usage(
    ctx: WorkspaceContext = Depends(get_workspace_context),
    db: Session = Depends(get_db),
):
    """This month's receipts (shared by the owner's workspaces) and this workspace's seats."""
    return {"success": True, "usage": usage_summary(db, ctx.workspace, ctx.user.id)}


# ---------------------------------------------------------------------------
# Invites (email only: the invited Google email must match to join)
# ---------------------------------------------------------------------------

@router.post("/invite")
@limiter.limit(INVITE_SEND_LIMIT)  # sends an email
def invite_by_email(
    request: Request,
    payload: WorkspaceInviteRequest,
    ctx: WorkspaceContext = Depends(require_unlocked_owner),
    db: Session = Depends(get_db),
):
    """Creates (or refreshes) a pending invite for an email address. Owners only."""
    current_user, workspace = ctx.user, ctx.workspace

    email = payload.email.lower().strip()
    if not _EMAIL_RE.match(email):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Please enter a valid email address.")
    if email == current_user.email.lower():
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="You're already in this workspace.")

    already_member = db.query(WorkspaceMember).join(User, WorkspaceMember.user_id == User.id).filter(
        User.email == email,
        WorkspaceMember.workspace_id == workspace.id,
    ).first()
    if already_member:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=f"{email} is already a member of this workspace.")

    role = "OWNER" if payload.role == "OWNER" else "MEMBER"
    invite = db.query(WorkspaceInvite).filter(
        WorkspaceInvite.workspace_id == workspace.id,
        WorkspaceInvite.email == email,
    ).first()

    # A still-pending invite already holds its seat; anything else needs a free one.
    holds_seat = bool(invite and _invite_status(invite) == "PENDING")
    ensure_seat_for_invite(db, workspace, exclude_invite_id=invite.id if holds_seat else None)

    if invite:
        # One invite per email per workspace: re-inviting reopens it with a fresh 7 days.
        invite.role = role
        invite.status = "PENDING"
        invite.invited_by_id = current_user.id
        invite.expires_at = datetime.utcnow() + INVITE_LIFETIME
    else:
        invite = WorkspaceInvite(
            workspace_id=workspace.id,
            email=email,
            role=role,
            status="PENDING",
            invited_by_id=current_user.id,
            expires_at=datetime.utcnow() + INVITE_LIFETIME,
        )
        db.add(invite)

    db.commit()
    db.refresh(invite)
    sent = _email_invite(invite, current_user)
    return {
        "success": True,
        "message": _sent_message(email, sent, "created"),
        "emailSent": sent,
        "invite": _invite_brief(invite),
    }


@router.get("/invites/mine")
def list_my_invites(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Pending, unexpired invites addressed to the signed-in user's email, for workspaces they aren't in yet."""
    joined = {m.workspace_id for m in current_user.memberships}
    invites = db.query(WorkspaceInvite).filter(
        WorkspaceInvite.email == current_user.email.lower(),
        WorkspaceInvite.status == "PENDING",
    ).order_by(WorkspaceInvite.created_at.desc()).all()

    return {
        "success": True,
        "invites": [
            MyInvite(
                id=i.id,
                workspaceName=i.workspace.name,
                invitedBy=_inviter_name(i),
                role=i.role or "MEMBER",
                expiresAt=i.expires_at,
            )
            for i in invites
            if i.workspace and _invite_status(i) == "PENDING" and i.workspace_id not in joined
        ],
    }


@router.get("/invites/{invite_id}")
@limiter.limit(INVITE_VIEW_LIMIT, key_func=ip_key)
def get_invite(invite_id: str, request: Request, db: Session = Depends(get_db)):
    """
    Details for the /join/<id> page. Works signed out too (the id is an unguessable UUID),
    but only the invited person sees the full email address.
    """
    invite = _get_invite_or_404(db, invite_id)
    viewer = _optional_user(request, db)
    email_matches = bool(viewer and viewer.email.lower() == invite.email.lower())

    return {
        "success": True,
        "invite": InviteDetails(
            id=invite.id,
            workspaceName=invite.workspace.name,
            invitedBy=_inviter_name(invite),
            email=invite.email if email_matches else _mask_email(invite.email),
            status=_invite_status(invite),
            expiresAt=invite.expires_at,
            signedIn=viewer is not None,
            emailMatches=email_matches,
            isMember=bool(viewer and find_membership(db, viewer.id, invite.workspace_id)),
            viewerEmail=viewer.email if viewer else None,
        ),
    }


@router.post("/invites/{invite_id}/accept")
@limiter.limit(INVITE_ACCEPT_LIMIT)
def accept_invite(
    invite_id: str,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Joins the invited workspace and switches to it. The signed-in Google email must match the invite."""
    invite = _get_invite_or_404(db, invite_id)

    if current_user.email.lower() != invite.email.lower():
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="This invite was sent to a different email address.")

    if find_membership(db, current_user.id, invite.workspace_id):
        current_user.current_workspace_id = invite.workspace_id
        db.commit()
        return {"success": True, "message": f"You're already a member of {invite.workspace.name}."}

    invite_status = _invite_status(invite)
    if invite_status == "EXPIRED":
        raise HTTPException(status_code=status.HTTP_410_GONE, detail="This invite has expired. Ask the owner to send a new one.")
    if invite_status == "CANCELLED":
        raise HTTPException(status_code=status.HTTP_410_GONE, detail="This invite was cancelled by the workspace owner.")
    if invite_status == "ACCEPTED":
        raise HTTPException(status_code=status.HTTP_410_GONE, detail="This invite has already been used.")

    ensure_seat_for_join(db, invite.workspace)

    db.add(WorkspaceMember(
        workspace_id=invite.workspace_id,
        user_id=current_user.id,
        role="OWNER" if invite.role == "OWNER" else "MEMBER",
    ))
    current_user.current_workspace_id = invite.workspace_id
    invite.status = "ACCEPTED"
    db.commit()
    return {"success": True, "message": f"You joined {invite.workspace.name}!"}


@router.post("/invites/{invite_id}/resend")
@limiter.limit(INVITE_RESEND_PER_INVITE, key_func=invite_key)  # 2-minute cooldown per invite
@limiter.limit(INVITE_RESEND_TOTAL)  # sends an email
def resend_invite(
    invite_id: str,
    request: Request,
    ctx: WorkspaceContext = Depends(require_unlocked_owner),
    db: Session = Depends(get_db),
):
    """Reopens an invite with a fresh 7 days (Owner only)."""
    current_user = ctx.user
    invite = db.query(WorkspaceInvite).filter(
        WorkspaceInvite.id == invite_id,
        WorkspaceInvite.workspace_id == ctx.workspace.id,
    ).first()
    if not invite:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Invite not found.")
    if invite.status == "ACCEPTED":
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="This invite has already been accepted.")

    if _invite_status(invite) != "PENDING":
        ensure_seat_for_invite(db, invite.workspace)

    invite.status = "PENDING"
    invite.invited_by_id = current_user.id
    invite.expires_at = datetime.utcnow() + INVITE_LIFETIME
    db.commit()
    db.refresh(invite)
    sent = _email_invite(invite, current_user)
    return {
        "success": True,
        "message": _sent_message(invite.email, sent, "renewed for 7 days"),
        "emailSent": sent,
        "invite": _invite_brief(invite),
    }


# ---------------------------------------------------------------------------
# Members
# ---------------------------------------------------------------------------

@router.get("/members")
def get_members(
    ctx: WorkspaceContext = Depends(get_workspace_context),
    db: Session = Depends(get_db),
):
    """Workspace members, plus pending invites for owners."""
    ws = ctx.workspace
    members = db.query(WorkspaceMember).filter(
        WorkspaceMember.workspace_id == ws.id
    ).order_by(WorkspaceMember.created_at.asc(), WorkspaceMember.id.asc()).all()

    invites: List[WorkspaceInvite] = []
    if ctx.is_owner:
        invites = db.query(WorkspaceInvite).filter(
            WorkspaceInvite.workspace_id == ws.id,
            WorkspaceInvite.status == "PENDING",
        ).order_by(WorkspaceInvite.created_at.desc()).all()

    return {
        "success": True,
        "members": [
            MemberBrief(
                id=m.user.id,
                name=m.user.name,
                email=m.user.email,
                image=m.user.image,
                role=m.role,
                department=m.department,
                isPlanOwner=m.user_id == ws.owner_id,
            )
            for m in members
        ],
        "invites": [_invite_brief(i) for i in invites],
        "workspaceName": ws.name,
    }


@router.delete("/members")
async def remove_member(
    request: Request,
    ctx: WorkspaceContext = Depends(require_owner),
    db: Session = Depends(get_db),
):
    """
    Removes a team member or cancels an invite (Owner only). Works in locked workspaces too.
    A removed member's unread photos in their tray here are deleted; their receipts stay.
    """
    current_user, ws = ctx.user, ctx.workspace
    body = await request.json()
    member_id = body.get("memberId")
    invite_id = body.get("inviteId")

    if invite_id:
        invite = db.query(WorkspaceInvite).filter(
            WorkspaceInvite.id == invite_id,
            WorkspaceInvite.workspace_id == ws.id,
        ).first()
        if invite and invite.status == "PENDING":
            # Keep the row so the link can say "cancelled" instead of "not found".
            invite.status = "CANCELLED"
            db.commit()
        return {"success": True, "message": "Invite cancelled."}

    if member_id:
        if member_id == current_user.id:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Cannot remove yourself as owner.")
        if member_id == ws.owner_id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="The workspace's plan owner can't be removed.",
            )

        member = find_membership(db, member_id, ws.id)
        if member:
            unread = clear_tray(db, ws.id, member_id)
            db.delete(member)
            db.query(User).filter(User.id == member_id, User.current_workspace_id == ws.id).update(
                {User.current_workspace_id: None}, synchronize_session=False
            )
            db.commit()
            delete_photo_files(db, ws.id, unread)
        return {"success": True, "message": "Member removed."}

    raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Missing memberId or inviteId.")
