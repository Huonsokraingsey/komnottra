from fastapi import APIRouter, Depends, UploadFile, File, Form, Request, HTTPException, status
from sqlalchemy.orm import Session
from typing import Optional, List
import json
import base64
import os
from datetime import datetime
from app.database import get_db
from app.models.entities import Workspace, User
from app.schemas.scan import ScanResponse, ExtractedReceiptData
from app.core.dependencies import get_current_user
from app.core.sanitize import validate_and_sanitize_image, sanitize_filename
from app.services.gemini_ocr import extract_receipt_with_gemini
from app.services.usage import reserve_scan, refund_scan
from app.config import settings

router = APIRouter(prefix="/api/scan", tags=["Receipt OCR & Scanning"])


@router.post("", response_model=ScanResponse)
async def scan_receipt(
    request: Request,
    file: Optional[UploadFile] = File(None),
    categories: Optional[str] = Form(None),
    departments: Optional[str] = Form(None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Scans a receipt image using Google Gemini Vision AI. Requires sign-in, and each
    successful scan counts toward the workspace's monthly plan limit.
    Hardened with Magic Byte verification, EXIF stripping, and path traversal defenses.
    """
    if not current_user.workspace_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Create or join a workspace before scanning.")
    workspace = db.query(Workspace).filter(Workspace.id == current_user.workspace_id).first()
    if not workspace:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Workspace not found.")

    image_bytes = b""
    content_type = "image/jpeg"
    original_name = "receipt.jpg"

    parsed_categories: List[str] = []
    parsed_departments: List[str] = []

    if categories:
        try:
            parsed_categories = json.loads(categories)
        except Exception:
            pass

    if departments:
        try:
            parsed_departments = json.loads(departments)
        except Exception:
            pass

    # 1. Read and check the image (nothing is saved or counted yet)
    if file:
        raw_bytes = await file.read()
        if not raw_bytes:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Uploaded file is empty.")
        # Magic byte verification & EXIF metadata stripping
        image_bytes, content_type = validate_and_sanitize_image(raw_bytes, file.content_type or "image/jpeg")
        original_name = file.filename or "receipt.jpg"

    elif request.headers.get("content-type", "").startswith("application/json"):
        body = await request.json()
        b64_img = body.get("image", "")
        if not b64_img:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Missing base64 image data.")

        clean_b64 = b64_img.split(",", 1)[-1]
        try:
            raw_bytes = base64.b64decode(clean_b64)
        except Exception:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid base64 encoding.")

        image_bytes, content_type = validate_and_sanitize_image(raw_bytes, body.get("mimeType", "image/jpeg"))

        if body.get("categories"):
            parsed_categories = body["categories"]
        if body.get("departments"):
            parsed_departments = body["departments"]

    if not image_bytes:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please provide a receipt image via file upload or base64 JSON."
        )

    # 2. Count the scan against the plan. Stops here at the limit: nothing saved, no Gemini call.
    usage_month = reserve_scan(db, workspace)

    try:
        # 3. Save the image under a random name
        safe_filename = sanitize_filename(original_name)
        os.makedirs(settings.UPLOAD_DIR, exist_ok=True)
        with open(os.path.join(settings.UPLOAD_DIR, safe_filename), "wb") as f:
            f.write(image_bytes)
        saved_image_url = f"/uploads/{safe_filename}"

        # Use the workspace's own categories and departments unless the client sent them
        if not parsed_categories and workspace.expense_codes:
            try:
                parsed_categories = json.loads(workspace.expense_codes)
            except Exception:
                pass
        if not parsed_departments and workspace.departments:
            try:
                parsed_departments = json.loads(workspace.departments)
            except Exception:
                pass

        # 4. Read the receipt with Gemini
        ocr_result = await extract_receipt_with_gemini(
            image_bytes=image_bytes,
            mime_type=content_type,
            categories=parsed_categories,
            departments=parsed_departments,
        )
    except Exception:
        # Failed scans don't count toward the limit.
        refund_scan(db, workspace.id, usage_month)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="We couldn't read this receipt right now. Please try again.",
        )

    if ocr_result:
        ocr_result["imageUrl"] = saved_image_url
        json_file_path = os.path.join(settings.UPLOAD_DIR, os.path.splitext(safe_filename)[0] + ".json")
        try:
            with open(json_file_path, "w", encoding="utf-8") as jf:
                json.dump(ocr_result, jf, ensure_ascii=False)
        except Exception:
            pass
        return ScanResponse(success=True, extracted=ExtractedReceiptData(**ocr_result))

    # Gemini couldn't read it: give the scan back and let the user fill it in by hand.
    refund_scan(db, workspace.id, usage_month)
    fallback = ExtractedReceiptData(
        vendor="",
        receiptNo="",
        date=datetime.now().strftime("%d/%m/%Y"),
        currency="KHR",
        total=0.0,
        amountExclVat=0.0,
        vat=0.0,
        vendorTin="—",
        category=parsed_categories[0] if parsed_categories else "General",
        department=parsed_departments[0] if parsed_departments else "General",
        warning="We couldn't read this receipt. Please fill in the details.",
        imageUrl=saved_image_url,
    )
    return ScanResponse(success=True, extracted=fallback)
