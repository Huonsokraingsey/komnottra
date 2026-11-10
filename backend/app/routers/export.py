from fastapi import APIRouter, Depends, HTTPException, status, Query
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session
from typing import Optional, Union, Any

from app.database import get_db
from app.models.entities import Receipt, User, Workspace
from app.core.dependencies import get_current_user
from app.services.excel_export import (
    generate_expense_ledger_excel,
    generate_gdt_sales_record_excel,
    generate_gdt_purchase_record_excel,
)

router = APIRouter(prefix="/api/export", tags=["Excel Reporting"])


@router.get("")
def export_excel(
    template: Optional[str] = Query("ledger", alias="template"),
    status_filter: Optional[str] = Query(None, alias="status"),
    month: Optional[str] = Query(None, alias="month"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Generates and streams either:
    1. Standard Master Expense Ledger (.xlsx)
    2. Official Cambodian GDT Monthly Sales Record (សៀវភៅកត់ត្រាការលក់) (.xlsx in A4 Landscape)
    """
    if not current_user.workspace_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Must belong to an active workspace to export."
        )

    workspace = db.query(Workspace).filter(Workspace.id == current_user.workspace_id).first()
    query = db.query(Receipt).filter(Receipt.workspace_id == current_user.workspace_id)

    if status_filter and status_filter != "ALL":
        query = query.filter(Receipt.status == status_filter)
    else:
        query = query.filter(Receipt.status.in_(["APPROVED", "REIMBURSED"]))

    receipts = query.order_by(Receipt.date.asc()).all()

    # Route to GDT Monthly Sales Record if requested
    if template in ("sales_record", "sale_record", "gdt_sale"):
        co_name = (workspace.name_km or workspace.name) if workspace else ""
        co_rate = float(workspace.exchange_rate) if workspace and workspace.exchange_rate else 4100.0
        m_label = month or "November-2026"

        excel_stream = generate_gdt_sales_record_excel(
            receipts=receipts,
            company_name=co_name,
            tin=(workspace.company_tin if workspace else None) or "",
            address=(workspace.company_address if workspace else None) or "",
            month_year=m_label,
            exchange_rate=co_rate,
        )

        headers = {
            "Content-Disposition": f'attachment; filename="GDT_Monthly_Sale_Record_{m_label}.xlsx"',
            "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        }
        return StreamingResponse(
            excel_stream,
            media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            headers=headers,
        )

    # Route to GDT Monthly Purchase Record if requested
    if template in ("purchase_record", "purchases_record", "gdt_purchase", "purchase"):
        co_name = (workspace.name_km or workspace.name) if workspace else ""
        co_rate = float(workspace.exchange_rate) if workspace and workspace.exchange_rate else 4092.0
        m_label = month or "September-2018"

        excel_stream = generate_gdt_purchase_record_excel(
            receipts=receipts,
            company_name=co_name,
            tin=(workspace.company_tin if workspace else None) or "",
            address=(workspace.company_address if workspace else None) or "",
            month_year=m_label,
            exchange_rate=co_rate,
            salary_exchange_rate=4100.0,
        )

        headers = {
            "Content-Disposition": f'attachment; filename="GDT_Monthly_Purchase_Record_{m_label}.xlsx"',
            "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        }
        return StreamingResponse(
            excel_stream,
            media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            headers=headers,
        )

    # Default: Standard Expense Ledger
    approver_name = current_user.name or "Workspace Approver"
    excel_stream = generate_expense_ledger_excel(receipts, approver_default=approver_name)

    headers = {
        "Content-Disposition": 'attachment; filename="Komnottra_Expense_Ledger_2026.xlsx"',
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    }

    return StreamingResponse(
        excel_stream,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers=headers,
    )
