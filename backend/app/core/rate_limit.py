"""
Rate limiting (abuse protection), shared by all API workers through Redis.

Who is counted:
- Signed-in requests are counted per user (user id from the session token).
- Signed-out requests are counted per visitor IP. Browsers never reach FastAPI
  directly: the Next.js BFF forwards the visitor's real IP in X-Forwarded-For.
  That header is trusted because the API is only reachable from the frontend
  container (its port is bound to localhost, never published to the internet).

If Redis is unreachable, requests are allowed through and a warning is logged:
a short gap in rate limiting is better than an outage.
"""
import logging
import math
import time
from types import SimpleNamespace
from typing import Optional

from fastapi import Request
from fastapi.responses import JSONResponse
from limits import parse as parse_limit
from slowapi import Limiter
from slowapi.errors import RateLimitExceeded

from app.config import settings
from app.core.security import decode_access_token

logger = logging.getLogger("komnottra.ratelimit")

# Limits (see the endpoint decorators). Kept here so they're easy to review and tune.
GLOBAL_LIMIT = "120/minute"            # safety net: all endpoints combined, per user
SCAN_LIMIT = "20/minute;200/hour"      # every read is a paid Gemini call
UPLOAD_LIMIT = "60/minute;600/hour"    # photos into the tray (stored, not read)
SIGN_IN_LIMIT = "30/minute"            # Google sign-in, per IP (offices / mobile carriers share IPs)
INVITE_SEND_LIMIT = "20/hour"          # sends an email
INVITE_RESEND_PER_INVITE = "1/2minutes;5/hour"  # cooldown per invite (sends an email)
INVITE_RESEND_TOTAL = "20/hour"
INVITE_VIEW_LIMIT = "20/minute"        # /join/<id> page, per IP
INVITE_ACCEPT_LIMIT = "10/minute"
WORKSPACE_CREATE_LIMIT = "5/hour"
VERIFY_LIMIT = "30/minute"               # supplier check through CamDX
CHECKOUT_LIMIT = "10/minute;60/hour"     # each one asks the payment provider for a QR
CAMDX_DATA_LIMIT = "30/minute"           # e-invoices, prices, passport: each one asks CamDX
PROVIDER_LIMIT = "30/minute"             # a lender reading a credit passport, per caller IP


def client_ip(request: Request) -> str:
    """The visitor's IP: first entry of X-Forwarded-For (set by the BFF), else the socket peer."""
    forwarded = request.headers.get("x-forwarded-for", "")
    first = forwarded.split(",")[0].strip()
    if first:
        return first
    return request.client.host if request.client else "unknown"


def _session_user_id(request: Request) -> Optional[str]:
    """User id from the session token (Bearer header or cookie). No database lookup."""
    token = None
    auth = request.headers.get("authorization", "")
    if auth.lower().startswith("bearer "):
        token = auth[7:].strip()
    if not token:
        token = request.cookies.get(settings.COOKIE_NAME)
    if not token:
        return None
    payload = decode_access_token(token)
    if not payload:
        return None
    user_id = payload.get("userId") or payload.get("sub")
    return str(user_id) if user_id else None


def ip_key(request: Request) -> str:
    return f"ip:{client_ip(request)}"


def user_or_ip_key(request: Request) -> str:
    user_id = _session_user_id(request)
    return f"user:{user_id}" if user_id else ip_key(request)


def invite_key(request: Request) -> str:
    """Per user *and* per invite, so resending to one person never blocks another."""
    return f"{user_or_ip_key(request)}:invite:{request.path_params.get('invite_id', '-')}"


limiter = Limiter(
    key_func=user_or_ip_key,
    storage_uri=settings.REDIS_URL or "memory://",
    # Fail fast instead of hanging if Redis is slow or down.
    storage_options={"socket_connect_timeout": 0.5, "socket_timeout": 0.5}
    if settings.REDIS_URL
    else {},
    strategy="fixed-window",
    swallow_errors=True,  # Redis problems: allow the request, log a warning
    enabled=settings.RATE_LIMIT_ENABLED,
    key_prefix="komnottra-rl",
)


# --- Global safety net -------------------------------------------------------
# Applied as an app-wide FastAPI dependency rather than slowapi's middleware: with
# FastAPI >= 0.16x, included routers are wrapped objects the middleware can't see
# into, so it would silently skip every router endpoint.
_GLOBAL_ITEM = parse_limit(GLOBAL_LIMIT)
_GLOBAL_EXEMPT_PATHS = {"/healthz", "/api/auth/me", "/api/auth/logout"}
_GLOBAL_EXEMPT_PREFIXES = ("/uploads/",)  # one request per receipt photo; already requires sign-in


def global_rate_limit(request: Request) -> None:
    """120 requests/minute per user across all endpoints (sync: runs in the threadpool)."""
    path = request.url.path
    if (
        not limiter.enabled
        or path in _GLOBAL_EXEMPT_PATHS
        or path.startswith(_GLOBAL_EXEMPT_PREFIXES)
    ):
        return
    args = ["komnottra-rl", user_or_ip_key(request), "global"]
    try:
        allowed = limiter.limiter.hit(_GLOBAL_ITEM, *args)
    except Exception as exc:  # noqa: BLE001 - storage down: fail open
        logger.warning("Rate limit storage unavailable, allowing request: %s", exc)
        return
    if not allowed:
        request.state.view_rate_limit = (_GLOBAL_ITEM, args)
        raise RateLimitExceeded(SimpleNamespace(error_message=None, limit=_GLOBAL_ITEM))


def _retry_after_seconds(request: Request) -> int:
    """Seconds until the limit that was hit resets."""
    try:
        limit_item, args = request.state.view_rate_limit
        reset_at, _remaining = limiter.limiter.get_window_stats(limit_item, *args)
        return max(1, math.ceil(reset_at - time.time()))
    except Exception:  # noqa: BLE001 - never let the error path fail
        return 60


def _human_wait(seconds: int) -> str:
    if seconds < 60:
        return f"{seconds} second{'s' if seconds != 1 else ''}"
    minutes = math.ceil(seconds / 60)
    return f"{minutes} minute{'s' if minutes != 1 else ''}"


def rate_limit_exceeded_handler(request: Request, exc: RateLimitExceeded) -> JSONResponse:
    retry_after = _retry_after_seconds(request)
    logger.warning(
        "Rate limit hit: %s %s key=%s limit=%s",
        request.method, request.url.path, user_or_ip_key(request), exc.detail,
    )
    return JSONResponse(
        status_code=429,
        content={
            "success": False,
            "detail": f"Too many requests. Please try again in {_human_wait(retry_after)}.",
            "retry_after": retry_after,
        },
        headers={"Retry-After": str(retry_after)},
    )
