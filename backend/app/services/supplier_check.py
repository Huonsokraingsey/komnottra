"""
Supplier checks through CamDX: is the TIN on a receipt registered with the General
Department of Taxation, and does the shop name match? Plus two notes for the reviewer:
the supplier's tourism licence (Ministry of Tourism) and any rejected business
registration application (Ministry of Commerce).

The result is advice for a person, never a decision: nothing here blocks saving,
submitting or approving a receipt. If CamDX can't answer, the receipt is "unverified"
and can be checked again later (POST /api/receipts/{id}/verify).

Result statuses (receipts.tin_status):
  verified   the TIN is registered and active, and the shop name matches (or there's none to compare)
  mismatch   the TIN is registered to a business with a different name (possible fake invoice)
  inactive   the TIN is registered but not active
  not_found  no business is registered with this TIN
  unverified no TIN on the receipt, or CamDX didn't answer

Data minimisation: only business and tax registries are used, never personal records.
"""
import json
import logging
import re
from datetime import date, datetime
from difflib import SequenceMatcher
from typing import Any, Dict, List, Optional, Tuple

from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

from app.core.billing_dates import today_kh
from app.models.entities import ExchangeLog, Receipt
from app.services import camdx_client
from app.services.camdx_client import CamdxClient, CamdxError, Exchange

log = logging.getLogger(__name__)

TAX_REGISTRATIONS = "/mef/open-api/v1/tax-registrations"
ORGANIZATIONS = "/moc/open-api/v1/organizations"
TOURISM_LICENCES = "/mot/open-api/v1/licenses"
SERVICE_APPLICATIONS = "/moc/open-api/v1/service-applications"

STATUSES = ("verified", "mismatch", "inactive", "not_found", "unverified")

# Used only when the registry doesn't name its own data owner.
DEFAULT_SOURCES = {
    TAX_REGISTRATIONS: "General Department of Taxation",
    ORGANIZATIONS: "Ministry of Commerce",
    TOURISM_LICENCES: "Ministry of Tourism",
    SERVICE_APPLICATIONS: "Ministry of Commerce",
}


# ---------------------------------------------------------------------------
# Matching
# ---------------------------------------------------------------------------

def normalize_tin(value: Any) -> str:
    """Upper case, no spaces: " tin-0001 " and "TIN-0001" are the same TIN."""
    return re.sub(r"\s+", "", str(value or "")).upper()


def _name_key(value: Any) -> str:
    text = re.sub(r"[^\w\s]", " ", str(value or "").lower())
    return re.sub(r"\s+", " ", text).strip()


def names_match(receipt_name: Any, registered_name: Any) -> bool:
    """
    Loose on purpose: receipts often print a short form of the registered name
    ("Sothearos Handicraft" for "Samdech Sothearos handicraft workshop"), and OCR drops
    letters. Strict enough that a different business doesn't pass.
    """
    a, b = _name_key(receipt_name), _name_key(registered_name)
    if not a or not b:
        return False
    if a == b:
        return True
    short, long_ = sorted((a, b), key=len)
    # Whole words only: "Shop" isn't "…workshop".
    if len(short) >= 4 and f" {short} " in f" {long_} ":
        return True
    short_words, long_words = set(short.split()), set(long_.split())
    if len(short_words) >= 2 and short_words <= long_words:
        return True
    return SequenceMatcher(None, a, b).ratio() >= 0.85


def _parse_date(value: Any) -> Optional[date]:
    try:
        return date.fromisoformat(str(value)[:10])
    except (TypeError, ValueError):
        return None


# ---------------------------------------------------------------------------
# The check (no database: safe to run in a worker thread)
# ---------------------------------------------------------------------------

def _note(level: str, code: str, message: str, source: str) -> Dict[str, str]:
    return {"level": level, "code": code, "message": message, "source": source}


def _result(status: str, message: str, tin: str, **extra) -> Dict[str, Any]:
    return {
        "status": status,
        "message": message,
        "tin": tin,
        "checkedAt": datetime.utcnow().isoformat() + "Z",
        "supplier": extra.get("supplier"),
        "notes": extra.get("notes", []),
        "requestId": extra.get("request_id"),
    }


def _last_request_id(exchanges: List[Exchange], service: str) -> Optional[str]:
    for ex in reversed(exchanges):
        if ex.service == service and ex.ok:
            return ex.request_id
    return None


