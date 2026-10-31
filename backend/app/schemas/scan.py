from pydantic import BaseModel
from typing import Optional, List


class ExtractedReceiptData(BaseModel):
    vendor: str = ""
    receiptNo: str = ""
    date: str = ""
    currency: str = "KHR"
    total: float = 0.0
    amountExclVat: float = 0.0
    vat: float = 0.0
    vendorTin: str = "—"
    category: str = "General"
    department: str = "General"
    confidence: int = 90
    warning: Optional[str] = None
    note: str = ""
    imageUrl: str = ""


class ScanResponse(BaseModel):
    success: bool
    extracted: Optional[ExtractedReceiptData] = None
    error: Optional[str] = None
