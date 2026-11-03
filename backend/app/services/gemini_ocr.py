import re
import json
import base64
import logging
import httpx
from typing import Optional, List, Dict, Any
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
13. note: Short description of purchased goods or service.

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

    # 1. Try Google Gemini Vision (Vertex AI or AI Studio)
    can_use_vertex = settings.GOOGLE_GENAI_USE_VERTEXAI and settings.GOOGLE_CLOUD_PROJECT
    can_use_ai_studio = bool(settings.GEMINI_API_KEY and settings.GEMINI_API_KEY.strip())

    if can_use_vertex or can_use_ai_studio:
        try:
            import os
            from google import genai
            from google.genai import types

            if settings.GOOGLE_APPLICATION_CREDENTIALS and os.path.exists(settings.GOOGLE_APPLICATION_CREDENTIALS):
                os.environ["GOOGLE_APPLICATION_CREDENTIALS"] = settings.GOOGLE_APPLICATION_CREDENTIALS

            if settings.GOOGLE_GENAI_USE_VERTEXAI:
                client = genai.Client(
                    vertexai=True,
                    project=settings.GOOGLE_CLOUD_PROJECT,
                    location=settings.GOOGLE_CLOUD_LOCATION,
                    api_key=settings.GEMINI_API_KEY if (settings.GEMINI_API_KEY and settings.GEMINI_API_KEY != "mock-dev-key") else None,
                )
            else:
                client = genai.Client(api_key=settings.GEMINI_API_KEY)

            response = client.models.generate_content(
                model=settings.GEMINI_MODEL,
                contents=[
                    types.Part.from_bytes(data=image_bytes, mime_type=mime_type),
                    prompt,
                ],
                config=types.GenerateContentConfig(
                    thinking_config=types.ThinkingConfig(thinking_budget=0)
                )
            )

            raw_text = response.text or ""
            parsed = parse_json_from_llm(raw_text)
            if parsed:
                return {
                    "vendor": str(parsed.get("vendor", "")).strip(),
                    "receiptNo": str(parsed.get("receiptNo", "")).strip() or "—",
                    "date": parsed.get("date") or "",
                    "currency": "USD" if str(parsed.get("currency", "")).upper() == "USD" else "KHR",
                    "total": float(parsed.get("total", 0.0) or 0.0),
                    "amountExclVat": float(parsed.get("amountExclVat", 0.0) or 0.0),
                    "vat": float(parsed.get("vat", 0.0) or 0.0),
                    "vendorTin": str(parsed.get("vendorTin", "—")).strip() or "—",
                    "category": str(parsed.get("category", "General")),
                    "department": str(parsed.get("department", "General")),
                    "confidence": int(parsed.get("confidence", 92) or 92),
                    "warning": parsed.get("warning") or None,
                    "note": str(parsed.get("note", "")),
                }
        except Exception as e:
            logger.error(f"Google Gemini Vision API error: {e}")

    # 2. Try Fallback Vision Gateway (OpenAI format)
    if settings.AI_BASE_URL and settings.AI_API_KEY:
        try:
            base64_str = base64.b64encode(image_bytes).decode("utf-8")
            image_url = f"data:{mime_type};base64,{base64_str}"

            async with httpx.AsyncClient(timeout=30.0) as http_client:
                res = await http_client.post(
                    f"{settings.AI_BASE_URL.rstrip('/')}/chat/completions",
                    headers={
                        "Content-Type": "application/json",
                        "Authorization": f"Bearer {settings.AI_API_KEY}",
                    },
                    json={
                        "model": settings.CHAT_MODEL,
                        "messages": [
                            {
                                "role": "user",
                                "content": [
                                    {"type": "text", "text": prompt},
                                    {"type": "image_url", "image_url": {"url": image_url}},
                                ],
                            }
                        ],
                        "temperature": 0.1,
                    },
                )
                if res.status_code == 200:
                    data = res.json()
                    content = data.get("choices", [{}])[0].get("message", {}).get("content", "")
                    parsed = parse_json_from_llm(content)
                    if parsed:
                        return {
                            "vendor": str(parsed.get("vendor", "")).strip(),
                            "receiptNo": str(parsed.get("receiptNo", "")).strip() or "—",
                            "date": parsed.get("date") or "",
                            "currency": "USD" if str(parsed.get("currency", "")).upper() == "USD" else "KHR",
                            "total": float(parsed.get("total", 0.0) or 0.0),
                            "amountExclVat": float(parsed.get("amountExclVat", 0.0) or 0.0),
                            "vat": float(parsed.get("vat", 0.0) or 0.0),
                            "vendorTin": str(parsed.get("vendorTin", "—")).strip() or "—",
                            "category": str(parsed.get("category", "General")),
                            "department": str(parsed.get("department", "General")),
                            "confidence": int(parsed.get("confidence", 92) or 92),
                            "warning": parsed.get("warning") or None,
                            "note": str(parsed.get("note", "")),
                        }
        except Exception as e:
            logger.error(f"Fallback Vision Gateway error: {e}")

    return None
