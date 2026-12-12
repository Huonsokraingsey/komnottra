"""
VAT refund preparation from CamDX data, for workspace owners (it's the company's own tax
record): the month's purchase lines checked against MEF and MOC records, the Form VAT 200
boxes, filing (carry forward or a simulated refund claim) and the refund pack.
See app/services/vat_refund.py, vat_form.py and vat_pack.py.
"""
from typing import Any, Dict, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from fastapi.responses import Response, StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.dependencies import WorkspaceContext, require_owner, require_unlocked_owner
from app.core.rate_limit import CAMDX_DATA_LIMIT, limiter
from app.database import get_db
from app.core.billing_dates import today_kh
from app.services import vat_form, vat_pack, vat_refund
from app.services.camdx_client import CamdxError
from app.services.camdx_records import CompanyNotFound, log_calls, require_enabled

router = APIRouter(prefix="/api/camdx", tags=["VAT refund (CamDX)"])


def _unavailable(e: Exception):
    if isinstance(e, CompanyNotFound):
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(e))
    raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY,
                        detail="CamDX didn't answer just now. Please try again in a minute.")


def _enabled():
    try:
        require_enabled()
    except CamdxError as e:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(e))


# ---------------------------------------------------------------------------
# VAT refund preparation (app/services/vat_refund.py)
# ---------------------------------------------------------------------------

def _vat_error(e: vat_refund.VatError):
    raise HTTPException(status_code=e.status_code, detail=str(e))


@router.get("/vat")
@limiter.limit(CAMDX_DATA_LIMIT)
def get_vat(request: Request, period: Optional[str] = Query(None, max_length=7),
            ctx: WorkspaceContext = Depends(require_owner), db: Session = Depends(get_db)):
    """The month's purchase lines with their CamDX checks, the VAT 200 boxes and the filing."""
    _enabled()
    try:
        payload, exchanges = vat_refund.month_view(db, ctx.workspace, period)
    except vat_refund.VatError as e:
        _vat_error(e)
    except (CompanyNotFound, CamdxError) as e:
        _unavailable(e)
    log_calls(db, ctx.workspace.id, exchanges, "VAT checks")
    db.commit()
    return {"success": True, **payload}


class FileReturn(BaseModel):
    choice: str = Field(..., pattern="^(REFUND|CARRY_FORWARD)$")


@router.post("/vat/{period}/file")
@limiter.limit(CAMDX_DATA_LIMIT)
def file_vat_return(request: Request, period: str, body: FileReturn,
                    ctx: WorkspaceContext = Depends(require_unlocked_owner), db: Session = Depends(get_db)):
    _enabled()
    try:
        rec, exchanges = vat_refund.file_return(db, ctx, period, body.choice)
    except vat_refund.VatError as e:
        db.rollback()
        _vat_error(e)
    except (CompanyNotFound, CamdxError) as e:
        db.rollback()
        _unavailable(e)
    log_calls(db, ctx.workspace.id, exchanges, f"VAT return {rec.period}")
    db.commit()
    message = (f"Refund claim submitted (simulated). Reference {rec.reference}." if rec.choice == vat_refund.REFUND
               else "Return filed. The credit carries to next month.")
    return {"success": True, "message": message, "filed": vat_refund.return_view(rec)}


@router.post("/vat/{period}/withdraw")
def withdraw_vat_return(period: str, ctx: WorkspaceContext = Depends(require_unlocked_owner),
                        db: Session = Depends(get_db)):
    try:
        vat_refund.withdraw(db, ctx, period)
    except vat_refund.VatError as e:
        _vat_error(e)
    return {"success": True, "message": "Withdrawn. You can change the lines and file again."}


class RefundBasis(BaseModel):
    basis: Optional[str] = Field(None, pattern="^(EXPORTER|QIP)$")


@router.post("/vat/basis")
def set_refund_basis(body: RefundBasis, ctx: WorkspaceContext = Depends(require_unlocked_owner),
                     db: Session = Depends(get_db)):
    """Exporter or QIP: may ask for a VAT refund in any month with a credit. None: after 3+ months."""
    try:
        vat_refund.set_basis(db, ctx, body.basis)
    except vat_refund.VatError as e:
        _vat_error(e)
    return {"success": True, "basis": body.basis}


