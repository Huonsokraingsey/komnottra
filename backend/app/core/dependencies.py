from dataclasses import dataclass
from fastapi import Depends, HTTPException, status, Request
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from sqlalchemy.orm import Session
from typing import Optional
from app.database import get_db
from app.models.entities import User, Workspace, WorkspaceMember
from app.services.subscriptions import ensure_unlocked, get_subscription
from app.core.security import decode_access_token
from app.config import settings

# Optional HTTPBearer so we can fallback to checking Cookie
security_scheme = HTTPBearer(auto_error=False)


def get_current_user(
    request: Request,
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(security_scheme),
    db: Session = Depends(get_db)
) -> User:
    """
    Extracts and authenticates the user from:
    1. Authorization: Bearer <JWT>
    2. HTTP-only Cookie: komnottra_session
    """
    token: Optional[str] = None

    if credentials and hasattr(credentials, "credentials") and credentials.credentials:
        token = credentials.credentials
    else:
        # Fallback to cookie
        token = request.cookies.get(settings.COOKIE_NAME)

    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required. Please sign in.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    payload = decode_access_token(token)
    if not payload:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid, expired, or malformed session token.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    user_id = payload.get("userId") or payload.get("sub")
    if not user_id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session payload missing user identifier.",
        )

    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User not found or account deactivated.",
        )

    return user


def is_admin(user: Optional[User]) -> bool:
    """True for the people listed in ADMIN_EMAILS (Komnottra staff, not workspace owners)."""
    if user is None or not user.email:
        return False
    allowed = {e.strip().lower() for e in (settings.ADMIN_EMAILS or "").split(",") if e.strip()}
    return user.email.strip().lower() in allowed


def require_admin(current_user: User = Depends(get_current_user)) -> User:
    """
    The admin page and its API. Signed out: 401 like everywhere else. Signed in but not an
    admin: 404, so the admin area doesn't appear to exist at all.
    """
    if not is_admin(current_user):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Not Found")
    return current_user


def find_membership(db: Session, user_id: str, workspace_id: Optional[str]) -> Optional[WorkspaceMember]:
    if not workspace_id:
        return None
    return db.query(WorkspaceMember).filter(
        WorkspaceMember.user_id == user_id,
        WorkspaceMember.workspace_id == workspace_id,
    ).first()


def resolve_current_membership(db: Session, user: User) -> Optional[WorkspaceMember]:
    """
    The workspace the user is working in: the one they last switched to if they're
    still a member, otherwise their oldest membership (which then becomes current).
    None when they aren't in any workspace yet.
    """
    member = find_membership(db, user.id, user.current_workspace_id)
    if member:
        return member
    member = (
        db.query(WorkspaceMember)
        .filter(WorkspaceMember.user_id == user.id)
        .order_by(WorkspaceMember.created_at.asc(), WorkspaceMember.id.asc())
        .first()
    )
    new_current = member.workspace_id if member else None
    if user.current_workspace_id != new_current:
        user.current_workspace_id = new_current
        db.commit()
    return member


@dataclass
class WorkspaceContext:
    """Who is asking, which workspace they're working in, and their role there."""
    user: User
    workspace: Workspace
    member: WorkspaceMember

    @property
    def role(self) -> str:
        return self.member.role or "MEMBER"

    @property
    def is_owner(self) -> bool:
        """OWNER role in this workspace (approve receipts, manage the team and settings)."""
        return self.role == "OWNER"

    @property
    def is_plan_owner(self) -> bool:
        """The account whose plan this workspace uses (choose active workspaces, delete it)."""
        return self.workspace.owner_id == self.user.id


def get_workspace_context(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> WorkspaceContext:
    """
    Every workspace endpoint goes through here. Access comes only from a membership row,
    never from anything the browser sends. A downgrade that has come due is applied
    first, so a workspace that should be locked already is.
    """
    member = resolve_current_membership(db, current_user)
    if not member:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Create or join a workspace first.",
        )
    get_subscription(db, member.workspace.owner_id)
    db.refresh(member.workspace)
    return WorkspaceContext(user=current_user, workspace=member.workspace, member=member)


def require_owner(ctx: WorkspaceContext = Depends(get_workspace_context)) -> WorkspaceContext:
    """Only people with the OWNER role in the current workspace."""
    if not ctx.is_owner:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only workspace owners can do this.",
        )
    return ctx


def require_unlocked(ctx: WorkspaceContext = Depends(get_workspace_context)) -> WorkspaceContext:
    """For anything that adds or changes data. Locked workspaces stay viewable and exportable."""
    ensure_unlocked(ctx.workspace)
    return ctx


def require_unlocked_owner(ctx: WorkspaceContext = Depends(require_owner)) -> WorkspaceContext:
    ensure_unlocked(ctx.workspace)
    return ctx
