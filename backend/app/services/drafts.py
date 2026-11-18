"""
Scanned receipts that haven't been submitted yet. A scan is saved straight away as a
DRAFT receipt, so leaving the page, refreshing or switching device loses nothing.

Drafts belong to the person who scanned them: nobody else sees them (not even owners),
and they're left out of receipt lists, counts, approvals and exports. Submitting turns
them into PENDING receipts in the Approvals queue.

Extra details the receipt table has no columns for (line items, total quantity, the
scan's warning, whether the person has checked it, photo rotation) live in
raw_extracted_json, as they do for submitted receipts.
"""
import json
from datetime import datetime
from typing import Any, Dict, List, Optional

from sqlalchemy.orm import Session

from app.core.billing_dates import today_kh
from app.core.dependencies import WorkspaceContext
from app.models.entities import Receipt, Workspace
from app.services.currency import calculate_receipt_amounts
from app.services.excel_export import parse_receipt_date

DRAFT = "DRAFT"


def _extras(rec: Receipt) -> Dict[str, Any]:
    try:
        data = json.loads(rec.raw_extracted_json) if rec.raw_extracted_json else {}
    except (ValueError, TypeError):
        data = {}
    return data if isinstance(data, dict) else {}


def _iso_date(value: Any) -> str:
    d = parse_receipt_date(value)
    return (d or today_kh()).isoformat()


def _num(value: Any) -> float:
    try:
        return float(value or 0)
    except (TypeError, ValueError):
        return 0.0


def _clean_items(items: Any) -> List[Dict[str, Any]]:
    cleaned = []
    for it in items or []:
        if not isinstance(it, dict) or not str(it.get("name") or "").strip():
            continue
        qty = _num(it.get("qty")) or 1
        unit = it.get("unitPrice")
        total = it.get("total")
        cleaned.append({
            "name": str(it["name"]).strip(),
            "qty": int(qty) if float(qty).is_integer() else qty,
            "unitPrice": None if unit is None else _num(unit),
            "total": None if total is None else _num(total),
        })
    return cleaned


def _set_amounts(rec: Receipt, workspace: Workspace, total: float, currency: str, vat: float) -> None:
    calc = calculate_receipt_amounts(
        total=total, currency=currency, is_vat_included=vat > 0,
        custom_rate=workspace.exchange_rate, base_currency=workspace.base_currency or "KHR",
    )
    rec.currency, rec.rate = calc["currency"], calc["rate"]
    rec.total, rec.total_base_equiv = calc["total"], calc["totalBaseEquiv"]
    rec.vat = vat
    rec.amount_excl_vat = max(0.0, calc["total"] - vat)


def create_draft(db: Session, ctx: WorkspaceContext, scan: Dict[str, Any], image_url: str) -> Receipt:
    """A draft from a scan result (or an empty one to fill in by hand when the scan read nothing)."""
    items = _clean_items(scan.get("items"))
    printed_total = _num(scan.get("total"))
    total = printed_total if printed_total > 0 else round(sum(_num(i["total"]) for i in items), 2)
    qty = scan.get("totalQty") or (sum(_num(i["qty"]) for i in items) if items else 1)
    tin = str(scan.get("vendorTin") or "").strip()
    payee = str(scan.get("vendor") or "").strip()
    warning = scan.get("warning") or None
    if not warning and not payee and total <= 0:
        warning = "We couldn't read the shop name or the total. Please fill them in."

    rec = Receipt(
        workspace_id=ctx.workspace.id,
        claimant_id=ctx.user.id,
        status=DRAFT,
        date=_iso_date(scan.get("date")),
        payee=payee,
        receipt_no=str(scan.get("receiptNo") or "").strip(),  # never invented
        vendor_tin="" if tin == "—" else tin,
        expense_code=scan.get("category") or "General",
        department=scan.get("department") or ctx.member.department or "General",
        type="EXPENSE",
        image_url=image_url,
        raw_extracted_json=json.dumps({
            "items": items, "qty": qty, "warning": warning, "reviewed": False, "rotation": 0,
        }),
        created_at=datetime.utcnow(),
    )
    _set_amounts(rec, ctx.workspace, total, str(scan.get("currency") or "KHR"), _num(scan.get("vat")))
    db.add(rec)
    db.commit()
    db.refresh(rec)
    return rec


