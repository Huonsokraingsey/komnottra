"""
VAT refund preparation: every purchase checked against government records through CamDX,
the month's VAT return (VAT 200 boxes) worked out from the lines that pass, and a refund
claim submitted to GDT (simulated: the CamDX sandbox is read-only).

A purchase line is a receipt in the books (EXPENSE, waiting for approval or approved),
scanned or added from a GDT e-invoice. Each gets these checks:

  1 tin        the seller's TIN is registered and active           MEF tax registrations
  2 name       the shop name matches the registered company        MOC organizations
  3 invoice    GDT holds the tax invoice, and it's valid           MEF commercial documents
  4 amounts    net and VAT match GDT's invoice                     MEF commercial documents
  5 declared   the supplier declared this sale to GDT              MEF tax submissions (SALE)
  6 patent     the supplier had a valid patent on the invoice date MEF patents
  7 document   a tax invoice with VAT on it                         Komnottra rules
  8 duplicate  the same invoice isn't claimed twice                Komnottra
  9 month      GDT's invoice is dated in this return's month       Komnottra

A failed check makes the line "no" (not creditable: its value goes in box 06), a warning
makes it "fix" (held back until someone fixes it), and a line that passes everything is
"ok". Only "ok" lines the owner has approved count in boxes 07/08 and the Box 20 list.

Check 5 reads other companies' sales returns. Only GDT can do that in real life: the demo
runs it on the sandbox's synthetic data, and the page says "in production, GDT runs this".

When a refund may be asked (Instruction 018 MEF.GDT, 8 Aug 2023; Prakas 576, 19 Jun 2018):
exporters and qualified investment projects (QIP) in any month with a credit; everyone else
once the credit has lasted more than three months in a row. Ask within 3–6 months of that,
and within a year, or GDT's 40-working-day timeline no longer applies. Before then the credit
is carried forward (box 18), so the return never asks for what the rules don't allow.

The pre-review (pre_review) is for GDT's officer: what Komnottra already matched for every
claimed invoice, and the CamDX requests behind it, so the desk review only has what's left.

This prepares records; GDT decides what is refunded.
"""
import json
import re
import secrets
from datetime import date, datetime, timedelta
from typing import Any, Dict, List, Optional, Tuple

from sqlalchemy.orm import Session

from app.core.billing_dates import today_kh
from app.core.dependencies import WorkspaceContext
from app.models.entities import ExchangeLog, Receipt, ReceiptPhoto, VatReturn
from app.services.camdx_client import CamdxClient, Exchange
from app.services.camdx_records import (
    COMMERCIAL_DOCUMENTS, PATENTS, TAX_REGISTRATIONS, TAX_SUBMISSIONS, area_list, client, money, organisations,
    own_company, parse_day,
)
from app.services.excel_export import parse_receipt_date
from app.services.supplier_check import names_match, normalize_tin

OK, FIX, NO = "ok", "fix", "no"
LINE_STATUSES = ("PENDING", "APPROVED")   # drafts are private to the scanner; rejected ones are out
REFUND, CARRY_FORWARD = "REFUND", "CARRY_FORWARD"
WORKING_DAYS_TO_DECIDE = 40               # GDT's target when a claim is complete (Prakas 576)
DUE_DAY_EFILING = 25                      # monthly return filed on E-Filing (and paid online): the 25th
DUE_DAY_PAPER = 20                        # on paper: the 20th of the next month
CREDIT_MONTHS_TO_ASK = 4                  # "input VAT credits for more than three consecutive months"
ASK_WITHIN_MONTHS = 12                    # after that, GDT's refund timeline no longer applies
CREDIT_EXPIRES_MONTHS = 36                # credits older than three years (N-3) aren't refunded
BASES = {
    "EXPORTER": "Exporter (main activity is exports)",
    "QIP": "Qualified investment project (QIP)",
}
GDT_CHECKS = ("tin", "invoice", "amounts", "declared", "patent")   # what GDT's desk review verifies
VAT_RATE = 0.10

# Box meanings as printed on GDT's Form VAT 200 (Return for Value Added Tax).
BOXES = {
    "05": "Input tax credit from previous month",
    "06": "Non-taxable or non-creditable purchases",
    "07": "Standard rated local purchases (value excl. VAT)",
    "08": "Standard rated local purchases (VAT)",
    "09": "Standard rated imports (value excl. VAT)",
    "10": "Standard rated imports (VAT)",
    "11": "Total amount of input tax (05+08+10)",
    "12": "Non-taxable sales",
    "13": "Exports (0%)",
    "14": "Standard rated sales (value excl. VAT)",
    "15": "Standard rated sales (VAT)",
    "16": "If box 15 exceeds box 11, pay the difference",
    "17": "Refund (box 11 exceeds box 15)",
    "18": "Credit carried forward (box 11 exceeds box 15)",
}


class VatError(Exception):
    def __init__(self, message: str, status_code: int = 400):
        super().__init__(message)
        self.status_code = status_code


# ---------------------------------------------------------------------------
# Small helpers
# ---------------------------------------------------------------------------

