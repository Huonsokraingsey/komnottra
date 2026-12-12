"""
Books from GDT e-invoices: the invoices the General Department of Taxation (MEF) already
holds for your company, through CamDX, turned into receipts without scanning anything.

- Purchases: invoices other businesses issued *to* you (commercial documents whose buyer
  is your organisation). One not in your books yet is money spent with no receipt, and
  its VAT unclaimed.
- Sales: invoices you issued. Each shows whether it's in your sales return with GDT (tax
  submissions), and whether it's in your books as income.

An invoice counts as "in your books" when a receipt in this workspace was added from it,
or has the same receipt number and amount (someone scanned the paper copy). Adding one
makes a PENDING receipt, so it goes through Approvals like any other, already linked to
the GDT document and with the counterparty's supplier check done.
"""
import json
import logging
import re
from datetime import datetime
from typing import Any, Dict, List, Optional, Tuple

from sqlalchemy.orm import Session

from app.core.dependencies import WorkspaceContext
from app.models.entities import Receipt
from app.services import supplier_check
from app.services.camdx_client import CamdxClient, Exchange
from app.services.camdx_records import (
    COMMERCIAL_DOCUMENTS, TAX_SUBMISSIONS, client, log_calls, money, organisations, own_company, tins_by_org,
)
from app.services.drafts import clean_items, set_amounts

log = logging.getLogger(__name__)

PURCHASE, SALE = "purchase", "sale"
IN_BOOKS_STATUSES = ("DRAFT", "PENDING", "APPROVED")  # a rejected receipt isn't in the books
MAX_ADD = 50


def _ref_key(value: Any) -> str:
    return re.sub(r"[\s#]+", "", str(value or "")).upper()


def _lines(doc: Dict[str, Any]) -> List[Dict[str, Any]]:
    out = []
    for line in doc.get("lines") or []:
        if not isinstance(line, dict):
            continue
        qty = money(line.get("quantity")) or 1
        out.append({
            "name": str(line.get("description") or "").strip(),
            "qty": int(qty) if float(qty).is_integer() else qty,
            "unitPrice": money(line.get("unit_price")),
            "total": money(line.get("net_amount")),
        })
    return [x for x in out if x["name"]]


def _book_entries(db: Session, workspace_id: str) -> Tuple[Dict[str, Receipt], Dict[str, List[Receipt]]]:
    """This workspace's receipts that could be an invoice: by GDT document id, and by receipt number."""
    rows = (db.query(Receipt)
            .filter(Receipt.workspace_id == workspace_id, Receipt.status.in_(IN_BOOKS_STATUSES))
            .all())
    by_doc = {r.gdt_document_id: r for r in rows if r.gdt_document_id}
    by_ref: Dict[str, List[Receipt]] = {}
    for r in rows:
        if r.receipt_no:
            by_ref.setdefault(_ref_key(r.receipt_no), []).append(r)
    return by_doc, by_ref


def _find_in_books(doc: Dict[str, Any], by_doc, by_ref) -> Optional[Receipt]:
    rec = by_doc.get(doc.get("id"))
    if rec is not None:
        return rec
    total = money(doc.get("total_amount"))
    currency = str(doc.get("currency") or "KHR").upper()
    for r in by_ref.get(_ref_key(doc.get("document_ref")), []):
        if r.gdt_document_id:
            continue  # added from another document
        if (r.currency or "KHR").upper() == currency and abs((r.total or 0) - total) < 1:
            return r
    return None


def _status_label(rec: Receipt) -> str:
    return {"DRAFT": "Scanned, not submitted", "PENDING": "Waiting for approval",
            "APPROVED": "Approved"}.get(rec.status, rec.status.title())


def _load(workspace, cx: CamdxClient, exchanges: List[Exchange]):
    company = own_company(workspace, cx, exchanges)
    org_id = company["organizationId"]
    bought = cx.list_all(COMMERCIAL_DOCUMENTS, {"buyer_id": org_id}, exchanges=exchanges)
    sold = cx.list_all(COMMERCIAL_DOCUMENTS, {"supplier_id": org_id}, exchanges=exchanges)
    submissions = cx.list_all(TAX_SUBMISSIONS, exchanges=exchanges)
    filed: Dict[str, Dict[str, Any]] = {}
    for sub in submissions:
        if str(sub.get("direction") or "").upper() != "SALE":
            continue
        for doc_id in sub.get("document_ids") or []:
            filed[doc_id] = sub
    invoices = lambda docs: [d for d in docs if str(d.get("document_type") or "").upper() == "INVOICE"]
    return company, invoices(bought), invoices(sold), filed


def _view(doc, direction, orgs, tins, filed, by_doc, by_ref) -> Dict[str, Any]:
    other_id = doc.get("supplier_id") if direction == PURCHASE else doc.get("buyer_id")
    other = orgs.get(other_id) or {}
    sub = filed.get(doc.get("id"))
    rec = _find_in_books(doc, by_doc, by_ref)
    verifier = orgs.get(doc.get("verification_authority_id")) or {}
    return {
        "id": doc.get("id"),
        "direction": direction,
        "ref": doc.get("document_ref") or "",
        "date": doc.get("issued_on") or "",
        "counterparty": {"id": other_id, "name": other.get("legal_name") or other_id or "",
                         "tin": tins.get(other_id, "")},
        "currency": str(doc.get("currency") or "KHR").upper(),
        "net": money(doc.get("net_amount")),
        "vat": money(doc.get("tax_amount")),
        "total": money(doc.get("total_amount")),
        "lines": _lines(doc),
        "documentStatus": str(doc.get("status") or "").upper(),
        "verifiedBy": verifier.get("legal_name") or None,
        # Purchases: the supplier declared this sale to GDT, so its VAT can be claimed.
        # Sales: it's in your own sales return.
        "filed": ({"period": sub.get("period"), "status": str(sub.get("status") or "").upper()} if sub else None),
        "inBooks": ({"receiptId": rec.id, "status": rec.status, "label": _status_label(rec),
                     "linked": rec.gdt_document_id == doc.get("id")} if rec else None),
    }


