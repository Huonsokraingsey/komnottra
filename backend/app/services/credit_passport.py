"""
Credit passport: the business's record as the government registries and its own approved
books show it, which the owner can let a bank or lender read through CamDX.

Komnottra is the *provider* here. A lender's request arrives through CamDX with its member
id (X-Road-Client) and the secret of a grant the owner made for it. Komnottra answers only
while that grant is live (not expired, not revoked), only with the sections the owner chose,
and writes every attempt, allowed or refused, to the exchange log, which the owner sees.

Sections (a grant's scope):
  identity     registered name, TIN, tax and business status, area          (MEF, MOC, MOP)
  compliance   business patent and licences                                 (MEF, MOT, MISTI)
  sales        sales declared to GDT, per month                             (MEF tax submissions)
  purchases    invoices from registered suppliers, per month                (MEF e-invoices)
  books        approved spending and income in Komnottra, and how much of the spending
               is from GDT-verified suppliers                               (Komnottra)

Never included, whatever the scope: receipt photos, line items, staff names, supplier names.
In production the provider route must only be reachable from Komnottra's CamDX security
server (network rules or mutual TLS), never from the internet or the Next.js proxy; the
grant secret is a second lock, and the only one in the sandbox, where no lender calls in.
"""
import hashlib
import json
import secrets
from collections import defaultdict
from datetime import date, datetime, timedelta
from typing import Any, Dict, List, Optional, Tuple

from sqlalchemy.orm import Session

from app.core.billing_dates import today_kh
from app.core.dependencies import WorkspaceContext
from app.models.entities import DataGrant, ExchangeLog, Receipt, Workspace
from app.services.camdx_client import CamdxClient, CamdxError, Exchange
from app.services.camdx_records import (
    COMMERCIAL_DOCUMENTS, MISTI_LICENCES, PATENTS, TAX_SUBMISSIONS, TOURISM_LICENCES, area_names, client, log_calls,
    money, own_company, parse_day, tins_by_org,
)
from app.services.supplier_check import normalize_tin

SECTIONS = ("identity", "compliance", "sales", "purchases", "books")
DEFAULT_SCOPE = ("identity", "compliance", "sales", "books")
MAX_DAYS = 90
SERVICE = "/camdx/provider/credit-passport"


class GrantError(Exception):
    def __init__(self, message: str, status_code: int = 400):
        super().__init__(message)
        self.status_code = status_code


# ---------------------------------------------------------------------------
# The passport
# ---------------------------------------------------------------------------

def _month(value: Any) -> str:
    return str(value or "")[:7]


def _patent(org_id: str, patents: List[Dict[str, Any]], today: date) -> Dict[str, Any]:
    own = [p for p in patents if p.get("company_single_id") == org_id]
    if not own:
        return {"status": "NONE", "year": None, "validUntil": None, "daysLeft": None}
    latest = max(own, key=lambda p: (int(p.get("patent_year") or 0), str(p.get("valid_until") or "")))
    until = parse_day(latest.get("valid_until"))
    status = str(latest.get("status") or "UNKNOWN").upper()
    if status == "ACTIVE" and until and until < today:
        status = "EXPIRED"
    return {"status": status, "year": latest.get("patent_year"), "activity": latest.get("main_business_activity"),
            "validUntil": until.isoformat() if until else None,
            "daysLeft": (until - today).days if until else None}


def _licences(org_id: str, cx: CamdxClient, exchanges: List[Exchange], today: date) -> List[Dict[str, Any]]:
    out = []
    for route, ministry in ((TOURISM_LICENCES, "Ministry of Tourism"), (MISTI_LICENCES, "Ministry of Industry")):
        try:
            rows = cx.list_all(route, exchanges=exchanges)
        except CamdxError:
            continue
        for lic in rows:
            if lic.get("holder_id") != org_id:
                continue
            until = parse_day(lic.get("expiry_date"))
            status = str(lic.get("status") or "UNKNOWN").upper()
            if status == "ACTIVE" and until and until < today:
                status = "EXPIRED"
            out.append({"type": str(lic.get("license_type") or "").upper(), "number": lic.get("license_number"),
                        "status": status, "expires": until.isoformat() if until else None, "issuer": ministry})
    return out