def valid_period(period: Any) -> str:
    text = str(period or "").strip()
    m = re.fullmatch(r"(\d{4})-(\d{2})", text)
    if not m or not 1 <= int(m.group(2)) <= 12:
        raise VatError("The month must look like 2026-11.")
    return text


def period_of(value: Any) -> Optional[str]:
    d = parse_receipt_date(value)
    return d.strftime("%Y-%m") if d else None


def shift_period(period: str, months: int) -> str:
    y, m = int(period[:4]), int(period[5:7])
    n = y * 12 + (m - 1) + months
    return f"{n // 12:04d}-{n % 12 + 1:02d}"


def due_date(period: str, efiling: bool = True) -> date:
    """Komnottra prepares the return for E-Filing, so the 25th; on paper it's the 20th."""
    nxt = shift_period(period, 1)
    return date(int(nxt[:4]), int(nxt[5:7]), DUE_DAY_EFILING if efiling else DUE_DAY_PAPER)


def add_working_days(start: date, days: int) -> date:
    d = start
    while days > 0:
        d += timedelta(days=1)
        if d.weekday() < 5:
            days -= 1
    return d


def _ref_key(value: Any) -> str:
    """Invoice numbers compared without spaces, #, dashes, dots or slashes: "DOC 0201" = "DOC-0201"."""
    return re.sub(r"[\s#\-_./]+", "", str(value or "")).upper()


def _khr(rec: Receipt, amount: float) -> float:
    """Receipt amounts in riel: a USD receipt uses the rate saved on it."""
    if (rec.currency or "KHR").upper() == "USD":
        return round((amount or 0) * (rec.rate or 1))
    return round(amount or 0, 2)


def _raw(rec: Receipt) -> Dict[str, Any]:
    try:
        data = json.loads(rec.raw_extracted_json or "{}")
        return data if isinstance(data, dict) else {}
    except (TypeError, ValueError):
        return {}


def _riel(x: float) -> str:
    return f"{round(x):,}៛"


def _check(code: str, level: str, label: str, message: str, source: str = "") -> Dict[str, str]:
    return {"code": code, "level": level, "label": label, "message": message, "source": source}


# ---------------------------------------------------------------------------
# Loading
# ---------------------------------------------------------------------------

