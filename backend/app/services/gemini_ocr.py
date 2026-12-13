import re
import json
import logging
from typing import Optional, List, Dict, Any, Sequence, Tuple
from google import genai
from google.genai import types
from app.config import settings
from app.core.workspace_defaults import DEFAULT_CATEGORIES, DEFAULT_DEPARTMENTS

logger = logging.getLogger(__name__)


def build_ocr_prompt(categories: List[str], departments: List[str], pages: int = 1) -> str:
    categories_str = ", ".join(f'"{c}"' for c in (categories or DEFAULT_CATEGORIES))
    departments_str = ", ".join(f'"{d}"' for d in (departments or DEFAULT_DEPARTMENTS))

    return f"""You are an expert Cambodian financial auditor and OCR parser specializing in Khmer and English receipts, tax invoices, and payment slips (such as ABA KHQR, PassApp, Lucky Supermarket, EDC electric bills).
{_pages_note(pages)}Analyze the provided receipt and return ONE JSON object with these fields. Copy numbers exactly as printed; never invent values.
1. vendor: Merchant or business name (in English or Khmer).
2. receiptNo: The invoice or receipt number exactly as printed (e.g. INV-0451, PA-88213). If no number is printed, return "".
3. date: Date in DD/MM/YYYY format.
4. currency: "KHR" or "USD". If both are shown, pick the currency of the grand total.
5. total: The GRAND TOTAL actually paid, as printed on the receipt (after discounts, service charge and VAT). Numbers only.
6. subtotal: The subtotal printed before discount, service charge and VAT, or null if not printed.
7. discount: Total discount amount as a positive number, or 0 if none.
8. serviceCharge: Service charge amount, or 0 if none.
9. amountExclVat: Amount before VAT if tax is explicitly itemized; otherwise equal to total.
10. vat: Explicit VAT amount only if clearly printed as VAT, tax, or អាករ on the receipt. Otherwise 0.
11. vendorTin: The seller's Tax Identification Number (TIN / VATTIN / លេខអត្តសញ្ញាណកម្មសារពើពន្ធ), copied exactly as printed, e.g. K001-100234567, L001-901234567 or TIN-0001. If not found, return "".
12. category: Choose the best matching category from this company's approved list: [{categories_str}]. Always answer with one of these exactly: pick the closest if none fits well.
13. department: Choose the best matching department for this expense from this company's list: [{departments_str}]. Always answer with one of these exactly: pick the closest if unclear.
14. warning: A short warning if text is handwritten, faded, cut off or hard to read (e.g. "Partly handwritten: check amount"), or null if clear.
15. items: Array of line items printed on the receipt. For EACH line extract:
    - "name": Item description or product name (e.g. "Potato Chips", "Latte")
    - "qty": Quantity as a number (1 if not stated)
    - "unitPrice": Price per single unit, or null if only the line total is printed
    - "total": Line total as printed
    Do not include subtotal, discount, service charge, VAT or total lines as items.
    If there is no itemized list (e.g. a payment transfer slip), return [].
16. documentType: "tax_invoice" if it is titled a tax invoice (វិក្កយបត្រអាករ / TAX INVOICE) and shows the seller's VAT TIN; "commercial_invoice" for an invoice that isn't a tax invoice; otherwise "receipt" (a till slip, payment slip or simple receipt).
17. fixedAsset: true only if the purchase is clearly equipment or a long-lasting asset for the business (a printer, a machine, a vehicle, furniture, a computer), otherwise false.
"""


def _pages_note(pages: int) -> str:
    if pages <= 1:
        return ""
    return (f"The {pages} images are the pages of ONE receipt, in order (page 1 first). Read them together as a "
            "single receipt: take the line items from every page, without repeating any, and the totals from "
            "wherever they are printed (usually the last page).\n")


def parse_json_from_llm(text: str) -> Optional[Dict[str, Any]]:
    """Reads the JSON reply (JSON mode), tolerating stray markdown fences."""
    try:
        data = json.loads(text)
        return data if isinstance(data, dict) else None
    except Exception:
        pass
    match = re.search(r"\{[\s\S]*\}", text)
    if match:
        try:
            return json.loads(match.group(0))
        except Exception:
            return None
    return None


def _num(value: Any) -> float:
    try:
        return float(value or 0.0)
    except (ValueError, TypeError):
        return 0.0


# What Gemini sometimes writes for "not on the receipt": stored as empty instead.
_NOTHING = {"", "—", "–", "-", "n/a", "na", "none", "null", "unknown"}


def _text(value: Any) -> str:
    """A text field from Gemini, or "" when it's missing or a stand-in like "—"."""
    text = str(value or "").strip()
    return "" if text.lower() in _NOTHING else text


def _money(amount: float, currency: str) -> str:
    return f"{amount:,.0f} ៛" if currency == "KHR" else f"${amount:,.2f}"