def check_supplier(tin: Any, payee: Any, client: Optional[CamdxClient] = None,
                   today: Optional[date] = None) -> Tuple[Dict[str, Any], List[Exchange]]:
    """Checks one receipt's supplier. Returns the result and the CamDX calls it made."""
    exchanges: List[Exchange] = []
    tin = normalize_tin(tin)
    if not tin:
        return _result("unverified", "No TIN on this receipt, so the supplier wasn't checked.", tin), exchanges

    client = client or camdx_client.get_client()
    today = today or today_kh()

    try:
        registrations = client.list_all(TAX_REGISTRATIONS, exchanges=exchanges)
        organizations = client.list_all(ORGANIZATIONS, exchanges=exchanges)
    except CamdxError as e:
        log.warning("CamDX supplier check failed: %s", e)
        return _result("unverified", "CamDX didn't answer, so the supplier wasn't checked. Try again later.",
                       tin), exchanges

    orgs = {o.get("id"): o for o in organizations}

    def source(service: str, record: Optional[Dict[str, Any]] = None) -> str:
        owner = orgs.get((record or {}).get("source_owner_id"))
        return (owner or {}).get("legal_name") or DEFAULT_SOURCES[service]

    request_id = _last_request_id(exchanges, TAX_REGISTRATIONS)
    reg = next((r for r in registrations if normalize_tin(r.get("tin")) == tin), None)
    tax_source = source(TAX_REGISTRATIONS, reg or (registrations[0] if registrations else None))
    if reg is None:
        return _result("not_found", f"No business is registered under tax ID {tin} at the {tax_source}.",
                       tin, request_id=request_id), exchanges

    org = orgs.get(reg.get("organization_id")) or {}
    registered_name = org.get("legal_name") or ""
    supplier = {"name": registered_name, "organizationId": reg.get("organization_id"),
                "registrationNumber": org.get("company_registration_number")}
    notes: List[Dict[str, str]] = []

    if str(reg.get("status") or "").upper() != "ACTIVE":
        status, message = "inactive", (
            f"Tax ID {tin} is registered to “{registered_name or 'a business'}”, but its tax registration is "
            f"{str(reg.get('status') or 'unknown').lower()}.")
    elif not str(payee or "").strip():
        status, message = "verified", (
            f"Tax ID {tin} is registered to “{registered_name}”. The receipt has no shop name to compare.")
    elif names_match(payee, registered_name):
        status, message = "verified", f"Tax ID {tin} is registered to “{registered_name}”."
    else:
        status, message = "mismatch", (
            f"Tax ID {tin} is registered to “{registered_name}”, not “{str(payee).strip()}”. "
            "Check the receipt is genuine.")
    notes.append(_note("ok" if status == "verified" else "warning", f"tin_{status}", message, tax_source))

    if org and str(org.get("status") or "").upper() not in ("", "ACTIVE"):
        notes.append(_note("warning", "business_not_active",
                           f"The Ministry of Commerce lists this business as {str(org['status']).lower()}.",
                           source(ORGANIZATIONS, org)))

    org_id = reg.get("organization_id")
    if org_id:
        notes.extend(_tourism_licence_notes(client, org_id, today, exchanges, source))
        notes.extend(_registration_notes(client, org_id, exchanges, source))

    return _result(status, message, tin, supplier=supplier, notes=notes, request_id=request_id), exchanges


def _tourism_licence_notes(client, org_id, today, exchanges, source) -> List[Dict[str, str]]:
    """Hotels and guesthouses need a tourism licence. No licence on record → no note
    (most suppliers aren't in tourism)."""
    try:
        licences = client.list_all(TOURISM_LICENCES, exchanges=exchanges)
    except CamdxError:
        return [_note("info", "tourism_licence_unchecked",
                      "The tourism licence couldn't be checked right now.", DEFAULT_SOURCES[TOURISM_LICENCES])]
    own = [lic for lic in licences
           if lic.get("holder_id") == org_id and str(lic.get("license_type") or "").upper() == "TOURISM"]
    if not own:
        return []
    # The licence that matters is the latest one.
    lic = max(own, key=lambda x: str(x.get("expiry_date") or ""))
    number = lic.get("license_number") or lic.get("id")
    state = str(lic.get("status") or "").upper()
    expiry = _parse_date(lic.get("expiry_date"))
    if state == "ACTIVE" and (expiry is None or expiry >= today):
        until = f" until {expiry.strftime('%d %b %Y')}" if expiry else ""
        return [_note("ok", "tourism_licence_active", f"Tourism licence {number} is active{until}.",
                      source(TOURISM_LICENCES, lic))]
    if state == "ACTIVE":  # past its expiry date
        state = "EXPIRED"
    return [_note("warning", f"tourism_licence_{state.lower() or 'unknown'}",
                  f"This supplier's tourism licence ({number}) is {state.lower() or 'not valid'}.",
                  source(TOURISM_LICENCES, lic))]


