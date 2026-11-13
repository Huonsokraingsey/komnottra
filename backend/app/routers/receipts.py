from fastapi import APIRouter, Depends, HTTPException, status, Query, Request
from sqlalchemy.orm import Session
from sqlalchemy import or_
from typing import Optional, List, Dict, Any
import json
import base64
from datetime import datetime

from app.database import get_db
from app.models.entities import Receipt, Workspace, User
from app.schemas.receipt import (
    ReceiptCreateItem,
    BatchReceiptCreateRequest,
    ReceiptUpdateRequest,
    ReceiptItemResponse,
    ReceiptsListResponse,
    ReceiptStats,
    UserBrief,
)
from app.core.dependencies import get_current_user
from app.core.sanitize import validate_and_sanitize_image
from app.core.uploads import save_receipt_image
from app.services.currency import calculate_receipt_amounts

router = APIRouter(prefix="/api/receipts", tags=["Receipts & Ledger"])


def _line_items_from_raw(raw: Optional[str]) -> Dict[str, Any]:
    """The line items (and total qty) saved inside raw_extracted_json, as response fields.
    Bad or old data never breaks the receipt list: it just yields no items."""
    try:
        data = json.loads(raw) if raw else {}
    except (ValueError, TypeError):
        return {"items": [], "qty": None}
    if not isinstance(data, dict):
        return {"items": [], "qty": None}
    items = [it for it in (data.get("items") or []) if isinstance(it, dict)]
    qty = data.get("qty")
    return {"items": items, "qty": qty if isinstance(qty, (int, float)) else None}


def _receipt_type(value) -> str:
    """Normalizes a receipt type; anything unknown counts as an expense."""
    return "INCOME" if str(value or "").strip().upper() == "INCOME" else "EXPENSE"


# Receipt statuses. Only owners can move a receipt out of PENDING.
VALID_STATUSES = {"PENDING", "APPROVED", "REJECTED", "REIMBURSED"}


def _is_owner(user: User) -> bool:
    return user.role == "OWNER"


def _clean_status(value) -> Optional[str]:
    """Upper-cased status if it's one we know, else None."""
    s = str(value or "").strip().upper()
    return s if s in VALID_STATUSES else None


def _status_for_new_receipt(requested, user: User) -> str:
    """Members always submit as PENDING; owners may record a receipt as already decided."""
    if not _is_owner(user):
        return "PENDING"
    return _clean_status(requested) or "PENDING"


def _require_owner_for_decision(user: User) -> None:
    if not _is_owner(user):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only workspace owners can approve, reject or reimburse receipts.",
        )


def _require_can_change(rec: Receipt, user: User, action: str) -> None:
    """Owners can change any receipt; members only their own while it's still pending."""
    if _is_owner(user):
        return
    if rec.claimant_id != user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"You can only {action} your own receipts.",
        )
    if rec.status != "PENDING":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"This receipt has already been {rec.status.lower()}, so it can't be changed. Ask an owner.",
        )


