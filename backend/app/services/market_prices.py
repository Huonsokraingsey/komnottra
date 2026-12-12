"""
Fair-price check: what you paid per item, next to what other businesses paid for the same
item on invoices GDT holds (MEF commercial documents, through CamDX), plus who else sells
it and who makes it (MISTI product register), and any open MISTI recall on it.

Your purchases are the line items of your receipts (scanned, or added from e-invoices)
and of e-invoices issued to your company that aren't in your books yet. Market prices come
from every other business's invoices; your own invoice is never compared with itself.
Only other businesses' prices per item are shown, as a median and a range, never what
one named buyer paid.

The verdict needs at least MIN_OTHERS other prices; with fewer, the prices are shown
without one. It's advice for the owner: nothing is blocked or changed.
"""
from datetime import date
from typing import Any, Dict, List, Optional, Tuple

from sqlalchemy.orm import Session

from app.core.billing_dates import today_kh
from app.models.entities import Receipt
from app.services.camdx_client import CamdxClient, CamdxError, Exchange
from app.services.camdx_records import (
    COMMERCIAL_DOCUMENTS, INSPECTION_NOTICES, PATENTS, PRODUCTS, area_names, client, item_key, median, money,
    organisations, own_company, parse_day, tins_by_org,
)
from app.services.drafts import _extras
from app.services.supplier_check import names_match

PRODUCT_BATCHES = "/misti/open-api/v1/product-batches"
MIN_OTHERS = 2
THRESHOLD = 0.15     # ±15% from the median counts as above / below the market
MAX_ROWS = 200


def _receipt_lines(db: Session, workspace_id: str) -> List[Dict[str, Any]]:
    """Line items of scanned expense receipts (not those added from e-invoices: those come from the invoice)."""
    rows = (db.query(Receipt)
            .filter(Receipt.workspace_id == workspace_id, Receipt.type == "EXPENSE",
                    Receipt.status.in_(("PENDING", "APPROVED")))
            .order_by(Receipt.date.desc())
            .all())
    out = []
    for r in rows:
        if r.gdt_document_id:
            continue
        to_khr = (r.rate or 1.0) if (r.currency or "KHR").upper() == "USD" else 1.0
        for it in _extras(r).get("items") or []:
            if not isinstance(it, dict):
                continue
            qty = money(it.get("qty")) or 1
            unit = it.get("unitPrice")
            unit = money(unit) if unit is not None else (money(it.get("total")) / qty if it.get("total") else 0)
            if unit <= 0 or not str(it.get("name") or "").strip():
                continue
            out.append({"name": str(it["name"]).strip(), "qty": qty, "unit": round(unit * to_khr, 2),
                        "date": r.date, "supplier": r.payee or "", "source": "receipt", "ref": r.receipt_no or "",
                        "receiptId": r.id, "documentId": None})
    return out


def _invoice_lines(docs: List[Dict[str, Any]], orgs, by_doc_in_books) -> List[Dict[str, Any]]:
    out = []
    for d in docs:
        if str(d.get("currency") or "KHR").upper() != "KHR":
            continue
        supplier = (orgs.get(d.get("supplier_id")) or {}).get("legal_name") or ""
        for line in d.get("lines") or []:
            unit = money(line.get("unit_price"))
            if unit <= 0:
                continue
            out.append({"name": str(line.get("description") or "").strip(), "qty": money(line.get("quantity")) or 1,
                        "unit": unit, "date": d.get("issued_on") or "", "supplier": supplier,
                        "supplierId": d.get("supplier_id"),
                        "source": "einvoice", "ref": d.get("document_ref") or "",
                        "receiptId": by_doc_in_books.get(d.get("id")), "documentId": d.get("id")})
    return out


