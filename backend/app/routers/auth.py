from fastapi import APIRouter, Depends, HTTPException, status, Response, Request
from sqlalchemy.orm import Session
from typing import Optional
from app.database import get_db
from app.models.entities import User, Workspace, WorkspaceColumn
from app.schemas.auth import UserLoginRequest, UserRegisterRequest, AuthResponse, UserResponse
from app.core.security import verify_password, hash_password, create_access_token
from app.core.dependencies import get_current_user
from app.config import settings

router = APIRouter(prefix="/api/auth", tags=["Authentication"])


@router.post("/login", response_model=AuthResponse)
def login(payload: UserLoginRequest, response: Response, db: Session = Depends(get_db)):
    user: Optional[User] = None

    if payload.demoUser:
        # Fast 1-click login for presentations/judges
        target = payload.demoUser.strip()
        user = db.query(User).filter(
            (User.email == target) | (User.role == target.upper())
        ).first()
    else:
        if not payload.email or not payload.password:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Email and password are required."
            )
        clean_email = payload.email.lower().strip()
        user = db.query(User).filter(User.email == clean_email).first()

        if not user or not user.password_hash or not verify_password(payload.password, user.password_hash):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid email or password."
            )

    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User not found."
        )

    session_payload = {
        "userId": user.id,
        "email": user.email,
        "name": user.name or user.email.split("@")[0],
        "role": user.role,
        "workspaceId": user.workspace_id,
        "workspaceName": user.workspace.name if user.workspace else None,
        "department": user.department,
    }

    token = create_access_token(session_payload)

    # Set HTTP-only Cookie
    response.set_cookie(
        key=settings.COOKIE_NAME,
        value=token,
        httponly=True,
        secure=settings.ENVIRONMENT == "production",
        samesite="lax",
        max_age=30 * 24 * 60 * 60,  # 30 days
        path="/",
    )

    user_resp = UserResponse(
        userId=user.id,
        email=user.email,
        name=user.name or user.email.split("@")[0],
        role=user.role,
        department=user.department,
        workspaceId=user.workspace_id,
        workspaceName=user.workspace.name if user.workspace else None,
        inviteCode=user.workspace.invite_code if user.workspace else None,
    )

    return AuthResponse(success=True, user=user_resp)


@router.post("/register", response_model=AuthResponse)
def register(payload: UserRegisterRequest, response: Response, db: Session = Depends(get_db)):
    clean_email = payload.email.lower().strip()
    existing = db.query(User).filter(User.email == clean_email).first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists."
        )

    target_workspace_id = None
    target_workspace_name = None
    user_role = "OWNER" if payload.role == "OWNER" else "MEMBER"

    if payload.inviteCode:
        ws = db.query(Workspace).filter(Workspace.invite_code == payload.inviteCode.strip().upper()).first()
        if not ws:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Invalid Workspace Invite Code: {payload.inviteCode}"
            )
        target_workspace_id = ws.id
        target_workspace_name = ws.name
    elif user_role == "OWNER":
        # Create brand-new workspace for this owner
        new_ws = Workspace(
            name=payload.companyName or f"{payload.name}'s Company",
            base_currency="KHR",
            exchange_rate=settings.NBC_EXCHANGE_RATE,
            rate_mode="NBC_AUTO",
            flag_missing_tin=True,
            invite_code=f"KOM-{1000 + int(hash(clean_email) % 9000)}",
        )
        db.add(new_ws)
        db.flush()

        # Create Default Workspace Columns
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

        target_workspace_id = new_ws.id
        target_workspace_name = new_ws.name
    else:
        # Default workspace
        default_ws = db.query(Workspace).first()
        if default_ws:
            target_workspace_id = default_ws.id
            target_workspace_name = default_ws.name

    new_user = User(
        name=payload.name.strip(),
        email=clean_email,
        password_hash=hash_password(payload.password),
        role=user_role,
        department=payload.department.strip() if payload.department else None,
        workspace_id=target_workspace_id,
    )
    db.add(new_user)
    db.commit()
    db.refresh(new_user)

    session_payload = {
        "userId": new_user.id,
        "email": new_user.email,
        "name": new_user.name,
        "role": new_user.role,
        "workspaceId": target_workspace_id,
        "workspaceName": target_workspace_name,
        "department": new_user.department,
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

    user_resp = UserResponse(
        userId=new_user.id,
        email=new_user.email,
        name=new_user.name,
        role=new_user.role,
        department=new_user.department,
        workspaceId=target_workspace_id,
        workspaceName=target_workspace_name,
        inviteCode=new_user.workspace.invite_code if new_user.workspace else None,
    )

    return AuthResponse(success=True, user=user_resp)


@router.get("/me", response_model=AuthResponse)
def get_me(request: Request, db: Session = Depends(get_db)):
    try:
        user = get_current_user(request=request, credentials=None, db=db)
        return AuthResponse(
            success=True,
            user=UserResponse(
                userId=user.id,
                email=user.email,
                name=user.name or user.email.split("@")[0],
                role=user.role,
                department=user.department,
                workspaceId=user.workspace_id,
                workspaceName=user.workspace.name if user.workspace else None,
                inviteCode=user.workspace.invite_code if user.workspace else None,
            )
        )
    except HTTPException:
        return AuthResponse(success=True, user=None)


@router.post("/logout")
def logout(response: Response):
    response.delete_cookie(
        key=settings.COOKIE_NAME,
        path="/",
    )
    return {"success": True, "message": "Logged out successfully"}