def _signals(identity, compliance, sales, books) -> List[Dict[str, str]]:
    sig: List[Dict[str, str]] = []
    if identity:
        sig.append({"level": "ok" if identity["taxStatus"] == "ACTIVE" else "warning",
                    "text": f"Tax registration {identity['taxStatus'].lower()} with GDT"})
    if compliance:
        p = compliance["patent"]
        if p["status"] == "ACTIVE" and p["daysLeft"] is not None and p["daysLeft"] <= 30:
            sig.append({"level": "warning", "text": f"Business patent expires in {p['daysLeft']} days"})
        elif p["status"] == "ACTIVE":
            sig.append({"level": "ok", "text": "Business patent active"})
        else:
            sig.append({"level": "warning", "text": "No active business patent"})
        for lic in compliance["licences"]:
            if lic["status"] != "ACTIVE":
                sig.append({"level": "warning", "text": f"{lic['type'].title()} licence {lic['status'].lower()}"})
    if sales is not None:
        months = len(sales["months"])
        sig.append({"level": "ok" if months else "info",
                    "text": f"Sales declared to GDT for {months} month{'s' if months != 1 else ''}" if months
                    else "No sales declared to GDT yet"})
    if books and books["verifiedShare"] is not None:
        pct = round(books["verifiedShare"] * 100)
        sig.append({"level": "ok" if pct >= 80 else "info",
                    "text": f"{pct}% of approved spending is with GDT-verified suppliers"})
    return sig


def _books(db: Session, workspace: Workspace, today: date) -> Dict[str, Any]:
    since = (today.replace(day=1) - timedelta(days=150)).replace(day=1)
    rows = (db.query(Receipt)
            .filter(Receipt.workspace_id == workspace.id, Receipt.status == "APPROVED")
            .all())
    months: Dict[str, Dict[str, float]] = defaultdict(lambda: {"spending": 0.0, "income": 0.0})
    spend = verified = 0.0
    for r in rows:
        d = parse_day(r.date)
        if d is None or d < since:
            continue
        amount = r.total_base_equiv or 0.0
        if (r.type or "EXPENSE") == "INCOME":
            months[d.strftime("%Y-%m")]["income"] += amount
        else:
            months[d.strftime("%Y-%m")]["spending"] += amount
            spend += amount
            if r.gdt_document_id or r.tin_status == "verified":
                verified += amount
    return {
        "currency": workspace.base_currency or "KHR",
        "months": [{"month": m, **{k: round(v, 2) for k, v in vals.items()}} for m, vals in sorted(months.items())],
        "verifiedShare": round(verified / spend, 4) if spend else None,
        "source": "Komnottra: approved receipts only",
    }


def build(db: Session, workspace: Workspace, scope=SECTIONS, cx: Optional[CamdxClient] = None,
          today: Optional[date] = None) -> Tuple[Dict[str, Any], List[Exchange]]:
    """The passport, with only the sections in `scope`. Raises CompanyNotFound / CamdxError."""
    cx = cx or client()
    today = today or today_kh()
    exchanges: List[Exchange] = []
    scope = [s for s in SECTIONS if s in scope]
    company = own_company(workspace, cx, exchanges)
    org_id = company["organizationId"]
    out: Dict[str, Any] = {"asOf": today.isoformat(), "scope": scope,
                           "company": {"tin": company["tin"], "name": company["name"]}}

    identity = compliance = sales = purchases = books = None
    if "identity" in scope:
        identity = {**{k: company[k] for k in ("tin", "name", "taxStatus", "businessStatus")},
                    "area": area_names(cx, exchanges).get(company["areaId"], ""),
                    "source": "General Department of Taxation · Ministry of Commerce"}
        out["identity"] = identity
    if "compliance" in scope:
        try:
            patents = cx.list_all(PATENTS, exchanges=exchanges)
        except CamdxError:
            patents = []
        compliance = {"patent": _patent(org_id, patents, today), "licences": _licences(org_id, cx, exchanges, today),
                      "source": "General Department of Taxation · Ministry of Tourism · Ministry of Industry"}
        out["compliance"] = compliance
    if "sales" in scope:
        sold = {d.get("id"): d for d in cx.list_all(COMMERCIAL_DOCUMENTS, {"supplier_id": org_id}, exchanges=exchanges)}
        subs = cx.list_all(TAX_SUBMISSIONS, {"organization_id": org_id}, exchanges=exchanges)
        by_month: Dict[str, Dict[str, float]] = defaultdict(lambda: {"invoices": 0, "total": 0.0, "vat": 0.0})
        for sub in subs:
            if str(sub.get("direction") or "").upper() != "SALE":
                continue
            m = by_month[_month(sub.get("period"))]
            for doc_id in sub.get("document_ids") or []:
                doc = sold.get(doc_id)
                if doc:
                    m["invoices"] += 1
                    m["total"] += money(doc.get("total_amount"))
                    m["vat"] += money(doc.get("tax_amount"))
        sales = {"currency": "KHR", "months": [{"month": k, **v} for k, v in sorted(by_month.items())],
                 "source": "General Department of Taxation: tax submissions"}
        out["sales"] = sales
    if "purchases" in scope:
        bought = cx.list_all(COMMERCIAL_DOCUMENTS, {"buyer_id": org_id}, exchanges=exchanges)
        registered = tins_by_org(cx, exchanges)
        by_month = defaultdict(lambda: {"invoices": 0, "total": 0.0, "fromRegistered": 0.0})
        for d in bought:
            if str(d.get("document_type") or "").upper() != "INVOICE":
                continue
            m = by_month[_month(d.get("issued_on"))]
            m["invoices"] += 1
            m["total"] += money(d.get("total_amount"))
            if d.get("supplier_id") in registered:
                m["fromRegistered"] += money(d.get("total_amount"))
        purchases = {"currency": "KHR", "months": [{"month": k, **v} for k, v in sorted(by_month.items())],
                     "source": "General Department of Taxation: e-invoices"}
        out["purchases"] = purchases
    if "books" in scope:
        books = _books(db, workspace, today)
        out["books"] = books

    out["signals"] = _signals(identity, compliance, sales, books)
    return out, exchanges


