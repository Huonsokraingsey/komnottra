from pydantic_settings import BaseSettings, SettingsConfigDict
from pydantic import Field, AliasChoices, field_validator
from typing import List, Optional
import os


class Settings(BaseSettings):
    PROJECT_NAME: str = "Komnottra API"
    VERSION: str = "1.0.0"
    ENVIRONMENT: str
    DATABASE_URL: str
    SECRET_KEY: str = Field(validation_alias=AliasChoices("SECRET_KEY", "JWT_SECRET"))
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60 * 24 * 30  # 30 days
    COOKIE_NAME: str = "komnottra_session"

    # CORS Whitelist (local dev defaults). Override with CORS_ORIGINS in .env as a JSON array.
    # Browsers only talk to the Next.js BFF, so production normally needs nothing extra here.
    CORS_ORIGINS: List[str] = [
        "http://localhost:3000",
        "http://localhost:3001",
        "http://127.0.0.1:3000",
        "http://127.0.0.1:3001",
    ]

    # Google Sign-In (OAuth client from Google Cloud Console). Optional so the API
    # still boots without them; the Google login endpoints return 503 until set.
    GOOGLE_CLIENT_ID: Optional[str] = None
    GOOGLE_CLIENT_SECRET: Optional[str] = None

    # Invite emails via Resend. Optional: without them invites still work (copy the link).
    RESEND_API_KEY: Optional[str] = None
    EMAIL_FROM: Optional[str] = None  # e.g. "Komnottra <invites@komnottra.org>"
    APP_URL: Optional[str] = None  # public site URL, used for links in emails
    # Where customers reply to pay or ask about billing (until online payment exists).
    BILLING_CONTACT_EMAIL: Optional[str] = None

    # Online payment (KHQR). PAYMENT_PROVIDER: "cutluy", or "fake" for local dev (never in
    # production). Unset = off: no pay buttons, customers pay by contacting us.
    PAYMENT_PROVIDER: Optional[str] = None
    CUTLUY_API_URL: str = "https://cutluy.com/v1"
    CUTLUY_API_KEY: Optional[str] = None  # ck_live_…, server only
    CUTLUY_WEBHOOK_SECRET: Optional[str] = None  # the webhook endpoint's signing secret

    # Who can open the admin page (/admin): Google sign-in emails, comma-separated. Empty = nobody.
    # Checked on every request, so removing an email takes away access at once.
    ADMIN_EMAILS: str = ""

    # Rate limiting. REDIS_URL is shared by all API workers; without it, counts are kept
    # in memory per worker (fine for local dev and tests, not for production).
    REDIS_URL: Optional[str] = None
    RATE_LIMIT_ENABLED: bool = True

    # Google Gemini Vision OCR
    GEMINI_API_KEY: str
    GEMINI_MODEL: str

    # Storage & Upload limits
    UPLOAD_DIR: str = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "uploads")

    # Where receipt photos are kept (app/core/uploads.py): "local" (UPLOAD_DIR) or "r2"
    # (Cloudflare R2, so the server keeps no photos). The R2 key may only reach the photos bucket.
    PHOTO_STORAGE: str = "local"
    R2_ENDPOINT: Optional[str] = None  # https://<account id>.r2.cloudflarestorage.com
    R2_PHOTOS_BUCKET: Optional[str] = None
    R2_PHOTOS_ACCESS_KEY_ID: Optional[str] = None
    R2_PHOTOS_SECRET_ACCESS_KEY: Optional[str] = None
    MAX_UPLOAD_SIZE_BYTES: int = 15 * 1024 * 1024  # 15 MB
    ALLOWED_IMAGE_TYPES: List[str] = ["image/jpeg", "image/png", "image/webp"]

    # Exchange Rate Engine Defaults
    NBC_EXCHANGE_RATE: float = 4100.0  # used until the live NBC rate has been fetched once

    # The live NBC official USD->KHR rate (app/services/fx_rate.py), for workspaces on
    # "NBC live". NBC's own site refuses non-browser requests, so it's read from Frankfurter,
    # an open service that republishes NBC's rate. Each day's rate is kept in the database;
    # if the source is down, the last one is used.
    FX_RATE_ENABLED: bool = True
    FX_RATE_URL: str = "https://api.frankfurter.dev/v2/rate/USD/KHR?providers=NBC"
    FX_REFRESH_MINUTES: int = 180
    FX_TIMEOUT_SECONDS: float = 5.0

    # CamDX (Cambodia Data Exchange): supplier checks against government registries
    # (app/services/camdx_client.py, app/services/supplier_check.py). Off unless enabled
    # and a token is set; receipts are saved either way, only unchecked.
    CAMDX_ENABLED: bool = False
    CAMDX_BASE_URL: str = "https://sbh-api.tsc.gov.kh"
    CAMDX_API_TOKEN: Optional[str] = None
    CAMDX_TIMEOUT_SECONDS: float = 5.0
    CAMDX_CACHE_SECONDS: int = 3600  # how long a fetched registry is kept in memory

    model_config = SettingsConfigDict(
        env_file=(".env", "../.env"),
        env_file_encoding="utf-8",
        extra="ignore"
    )

    @field_validator("SECRET_KEY")
    @classmethod
    def validate_secret_key(cls, v: str, info) -> str:
        if len(v) < 32 and os.getenv("ENVIRONMENT") == "production":
            raise ValueError("SECRET_KEY must be at least 32 characters long in production.")
        return v


settings = Settings()