def list_invoices(db: Session, workspace, cx: Optional[CamdxClient] = None) -> Tuple[Dict[str, Any], List[Exchange]]:
    """Purchases and sales e-invoices for the workspace's company, newest first, with a summary."""
    cx = cx or client()
    exchanges: List[Exchange] = []
    company, bought, sold, filed = _load(workspace, cx, exchanges)
    orgs = organisations(cx, exchanges)
    tins = tins_by_org(cx, exchanges)
    by_doc, by_ref = _book_entries(db, workspace.id)

    newest = lambda xs: sorted(xs, key=lambda v: (v["date"], v["ref"]), reverse=True)
    purchases = newest([_view(d, PURCHASE, orgs, tins, filed, by_doc, by_ref) for d in bought])
    sales = newest([_view(d, SALE, orgs, tins, filed, by_doc, by_ref) for d in sold])

    missing = [p for p in purchases if not p["inBooks"]]
    summary = {
        "purchasesMissing": len(missing),
        "purchasesMissingTotal": sum(p["total"] for p in missing),
        # VAT you can claim only on invoices the supplier declared.
        "vatToClaim": sum(p["vat"] for p in missing if p["filed"]),
        "salesMissing": sum(1 for s in sales if not s["inBooks"]),
        "salesNotFiled": sum(1 for s in sales if not s["filed"]),
        "currency": "KHR",
    }
    return {"company": company, "purchases": purchases, "sales": sales, "summary": summary}, exchanges


def _category(workspace) -> str:
    try:
        codes = json.loads(workspace.expense_codes or "[]")
    except (TypeError, ValueError):
        codes = []
    return "General" if "General" in codes or not codes else str(codes[0])


def add_to_books(db: Session, ctx: WorkspaceContext, ids: List[str],
                 cx: Optional[CamdxClient] = None) -> Dict[str, Any]:
    """
    Makes a PENDING receipt from each chosen e-invoice that isn't in the books yet (commits).
    Only this company's own invoices can be added: other ids are reported as skipped.
    """
    cx = cx or client()
    wanted = list(dict.fromkeys(i for i in ids if isinstance(i, str)))[:MAX_ADD]
    payload, exchanges = list_invoices(db, ctx.workspace, cx)
    log_calls(db, ctx.workspace.id, exchanges, "Books from GDT e-invoices")
    known = {v["id"]: v for v in payload["purchases"] + payload["sales"]}

    created: List[Receipt] = []
    skipped: List[Dict[str, str]] = []
    for doc_id in wanted:
        view = known.get(doc_id)
        if view is None:
            skipped.append({"id": doc_id, "reason": "Not an invoice to or from your company."})
            continue
        if view["inBooks"]:
            skipped.append({"id": doc_id, "reason": "Already in your books."})
            continue
        created.append(_receipt_from(ctx, view))

    for rec in created:
        db.add(rec)
    db.commit()

    # The counterparty's supplier check, as for a scanned receipt (never blocks the add).
    for rec in created:
        supplier_check.check_and_save(db, rec)
    return {"created": [r.id for r in created], "skipped": skipped}


def _receipt_from(ctx: WorkspaceContext, view: Dict[str, Any]) -> Receipt:
    items = clean_items(view["lines"])
    sale = view["direction"] == SALE
    other = view["counterparty"]
    names = ", ".join(i["name"] for i in items[:3]) + ("…" if len(items) > 3 else "")
    rec = Receipt(
        workspace_id=ctx.workspace.id,
        claimant_id=ctx.user.id,
        status="PENDING",
        date=view["date"],
        payee=other["name"],
        receipt_no=view["ref"],
        vendor_tin=other["tin"],
        description=(f"Sale to {other['name']}: " if sale else "") + names,
        expense_code="Sales" if sale else _category(ctx.workspace),
        department=ctx.member.department or "General",
        payment_method="Invoice",
        type="INCOME" if sale else "EXPENSE",
        gdt_document_id=view["id"],
        raw_extracted_json=json.dumps({
            "items": items,
            "qty": sum(i["qty"] for i in items) if items else 1,
            "warning": None,
            "reviewed": True,
            "rotations": {},
            "documentType": "tax_invoice",
            "source": {
                "kind": "gdt_einvoice",
                "documentId": view["id"],
                "documentRef": view["ref"],
                "verifiedBy": view["verifiedBy"],
                "filed": view["filed"],
                "addedAt": datetime.utcnow().isoformat() + "Z",
            },
        }),
        created_at=datetime.utcnow(),
    )
    set_amounts(rec, ctx.workspace, view["total"], view["currency"], view["vat"])
    return rec