@router.get("", response_model=ReceiptsListResponse)
def get_receipts(
    search: Optional[str] = Query(None),
    department: Optional[str] = Query(None),
    status_filter: Optional[str] = Query(None, alias="status"),
    currency: Optional[str] = Query(None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Retrieves all receipts scoped strictly to the authenticated user's workspace.
    Includes multi-currency calculations and live category analytics.
    """
    if not current_user.workspace_id:
        return ReceiptsListResponse(
            success=True,
            receipts=[],
            stats=ReceiptStats(
                totalSpendKhr=0.0,
                totalSpendUsd=0.0,
                totalVatKhr=0.0,
                pendingCount=0,
                approvedCount=0,
                rejectedCount=0,
                totalCount=0,
                categories={"Transport": 0, "Office supplies": 0, "Meals": 0, "Utilities": 0, "Other": 0},
            )
        )

    query = db.query(Receipt).filter(Receipt.workspace_id == current_user.workspace_id)

    if department and department != "ALL":
        query = query.filter(Receipt.department == department)

    if status_filter and status_filter != "ALL":
        query = query.filter(Receipt.status == status_filter)

    if currency and currency != "ALL":
        query = query.filter(Receipt.currency == currency)

    if search:
        search_pattern = f"%{search.strip()}%"
        query = query.filter(
            or_(
                Receipt.payee.ilike(search_pattern),
                Receipt.receipt_no.ilike(search_pattern),
                Receipt.description.ilike(search_pattern),
                Receipt.vendor_tin.ilike(search_pattern),
            )
        )

    receipts = query.order_by(Receipt.created_at.desc()).all()

    # Compute live summary statistics
    total_spend_khr = 0.0
    total_spend_usd = 0.0
    total_vat_khr = 0.0
    pending_count = 0
    approved_count = 0
    rejected_count = 0

    category_map: Dict[str, float] = {
        "Transport": 0.0,
        "Office supplies": 0.0,
        "Meals": 0.0,
        "Utilities": 0.0,
        "Other": 0.0,
    }

    receipt_items: List[ReceiptItemResponse] = []

    for r in receipts:
        if r.currency == "USD":
            total_spend_usd += r.total
            total_spend_khr += r.total_base_equiv
        else:
            total_spend_khr += r.total
            total_vat_khr += r.vat

        if r.status == "PENDING":
            pending_count += 1
        elif r.status in ("APPROVED", "REIMBURSED"):
            approved_count += 1
        elif r.status == "REJECTED":
            rejected_count += 1

        code = (r.expense_code or "").lower()
        if "transport" in code or "6300" in code:
            category_map["Transport"] += r.total_base_equiv
        elif "office" in code or "6100" in code:
            category_map["Office supplies"] += r.total_base_equiv
        elif "meal" in code or "6200" in code:
            category_map["Meals"] += r.total_base_equiv
        elif "util" in code or "6400" in code:
            category_map["Utilities"] += r.total_base_equiv
        else:
            category_map["Other"] += r.total_base_equiv

        claimant_brief = UserBrief(id=r.claimant.id, name=r.claimant.name, email=r.claimant.email) if r.claimant else None
        approved_brief = UserBrief(id=r.approved_by.id, name=r.approved_by.name, email=r.approved_by.email) if r.approved_by else None

        receipt_items.append(
            ReceiptItemResponse(
                id=r.id,
                workspaceId=r.workspace_id,
                claimantId=r.claimant_id,
                date=r.date,
                receiptNo=r.receipt_no,
                payee=r.payee,
                vendorTin=r.vendor_tin,
                description=r.description,
                department=r.department,
                project=r.project,
                expenseCode=r.expense_code,
                paymentMethod=r.payment_method,
                type=r.type or "EXPENSE",
                currency=r.currency,
                rate=r.rate,
                amountExclVat=r.amount_excl_vat,
                vat=r.vat,
                total=r.total,
                totalBaseEquiv=r.total_base_equiv,
                status=r.status,
                approvedById=r.approved_by_id,
                rejectionReason=r.rejection_reason,
                imageUrl=r.image_url,
                rawExtractedJson=r.raw_extracted_json,
                **_line_items_from_raw(r.raw_extracted_json),
                claimant=claimant_brief,
                approvedBy=approved_brief,
            )
        )

    stats = ReceiptStats(
        totalSpendKhr=round(total_spend_khr, 2),
        totalSpendUsd=round(total_spend_usd, 2),
        totalVatKhr=round(total_vat_khr, 2),
        pendingCount=pending_count,
        approvedCount=approved_count,
        rejectedCount=rejected_count,
        totalCount=len(receipts),
        categories={k: round(v, 2) for k, v in category_map.items()},
    )

    return ReceiptsListResponse(success=True, receipts=receipt_items, stats=stats)


def _save_data_uri_image(image_str: str, workspace_id: str) -> str:
    """
    Saves a data:image/... photo sent with a receipt into the workspace's folder.
    Normal links (/uploads/...) are kept as they are; photos are only ever served
    from the signed-in user's own workspace folder.
    """
    if not image_str or not image_str.startswith("data:image/"):
        return image_str

    try:
        header, b64_data = image_str.split(",", 1)
        mime = header.split(";")[0].replace("data:", "")
        raw_bytes = base64.b64decode(b64_data)
        sanitized_bytes, _safe_mime = validate_and_sanitize_image(raw_bytes, mime)
        return save_receipt_image(workspace_id, sanitized_bytes)
    except Exception:
        return ""


@router.post("")
async def create_receipt(
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Submits a single receipt or a batch array of receipts ({ receipts: [...] }).
    """
    if not current_user.workspace_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="User must belong to a workspace to submit receipts."
        )

    workspace = db.query(Workspace).filter(Workspace.id == current_user.workspace_id).first()
    if not workspace:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Workspace not found.")

    body = await request.json()

    # 1. Batch Submission Handling
    if "receipts" in body and isinstance(body["receipts"], list):
        created_records = []
        for item in body["receipts"]:
            raw_curr = item.get("currency", "KHR")
            raw_total = float(item.get("total", 0.0) or 0.0)
            raw_vat = float(item.get("vat", 0.0) or 0.0)
            has_vat = raw_vat > 0

            math_calc = calculate_receipt_amounts(
                total=raw_total,
                currency=raw_curr,
                is_vat_included=has_vat,
                custom_rate=workspace.exchange_rate,
                base_currency=workspace.base_currency or "KHR"
            )

            status_val = _status_for_new_receipt(item.get("status"), current_user)
            img_url = _save_data_uri_image(item.get("imageUrl", ""), workspace.id)

            rec = Receipt(
                workspace_id=workspace.id,
                claimant_id=current_user.id,
                date=item.get("date") or datetime.now().strftime("%d/%m/%Y"),
                payee=item.get("payee", "Unknown Vendor").strip(),
                receipt_no=item.get("receiptNo", "—"),
                vendor_tin=item.get("vendorTin", "—"),
                description=(str(item.get("description") or item.get("note") or "").strip() or None),
                department=item.get("department") or current_user.department or "General",
                project=item.get("project", "General Expenses"),
                expense_code=item.get("expenseCode", "General"),
                payment_method=item.get("paymentMethod", "Cash"),
                type=_receipt_type(item.get("type")),
                currency=math_calc["currency"],
                rate=math_calc["rate"],
                amount_excl_vat=item.get("amountExclVat", math_calc["amountExclVat"]),
                vat=raw_vat if item.get("vat") is not None else math_calc["vat"],
                total=math_calc["total"],
                total_base_equiv=math_calc["totalBaseEquiv"],
                status=status_val,
                image_url=img_url,
                raw_extracted_json=(
                    item.get("rawExtractedJson")
                    if isinstance(item.get("rawExtractedJson"), str)
                    else (json.dumps(item.get("rawExtractedJson")) if item.get("rawExtractedJson") else None)
                ),
            )
            db.add(rec)
            created_records.append(rec)

        db.commit()
        return {"success": True, "count": len(created_records)}

    # 2. Single Receipt Submission
    raw_curr = body.get("currency", "KHR")
    raw_total = float(body.get("total", 0.0) or 0.0)
    raw_vat = float(body.get("vat", 0.0) or 0.0)
    has_vat = raw_vat > 0

    math_calc = calculate_receipt_amounts(
        total=raw_total,
        currency=raw_curr,
        is_vat_included=has_vat,
        custom_rate=workspace.exchange_rate,
        base_currency=workspace.base_currency or "KHR"
    )

    status_val = _status_for_new_receipt(body.get("status"), current_user)
    img_url = _save_data_uri_image(body.get("imageUrl", ""), workspace.id)

    new_rec = Receipt(
        workspace_id=workspace.id,
        claimant_id=current_user.id,
        date=body.get("date") or datetime.now().strftime("%d/%m/%Y"),
        payee=body.get("payee", "Unknown Vendor").strip(),
        receipt_no=body.get("receiptNo", "—"),
        vendor_tin=body.get("vendorTin", "—"),
        description=(str(body.get("description") or body.get("note") or "").strip() or None),
        department=body.get("department") or current_user.department or "General",
        project=body.get("project", "General Expenses"),
        expense_code=body.get("expenseCode", "General"),
        payment_method=body.get("paymentMethod", "Cash"),
        type=_receipt_type(body.get("type")),
        currency=math_calc["currency"],
        rate=math_calc["rate"],
        amount_excl_vat=body.get("amountExclVat", math_calc["amountExclVat"]),
        vat=raw_vat if body.get("vat") is not None else math_calc["vat"],
        total=math_calc["total"],
        total_base_equiv=math_calc["totalBaseEquiv"],
        status=status_val,
        image_url=img_url,
        raw_extracted_json=(
            body.get("rawExtractedJson")
            if isinstance(body.get("rawExtractedJson"), str)
            else (json.dumps(body.get("rawExtractedJson")) if body.get("rawExtractedJson") else None)
        ),
    )
    db.add(new_rec)
    db.commit()
    db.refresh(new_rec)

    return {"success": True, "receipt": {"id": new_rec.id, "status": new_rec.status}}


@router.patch("")
def update_receipt(
    payload: ReceiptUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Approves, rejects, or edits single or multiple receipts.
    Strictly verifies workspace tenancy so users cannot tamper with external data.
    """
    if not current_user.workspace_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="No active workspace.")

    # 1. Batch Approve / Reject (owners only)
    if payload.ids and len(payload.ids) > 0:
        _require_owner_for_decision(current_user)
        new_status = _clean_status(payload.status) if payload.status else None
        if payload.status and not new_status:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Unknown receipt status.")
        query = db.query(Receipt).filter(
            Receipt.id.in_(payload.ids),
            Receipt.workspace_id == current_user.workspace_id,
        )
        update_data = {}
        if new_status:
            update_data["status"] = new_status
            if new_status in ("APPROVED", "REIMBURSED"):
                update_data["approved_by_id"] = current_user.id
        if payload.rejectionReason is not None:
            update_data["rejection_reason"] = payload.rejectionReason

        query.update(update_data, synchronize_session=False)
        db.commit()
        return {"success": True, "message": f"Updated {len(payload.ids)} receipts."}

    # 2. Single Receipt Update
    if not payload.id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Receipt ID required.")

    rec = db.query(Receipt).filter(
        Receipt.id == payload.id,
        Receipt.workspace_id == current_user.workspace_id,
    ).first()

    if not rec:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Receipt not found.")

    new_status = None
    if payload.status:
        new_status = _clean_status(payload.status)
        if not new_status:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Unknown receipt status.")
        if new_status != rec.status:
            _require_owner_for_decision(current_user)
    if payload.rejectionReason is not None:
        _require_owner_for_decision(current_user)
    _require_can_change(rec, current_user, "edit")

    if payload.payee is not None:
        rec.payee = payload.payee.strip()
    if payload.receiptNo is not None:
        rec.receipt_no = payload.receiptNo.strip()
    if payload.date is not None:
        rec.date = payload.date
    if payload.vendorTin is not None:
        rec.vendor_tin = payload.vendorTin
    if payload.description is not None:
        rec.description = payload.description
    if payload.department is not None:
        rec.department = payload.department
    if payload.project is not None:
        rec.project = payload.project
    if payload.expenseCode is not None:
        rec.expense_code = payload.expenseCode
    if payload.paymentMethod is not None:
        rec.payment_method = payload.paymentMethod
    if payload.type is not None:
        rec.type = _receipt_type(payload.type)
    if payload.imageUrl is not None:
        rec.image_url = payload.imageUrl
    if payload.items is not None:
        try:
            curr_raw = json.loads(rec.raw_extracted_json) if rec.raw_extracted_json else {}
            curr_raw["items"] = payload.items
            rec.raw_extracted_json = json.dumps(curr_raw)
        except Exception:
            rec.raw_extracted_json = json.dumps({"items": payload.items})

    # Recalculate if amounts changed
    if payload.total is not None or payload.currency is not None:
        workspace = db.query(Workspace).filter(Workspace.id == current_user.workspace_id).first()
        rate = workspace.exchange_rate if workspace else 4100.0
        base_curr = workspace.base_currency if workspace else "KHR"
        new_total = payload.total if payload.total is not None else rec.total
        new_curr = payload.currency if payload.currency is not None else rec.currency
        vat_val = payload.vat if payload.vat is not None else rec.vat

        math_calc = calculate_receipt_amounts(
            total=new_total,
            currency=new_curr,
            is_vat_included=(vat_val > 0),
            custom_rate=rate,
            base_currency=base_curr,
        )
        rec.total = math_calc["total"]
        rec.currency = math_calc["currency"]
        rec.rate = math_calc["rate"]
        rec.total_base_equiv = math_calc["totalBaseEquiv"]
        rec.vat = vat_val
        rec.amount_excl_vat = max(0.0, new_total - vat_val)
    elif payload.vat is not None:
        rec.vat = payload.vat
        rec.amount_excl_vat = max(0.0, rec.total - payload.vat)

    if new_status:
        rec.status = new_status
        if new_status in ("APPROVED", "REIMBURSED"):
            rec.approved_by_id = current_user.id
    if payload.rejectionReason is not None:
        rec.rejection_reason = payload.rejectionReason

    db.commit()
    db.refresh(rec)

    return {"success": True, "receipt": {"id": rec.id, "status": rec.status}}


@router.delete("")
def delete_receipt(
    id: str = Query(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Deletes a receipt with strict tenant authorization check.
    """
    if not current_user.workspace_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="No active workspace.")

    rec = db.query(Receipt).filter(
        Receipt.id == id,
        Receipt.workspace_id == current_user.workspace_id,
    ).first()

    if not rec:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Receipt not found.")

    _require_can_change(rec, current_user, "delete")

    db.delete(rec)
    db.commit()
    return {"success": True}
