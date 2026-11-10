import re
import json
import logging
from typing import Optional, List, Dict, Any
from google import genai
from google.genai import types
from app.config import settings

logger = logging.getLogger(__name__)


def build_ocr_prompt(categories: List[str], departments: List[str]) -> str:
    categories_str = ", ".join(f'"{c}"' for c in categories) if categories else '"Meals", "Transport", "Office supplies", "Utilities", "Other"'
    departments_str = ", ".join(f'"{d}"' for d in departments) if departments else '"Administration", "Sales", "Engineering", "Operations", "General"'

    return f"""You are an expert Cambodian financial auditor and OCR parser specializing in Khmer and English receipts, tax invoices, and payment slips (such as ABA KHQR, PassApp, Lucky Supermarket, EDC electric bills).
Analyze the provided receipt image and extract the following financial fields into strict JSON:
1. vendor: Merchant or business name (in English or Khmer).
2. receiptNo: The invoice or receipt number (e.g. INV-0451, PA-88213), or generate a short reference if missing.
3. date: Date in DD/MM/YYYY format.
4. currency: "KHR" or "USD". If both are shown, pick the primary transaction currency.
5. total: Total numeric amount paid (numbers only, no symbols).
6. amountExclVat: Subtotal before VAT if tax is explicitly itemized; otherwise equal to total.
7. vat: Explicit VAT amount only if clearly printed as VAT, tax, or អាករ on the receipt. If no VAT is explicitly shown or itemized, return 0.
8. vendorTin: Cambodian Tax Identification Number starting with K or L (e.g. K001-100234567). If not found, return "—".
9. category: Choose the best matching category from this company's approved list: [{categories_str}]. If none match, pick the closest one or "Other".
10. department: Choose the best matching department for this expense from this company's list: [{departments_str}]. If unclear, pick the closest one or "General".
11. confidence: An integer between 50 and 99 representing OCR confidence.
12. warning: Any warning if text is partly handwritten or faded (e.g., "Partly handwritten: check amount"), or null if clear.
13. note: Short summary description of purchased goods or service.
14. items: Array of line items visible on the receipt. For EACH item listed on the receipt, extract:
    - "name": Item description or product name (e.g. "Potato Chips", "Carrot", "Latte")
    - "qty": Quantity or count of items as a number (e.g. 1, 2, 3; default to 1 if not explicitly stated)
    - "unitPrice": Numeric price per single unit (or null if only line total is given)
    - "total": Numeric total price for this line item
    If no itemized list is present (e.g. a simple payment transfer slip or single-amount ticket), return an empty array [].

Return ONLY the raw JSON object without markdown formatting."""


def parse_json_from_llm(text: str) -> Optional[Dict[str, Any]]:
    """Extracts JSON safely even if wrapped in markdown code blocks."""
    match = re.search(r"\{[\s\S]*\}", text)
    if match:
        try:
            return json.loads(match.group(0))
        except Exception:
            return None
    return None


async def extract_receipt_with_gemini(
    image_bytes: bytes,
    mime_type: str = "image/jpeg",
    categories: Optional[List[str]] = None,
    departments: Optional[List[str]] = None,
) -> Optional[Dict[str, Any]]:
    """
    Executes Vision OCR extraction using Google Gemini Vision,
    with fallback to OpenAI-compatible vision gateway if configured.
    """
    prompt = build_ocr_prompt(
        categories or ["Meals", "Transport", "Office supplies", "Utilities", "Other"],
        departments or ["Administration", "Sales", "Engineering", "Operations", "General"]
    )

    # Google Gemini Vision OCR
    try:
        client = genai.Client(api_key=settings.GEMINI_API_KEY)
        response = client.models.generate_content(
            model=settings.GEMINI_MODEL,
            contents=[
                types.Part.from_bytes(data=image_bytes, mime_type=mime_type),
                prompt,
            ],
        )

        raw_text = response.text or ""
        parsed = parse_json_from_llm(raw_text)
        if parsed:
            # Parse line items
            raw_items = parsed.get("items") or []
            parsed_items: List[Dict[str, Any]] = []
            if isinstance(raw_items, list):
                for it in raw_items:
                    if isinstance(it, dict):
                        name = str(it.get("name") or it.get("description") or "").strip()
                        if not name:
                            continue
                        try:
                            qty_val = float(it.get("qty", 1) or 1)
                        except (ValueError, TypeError):
                            qty_val = 1.0
                        try:
                            unit_price = float(it.get("unitPrice") or it.get("unit_price") or 0.0) if (it.get("unitPrice") is not None or it.get("unit_price") is not None) else None
                        except (ValueError, TypeError):
                            unit_price = None
                        try:
                            line_total = float(it.get("total", 0.0) or 0.0)
                        except (ValueError, TypeError):
                            line_total = 0.0

                        if line_total <= 0 and unit_price is not None and unit_price > 0:
                            line_total = round(unit_price * qty_val, 2)
                        elif line_total > 0 and (unit_price is None or unit_price <= 0) and qty_val > 0:
                            unit_price = round(line_total / qty_val, 2)

                        parsed_items.append({
                            "name": name,
                            "qty": int(qty_val) if qty_val.is_integer() else qty_val,
                            "unitPrice": unit_price,
                            "total": line_total,
                        })

            total_qty = sum(float(it["qty"]) for it in parsed_items) if parsed_items else 1.0

            # Direct line total sum: if items are extracted, total is the sum of items
            items_sum = sum(float(it.get("total") or 0.0) for it in parsed_items)
            raw_total = float(parsed.get("total", 0.0) or 0.0)
            final_total = raw_total if (raw_total > 0 and abs(raw_total - items_sum) < 0.01) else (items_sum if items_sum > 0 else raw_total)

            note = str(parsed.get("note", "")).strip()
            if (not note or note.lower() in ("goods", "receipt", "purchase", "general")) and parsed_items:
                note = ", ".join(f"{it['name']} (x{it['qty']} - ${it['total']:.2f})" if it.get("total") else f"{it['name']} (x{it['qty']})" for it in parsed_items)

            return {
                "vendor": str(parsed.get("vendor", "")).strip(),
                "receiptNo": str(parsed.get("receiptNo", "")).strip() or "—",
                "date": parsed.get("date") or "",
                "currency": "USD" if str(parsed.get("currency", "")).upper() == "USD" else "KHR",
                "total": final_total,
                "amountExclVat": float(parsed.get("amountExclVat", 0.0) or 0.0) if parsed.get("amountExclVat") else final_total,
                "vat": float(parsed.get("vat", 0.0) or 0.0),
                "vendorTin": str(parsed.get("vendorTin", "—")).strip() or "—",
                "category": str(parsed.get("category", "General")),
                "department": str(parsed.get("department", "General")),
                "confidence": int(parsed.get("confidence", 92) or 92),
                "warning": parsed.get("warning") or None,
                "note": note,
                "items": parsed_items,
                "totalQty": int(total_qty) if total_qty.is_integer() else total_qty,
            }
    except Exception as e:
        logger.error(f"Google Gemini Vision API error: {e}")
        raise e

    return None