class FixedAsset(BaseModel):
    fixedAsset: bool


@router.post("/vat/lines/{receipt_id}")
def set_vat_line(receipt_id: str, body: FixedAsset, ctx: WorkspaceContext = Depends(require_unlocked_owner),
                 db: Session = Depends(get_db)):
    try:
        vat_refund.set_fixed_asset(db, ctx, receipt_id, body.fixedAsset)
    except vat_refund.VatError as e:
        _vat_error(e)
    return {"success": True}


# Form VAT 200: preview, edits, PDF (app/services/vat_form.py)

def _month(db: Session, ctx: WorkspaceContext, period: str, purpose: str):
    _enabled()
    try:
        view, exchanges = vat_refund.month_view(db, ctx.workspace, vat_refund.valid_period(period))
    except vat_refund.VatError as e:
        _vat_error(e)
    except (CompanyNotFound, CamdxError) as e:
        _unavailable(e)
    log_calls(db, ctx.workspace.id, exchanges, purpose)
    db.commit()
    return view


@router.get("/vat/{period}/form")
@limiter.limit(CAMDX_DATA_LIMIT)
def vat_form_view(request: Request, period: str, ctx: WorkspaceContext = Depends(require_owner),
                  db: Session = Depends(get_db)):
    """The month's Form VAT 200, filled in: fields, where they go, and what to check."""
    view = _month(db, ctx, period, "VAT form")
    return {"success": True, **vat_form.form_view(db, ctx.workspace.id, view)}


class FormEdits(BaseModel):
    fields: Dict[str, Any] = Field(default_factory=dict)


@router.post("/vat/{period}/form")
@limiter.limit(CAMDX_DATA_LIMIT)
def save_vat_form(request: Request, period: str, body: FormEdits,
                  ctx: WorkspaceContext = Depends(require_unlocked_owner), db: Session = Depends(get_db)):
    """Keep the owner's changes to the form (only what differs from Komnottra's figures)."""
    if len(body.fields) > 2000:
        raise HTTPException(status_code=400, detail="Too many fields.")
    view = _month(db, ctx, period, "VAT form")
    try:
        edits = vat_form.save_edits(db, ctx, view, body.fields)
    except vat_refund.VatError as e:
        db.rollback()
        _vat_error(e)
    return {"success": True, "message": f"Saved. {len(edits)} field(s) differ from Komnottra's figures."
            if edits else "Back to Komnottra's figures.", **vat_form.form_view(db, ctx.workspace.id, view)}


@router.get("/vat/{period}/form/pdf")
@limiter.limit(CAMDX_DATA_LIMIT)
def vat_form_pdf(request: Request, period: str, ctx: WorkspaceContext = Depends(require_owner),
                 db: Session = Depends(get_db)):
    view = _month(db, ctx, period, "VAT form PDF")
    form = vat_form.form_view(db, ctx.workspace.id, view)
    pdf = vat_form.build_pdf(form)
    return Response(content=pdf, media_type="application/pdf",
                    headers={"Content-Disposition": f'attachment; filename="{form["filename"]}"',
                             "Cache-Control": "no-store"})


@router.get("/vat/{period}/pack")
@limiter.limit(CAMDX_DATA_LIMIT)
def vat_pack_file(request: Request, period: str, ctx: WorkspaceContext = Depends(require_owner),
                  db: Session = Depends(get_db)):
    """The refund pack as one Excel workbook (Box 20, checks, checklist, cover letter)."""
    _enabled()
    try:
        view, exchanges = vat_refund.month_view(db, ctx.workspace, vat_refund.valid_period(period))
    except vat_refund.VatError as e:
        _vat_error(e)
    except (CompanyNotFound, CamdxError) as e:
        _unavailable(e)
    log_calls(db, ctx.workspace.id, exchanges, "VAT refund pack")
    db.commit()
    stream = vat_pack.build_pack(view, ctx.workspace.name, today_kh())
    return StreamingResponse(
        stream, media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="Komnottra_VAT_refund_pack_{view["period"]}.xlsx"'},
    )
