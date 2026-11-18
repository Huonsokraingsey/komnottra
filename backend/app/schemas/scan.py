from pydantic import BaseModel
from typing import Optional, List, Dict, Any


class LineItem(BaseModel):
    name: str = ""
    qty: float = 1.0
    unitPrice: Optional[float] = None
    total: Optional[float] = None


class ExtractedReceiptData(BaseModel):
    vendor: str = ""
    receiptNo: str = ""
    date: str = ""
    currency: str = "KHR"
    total: float = 0.0
    amountExclVat: float = 0.0
    vat: float = 0.0
    discount: float = 0.0
    serviceCharge: float = 0.0
    vendorTin: str = "—"
    category: str = "General"
    department: str = "General"
    confidence: int = 90
    warning: Optional[str] = None
    imageUrl: str = ""
    items: List[LineItem] = []
    totalQty: Optional[float] = 1.0


class ScanResponse(BaseModel):
    success: bool
    extracted: Optional[ExtractedReceiptData] = None
    draft: Optional[Dict[str, Any]] = None  # the scan saved as a draft (see app/services/drafts.py)
    error: Optional[str] = None