class Records:
    """What CamDX says, loaded once per page view."""

    def __init__(self, workspace, cx: CamdxClient, exchanges: List[Exchange]):
        self.company = own_company(workspace, cx, exchanges)
        org_id = self.company["organizationId"]
        self.orgs = organisations(cx, exchanges)
        self.regs = {normalize_tin(r.get("tin")): r for r in cx.list_all(TAX_REGISTRATIONS, exchanges=exchanges)}
        self.bought = cx.list_all(COMMERCIAL_DOCUMENTS, {"buyer_id": org_id}, exchanges=exchanges)
        self.sold = cx.list_all(COMMERCIAL_DOCUMENTS, {"supplier_id": org_id}, exchanges=exchanges)
        self.submissions = cx.list_all(TAX_SUBMISSIONS, exchanges=exchanges)
        self.patents = cx.list_all(PATENTS, exchanges=exchanges)
        self.by_id = {d.get("id"): d for d in self.bought + self.sold}
        self.by_ref: Dict[str, List[Dict[str, Any]]] = {}
        for d in self.bought:
            self.by_ref.setdefault(_ref_key(d.get("document_ref")), []).append(d)
        self.enterprise = _enterprise(self.orgs.get(org_id) or {}, self.company, area_list(cx, exchanges))
        self.declared: Dict[str, Dict[str, Any]] = {}
        for sub in self.submissions:
            if str(sub.get("direction") or "").upper() == "SALE":
                for doc_id in sub.get("document_ids") or []:
                    self.declared[doc_id] = sub

    def find_document(self, rec: Receipt, supplier_org: Optional[str]) -> Optional[Dict[str, Any]]:
        if rec.gdt_document_id and rec.gdt_document_id in self.by_id:
            return self.by_id[rec.gdt_document_id]
        found = self.by_ref.get(_ref_key(rec.receipt_no)) if rec.receipt_no else None
        if not found:
            return None
        same_supplier = [d for d in found if supplier_org and d.get("supplier_id") == supplier_org]
        pool = same_supplier or found
        invoices = [d for d in pool if str(d.get("document_type") or "").upper() == "INVOICE"]
        return (invoices or pool)[0]

    def related_invoice(self, doc: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        for rid in doc.get("related_document_ids") or []:
            rel = self.by_id.get(rid)
            if rel and str(rel.get("document_type") or "").upper() == "INVOICE":
                return rel
        return None

    def patent_on(self, org_id: Optional[str], day: Optional[date]) -> Optional[Dict[str, Any]]:
        if not org_id or not day:
            return None
        for p in self.patents:
            if p.get("company_single_id") != org_id:
                continue
            if str(p.get("status") or "").upper() == "REVOKED":
                continue
            until = parse_day(p.get("valid_until"))
            year = p.get("patent_year")
            if until and until >= day and (year in (None, "") or int(year) == day.year):
                return p
        return None


AREA_LEVELS = {"COMMUNE": "sangkat", "DISTRICT": "district", "PROVINCE": "municipality"}


def _enterprise(org: Dict[str, Any], company: Dict[str, Any], areas: List[Dict[str, Any]]) -> Dict[str, str]:
    """
    Box 03 of the return, from the MOC company record (business data only, no owner details).
    The address's sangkat, district and municipality come from the MOP area records: the
    company's area and its parents.
    """
    addr = org.get("company_address") if isinstance(org.get("company_address"), dict) else {}
    by_id = {a.get("id"): a for a in areas}
    by_code = {a.get("code"): a for a in areas}
    chain: Dict[str, str] = {}
    a, steps = by_id.get(org.get("area_id")), 0
    while a and steps < 6:
        key = AREA_LEVELS.get(str(a.get("level") or "").upper())
        if key and key not in chain:
            chain[key] = a.get("name_en") or ""
        a, steps = by_code.get(a.get("parent_code")), steps + 1
    first = by_id.get(org.get("area_id"))
    area = (first or {}).get("name_en") or addr.get("region_code") or ""
    parts = [f"No. {addr['house']}" if addr.get("house") else "", addr.get("street") or "", area]
    activity = org.get("main_business_activity")
    activity = activity.get("description_en") if isinstance(activity, dict) else (activity or "")
    return {
        "name": org.get("legal_name") or company.get("name") or "",
        "activity": str(activity or ""),
        "address": ", ".join(p for p in parts if p),
        "house": str(addr.get("house") or ""),
        "street": str(addr.get("street") or ""),
        "sangkat": chain.get("sangkat") or (area if first and not chain else ""),
        "district": chain.get("district", ""),
        "municipality": chain.get("municipality", ""),
        "phone": org.get("company_telephone_number") or "",
        "email": org.get("company_email") or "",
    }


def _purchases(db: Session, workspace_id: str) -> List[Receipt]:
    return (db.query(Receipt)
            .filter(Receipt.workspace_id == workspace_id, Receipt.type == "EXPENSE",
                    Receipt.status.in_(LINE_STATUSES))
            .order_by(Receipt.created_at.asc(), Receipt.id.asc())
            .all())


# ---------------------------------------------------------------------------
# The checks
# ---------------------------------------------------------------------------

def check_line(rec: Receipt, period: str, data: Records, earlier: Dict[Tuple[str, str], Receipt]) -> Dict[str, Any]:
    checks: List[Dict[str, str]] = []
    raw = _raw(rec)
    tin = normalize_tin(rec.vendor_tin)
    net, vat = _khr(rec, rec.amount_excl_vat), _khr(rec, rec.vat)
    total = _khr(rec, rec.total)

    # 1. TIN
    reg = data.regs.get(tin) if tin else None
    supplier_org = reg.get("organization_id") if reg else None
    if not tin:
        checks.append(_check("tin", "fail", "Seller TIN",
                             "No seller TIN on this receipt. VAT can only be claimed on a tax invoice "
                             "that shows the seller's TIN.", "MEF"))
    elif reg is None:
        checks.append(_check("tin", "warn", "Seller TIN",
                             f"{tin} isn't in GDT's tax registry. Check the TIN against the receipt.", "MEF"))
    elif str(reg.get("status") or "").upper() != "ACTIVE":
        checks.append(_check("tin", "fail", "Seller TIN",
                             f"{tin} is {str(reg.get('status')).lower()} with GDT: VAT from it can't be claimed.",
                             "MEF"))
    else:
        checks.append(_check("tin", "ok", "Seller TIN", f"{tin} is registered and active.", "MEF"))

    # 2. Registered name
    official = (data.orgs.get(supplier_org) or {}).get("legal_name") if supplier_org else None
    if official:
        if names_match(rec.payee, official):
            checks.append(_check("name", "ok", "Registered name", f"Registered as “{official}”.", "MOC"))
        elif not (rec.payee or "").strip():
            checks.append(_check("name", "warn", "Registered name",
                                 f"No shop name on the receipt. The TIN is registered to “{official}”.", "MOC"))
        else:
            checks.append(_check("name", "warn", "Registered name",
                                 f"The receipt says “{rec.payee}”, but {tin} is registered to “{official}”.", "MOC"))

    # 3. GDT's tax invoice
    doc = data.find_document(rec, supplier_org)
    inv = None
    if doc is None:
        checks.append(_check("invoice", "warn", "Tax invoice in GDT records",
                             "Not found in GDT's e-invoice records. The supplier may not be on CamInvoice yet: "
                             "keep the original tax invoice as evidence.", "MEF"))
    else:
        kind = str(doc.get("document_type") or "").upper()
        if kind != "INVOICE":
            inv = data.related_invoice(doc)
            hint = f" GDT's tax invoice for this purchase is {inv.get('document_ref')}." if inv else ""
            checks.append(_check("invoice", "warn", "Tax invoice in GDT records",
                                 f"{doc.get('document_ref')} is a {kind.replace('_', ' ').lower()} in GDT's records, "
                                 f"not a tax invoice.{hint}", "MEF"))
        else:
            inv = doc
            state = str(doc.get("status") or "").upper()
            if state == "VERIFIED":
                checks.append(_check("invoice", "ok", "Tax invoice in GDT records",
                                     f"{doc.get('document_ref')} is a verified e-invoice.", "MEF"))
            elif state in ("VOID", "REJECTED"):
                checks.append(_check("invoice", "fail", "Tax invoice in GDT records",
                                     f"{doc.get('document_ref')} is {state.lower()} in GDT's records.", "MEF"))
            else:
                checks.append(_check("invoice", "warn", "Tax invoice in GDT records",
                                     f"{doc.get('document_ref')} is still {state.lower() or 'unverified'} at GDT.",
                                     "MEF"))

    # 4. Amounts
    if inv is not None:
        g_net, g_vat, g_total = money(inv.get("net_amount")), money(inv.get("tax_amount")), money(inv.get("total_amount"))
        tolerance = lambda a: max(1.0, abs(a) * 0.005)
        same = abs(net - g_net) <= tolerance(g_net) and abs(vat - g_vat) <= tolerance(g_vat) \
            and abs(total - g_total) <= tolerance(g_total)
        if same:
            checks.append(_check("amounts", "ok", "Amounts match",
                                 f"Value {_riel(g_net)} and VAT {_riel(g_vat)} match GDT's invoice.", "MEF"))
        else:
            checks.append(_check("amounts", "warn", "Amounts match",
                                 f"This receipt: {_riel(total)} (VAT {_riel(vat)}). GDT's invoice "
                                 f"{inv.get('document_ref')}: {_riel(g_total)} (VAT {_riel(g_vat)}).", "MEF"))

        # 5. Declared by the supplier
        sub = data.declared.get(inv.get("id"))
        if sub:
            checks.append(_check("declared", "ok", "Supplier declared the sale",
                                 f"In the supplier's {sub.get('period')} sales return to GDT.", "MEF"))
        else:
            checks.append(_check("declared", "warn", "Supplier declared the sale",
                                 "The supplier hasn't declared this sale to GDT. VAT the supplier didn't declare "
                                 "is usually refused: ask them to file it. (In production, GDT runs this check.)",
                                 "MEF"))

        # 9. Month
        issued = str(inv.get("issued_on") or "")[:7]
        if issued and issued != period:
            checks.append(_check("month", "warn", "Return month",
                                 f"GDT's invoice is dated {inv.get('issued_on')}: claim it in the {issued} return.",
                                 "Komnottra"))

    # 6. Patent on the invoice date
    day = parse_day((inv or {}).get("issued_on")) or parse_receipt_date(rec.date)
    if supplier_org:
        p = data.patent_on(supplier_org, day)
        if p:
            checks.append(_check("patent", "ok", "Supplier patent",
                                 f"Valid business patent until {p.get('valid_until')}.", "MEF"))
        else:
            checks.append(_check("patent", "warn", "Supplier patent",
                                 f"No valid business patent for the supplier on {day.isoformat() if day else 'that date'}.",
                                 "MEF"))

    # 7. A tax invoice with VAT on it
    doc_type = str(raw.get("documentType") or "").lower()
    if vat <= 0:
        checks.append(_check("document", "fail", "VAT to claim",
                             "No VAT on this purchase, so there's nothing to claim. Its value goes in box 06.",
                             "Komnottra"))
    elif doc_type == "receipt" and inv is None:
        checks.append(_check("document", "fail", "Tax invoice",
                             "This is a simple receipt, not a tax invoice. Ask the supplier for a tax invoice.",
                             "Komnottra"))
    elif not (rec.receipt_no or "").strip():
        checks.append(_check("document", "warn", "Tax invoice", "No invoice number on this receipt.", "Komnottra"))
    else:
        checks.append(_check("document", "ok", "VAT to claim", f"{_riel(vat)} VAT on a tax invoice.", "Komnottra"))

    # 8. Duplicate
    key = (tin, _ref_key(rec.receipt_no))
    if tin and key[1]:
        first = earlier.get(key)
        if first is not None and first.id != rec.id:
            checks.append(_check("duplicate", "fail", "Claimed once",
                                 f"The same invoice is already in your books (receipt from {first.date}).",
                                 "Komnottra"))
        else:
            earlier.setdefault(key, rec)

    levels = {c["level"] for c in checks}
    status = NO if "fail" in levels else FIX if "warn" in levels else OK
    approved = rec.status == "APPROVED"
    photos = getattr(rec, "_photo_count", 0)
    return {
        "receiptId": rec.id,
        "date": rec.date,
        "ref": rec.receipt_no or "",
        "supplier": {"name": rec.payee or "", "tin": tin, "officialName": official},
        "description": rec.description or ", ".join(i.get("name", "") for i in (raw.get("items") or [])[:3]),
        "qty": raw.get("qty") or 1,
        "currency": (rec.currency or "KHR").upper(),
        "net": net,
        "vat": vat,
        "total": total,
        "gdtRef": (inv or doc or {}).get("document_ref"),
        "gdtDocumentId": (inv or {}).get("id"),
        "fromEInvoice": bool(rec.gdt_document_id),
        "approval": rec.status,
        "fixedAsset": bool(raw.get("fixedAsset")),
        "photos": photos,
        "status": status,
        "counts": status == OK and approved,
        "checks": checks,
    }


# ---------------------------------------------------------------------------
# The month
# ---------------------------------------------------------------------------

def _sales(data: Records, period: str) -> Dict[str, Any]:
    """Our sales for the month, from our own SALE submissions to GDT."""
    org_id = data.company["organizationId"]
    subs = [s for s in data.submissions if s.get("organization_id") == org_id
            and str(s.get("direction") or "").upper() == "SALE" and s.get("period") == period]
    docs = [data.by_id[i] for s in subs for i in (s.get("document_ids") or []) if i in data.by_id]
    zero = [d for d in docs if money(d.get("tax_amount")) <= 0]
    taxed = [d for d in docs if money(d.get("tax_amount")) > 0]
    return {
        "declared": bool(subs),
        "invoices": len(docs),
        "zeroRated": sum(money(d.get("net_amount")) for d in zero),
        "taxedNet": sum(money(d.get("net_amount")) for d in taxed),
        "taxedVat": sum(money(d.get("tax_amount")) for d in taxed),
        "documents": [{"ref": d.get("document_ref"), "date": d.get("issued_on"), "net": money(d.get("net_amount")),
                       "vat": money(d.get("tax_amount")), "zeroRated": money(d.get("tax_amount")) <= 0,
                       "lines": [{"description": str(l.get("description") or ""), "qty": money(l.get("quantity")) or 1,
                                  "net": money(l.get("net_amount"))}
                                 for l in (d.get("lines") or []) if isinstance(l, dict)],
                       "buyer": (data.orgs.get(d.get("buyer_id")) or {}).get("legal_name") or d.get("buyer_id")}
                      for d in sorted(docs, key=lambda d: (d.get("issued_on") or "", d.get("document_ref") or ""))],
    }


def _carried_in(db: Session, workspace_id: str, period: str) -> float:
    prev = (db.query(VatReturn)
            .filter(VatReturn.workspace_id == workspace_id, VatReturn.period == shift_period(period, -1))
            .first())
    if prev is None or prev.choice != CARRY_FORWARD:
        return 0.0
    return float(_json(prev.boxes).get("18") or 0)


def _credit_months(db: Session, workspace_id: str, period: str) -> int:
    """How many months in a row the credit has been carried forward before this one."""
    n, p = 0, shift_period(period, -1)
    while n < 36:
        r = db.query(VatReturn).filter(VatReturn.workspace_id == workspace_id, VatReturn.period == p).first()
        if r is None or r.choice != CARRY_FORWARD or float(_json(r.boxes).get("18") or 0) <= 0:
            break
        n, p = n + 1, shift_period(p, -1)
    return n


def boxes(lines: List[Dict[str, Any]], sales: Dict[str, Any], carried: float, choice: Optional[str]) -> Dict[str, float]:
    counted = [l for l in lines if l["counts"]]
    b = {k: 0.0 for k in BOXES}
    b["05"] = carried
    b["06"] = sum(l["net"] for l in lines if l["status"] == NO)
    b["07"] = sum(l["net"] for l in counted)
    b["08"] = sum(l["vat"] for l in counted)
    b["11"] = b["05"] + b["08"] + b["10"]
    # Sales with no VAT to buyers in Cambodia are non-taxable sales (box 12). Exports at 0%
    # (box 13, Box 21) need customs declarations, which the CamDX sandbox doesn't have.
    b["12"] = sales["zeroRated"]
    b["14"] = sales["taxedNet"]
    b["15"] = sales["taxedVat"]
    b["16"] = max(0.0, b["15"] - b["11"])
    credit = max(0.0, b["11"] - b["15"])
    b["17"] = credit if choice == REFUND else 0.0
    b["18"] = 0.0 if choice == REFUND else credit
    return {k: round(v, 2) for k, v in b.items()}


def _json(text: Optional[str]) -> Dict[str, Any]:
    try:
        v = json.loads(text or "{}")
        return v if isinstance(v, dict) else {}
    except (TypeError, ValueError):
        return {}


def _periods(db: Session, workspace_id: str, purchases: List[Receipt], data: Records) -> List[str]:
    seen = {period_of(r.date) for r in purchases}
    org_id = data.company["organizationId"]
    seen |= {s.get("period") for s in data.submissions if s.get("organization_id") == org_id}
    seen |= {r.period for r in db.query(VatReturn).filter(VatReturn.workspace_id == workspace_id).all()}
    return sorted((p for p in seen if p), reverse=True)


def _long(d: date) -> str:
    return f"{d.day} {d.strftime('%b %Y')}"


def refund_eligibility(period: str, credit: float, months_carried: int, basis: Optional[str],
                       exports: float) -> Dict[str, Any]:
    """May this month's return ask for a refund (box 17), or must the credit carry forward (box 18)?"""
    months = months_carried + 1 if credit > 0 else 0
    first = shift_period(period, -months_carried) if credit > 0 else None
    if exports > 0 and basis not in BASES:
        basis = "EXPORTER"
    out = {"eligible": False, "basis": basis if basis in BASES else None, "creditMonths": months,
           "monthsNeeded": CREDIT_MONTHS_TO_ASK, "creditSince": first, "eligibleFrom": None, "askBy": None,
           "late": False, "reason": ""}
    if credit <= 0:
        out["reason"] = "No VAT credit this month, so there's nothing to refund."
        return out
    if months > CREDIT_EXPIRES_MONTHS:
        out["reason"] = ("This credit is more than three years old. GDT doesn't refund credits older than "
                         "three years.")
        return out
    if basis in BASES:
        out.update(eligible=True, eligibleFrom=period,
                   reason=f"As an {'exporter' if basis == 'EXPORTER' else 'approved investment project (QIP)'}, "
                          "you can ask for a refund in any month with a VAT credit.")
        return out
    eligible_from = shift_period(first, CREDIT_MONTHS_TO_ASK - 1)
    ask_by = shift_period(eligible_from, ASK_WITHIN_MONTHS - 1)
    out.update(eligibleFrom=eligible_from, askBy=ask_by)
    if months < CREDIT_MONTHS_TO_ASK:
        out["reason"] = (f"Credit month {months} of {CREDIT_MONTHS_TO_ASK}. You can ask for a refund once you've had "
                         f"a VAT credit for more than three months in a row: from the {eligible_from} return, if "
                         "the credit is still there. Until then it carries forward (box 18).")
    elif period > ask_by:
        out.update(eligible=True, late=True,
                   reason=f"You've had a VAT credit for {months} months in a row. You can still ask, but after a "
                          f"year GDT's {WORKING_DAYS_TO_DECIDE}-working-day timeline no longer applies.")
    else:
        out.update(eligible=True,
                   reason=f"You've had a VAT credit for {months} months in a row, so you can ask for a refund. "
                          f"Ask by the {ask_by} return to keep GDT's {WORKING_DAYS_TO_DECIDE}-working-day timeline.")
    return out


def _sources(db: Session, workspace_id: str, exchanges: List[Exchange]) -> List[Dict[str, Any]]:
    """
    The CamDX request behind each source: this call's, or (when CamDX answered from the cache,
    so no request was made) the latest one logged for these VAT checks.
    """
    out: Dict[str, Dict[str, Any]] = {}
    for e in exchanges:
        if e.ok and e.service not in out:
            out[e.service] = {"service": e.service, "requestId": e.request_id, "summary": e.summary, "at": None}
    logged = (db.query(ExchangeLog)
              .filter(ExchangeLog.workspace_id == workspace_id, ExchangeLog.ok.is_(True),
                      ExchangeLog.direction == "outgoing", ExchangeLog.summary.like("VAT %"))
              .order_by(ExchangeLog.created_at.desc()).limit(200).all())
    for row in logged:
        if row.service not in out:
            out[row.service] = {"service": row.service, "requestId": row.request_id,
                                "summary": row.summary.split(": ", 1)[-1],
                                "at": row.created_at.isoformat() + "Z" if row.created_at else None}
    return sorted(out.values(), key=lambda x: x["service"])


def pre_review(lines: List[Dict[str, Any]], sources: List[Dict[str, Any]]) -> Dict[str, Any]:
    """What GDT's desk review would check by hand, already done: for GDT's officer."""
    def level(line, code):
        return next((c["level"] for c in line["checks"] if c["code"] == code), None)

    claimed = [l for l in lines if l["counts"]]
    matched = [l for l in claimed if all(level(l, code) == "ok" for code in GDT_CHECKS)]
    held = [l for l in lines if not l["counts"]]
    return {
        "claimed": len(claimed),
        "claimedVat": sum(l["vat"] for l in claimed),
        "matched": len(matched),
        "manual": len(claimed) - len(matched),
        "checksRun": sum(len(l["checks"]) for l in lines),
        "heldBack": {"count": len(held), "vat": sum(l["vat"] for l in held),
                     "toFix": sum(1 for l in held if l["status"] == FIX),
                     "notCreditable": sum(1 for l in held if l["status"] == NO)},
        "items": [{
            "ref": l["ref"], "date": l["date"], "supplier": l["supplier"]["officialName"] or l["supplier"]["name"],
            "tin": l["supplier"]["tin"], "gdtRef": l["gdtRef"], "gdtDocumentId": l["gdtDocumentId"],
            "net": l["net"], "vat": l["vat"],
            "evidence": {c["code"]: c["message"] for c in l["checks"] if c["code"] in GDT_CHECKS},
        } for l in claimed],
        "sources": sources,
        "leftForGdt": [
            "Confirm the refund bank account (in riel, in the company's name) is registered with GDT.",
            "Ask for original tax invoices only if needed: every claimed invoice is already matched above.",
            "Imports and exports: check customs declarations (not in CamDX).",
        ],
    }


def _reminders(period: str, credit: float, eligibility: Dict[str, Any], filed: Optional[VatReturn], today: date):
    out = []
    due = due_date(period)
    if filed is None:
        days = (due - today).days
        paper = _long(due_date(period, efiling=False))
        if days >= 0:
            out.append({"level": "info" if days > 5 else "warning",
                        "message": f"This return is due by {_long(due)} on E-Filing ({days} day{'s' if days != 1 else ''} "
                                   f"left); {paper} if you file on paper."})
        else:
            out.append({"level": "warning", "message": f"This return was due on {_long(due)} ({paper} on paper)."})
    if credit > 0 and (filed is None or filed.choice == CARRY_FORWARD) and not eligibility["basis"]:
        held = eligibility["creditMonths"]
        if eligibility["late"]:
            out.append({"level": "urgent", "message": "Your VAT credit has been waiting over a year since you could "
                                                      "ask for it: ask for the refund now."})
        elif eligibility["eligible"]:
            out.append({"level": "warning" if held >= CREDIT_MONTHS_TO_ASK + 3 else "info",
                        "message": f"You've had a VAT credit for {held} months in a row: you can ask GDT for a refund. "
                                   f"Ask by the {eligibility['askBy']} return."})
    return out


def month_view(db: Session, workspace, period: Optional[str] = None, cx: Optional[CamdxClient] = None,
               today: Optional[date] = None) -> Tuple[Dict[str, Any], List[Exchange]]:
    today = today or today_kh()
    cx = cx or client()
    exchanges: List[Exchange] = []
    data = Records(workspace, cx, exchanges)
    purchases = _purchases(db, workspace.id)
    periods = _periods(db, workspace.id, purchases, data)
    period = valid_period(period) if period else (periods[0] if periods else today.strftime("%Y-%m"))
    if period not in periods:
        periods = sorted(set(periods) | {period}, reverse=True)

    photo_counts: Dict[str, int] = {}
    ids = [r.id for r in purchases]
    if ids:
        for (rid,) in db.query(ReceiptPhoto.receipt_id).filter(ReceiptPhoto.receipt_id.in_(ids)).all():
            photo_counts[rid] = photo_counts.get(rid, 0) + 1

    earlier: Dict[Tuple[str, str], Receipt] = {}
    lines = []
    for rec in purchases:   # oldest first, so a later copy is the duplicate
        rec._photo_count = photo_counts.get(rec.id, 0)
        line = check_line(rec, period, data, earlier)
        if period_of(rec.date) == period:
            lines.append(line)
    lines.sort(key=lambda l: (parse_receipt_date(l["date"]) or date.max, l["ref"]))

    filed = (db.query(VatReturn)
             .filter(VatReturn.workspace_id == workspace.id, VatReturn.period == period).first())
    sales = _sales(data, period)
    carried = _carried_in(db, workspace.id, period)
    live = boxes(lines, sales, carried, filed.choice if filed else None)
    credit = max(0.0, live["11"] - live["15"])

    eligibility = refund_eligibility(period, credit, _credit_months(db, workspace.id, period),
                                     getattr(workspace, "vat_refund_basis", None), live["13"])
    summary = {
        "claimable": live["08"],
        "waitingApproval": sum(l["vat"] for l in lines if l["status"] == OK and not l["counts"]),
        "toFix": sum(l["vat"] for l in lines if l["status"] == FIX),
        "notCreditable": sum(l["vat"] for l in lines if l["status"] == NO),
        "lines": {s: sum(1 for l in lines if l["status"] == s) for s in (OK, FIX, NO)},
        "outputVat": live["15"],
        "credit": credit,
        "toPay": live["16"],
    }
    payload = {
        "company": data.company,
        "enterprise": data.enterprise,
        "period": period,
        "periods": periods,
        "dueDate": due_date(period).isoformat(),
        "paperDueDate": due_date(period, efiling=False).isoformat(),
        "lines": lines,
        "sales": sales,
        "boxes": live,
        "boxLabels": BOXES,
        "summary": summary,
        "filed": return_view(filed),
        "refund": eligibility,
        "bases": BASES,
        "preReview": pre_review(lines, _sources(db, workspace.id, exchanges)),
        "reminders": _reminders(period, credit, eligibility, filed, today),
        "simulated": ["Imports (boxes 09/10) and exports need customs declarations, which aren't in the CamDX sandbox.",
                      "Submitting to GDT is simulated: the CamDX sandbox is read-only."],
    }
    return payload, exchanges


# ---------------------------------------------------------------------------
# Filing: carry forward, or ask for a refund (simulated)
# ---------------------------------------------------------------------------

def return_view(r: Optional[VatReturn]) -> Optional[Dict[str, Any]]:
    if r is None:
        return None
    result = _json(r.result)
    return {
        "id": r.id,
        "period": r.period,
        "choice": r.choice,
        "status": r.status,
        "reference": r.reference,
        "filedAt": r.filed_at.isoformat() + "Z" if r.filed_at else None,
        "decisionDue": r.decision_due,
        "boxes": _json(r.boxes),
        "lines": json.loads(r.lines or "[]"),
        "result": result or None,
        "simulated": True,
    }


def file_return(db: Session, ctx: WorkspaceContext, period: str, choice: str,
                cx: Optional[CamdxClient] = None, today: Optional[date] = None) -> Tuple[VatReturn, List[Exchange]]:
    period = valid_period(period)
    if choice not in (REFUND, CARRY_FORWARD):
        raise VatError("Choose a refund or carrying the credit forward.")
    today = today or today_kh()
    if db.query(VatReturn).filter(VatReturn.workspace_id == ctx.workspace.id, VatReturn.period == period).first():
        raise VatError(f"The {period} return is already filed. Withdraw it first to change it.", 409)
    view, exchanges = month_view(db, ctx.workspace, period, cx, today)
    counted = [l for l in view["lines"] if l["counts"]]
    credit = view["summary"]["credit"]
    if choice == REFUND and credit <= 0:
        raise VatError("There's no VAT credit this month, so there's nothing to refund.")
    if choice == REFUND and not view["refund"]["eligible"]:
        raise VatError(view["refund"]["reason"])

    b = boxes(view["lines"], view["sales"], view["boxes"]["05"], choice)
    submitted = choice == REFUND
    lines = [{
        "receiptId": l["receiptId"], "date": l["date"], "ref": l["ref"], "description": l["description"],
        "qty": l["qty"], "supplier": l["supplier"]["officialName"] or l["supplier"]["name"],
        "tin": l["supplier"]["tin"], "net": l["net"], "vat": l["vat"], "fixedAsset": l["fixedAsset"],
        "gdtRef": l["gdtRef"],
        # What GDT's cross-check would answer (simulated): every line sent passed checks 3–5.
        "result": "accepted" if submitted else None,
        "resultMessage": (f"Matched to the supplier's declared invoice {l['gdtRef']}." if submitted else None),
    } for l in counted]
    held = [{"receiptId": l["receiptId"], "ref": l["ref"], "supplier": l["supplier"]["name"], "vat": l["vat"],
             "status": l["status"],
             "reason": next((c["message"] for c in l["checks"] if c["level"] in ("fail", "warn")),
                            "Waiting for approval.")}
            for l in view["lines"] if not l["counts"]]

    rec = VatReturn(
        workspace_id=ctx.workspace.id,
        period=period,
        choice=choice,
        status="SUBMITTED" if submitted else "FILED",
        boxes=json.dumps(b),
        lines=json.dumps(lines),
        result=json.dumps({
            "held": held,
            "refundAsked": b["17"],
            "accepted": sum(l["vat"] for l in lines) if submitted else 0,
            "message": ("GDT's cross-check (simulated): every line matches a supplier declaration. "
                        f"Decision expected within {WORKING_DAYS_TO_DECIDE} working days.") if submitted else
                       f"{_riel(b['18'])} credit carried to {shift_period(period, 1)}.",
        }),
        reference=(f"SIM-VAT-{period.replace('-', '')}-{secrets.token_hex(3).upper()}" if submitted else None),
        decision_due=add_working_days(today, WORKING_DAYS_TO_DECIDE).isoformat() if submitted else None,
        filed_by_id=ctx.user.id,
        filed_at=datetime.utcnow(),
    )
    db.add(rec)
    db.commit()
    db.refresh(rec)
    return rec, exchanges


def withdraw(db: Session, ctx: WorkspaceContext, period: str) -> None:
    period = valid_period(period)
    rec = db.query(VatReturn).filter(VatReturn.workspace_id == ctx.workspace.id, VatReturn.period == period).first()
    if rec is None:
        raise VatError("Nothing filed for that month.", 404)
    later = db.query(VatReturn).filter(VatReturn.workspace_id == ctx.workspace.id,
                                       VatReturn.period == shift_period(period, 1)).first()
    if later is not None and rec.choice == CARRY_FORWARD:
        raise VatError(f"The {later.period} return uses this month's credit. Withdraw that one first.", 409)
    db.delete(rec)
    db.commit()


def set_basis(db: Session, ctx: WorkspaceContext, basis: Optional[str]) -> None:
    if basis is not None and basis not in BASES:
        raise VatError("Choose exporter, QIP, or neither.")
    ctx.workspace.vat_refund_basis = basis
    db.commit()


def set_fixed_asset(db: Session, ctx: WorkspaceContext, receipt_id: str, value: bool) -> Receipt:
    rec = (db.query(Receipt)
           .filter(Receipt.id == receipt_id, Receipt.workspace_id == ctx.workspace.id, Receipt.type == "EXPENSE",
                   Receipt.status.in_(LINE_STATUSES))
           .first())
    if rec is None:
        raise VatError("Receipt not found.", 404)
    raw = _raw(rec)
    raw["fixedAsset"] = bool(value)
    rec.raw_extracted_json = json.dumps(raw)
    db.commit()
    return rec
