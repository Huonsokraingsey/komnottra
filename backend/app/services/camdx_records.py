"""
Shared pieces for the features that use CamDX data beyond the supplier check: books from
GDT e-invoices (gdt_invoices.py), the fair-price check (market_prices.py) and the credit
passport (credit_passport.py).

All of them start from the workspace's own company: its TIN (Settings → company details)
is looked up in the MEF tax registry to find its organisation id, which is how the other
registries name it. Every CamDX call goes through camdx_client and is written to the
exchange log here.

Data minimisation, as in supplier_check.py: only business, tax, product and licence
records are used, never personal records.
"""
import re
import statistics
from datetime import date
from typing import Any, Dict, Iterable, List, Optional

from sqlalchemy.orm import Session

from app.models.entities import ExchangeLog, Workspace
from app.services import camdx_client
from app.services.camdx_client import CamdxClient, CamdxError, Exchange
from app.services.supplier_check import normalize_tin

TAX_REGISTRATIONS = "/mef/open-api/v1/tax-registrations"
ORGANIZATIONS = "/moc/open-api/v1/organizations"
COMMERCIAL_DOCUMENTS = "/mef/open-api/v1/commercial-documents"
TAX_SUBMISSIONS = "/mef/open-api/v1/tax-submissions"
PATENTS = "/mef/open-api/v1/patents"
PRODUCTS = "/misti/open-api/v1/products"
INSPECTION_NOTICES = "/misti/open-api/v1/inspection-notices"
MISTI_LICENCES = "/misti/open-api/v1/licenses"
TOURISM_LICENCES = "/mot/open-api/v1/licenses"
GEO_AREAS = "/mop/open-api/v1/geo-areas"


class CompanyNotFound(Exception):
    """The workspace has no company TIN, or no business is registered under it."""


def require_enabled() -> None:
    if not camdx_client.enabled():
        raise CamdxError("CamDX isn't switched on for this server.")


def client() -> CamdxClient:
    return camdx_client.get_client()


def log_calls(db: Session, workspace_id: Optional[str], exchanges: Iterable[Exchange], purpose: str) -> None:
    """Every CamDX call made for `purpose`, into the exchange log. The caller commits."""
    for ex in exchanges:
        db.add(ExchangeLog(
            direction="outgoing",
            workspace_id=workspace_id,
            counterparty=ex.service.strip("/").split("/")[0].upper(),  # MEF, MOC, MISTI…
            service=ex.service,
            request_id=ex.request_id,
            status_code=ex.status_code,
            ok=ex.ok,
            summary=f"{purpose}: {ex.summary}",
        ))


def own_company(workspace: Workspace, cx: CamdxClient, exchanges: List[Exchange]) -> Dict[str, Any]:
    """
    The workspace's company as the registries know it: organisation id, registered name,
    TIN, tax registration, status and area. Raises CompanyNotFound with a message the owner
    can act on.
    """
    tin = normalize_tin(workspace.company_tin)
    if not tin:
        raise CompanyNotFound("Add your company's TIN in Settings first: it's how CamDX finds your business.")
    registrations = cx.list_all(TAX_REGISTRATIONS, exchanges=exchanges)
    reg = next((r for r in registrations if normalize_tin(r.get("tin")) == tin), None)
    if reg is None:
        raise CompanyNotFound(f"No business is registered with the General Department of Taxation under {tin}. "
                              "Check the TIN in Settings.")
    orgs = organisations(cx, exchanges)
    org = orgs.get(reg.get("organization_id")) or {}
    return {
        "organizationId": reg.get("organization_id"),
        "taxRegistrationId": reg.get("id"),
        "tin": tin,
        "name": org.get("legal_name") or workspace.name,
        "taxStatus": str(reg.get("status") or "UNKNOWN").upper(),
        "businessStatus": str(org.get("status") or "UNKNOWN").upper(),
        "areaId": org.get("area_id"),
    }


def organisations(cx: CamdxClient, exchanges: List[Exchange]) -> Dict[str, Dict[str, Any]]:
    return {o.get("id"): o for o in cx.list_all(ORGANIZATIONS, exchanges=exchanges)}


def tins_by_org(cx: CamdxClient, exchanges: List[Exchange]) -> Dict[str, str]:
    return {r.get("organization_id"): normalize_tin(r.get("tin"))
            for r in cx.list_all(TAX_REGISTRATIONS, exchanges=exchanges) if r.get("organization_id")}


def area_names(cx: CamdxClient, exchanges: List[Exchange]) -> Dict[str, str]:
    """Area id → English name. Optional: an empty map if the geo service doesn't answer."""
    try:
        return {a.get("id"): a.get("name_en") or a.get("code") or "" for a in cx.list_all(GEO_AREAS, exchanges=exchanges)}
    except CamdxError:
        return {}


# ---------------------------------------------------------------------------
# Small helpers
# ---------------------------------------------------------------------------

def money(value: Any) -> float:
    """The sandbox sends amounts as decimal strings ("6200"). Bad values count as 0."""
    try:
        return float(value)
    except (TypeError, ValueError):
        return 0.0


def parse_day(value: Any) -> Optional[date]:
    try:
        return date.fromisoformat(str(value)[:10])
    except (TypeError, ValueError):
        return None


def item_key(name: Any) -> str:
    """
    How two line items are recognised as the same product: lower case, letters and digits
    only, and a plural "s" dropped ("Rattan baskets" = "rattan basket"). Pack sizes stay
    part of the name, since a wholesale lot and a single basket don't cost the same.
    """
    words = re.sub(r"[^a-z0-9ក-៿]+", " ", str(name or "").lower()).split()
    return " ".join(_singular(w) for w in words)


def _singular(w: str) -> str:
    if len(w) <= 3 or not w.endswith("s") or w.endswith("ss"):
        return w
    if w.endswith("ies"):
        return w[:-3] + "y"           # batteries → battery
    if w.endswith(("xes", "ches", "shes", "sses")):
        return w[:-2]                 # boxes → box, brushes → brush
    if w.endswith("ves"):
        return w[:-3] + "f"           # scarves → scarf
    return w[:-1]                     # baskets → basket


def median(values: List[float]) -> Optional[float]:
    return statistics.median(values) if values else None
