import re
import os
import uuid
from io import BytesIO
from PIL import Image, ImageOps
from fastapi import HTTPException, status
from app.config import settings

DANGEROUS_EXCEL_PREFIXES = ("=", "+", "-", "@", "\t", "\r")


def sanitize_excel_cell(value: any) -> any:
    """
    Guards against CSV/Formula Injection (CWE-1236).
    If a cell value starts with '=', '+', '-', '@', prefix with a single quote
    so Microsoft Excel and Google Sheets treat it as literal text instead of executable formula.
    """
    if isinstance(value, str):
        stripped = value.strip()
        if stripped.startswith(DANGEROUS_EXCEL_PREFIXES):
            return f"'{value}"
    return value


def sanitize_filename(filename: str) -> str:
    """
    Prevents Path Traversal (CWE-22) and ensures safe unique filename.
    """
    raw_name = os.path.basename(filename)
    # Extract extension safely
    parts = raw_name.rsplit(".", 1)
    ext = parts[1].lower() if len(parts) > 1 else "jpg"
    if ext not in ("jpg", "jpeg", "png", "webp", "pdf"):
        ext = "jpg"
    return f"receipt-{uuid.uuid4().hex}.{ext}"


def validate_and_sanitize_image(image_bytes: bytes, content_type: str) -> tuple[bytes, str]:
    """
    Magic Byte & Integrity Verification:
    Do not trust the client's Content-Type header alone.
    Inspect the binary payload with Pillow to verify it's a valid, non-corrupt image.
    Strips EXIF data to protect user privacy (location, camera metadata).
    """
    if len(image_bytes) > settings.MAX_UPLOAD_SIZE_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"File exceeds maximum allowed size of {settings.MAX_UPLOAD_SIZE_BYTES // (1024*1024)}MB"
        )

    try:
        with Image.open(BytesIO(image_bytes)) as img:
            img.verify()  # Verify integrity without decoding fully
            format_name = (img.format or "").upper()
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or corrupt image file."
        )

    # Re-open for stripping EXIF / metadata
    try:
        with Image.open(BytesIO(image_bytes)) as img:
            # Auto-orient based on EXIF tag before stripping EXIF metadata
            transposed = ImageOps.exif_transpose(img)
            target_img = transposed if transposed is not None else img

            # Normalize format
            output = BytesIO()
            if format_name in ("JPEG", "JPG"):
                rgb_img = target_img.convert("RGB")
                rgb_img.save(output, format="JPEG", quality=90, optimize=True)
                return output.getvalue(), "image/jpeg"
            elif format_name == "PNG":
                target_img.save(output, format="PNG", optimize=True)
                return output.getvalue(), "image/png"
            elif format_name == "WEBP":
                target_img.save(output, format="WEBP", quality=90)
                return output.getvalue(), "image/webp"
            else:
                rgb_img = target_img.convert("RGB")
                rgb_img.save(output, format="JPEG", quality=90)
                return output.getvalue(), "image/jpeg"
    except Exception:
        # If pillow re-encoding fails but verify passed, return original safely
        return image_bytes, content_type