def _parse_items(raw_items: Any) -> List[Dict[str, Any]]:
    parsed_items: List[Dict[str, Any]] = []
    if not isinstance(raw_items, list):
        return parsed_items
    for it in raw_items:
        if not isinstance(it, dict):
            continue
        name = str(it.get("name") or it.get("description") or "").strip()
        if not name:
            continue
        qty_val = _num(it.get("qty", 1)) or 1.0
        raw_up = it.get("unitPrice", it.get("unit_price"))
        unit_price = _num(raw_up) if raw_up is not None else None
        line_total = _num(it.get("total"))

        if line_total <= 0 and unit_price:
            line_total = round(unit_price * qty_val, 2)
        elif line_total > 0 and not unit_price and qty_val > 0:
            unit_price = round(line_total / qty_val, 2)

        parsed_items.append({
            "name": name,
            "qty": int(qty_val) if qty_val.is_integer() else qty_val,
            "unitPrice": unit_price,
            "total": line_total,
        })
    return parsed_items


def normalize_ocr_result(parsed: Dict[str, Any]) -> Dict[str, Any]:
    """
    Turns Gemini's JSON into the scan result. The printed grand total always wins;
    if the items don't add up to it, we keep the total and add a warning instead.
    """
    currency = "USD" if str(parsed.get("currency", "")).upper() == "USD" else "KHR"
    items = _parse_items(parsed.get("items") or [])
    items_sum = round(sum(_num(it.get("total")) for it in items), 2)

    printed_total = _num(parsed.get("total"))
    discount = abs(_num(parsed.get("discount")))
    service = _num(parsed.get("serviceCharge"))
    vat = _num(parsed.get("vat"))

    warnings: List[str] = []
    if parsed.get("warning"):
        warnings.append(str(parsed["warning"]).strip())

    if printed_total > 0:
        total = printed_total
        if items_sum > 0:
            tolerance = 1.0 if currency == "USD" else 100.0
            # Items may be listed with or without VAT; accept either.
            candidates = (items_sum - discount + service, items_sum - discount + service + vat)
            if all(abs(c - printed_total) > tolerance for c in candidates):
                warnings.append(
                    f"Items add up to {_money(items_sum, currency)} but the receipt total is "
                    f"{_money(printed_total, currency)}. Please check the items."
                )
    else:
        total = items_sum
        if items_sum > 0:
            warnings.append("No total found on the receipt; using the sum of the items. Please check.")
        else:
            warnings.append("Couldn't read the total. Please enter it.")

    total_qty = sum(float(it["qty"]) for it in items) if items else 1.0
    amount_excl = _num(parsed.get("amountExclVat")) or max(0.0, total - vat)

    return {
        "vendor": _text(parsed.get("vendor")),
        "receiptNo": _text(parsed.get("receiptNo")),
        "date": parsed.get("date") or "",
        "currency": currency,
        "total": total,
        "amountExclVat": amount_excl,
        "vat": vat,
        "discount": discount,
        "serviceCharge": service,
        "vendorTin": _text(parsed.get("vendorTin")),
        "category": str(parsed.get("category") or "General"),
        "department": str(parsed.get("department") or "General"),
        "warning": " ".join(warnings) or None,
        "items": items,
        "totalQty": int(total_qty) if float(total_qty).is_integer() else total_qty,
        "documentType": _doc_type(parsed.get("documentType")),
        "fixedAsset": parsed.get("fixedAsset") is True,
    }


def _doc_type(value: Any) -> str:
    text = str(value or "").strip().lower()
    return text if text in ("tax_invoice", "commercial_invoice", "receipt") else ""


async def extract_receipt_with_gemini(
    pages: Sequence[Tuple[bytes, str]],
    categories: Optional[List[str]] = None,
    departments: Optional[List[str]] = None,
) -> Optional[Dict[str, Any]]:
    """
    Reads one receipt with Gemini Vision and returns the normalized scan result.
    `pages` are its photos in order, each as (image bytes, mime type).
    """
    prompt = build_ocr_prompt(
        categories or DEFAULT_CATEGORIES,
        departments or DEFAULT_DEPARTMENTS,
        pages=len(pages),
    )

    try:
        client = genai.Client(api_key=settings.GEMINI_API_KEY)
        # Async client so one slow scan doesn't block other requests.
        response = await client.aio.models.generate_content(
            model=settings.GEMINI_MODEL,
            contents=[
                *(types.Part.from_bytes(data=data, mime_type=mime) for data, mime in pages),
                prompt,
            ],
            config=types.GenerateContentConfig(response_mime_type="application/json"),
        )
        parsed = parse_json_from_llm(response.text or "")
        if parsed:
            return normalize_ocr_result(parsed)
    except Exception as e:
        logger.error(f"Google Gemini Vision API error: {e}")
        raise e

    return None
