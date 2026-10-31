from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, FileResponse
from fastapi.staticfiles import StaticFiles
import os
import logging

from app.config import settings
from app.database import engine, Base
from app.routers import auth, scan, receipts, workspace, export

# Configure structured logging
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s"
)
logger = logging.getLogger("komnottra.api")

# Auto-create tables on startup
Base.metadata.create_all(bind=engine)

app = FastAPI(
    title=settings.PROJECT_NAME,
    version=settings.VERSION,
    description="Enterprise dual-currency expense ledger & receipt OCR backend for Cambodia.",
    docs_url="/docs",
    redoc_url="/redoc",
)

# 1. CORS Configuration (Explicit Whitelist with Credentials Support)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["*"],
)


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


# 4. Mount Uploads with Safe Static File Serving
os.makedirs(settings.UPLOAD_DIR, exist_ok=True)


@app.get("/uploads/{filename}")
async def serve_upload(filename: str):
    # Path traversal protection
    safe_name = os.path.basename(filename)
    file_path = os.path.join(settings.UPLOAD_DIR, safe_name)
    if not os.path.isfile(file_path):
        # Check root public uploads as fallback
        public_fallback = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(__file__))), "public", "uploads", safe_name)
        if os.path.isfile(public_fallback):
            return FileResponse(public_fallback, headers={"X-Content-Type-Options": "nosniff", "Cache-Control": "public, max-age=86400"})
        return JSONResponse(status_code=404, content={"error": "File not found"})

    return FileResponse(file_path, headers={"X-Content-Type-Options": "nosniff", "Cache-Control": "public, max-age=86400"})


# 5. Register Routers
app.include_router(auth.router)
app.include_router(scan.router)
app.include_router(receipts.router)
app.include_router(workspace.router)
app.include_router(export.router)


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
