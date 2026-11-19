import logging
from typing import Optional
from urllib.parse import urlencode

import httpx
from fastapi import APIRouter, Depends, HTTPException, status, Response, Request
from google.auth.transport import requests as google_requests
from google.oauth2 import id_token as google_id_token
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.entities import User, WorkspaceMember
from app.schemas.auth import (
    AuthResponse,
    GoogleAuthorizeUrlRequest,
    GoogleAuthorizeUrlResponse,
    GoogleCallbackRequest,
    UserResponse,
    WorkspaceBrief,
)
from app.core.security import create_access_token
from app.core.dependencies import get_current_user, is_admin, resolve_current_membership
from app.services.subscriptions import get_subscription
from app.core.rate_limit import limiter, ip_key, SIGN_IN_LIMIT
from app.config import settings

router = APIRouter(prefix="/api/auth", tags=["Authentication"])
logger = logging.getLogger("komnottra.auth")

GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token"
_google_transport = google_requests.Request()


def _require_google_config() -> None:
    if not settings.GOOGLE_CLIENT_ID or not settings.GOOGLE_CLIENT_SECRET:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="google_not_configured",
        )


def user_response(db: Session, user: User) -> UserResponse:
    """The user, the workspace they're working in now (and their role there), and all their workspaces."""
    current = resolve_current_membership(db, user)
    memberships = (
        db.query(WorkspaceMember)
        .filter(WorkspaceMember.user_id == user.id)
        .order_by(WorkspaceMember.created_at.asc(), WorkspaceMember.id.asc())
        .all()
    )
    # Apply any downgrade that has come due, so the locked flags below are current.
    for owner_id in {m.workspace.owner_id for m in memberships}:
        get_subscription(db, owner_id)
    ws = current.workspace if current else None
    return UserResponse(
        userId=user.id,
        email=user.email,
        name=user.name or user.email.split("@")[0],
        role=current.role if current else None,
        department=current.department if current else None,
        workspaceId=ws.id if ws else None,
        workspaceName=ws.name if ws else None,
        workspaceLocked=bool(ws and ws.locked),
        isPlanOwner=bool(ws and ws.owner_id == user.id),
        isAdmin=is_admin(user),
        workspaces=[
            WorkspaceBrief(
                id=m.workspace.id,
                name=m.workspace.name,
                role=m.role,
                locked=bool(m.workspace.locked),
                isPlanOwner=m.workspace.owner_id == user.id,
            )
            for m in memberships
        ],
    )


def set_session_cookie(response: Response, user: User) -> None:
    """
    Issue the session token at sign-in. It only says who the user is: their workspaces
    and roles are read from the database on every request, so they're never stale.
    """
    token = create_access_token({"userId": user.id, "email": user.email})
    response.set_cookie(
        key=settings.COOKIE_NAME,
        value=token,
        httponly=True,
        secure=settings.ENVIRONMENT == "production",
        samesite="lax",
        max_age=30 * 24 * 60 * 60,  # 30 days
        path="/",
    )


@router.post("/google/authorize-url", response_model=GoogleAuthorizeUrlResponse)
@limiter.limit(SIGN_IN_LIMIT, key_func=ip_key)
def google_authorize_url(request: Request, payload: GoogleAuthorizeUrlRequest):
    """Builds the Google consent-screen URL. Called by the BFF, which owns the `state` cookie."""
    _require_google_config()
    params = {
        "client_id": settings.GOOGLE_CLIENT_ID,
        "redirect_uri": payload.redirect_uri,
        "response_type": "code",
        "scope": "openid email profile",
        "state": payload.state,
        "prompt": "select_account",
    }
    return GoogleAuthorizeUrlResponse(url=f"{GOOGLE_AUTH_URL}?{urlencode(params)}")


@router.post("/google", response_model=AuthResponse)
@limiter.limit(SIGN_IN_LIMIT, key_func=ip_key)
def google_sign_in(
    request: Request, payload: GoogleCallbackRequest, response: Response, db: Session = Depends(get_db)
):
    """
    Exchanges Google's one-time authorization code for an ID token, verifies it,
    then finds or creates the user and sets the session cookie.
    """
    _require_google_config()

    # 1. Exchange the code with Google (server-to-server; uses the client secret)
    try:
        token_res = httpx.post(
            GOOGLE_TOKEN_URL,
            data={
                "code": payload.code,
                "client_id": settings.GOOGLE_CLIENT_ID,
                "client_secret": settings.GOOGLE_CLIENT_SECRET,
                "redirect_uri": payload.redirect_uri,
                "grant_type": "authorization_code",
            },
            timeout=10.0,
        )
    except httpx.HTTPError as exc:
        logger.error("Google token exchange failed: %s", exc)
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail="google_unreachable")

    if token_res.status_code != 200:
        logger.warning("Google rejected authorization code: %s", token_res.text[:300])
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="google_code_invalid")

    raw_id_token = token_res.json().get("id_token")
    if not raw_id_token:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="google_code_invalid")

    # 2. Verify the ID token: Google signature, audience = our client ID, issuer, expiry
    try:
        claims = google_id_token.verify_oauth2_token(
            raw_id_token, _google_transport, settings.GOOGLE_CLIENT_ID, clock_skew_in_seconds=10
        )
    except ValueError as exc:
        logger.warning("Invalid Google ID token: %s", exc)
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="google_token_invalid")

    email = (claims.get("email") or "").lower().strip()
    if not email or not claims.get("email_verified"):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="google_email_unverified")

    # 3. Find or create the user
    user: Optional[User] = db.query(User).filter(User.email == email).first()
    if not user:
        user = User(
            email=email,
            name=claims.get("name") or email.split("@")[0],
            image=claims.get("picture"),
        )
        db.add(user)
        db.flush()
    else:
        if not user.name and claims.get("name"):
            user.name = claims["name"]
        if claims.get("picture"):
            user.image = claims["picture"]

    db.commit()
    db.refresh(user)

    # Users without a workspace land in onboarding, where they create a workspace
    # or accept a pending invite. Joining is always an explicit click, never automatic.
    set_session_cookie(response, user)
    return AuthResponse(success=True, user=user_response(db, user))


@router.get("/me", response_model=AuthResponse)
def get_me(request: Request, db: Session = Depends(get_db)):
    try:
        user = get_current_user(request=request, credentials=None, db=db)
        return AuthResponse(success=True, user=user_response(db, user))
    except HTTPException:
        return AuthResponse(success=True, user=None)


@router.post("/logout")
def logout(response: Response):
    response.delete_cookie(
        key=settings.COOKIE_NAME,
        path="/",
    )
    return {"success": True, "message": "Logged out successfully"}