def _market(all_invoices: List[Dict[str, Any]], orgs) -> Dict[str, List[Dict[str, Any]]]:
    """item key → every invoice line for it in the register (price, seller, document)."""
    market: Dict[str, List[Dict[str, Any]]] = {}
    for d in all_invoices:
        if (str(d.get("document_type") or "").upper() != "INVOICE" or str(d.get("currency") or "KHR").upper() != "KHR"
                or str(d.get("status") or "").upper() != "VERIFIED"):
            continue  # only invoices GDT has verified set the market price
        for line in d.get("lines") or []:
            unit = money(line.get("unit_price"))
            key = item_key(line.get("description"))
            if unit <= 0 or not key:
                continue
            market.setdefault(key, []).append({
                "unit": unit, "documentId": d.get("id"), "sellerId": d.get("supplier_id"),
                "seller": (orgs.get(d.get("supplier_id")) or {}).get("legal_name") or d.get("supplier_id"),
                "buyerId": d.get("buyer_id"),
            })
    return market


def _patent_state(org_id: str, patents: List[Dict[str, Any]], today: date) -> Dict[str, Any]:
    own = [p for p in patents if p.get("company_single_id") == org_id]
    if not own:
        return {"status": "none", "label": "No business patent on record"}
    latest = max(own, key=lambda p: (int(p.get("patent_year") or 0), str(p.get("valid_until") or "")))
    until = parse_day(latest.get("valid_until"))
    if str(latest.get("status") or "").upper() == "ACTIVE" and (until is None or until >= today):
        return {"status": "active", "label": f"Patent valid until {until.strftime('%d %b %Y')}" if until else "Patent active",
                "validUntil": until.isoformat() if until else None}
    return {"status": "expired", "label": "Business patent expired", "validUntil": until.isoformat() if until else None}


def _products(cx, exchanges) -> Tuple[List[Dict[str, Any]], Dict[str, List[Dict[str, Any]]], Dict[str, str]]:
    """MISTI products, open recalls / safety alerts per product, and batch refs. Optional data."""
    try:
        products = cx.list_all(PRODUCTS, exchanges=exchanges)
        notices = cx.list_all(INSPECTION_NOTICES, exchanges=exchanges)
    except CamdxError:
        return [], {}, {}
    try:
        batches = {b.get("id"): b.get("batch_ref") or b.get("id") for b in cx.list_all(PRODUCT_BATCHES, exchanges=exchanges)}
    except CamdxError:
        batches = {}
    open_notices: Dict[str, List[Dict[str, Any]]] = {}
    for n in notices:
        if str(n.get("status") or "").upper() == "OPEN":
            open_notices.setdefault(n.get("product_id"), []).append(n)
    return products, open_notices, batches