def my_drafts(db: Session, ctx: WorkspaceContext) -> List[Receipt]:
    """The signed-in person's drafts in this workspace, in the order they were scanned."""
    return (
        db.query(Receipt)
        .filter(Receipt.workspace_id == ctx.workspace.id, Receipt.claimant_id == ctx.user.id, Receipt.status == DRAFT)
        .order_by(Receipt.created_at.asc(), Receipt.id.asc())
        .all()
    )


def find_my_drafts(db: Session, ctx: WorkspaceContext, ids: List[str]) -> List[Receipt]:
    """Only the caller's own drafts in this workspace: other ids are silently left out."""
    if not ids:
        return []
    return (
        db.query(Receipt)
        .filter(Receipt.id.in_(ids), Receipt.workspace_id == ctx.workspace.id,
                Receipt.claimant_id == ctx.user.id, Receipt.status == DRAFT)
        .all()
    )


def update_draft(rec: Receipt, workspace: Workspace, changes: Dict[str, Any]) -> None:
    """Applies the edits made on the Scan page (only the fields sent)."""
    extras = _extras(rec)
    text_fields = {"payee": "payee", "receiptNo": "receipt_no", "vendorTin": "vendor_tin",
                   "category": "expense_code", "department": "department"}
    for key, column in text_fields.items():
        if key in changes and changes[key] is not None:
            setattr(rec, column, str(changes[key]).strip())
    if changes.get("date"):
        rec.date = _iso_date(changes["date"])
    if "description" in changes:
        rec.description = (str(changes["description"] or "").strip() or None)
    if changes.get("type") is not None:
        rec.type = "INCOME" if str(changes["type"]).upper() == "INCOME" else "EXPENSE"
    if any(k in changes for k in ("total", "currency", "vat")):
        _set_amounts(
            rec, workspace,
            _num(changes["total"]) if "total" in changes else rec.total,
            str(changes.get("currency") or rec.currency or "KHR"),
            _num(changes["vat"]) if "vat" in changes else (rec.vat or 0.0),
        )
    if "items" in changes:
        extras["items"] = _clean_items(changes["items"])
    if "qty" in changes:
        extras["qty"] = changes["qty"]
    if "rotation" in changes:
        extras["rotation"] = int(_num(changes["rotation"])) % 360
    if "isReviewed" in changes:
        extras["reviewed"] = bool(changes["isReviewed"])
    rec.raw_extracted_json = json.dumps(extras)


def submit_drafts(drafts: List[Receipt]) -> None:
    """Into the Approvals queue. Blank fields get the same placeholders a submitted receipt always had."""
    for rec in drafts:
        rec.status = "PENDING"
        rec.payee = (rec.payee or "").strip() or "Unknown Vendor"
        rec.receipt_no = (rec.receipt_no or "").strip() or "—"
        rec.vendor_tin = (rec.vendor_tin or "").strip() or "—"


def draft_view(rec: Receipt) -> Dict[str, Any]:
    """A draft as the Scan page shows and edits it."""
    extras = _extras(rec)
    return {
        "id": rec.id,
        "imageUrl": rec.image_url,
        "payee": rec.payee or "",
        "receiptNo": rec.receipt_no or "",
        "date": _iso_date(rec.date),
        "total": rec.total or 0.0,
        "currency": "USD" if rec.currency == "USD" else "KHR",
        "vat": rec.vat or 0.0,
        "vendorTin": rec.vendor_tin or "",
        "category": rec.expense_code or "",
        "department": rec.department or "",
        "description": rec.description or "",
        "type": "INCOME" if rec.type == "INCOME" else "EXPENSE",
        "isReviewed": bool(extras.get("reviewed")),
        "qty": extras.get("qty") or 1,
        "items": extras.get("items") or [],
        "rotation": int(_num(extras.get("rotation"))),
        "warning": extras.get("warning") or None,
        "scannedAt": rec.created_at.isoformat() + "Z" if rec.created_at else None,
    }
