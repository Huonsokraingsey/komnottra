import re
from datetime import datetime, timedelta, timezone
from typing import Optional, Tuple

from fastapi import APIRouter, Depends, HTTPException, status, Query
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.entities import Receipt, User, Workspace
from app.core.dependencies import get_current_user
from app.services.excel_export import (
    generate_expense_ledger_excel,
    generate_gdt_sales_record_excel,
    generate_gdt_purchase_record_excel,
    parse_receipt_date,
)

router = APIRouter(prefix="/api/export", tags=["Excel Reporting"])

XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
SALES_TEMPLATES = ("sales_record", "sale_record", "gdt_sale")
PURCHASE_TEMPLATES = ("purchase_record", "purchases_record", "gdt_purchase", "purchase")
MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July",
               "August", "September", "October", "November", "December"]
CAMBODIA_TZ = timezone(timedelta(hours=7))


def _parse_month(month: Optional[str], required: bool) -> Optional[Tuple[int, int]]:
    """Accepts YYYY-MM. GDT reports default to the current month in Cambodia."""
    if not month:
        if not required:
            return None
        now = datetime.now(CAMBODIA_TZ)
        return now.year, now.month
    match = re.fullmatch(r"(\d{4})-(\d{2})", month.strip())
    if not match or not 1 <= int(match.group(2)) <= 12:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Month must look like 2026-11.")
    return int(match.group(1)), int(match.group(2))


def _xlsx_response(stream, filename: str) -> StreamingResponse:
    return StreamingResponse(
        stream,
        media_type=XLSX,
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("")
def export_excel(
    template: Optional[str] = Query("ledger", alias="template"),
    status_filter: Optional[str] = Query(None, alias="status"),
    month: Optional[str] = Query(None, alias="month", description="YYYY-MM"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Streams one of:
    1. Expense ledger (.xlsx): optional month filter
    2. GDT Monthly Sales Record (income receipts, owners only)
    3. GDT Monthly Purchase Record (expense receipts, owners only)
    """
    if not current_user.workspace_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Must belong to an active workspace to export.")

    workspace = db.query(Workspace).filter(Workspace.id == current_user.workspace_id).first()
    if not workspace:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Workspace not found.")

    is_gdt = template in SALES_TEMPLATES or template in PURCHASE_TEMPLATES
    if is_gdt and current_user.role != "OWNER":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Only workspace owners can download GDT tax reports.")

    period = _parse_month(month, required=is_gdt)

    query = db.query(Receipt).filter(Receipt.workspace_id == current_user.workspace_id)
    if is_gdt:
        # Tax records only ever contain approved receipts.
        query = query.filter(Receipt.status.in_(["APPROVED", "REIMBURSED"]))
    elif status_filter and status_filter != "ALL":
        query = query.filter(Receipt.status == status_filter)
    elif not status_filter:
        query = query.filter(Receipt.status.in_(["APPROVED", "REIMBURSED"]))

    receipts = query.all()
    if period:
        receipts = [r for r in receipts if (d := parse_receipt_date(r.date)) and (d.year, d.month) == period]

    rate = float(workspace.exchange_rate or 4100.0)
    period_slug = f"{period[0]}-{period[1]:02d}" if period else "all"
    month_label = f"{MONTH_NAMES[period[1] - 1]}-{period[0]}" if period else ""

    if template in SALES_TEMPLATES:
        stream = generate_gdt_sales_record_excel(
            receipts=receipts,
            company_name=workspace.name or "",
            company_name_km=workspace.name_km or "",
            tin=workspace.company_tin or "",
            address=workspace.company_address or "",
            month_year=month_label,
            exchange_rate=rate,
        )
        return _xlsx_response(stream, f"GDT_Sale_Record_{period_slug}.xlsx")

    if template in PURCHASE_TEMPLATES:
        stream = generate_gdt_purchase_record_excel(
            receipts=receipts,
            company_name=workspace.name or "",
            company_name_km=workspace.name_km or "",
            tin=workspace.company_tin or "",
            address=workspace.company_address or "",
            month_year=month_label,
            exchange_rate=rate,
        )
        return _xlsx_response(stream, f"GDT_Purchase_Record_{period_slug}.xlsx")

    receipts.sort(key=lambda r: parse_receipt_date(r.date) or datetime.max.date())
    stream = generate_expense_ledger_excel(receipts, base_currency=workspace.base_currency or "KHR", exchange_rate=rate)
    return _xlsx_response(stream, f"Komnottra_Ledger_{period_slug}.xlsx")
