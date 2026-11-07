from fastapi import APIRouter, Depends, HTTPException, status, Query
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session
from typing import Optional

from app.database import get_db
from app.models.entities import Receipt, User
from app.core.dependencies import get_current_user
from app.services.excel_export import generate_expense_ledger_excel

router = APIRouter(prefix="/api/export", tags=["Excel Reporting"])


@router.get("")
def export_excel(
    status_filter: Optional[str] = Query(None, alias="status"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Generates and streams a professional Cambodian expense ledger workbook (.xlsx)
    with formula injection protection and National Bank of Cambodia rate formatting.
    """
    if not current_user.workspace_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Must belong to an active workspace to export."
        )

    query = db.query(Receipt).filter(Receipt.workspace_id == current_user.workspace_id)

    if status_filter and status_filter != "ALL":
        query = query.filter(Receipt.status == status_filter)
    else:
        query = query.filter(Receipt.status.in_(["APPROVED", "REIMBURSED"]))

    receipts = query.order_by(Receipt.date.asc()).all()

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


@router.post("")
def export_demo_excel(payload: list[dict]):
    """
    Generates and streams a professional Excel ledger directly from client JSON items.
    Used for the live presentation sandbox and instant demo downloads without login.
    """
    approver_name = "Demo Executive Approver"
    excel_stream = generate_expense_ledger_excel(payload, approver_default=approver_name)

    headers = {
        "Content-Disposition": 'attachment; filename="Komnottra_Demo_Expense_Ledger_2026.xlsx"',
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    }

    return StreamingResponse(
        excel_stream,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers=headers,
    )
