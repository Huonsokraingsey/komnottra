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

    # CORS Whitelist
    CORS_ORIGINS: List[str] = [
        "http://localhost:3000",
        "http://localhost:3001",
        "http://127.0.0.1:3000",
        "http://127.0.0.1:3001",
        "https://komnottra.runbuddies.win",
    ]

    # Google Cloud Vertex AI & Gemini Vision OCR
    GOOGLE_GENAI_USE_VERTEXAI: bool = False
    GOOGLE_CLOUD_PROJECT: Optional[str] = None
    GOOGLE_CLOUD_LOCATION: str = "us-central1"
    GOOGLE_APPLICATION_CREDENTIALS: Optional[str] = None
    GEMINI_API_KEY: Optional[str] = None
    GEMINI_MODEL: str = "gemini-flash-lite-latest"

    # Optional Fallback Vision Gateway
    AI_BASE_URL: str = ""
    AI_API_KEY: str = ""
    CHAT_MODEL: str = "serka-space"
    REASONING_EFFORT: str = "none"

    # Storage & Upload limits
    UPLOAD_DIR: str = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "uploads")
    MAX_UPLOAD_SIZE_BYTES: int = 15 * 1024 * 1024  # 15 MB
    ALLOWED_IMAGE_TYPES: List[str] = ["image/jpeg", "image/png", "image/webp"]

    # Exchange Rate Engine Defaults
    NBC_EXCHANGE_RATE: float = 4100.0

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
