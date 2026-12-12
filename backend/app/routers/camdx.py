"""
CamDX data beyond the supplier check, for workspace owners (it's the company's own tax
record): VAT refund preparation, books from GDT e-invoices, the fair-price check, and the credit passport with
the grants that let a lender read it. Plus the provider route the lender calls through
CamDX. See the services named below for how each works.
"""
from typing import List, Optional

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request, status
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.dependencies import WorkspaceContext, require_owner, require_unlocked_owner
from app.core.rate_limit import CAMDX_DATA_LIMIT, PROVIDER_LIMIT, ip_key, limiter
from app.database import get_db
from app.core.billing_dates import today_kh
from app.services import credit_passport, gdt_invoices, market_prices, vat_pack, vat_refund
from app.services.camdx_client import CamdxError
from app.services.camdx_records import CompanyNotFound, log_calls, require_enabled

router = APIRouter(prefix="/api/camdx", tags=["CamDX data"])
provider = APIRouter(prefix="/camdx/provider", tags=["CamDX provider"])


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


# ---------------------------------------------------------------------------
# Books from GDT e-invoices (app/services/gdt_invoices.py)
# ---------------------------------------------------------------------------

@router.get("/invoices")
@limiter.limit(CAMDX_DATA_LIMIT)
def get_invoices(request: Request, ctx: WorkspaceContext = Depends(require_owner), db: Session = Depends(get_db)):
    _enabled()
    try:
        payload, exchanges = gdt_invoices.list_invoices(db, ctx.workspace)
    except (CompanyNotFound, CamdxError) as e:
        _unavailable(e)
    log_calls(db, ctx.workspace.id, exchanges, "GDT e-invoices")
    db.commit()
    return {"success": True, **payload}


class AddInvoices(BaseModel):
    ids: List[str] = Field(..., min_length=1, max_length=gdt_invoices.MAX_ADD)


@router.post("/invoices/add")
@limiter.limit(CAMDX_DATA_LIMIT)
def add_invoices(request: Request, body: AddInvoices, ctx: WorkspaceContext = Depends(require_unlocked_owner),
                 db: Session = Depends(get_db)):
    _enabled()
    try:
        result = gdt_invoices.add_to_books(db, ctx, body.ids)
    except (CompanyNotFound, CamdxError) as e:
        db.rollback()
        _unavailable(e)
    n = len(result["created"])
    message = (f"Added {n} invoice{'s' if n != 1 else ''} to your books. They're waiting in Approvals."
               if n else "Nothing new to add.")
    return {"success": True, "message": message, **result}


# ---------------------------------------------------------------------------
# Fair-price check (app/services/market_prices.py)
# ---------------------------------------------------------------------------

@router.get("/prices")
@limiter.limit(CAMDX_DATA_LIMIT)
def get_prices(request: Request, ctx: WorkspaceContext = Depends(require_owner), db: Session = Depends(get_db)):
    _enabled()
    try:
        payload, exchanges = market_prices.check_prices(db, ctx.workspace)
    except (CompanyNotFound, CamdxError) as e:
        _unavailable(e)
    log_calls(db, ctx.workspace.id, exchanges, "Fair-price check")
    db.commit()
    return {"success": True, **payload}


# ---------------------------------------------------------------------------
# Credit passport and grants (app/services/credit_passport.py)
# ---------------------------------------------------------------------------

@router.get("/passport")
@limiter.limit(CAMDX_DATA_LIMIT)
def get_passport(request: Request, ctx: WorkspaceContext = Depends(require_owner), db: Session = Depends(get_db)):
    """What a lender would see with every section shared, plus the grants and who read what."""
    _enabled()
    try:
        passport, exchanges = credit_passport.build(db, ctx.workspace)
    except (CompanyNotFound, CamdxError) as e:
        _unavailable(e)
    log_calls(db, ctx.workspace.id, exchanges, "Credit passport preview")
    db.commit()
    return {"success": True, "passport": passport, "sections": list(credit_passport.SECTIONS),
            "grants": credit_passport.list_grants(db, ctx.workspace)}


class NewGrant(BaseModel):
    consumerId: str = Field(..., min_length=1, max_length=64)
    consumerName: str = Field(..., min_length=1, max_length=120)
    purpose: str = Field("", max_length=200)
    scope: List[str] = Field(default_factory=lambda: list(credit_passport.DEFAULT_SCOPE))
    days: int = 30


@router.post("/grants")
@limiter.limit(CAMDX_DATA_LIMIT)
def create_grant(request: Request, body: NewGrant, ctx: WorkspaceContext = Depends(require_unlocked_owner),
                 db: Session = Depends(get_db)):
    try:
        grant, secret = credit_passport.create_grant(db, ctx, body.consumerId, body.consumerName, body.purpose,
                                                     body.scope, body.days)
    except credit_passport.GrantError as e:
        raise HTTPException(status_code=e.status_code, detail=str(e))
    return {"success": True, "grant": credit_passport.grant_view(grant, []), "secret": secret,
            "message": f"{grant.consumer_name} can read your passport until you revoke it, or for {body.days} days."}


@router.post("/grants/{grant_id}/revoke")
def revoke_grant(grant_id: str, ctx: WorkspaceContext = Depends(require_owner), db: Session = Depends(get_db)):
    """Revoking works in a locked workspace too: taking consent back must always be possible."""
    try:
        grant = credit_passport.revoke_grant(db, ctx, grant_id)
    except credit_passport.GrantError as e:
        raise HTTPException(status_code=e.status_code, detail=str(e))
    return {"success": True, "grant": credit_passport.grant_view(grant, []),
            "message": f"{grant.consumer_name} can no longer read your passport."}


# ---------------------------------------------------------------------------
# Provider route: a lender asks through CamDX
# ---------------------------------------------------------------------------

@provider.get("/credit-passport")
@limiter.limit(PROVIDER_LIMIT, key_func=ip_key)
def serve_passport(
    request: Request,
    tin: str = Query(..., max_length=40),
    x_road_client: str = Header("", alias="X-Road-Client"),
    authorization: str = Header(""),
    db: Session = Depends(get_db),
):
    """
    Called by a lender's CamDX node, never by a browser: X-Road-Client is the lender's
    member id, the Bearer token the secret of the grant the business owner gave it.
    """
    secret = authorization[7:].strip() if authorization.lower().startswith("bearer ") else ""
    code, body = credit_passport.serve(db, x_road_client, secret, tin,
                                       request_id=request.headers.get("x-correlation-id"))
    return JSONResponse(status_code=code, content=body)
