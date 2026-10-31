import math
from typing import Dict, Any
from app.config import settings


def calculate_receipt_amounts(
    total: float,
    currency: str = "KHR",
    is_vat_included: bool = False,
    custom_rate: float = settings.NBC_EXCHANGE_RATE,
    base_currency: str = "KHR",
) -> Dict[str, Any]:
    """
    Dual-Currency Engine for Cambodia:
    Preserves raw transaction figures while computing standard 10% VAT
    and base reporting currency equivalents (KHR or USD).
    """
    curr = "USD" if currency.upper() == "USD" else "KHR"
    rate = 1.0 if curr == "KHR" else custom_rate

    if is_vat_included:
        # 10% VAT included: Pre-tax = Total / 1.10, VAT = Total - Pre-tax
        amount_excl_vat = round((total / 1.1) * 100) / 100.0
        vat = round((total - amount_excl_vat) * 100) / 100.0
    else:
        amount_excl_vat = total
        vat = 0.0

    # Calculate total in workspace base currency
    if base_currency == "USD":
        total_base_equiv = total if curr == "USD" else round((total / rate) * 100) / 100.0
    else:
        total_base_equiv = total if curr == "KHR" else round(total * rate)

    return {
        "currency": curr,
        "rate": rate,
        "total": total,
        "amountExclVat": amount_excl_vat,
        "vat": vat,
        "totalBaseEquiv": total_base_equiv,
    }