def _matching_products(key: str, products: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Products named like the item ("lacquer box retail pack" is a "lacquer box")."""
    out = []
    for p in products:
        pkey = item_key(p.get("product_name"))
        if pkey and (key == pkey or key.startswith(pkey + " ")):
            out.append(p)
    return out


def check_prices(db: Session, workspace, cx: Optional[CamdxClient] = None,
                 today: Optional[date] = None) -> Tuple[Dict[str, Any], List[Exchange]]:
    cx = cx or client()
    today = today or today_kh()
    exchanges: List[Exchange] = []
    company = own_company(workspace, cx, exchanges)
    org_id = company["organizationId"]
    orgs = organisations(cx, exchanges)
    tins = tins_by_org(cx, exchanges)
    areas = area_names(cx, exchanges)
    all_docs = cx.list_all(COMMERCIAL_DOCUMENTS, exchanges=exchanges)
    try:
        patents = cx.list_all(PATENTS, exchanges=exchanges)
    except CamdxError:
        patents = []
    products, open_notices, batches = _products(cx, exchanges)

    in_books = {r.gdt_document_id: r.id for r in db.query(Receipt.gdt_document_id, Receipt.id)
                .filter(Receipt.workspace_id == workspace.id, Receipt.gdt_document_id.isnot(None)).all()}
    bought = [d for d in all_docs if d.get("buyer_id") == org_id and str(d.get("document_type") or "").upper() == "INVOICE"]
    lines = _invoice_lines(bought, orgs, in_books) + _receipt_lines(db, workspace.id)
    lines.sort(key=lambda x: str(x["date"]), reverse=True)
    market = _market(all_docs, orgs)

    rows = []
    for line in lines[:MAX_ROWS]:
        key = item_key(line["name"])
        entries = market.get(key, [])
        # Other businesses' prices: never this same invoice, never your own other purchases.
        others = [e for e in entries if e["documentId"] != line["documentId"] and e["buyerId"] != org_id]
        prices = [e["unit"] for e in others]
        mid = median(prices)
        diff = (line["unit"] - mid) / mid if mid else None
        verdict = None
        if mid and len(prices) >= MIN_OTHERS:
            verdict = "above" if diff >= THRESHOLD else "below" if diff <= -THRESHOLD else "fair"

        sellers: Dict[str, Dict[str, Any]] = {}
        for e in entries:
            if e["sellerId"] == org_id:
                continue
            s = sellers.setdefault(e["sellerId"], {"id": e["sellerId"], "name": e["seller"], "prices": []})
            s["prices"].append(e["unit"])
        seller_list = sorted(({
            "id": s["id"], "name": s["name"], "tin": tins.get(s["id"], ""),
            "area": areas.get((orgs.get(s["id"]) or {}).get("area_id"), ""),
            "medianPrice": median(s["prices"]), "invoices": len(s["prices"]),
            "patent": _patent_state(s["id"], patents, today),
            "yours": s["name"] == line["supplier"],
        } for s in sellers.values()), key=lambda s: (s["medianPrice"] or 0))

        makers, recall = [], None
        for p in _matching_products(key, products):
            maker_id = p.get("manufacturer_id")
            makers.append({"id": maker_id, "name": (orgs.get(maker_id) or {}).get("legal_name") or maker_id,
                           "product": p.get("product_name"), "productCode": p.get("product_code"),
                           "area": areas.get((orgs.get(maker_id) or {}).get("area_id"), ""),
                           "patent": _patent_state(maker_id, patents, today)})
            # A notice is about one maker's product: it concerns you only if that maker sold it to you.
            maker_name = (orgs.get(maker_id) or {}).get("legal_name") or ""
            from_your_supplier = (maker_id and maker_id == line.get("supplierId")) or \
                (line["supplier"] and maker_name and names_match(line["supplier"], maker_name))
            if not from_your_supplier:
                continue
            for n in open_notices.get(p.get("id"), []):
                kind = str(n.get("notice_type") or "").upper()
                # A recall from the maker you bought from matters most; keep the first one found.
                if recall is None or (kind == "RECALL" and recall["type"] != "RECALL"):
                    recall = {"type": kind, "product": p.get("product_name"), "maker": maker_name or maker_id,
                              "batch": batches.get(n.get("batch_id"), n.get("batch_id")),
                              "issuedOn": n.get("issued_on"), "notice": n.get("id"),
                              "afterPurchase": bool(parse_day(n.get("issued_on")) and parse_day(line["date"])
                                                    and parse_day(n.get("issued_on")) >= parse_day(line["date"]))}

        rows.append({
            **{k: line.get(k) for k in ("name", "qty", "unit", "date", "supplier", "source", "ref", "receiptId",
                                        "documentId")},
            "key": key,
            "market": {"median": mid, "min": min(prices) if prices else None, "max": max(prices) if prices else None,
                       "n": len(prices)},
            "diffPct": round(diff * 100, 1) if diff is not None else None,
            "verdict": verdict,
            "overpaid": round((line["unit"] - mid) * line["qty"], 2) if verdict == "above" else 0,
            "sellers": seller_list,
            "makers": makers,
            "recall": recall,
        })

    summary = {
        "items": len(rows),
        "compared": sum(1 for r in rows if r["verdict"]),
        "above": sum(1 for r in rows if r["verdict"] == "above"),
        "overpaid": round(sum(r["overpaid"] for r in rows), 2),
        "recalls": sum(1 for r in rows if r["recall"] and r["recall"]["type"] == "RECALL"),
        "currency": "KHR",
    }
    return {"company": company, "items": rows, "summary": summary}, exchanges