# ---------------------------------------------------------------------------
# Grants
# ---------------------------------------------------------------------------

def _hash(secret: str) -> str:
    return hashlib.sha256(secret.encode()).hexdigest()


def grant_state(g: DataGrant, now: Optional[datetime] = None) -> str:
    now = now or datetime.utcnow()
    if g.revoked_at:
        return "revoked"
    if g.expires_at <= now:
        return "expired"
    return "active"


def clean_scope(scope: Any) -> List[str]:
    chosen = [s for s in SECTIONS if isinstance(scope, list) and s in scope]
    if not chosen:
        raise GrantError("Choose at least one section to share.")
    return chosen


def create_grant(db: Session, ctx: WorkspaceContext, consumer_id: str, consumer_name: str, purpose: str,
                 scope: Any, days: int) -> Tuple[DataGrant, str]:
    """A new grant (commits). Returns it and its secret, which is shown once and never stored."""
    consumer_id = (consumer_id or "").strip().upper()
    consumer_name = (consumer_name or "").strip()
    if not consumer_id or not consumer_name:
        raise GrantError("Give the lender's name and its CamDX member id.")
    if len(consumer_id) > 64 or len(consumer_name) > 120 or len(purpose or "") > 200:
        raise GrantError("That's too long.")
    if not isinstance(days, int) or not 1 <= days <= MAX_DAYS:
        raise GrantError(f"A grant lasts between 1 and {MAX_DAYS} days.")
    if not normalize_tin(ctx.workspace.company_tin):
        raise GrantError("Add your company's TIN in Settings first.", 409)
    secret = "kdx_" + secrets.token_urlsafe(32)
    grant = DataGrant(
        workspace_id=ctx.workspace.id, consumer_id=consumer_id, consumer_name=consumer_name,
        purpose=(purpose or "").strip() or None, scope=json.dumps(clean_scope(scope)),
        secret_hash=_hash(secret), created_by_id=ctx.user.id,
        created_at=datetime.utcnow(), expires_at=datetime.utcnow() + timedelta(days=days),
    )
    db.add(grant)
    db.commit()
    db.refresh(grant)
    return grant, secret


def revoke_grant(db: Session, ctx: WorkspaceContext, grant_id: str) -> DataGrant:
    grant = db.query(DataGrant).filter(DataGrant.id == grant_id, DataGrant.workspace_id == ctx.workspace.id).first()
    if grant is None:
        raise GrantError("No such grant.", 404)
    if not grant.revoked_at:
        grant.revoked_at = datetime.utcnow()
        db.commit()
    return grant


