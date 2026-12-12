from fastapi import Depends, FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
import os
import logging

from app.config import settings
from app.core.dependencies import WorkspaceContext, get_workspace_context
from app.core.rate_limit import limiter, rate_limit_exceeded_handler, global_rate_limit
from app.core.uploads import find_receipt_image, photo_store
from app.routers import auth, tray, receipts, workspace, export, plans, billing, admin, camdx
from slowapi.errors import RateLimitExceeded

# Configure structured logging
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s"
)
logger = logging.getLogger("komnottra.api")

# Schema is managed by Alembic; run `python -m app.migrate` before starting.

app = FastAPI(
    title=settings.PROJECT_NAME,
    version=settings.VERSION,
    description="Enterprise dual-currency expense ledger & receipt OCR backend for Cambodia.",
    docs_url="/docs",
    redoc_url="/redoc",
    dependencies=[Depends(global_rate_limit)],  # 120/min per user safety net
)

# 1. CORS Configuration (Explicit Whitelist with Credentials Support)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["*"],
)

# Rate limiting (see app/core/rate_limit.py): per-endpoint decorators plus the
# app-wide `global_rate_limit` dependency above.
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, rate_limit_exceeded_handler)


# 2. Defense-in-Depth: Security Headers Middleware (Google Tech Standard)
@app.middleware("http")
async def security_headers_middleware(request: Request, call_next):
    response: Response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["Permissions-Policy"] = "camera=(self), microphone=(), geolocation=()"
    return response


# 3. Global Exception Handler (Zero Sensitive Stack Trace Leakage)
@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    logger.error(f"Unhandled Exception on {request.method} {request.url.path}: {exc}", exc_info=True)
    return JSONResponse(
        status_code=500,
        content={"success": False, "error": "Internal server error. Please try again later."}
    )


# 4. Receipt photos (on disk or in R2, see app/core/uploads.py)
if (settings.PHOTO_STORAGE or "local").lower() == "local":
    os.makedirs(settings.UPLOAD_DIR, exist_ok=True)
photo_store()  # fails at start-up, not on the first scan, if R2 is chosen but not set up


@app.get("/uploads/{filename}")
def serve_upload(filename: str, ctx: WorkspaceContext = Depends(get_workspace_context)):
    """
    Receipt photos, only for members of the workspace that owns them.
    The file is looked up in the folder of the workspace the user is working in,
    so a link to another company's photo simply isn't found.
    """
    photo = find_receipt_image(ctx.workspace.id, filename)
    if not photo:
        return JSONResponse(status_code=404, content={"error": "File not found"})
    return Response(
        content=photo.data,
        media_type=photo.content_type,
        headers={
            "X-Content-Type-Options": "nosniff",
            # Only the user's own browser may keep a copy; shared caches (Cloudflare) must not.
            "Cache-Control": "private, max-age=3600",
        },
    )


# 5. Register Routers
app.include_router(auth.router)
app.include_router(tray.router)
app.include_router(receipts.router)
app.include_router(workspace.router)
app.include_router(export.router)
app.include_router(plans.router)
app.include_router(billing.router)
app.include_router(admin.router)
app.include_router(camdx.router)
app.include_router(camdx.provider)


@app.get("/healthz")
def health_check():
    return {
        "status": "healthy",
        "service": settings.PROJECT_NAME,
        "version": settings.VERSION,
        "environment": settings.ENVIRONMENT,
    }


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("app.main:app", host="0.0.0.0", port=8000, reload=True)