def _registration_notes(client, org_id, exchanges, source) -> List[Dict[str, str]]:
    """
    A rejected business registration *application* is worth a look, but it's only
    history: the business's current status is in the organisations registry. So this is
    an info note, never a warning, and never "unregistered".
    """
    try:
        applications = client.list_all(SERVICE_APPLICATIONS, exchanges=exchanges)
    except CamdxError:
        return []
    rejected = [a for a in applications
                if a.get("related_record_id") == org_id and str(a.get("status") or "").upper() == "REJECTED"]
    if not rejected:
        return []
    return [_note("info", "registration_application_rejected",
                  "A business registration application from this supplier was rejected by the Ministry of "
                  "Commerce. Its tax registration above is what counts today.",
                  source(SERVICE_APPLICATIONS, rejected[0]))]


# ---------------------------------------------------------------------------
# Saving
# ---------------------------------------------------------------------------

def save_result(db: Session, rec: Receipt, result: Dict[str, Any], exchanges: List[Exchange]) -> None:
    """Stores the result on the receipt and every CamDX call in the exchange log. The caller commits."""
    rec.tin_status = result["status"]
    rec.tin_checked_at = datetime.utcnow()
    rec.tin_request_id = result.get("requestId")
    rec.supplier_check_json = json.dumps(result)
    for ex in exchanges:
        db.add(ExchangeLog(
            direction="outgoing",
            workspace_id=rec.workspace_id,
            counterparty=ex.service.strip("/").split("/")[0].upper(),  # MEF, MOC, MOT…
            service=ex.service,
            request_id=ex.request_id,
            status_code=ex.status_code,
            ok=ex.ok,
            summary=f"Supplier check for receipt {rec.id}: {ex.summary}",
        ))


def clear_result(rec: Receipt) -> None:
    rec.tin_status = None
    rec.tin_checked_at = None
    rec.tin_request_id = None
    rec.supplier_check_json = None


def check_and_save(db: Session, rec: Receipt) -> bool:
    """
    Checks a receipt's supplier and saves the result (commits). Does nothing when CamDX
    is off. Never raises: a failed check must not break scanning, editing or approving.
    Returns whether a result was saved.
    """
    if not camdx_client.enabled():
        return False
    try:
        result, exchanges = check_supplier(rec.vendor_tin, rec.payee)
        save_result(db, rec, result, exchanges)
        db.commit()
        return True
    except Exception:
        log.exception("Supplier check for receipt %s failed", rec.id)
        db.rollback()
        return False


async def check_and_save_async(db: Session, rec: Receipt) -> bool:
    """check_and_save for async routes: the CamDX calls run in a worker thread."""
    if not camdx_client.enabled():
        return False
    try:
        result, exchanges = await run_in_threadpool(check_supplier, rec.vendor_tin, rec.payee)
        save_result(db, rec, result, exchanges)
        db.commit()
        return True
    except Exception:
        log.exception("Supplier check for receipt %s failed", rec.id)
        db.rollback()
        return False


def result_view(rec: Receipt) -> Optional[Dict[str, Any]]:
    """The saved result as the screens show it, or None when the receipt was never checked."""
    if not rec.tin_status or not rec.supplier_check_json:
        return None
    try:
        data = json.loads(rec.supplier_check_json)
    except (TypeError, ValueError):
        return None
    if not isinstance(data, dict):
        return None
    data["status"] = rec.tin_status
    return data


def check_key(rec: Receipt) -> Tuple[str, str]:
    """What the check depends on: if neither changed, the saved result still holds."""
    return normalize_tin(rec.vendor_tin), str(rec.payee or "").strip()


def recheck_if_changed(db: Session, rec: Receipt, before: Tuple[str, str]) -> None:
    """After an edit: checks again when the TIN or shop name changed (commits). With CamDX
    off, an old result is cleared rather than left describing another TIN."""
    if check_key(rec) == before:
        return
    if not camdx_client.enabled():
        if rec.tin_status is not None:
            clear_result(rec)
            db.commit()
        return
    check_and_save(db, rec)