def grant_view(g: DataGrant, accesses: List[ExchangeLog]) -> Dict[str, Any]:
    iso = lambda d: d.isoformat() + "Z" if d else None
    return {
        "id": g.id, "consumerId": g.consumer_id, "consumerName": g.consumer_name, "purpose": g.purpose,
        "scope": json.loads(g.scope), "state": grant_state(g),
        "createdAt": iso(g.created_at), "expiresAt": iso(g.expires_at), "revokedAt": iso(g.revoked_at),
        "lastUsedAt": iso(g.last_used_at),
        "accesses": [{"at": iso(a.created_at), "ok": a.ok, "status": a.status_code, "summary": a.summary,
                      "requestId": a.request_id} for a in accesses],
    }


def list_grants(db: Session, workspace: Workspace) -> List[Dict[str, Any]]:
    grants = (db.query(DataGrant).filter(DataGrant.workspace_id == workspace.id)
              .order_by(DataGrant.created_at.desc()).all())
    logs = (db.query(ExchangeLog)
            .filter(ExchangeLog.workspace_id == workspace.id, ExchangeLog.direction == "incoming",
                    ExchangeLog.service == SERVICE)
            .order_by(ExchangeLog.created_at.desc()).limit(500).all())
    return [grant_view(g, [a for a in logs if f"grant {g.id}" in (a.summary or "")][:20]) for g in grants]


# ---------------------------------------------------------------------------
# Provider: a lender's request through CamDX
# ---------------------------------------------------------------------------

def _log_incoming(db: Session, workspace_id: Optional[str], consumer: str, status_code: int, ok: bool,
                  summary: str, request_id: str) -> None:
    db.add(ExchangeLog(direction="incoming", workspace_id=workspace_id, counterparty=consumer[:64] or "unknown",
                       service=SERVICE, request_id=request_id, status_code=status_code, ok=ok, summary=summary[:300]))
    db.commit()


def serve(db: Session, consumer_id: str, secret: str, tin: str, request_id: Optional[str] = None,
          cx: Optional[CamdxClient] = None, today: Optional[date] = None) -> Tuple[int, Dict[str, Any]]:
    """
    Answers a lender: (HTTP status, body). Every attempt is logged. A refusal says why in
    general terms only, so a caller can't probe which businesses use Komnottra.
    """
    request_id = request_id or secrets.token_hex(8)
    consumer_id = (consumer_id or "").strip().upper()
    refused = {"code": 403, "message": "No valid consent from this business for this consumer."}
    grant = db.query(DataGrant).filter(DataGrant.secret_hash == _hash(secret or "")).first() if secret else None

    if grant is None:
        _log_incoming(db, None, consumer_id, 403, False, "Credit passport refused: unknown grant", request_id)
        return 403, refused
    ws = db.get(Workspace, grant.workspace_id)
    label = f"grant {grant.id}"
    if consumer_id != grant.consumer_id:
        _log_incoming(db, ws.id, consumer_id, 403, False,
                      f"Credit passport refused ({label}): member id {consumer_id or 'missing'} is not "
                      f"{grant.consumer_id}", request_id)
        return 403, refused
    state = grant_state(grant)
    if state != "active":
        _log_incoming(db, ws.id, consumer_id, 403, False, f"Credit passport refused ({label}): grant {state}",
                      request_id)
        return 403, refused
    if normalize_tin(tin) != normalize_tin(ws.company_tin):
        _log_incoming(db, ws.id, consumer_id, 403, False, f"Credit passport refused ({label}): wrong TIN asked",
                      request_id)
        return 403, refused

    scope = json.loads(grant.scope)
    try:
        passport, exchanges = build(db, ws, scope, cx=cx, today=today)
    except Exception:  # CamDX down or the company no longer found: nothing partial goes out
        _log_incoming(db, ws.id, consumer_id, 503, False, f"Credit passport not available ({label})", request_id)
        return 503, {"code": 503, "message": "The passport can't be built right now. Try again later."}
    log_calls(db, ws.id, exchanges, f"Credit passport for {grant.consumer_name}")
    grant.last_used_at = datetime.utcnow()
    _log_incoming(db, ws.id, consumer_id, 200, True,
                  f"Credit passport read by {grant.consumer_name} ({label}): {', '.join(scope)}", request_id)
    return 200, {"requestId": request_id, "consumer": grant.consumer_id, "grant": {
        "id": grant.id, "expiresAt": grant.expires_at.isoformat() + "Z", "purpose": grant.purpose}, **passport}
