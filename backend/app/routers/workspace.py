from fastapi import APIRouter, Depends, HTTPException, status, Request, Response
from sqlalchemy.orm import Session
from typing import Optional, List, Dict, Any
import json
import random

from app.database import get_db
from app.models.entities import Workspace, WorkspaceColumn, WorkspaceInvite, User
from app.schemas.workspace import (
    WorkspaceCreateRequest,
    WorkspaceUpdateRequest,
    WorkspaceInviteRequest,
    MemberBrief,
    InviteBrief,
)
from app.core.dependencies import get_current_user, require_owner
from app.core.security import create_access_token
from app.config import settings

router = APIRouter(prefix="/api/workspace", tags=["Workspace & Settings"])


@router.get("")
def get_workspace(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Retrieves the active workspace settings and dynamic columns."""
    if not current_user.workspace_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User has no active workspace.")

    ws = db.query(Workspace).filter(Workspace.id == current_user.workspace_id).first()
    if not ws:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Workspace not found.")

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
            "baseCurrency": ws.base_currency,
            "exchangeRate": ws.exchange_rate,
            "rateMode": ws.rate_mode,
            "flagMissingTin": ws.flag_missing_tin,
            "inviteCode": ws.invite_code,
            "departments": safe_json_load(ws.departments, ["Administration", "Sales", "Engineering", "Operations"]),
            "expenseCodes": safe_json_load(ws.expense_codes, ["Meals", "Transport", "Office supplies", "Utilities", "Other"]),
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
    current_user: User = Depends(require_owner),
    db: Session = Depends(get_db),
):
    """Updates workspace settings and column definitions (Owner only)."""
    ws = db.query(Workspace).filter(Workspace.id == current_user.workspace_id).first()
    if not ws:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Workspace not found.")

    if payload.name is not None:
        ws.name = payload.name.strip()
    if payload.baseCurrency is not None:
        ws.base_currency = payload.baseCurrency.strip().upper()
    if payload.exchangeRate is not None:
        ws.exchange_rate = float(payload.exchangeRate)
    if payload.rateMode is not None:
        ws.rate_mode = payload.rateMode
    if payload.flagMissingTin is not None:
        ws.flag_missing_tin = payload.flagMissingTin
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
def create_workspace(
    payload: WorkspaceCreateRequest,
    response: Response,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Creates a new workspace and sets current user as OWNER."""
    if not payload.name or not payload.name.strip():
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Workspace name is required.")

    invite_code = f"KOM-{random.randint(1000, 9999)}"

    departments = payload.departments or ["Administration", "Sales & Marketing", "Engineering & IT", "Operations", "Finance & Accounting"]
    categories = payload.categories or payload.expenseCodes or ["Meals & Dining", "Transport & Fuel", "Office Supplies", "Utilities & Internet", "Lodging & Travel"]

    new_ws = Workspace(
        name=payload.name.strip(),
        owner_id=current_user.id,
        base_currency="USD" if payload.baseCurrency == "USD" else "KHR",
        exchange_rate=payload.exchangeRate or settings.NBC_EXCHANGE_RATE,
        rate_mode="NBC_AUTO",
        flag_missing_tin=True,
        invite_code=invite_code,
        departments=json.dumps(departments),
        expense_codes=json.dumps(categories),
        projects=json.dumps(["GA-2026 General admin", "TRN-09 Staff training", "BD-2026 Business dev."]),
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

    # Update current user role to OWNER
    current_user.workspace_id = new_ws.id
    current_user.role = "OWNER"
    db.commit()

    # Update session token
    session_payload = {
        "userId": current_user.id,
        "email": current_user.email,
        "name": current_user.name,
        "role": "OWNER",
        "workspaceId": new_ws.id,
        "workspaceName": new_ws.name,
        "department": current_user.department,
    }
    token = create_access_token(session_payload)

    response.set_cookie(
        key=settings.COOKIE_NAME,
        value=token,
        httponly=True,
        secure=settings.ENVIRONMENT == "production",
        samesite="lax",
        max_age=30 * 24 * 60 * 60,
        path="/",
    )

    return {"success": True, "workspace": {"id": new_ws.id, "name": new_ws.name, "inviteCode": new_ws.invite_code}}


@router.post("/invite")
def invite_or_join(
    payload: WorkspaceInviteRequest,
    response: Response,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Handles two flows:
    1. Joining a workspace using an invite code (if payload.inviteCode).
    2. Inviting a colleague to the current workspace by email (if payload.email).
    """
    # 1. Join via invite code
    if payload.inviteCode:
        code = payload.inviteCode.strip().upper()
        target_ws = db.query(Workspace).filter(Workspace.invite_code == code).first()
        if not target_ws:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Invalid invite code: {code}")

        current_user.workspace_id = target_ws.id
        current_user.role = "MEMBER"
        db.commit()

        session_payload = {
            "userId": current_user.id,
            "email": current_user.email,
            "name": current_user.name,
            "role": "MEMBER",
            "workspaceId": target_ws.id,
            "workspaceName": target_ws.name,
            "department": current_user.department,
        }
        token = create_access_token(session_payload)

        response.set_cookie(
            key=settings.COOKIE_NAME,
            value=token,
            httponly=True,
            secure=settings.ENVIRONMENT == "production",
            samesite="lax",
            max_age=30 * 24 * 60 * 60,
            path="/",
        )
        return {"success": True, "message": f"Successfully joined {target_ws.name}!"}

    # 2. Invite member by email
    if not current_user.workspace_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Must belong to a workspace to invite.")

    if not payload.email:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Email is required.")

    clean_email = payload.email.lower().strip()
    target_role = "OWNER" if payload.role == "OWNER" else "MEMBER"

    # Check if user already exists
    existing_user = db.query(User).filter(User.email == clean_email).first()

    existing_invite = db.query(WorkspaceInvite).filter(
        WorkspaceInvite.workspace_id == current_user.workspace_id,
        WorkspaceInvite.email == clean_email,
    ).first()

    if not existing_invite:
        db.add(WorkspaceInvite(
            workspace_id=current_user.workspace_id,
            email=clean_email,
            role=target_role,
            status="ACCEPTED" if existing_user else "PENDING",
        ))

    if existing_user and (not existing_user.workspace_id or existing_user.workspace_id == current_user.workspace_id):
        existing_user.workspace_id = current_user.workspace_id
        existing_user.role = target_role

    db.commit()
    return {"success": True, "message": f"User {clean_email} invited as {target_role}!"}


@router.get("/members")
def get_members(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Retrieves all workspace members and pending invites."""
    if not current_user.workspace_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="No active workspace.")

    members = db.query(User).filter(
        User.workspace_id == current_user.workspace_id
    ).order_by(User.created_at.asc()).all()

    invites = db.query(WorkspaceInvite).filter(
        WorkspaceInvite.workspace_id == current_user.workspace_id,
        WorkspaceInvite.status == "PENDING",
    ).order_by(WorkspaceInvite.created_at.desc()).all()

    ws = db.query(Workspace).filter(Workspace.id == current_user.workspace_id).first()

    return {
        "success": True,
        "members": [
            MemberBrief(
                id=m.id,
                name=m.name,
                email=m.email,
                image=m.image,
                role=m.role,
                department=m.department,
            )
            for m in members
        ],
        "invites": [
            InviteBrief(
                id=i.id,
                email=i.email,
                role=i.role,
                status=i.status,
            )
            for i in invites
        ],
        "inviteCode": ws.invite_code if ws else None,
        "workspaceName": ws.name if ws else None,
    }


@router.delete("/members")
async def remove_member(
    request: Request,
    current_user: User = Depends(require_owner),
    db: Session = Depends(get_db),
):
    """Removes a team member or cancels an invite (Owner only)."""
    body = await request.json()
    member_id = body.get("memberId")
    invite_id = body.get("inviteId")

    if invite_id:
        invite = db.query(WorkspaceInvite).filter(
            WorkspaceInvite.id == invite_id,
            WorkspaceInvite.workspace_id == current_user.workspace_id,
        ).first()
        if invite:
            db.delete(invite)
            db.commit()
        return {"success": True, "message": "Invite cancelled."}

    if member_id:
        if member_id == current_user.id:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Cannot remove yourself as owner.")

        member = db.query(User).filter(
            User.id == member_id,
            User.workspace_id == current_user.workspace_id,
        ).first()
        if member:
            member.workspace_id = None
            member.role = "MEMBER"
            db.commit()
        return {"success": True, "message": "Member removed."}

    raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Missing memberId or inviteId.")
