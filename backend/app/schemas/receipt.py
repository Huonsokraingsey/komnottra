from pydantic import BaseModel, Field
from typing import Optional, List, Dict, Any


class ReceiptUpdateRequest(BaseModel):
    id: Optional[str] = None
    ids: Optional[List[str]] = None
    payee: Optional[str] = None
    receiptNo: Optional[str] = None
    date: Optional[str] = None
    vendorTin: Optional[str] = None
    description: Optional[str] = None
    department: Optional[str] = None
    project: Optional[str] = None
    expenseCode: Optional[str] = None
    paymentMethod: Optional[str] = None
    type: Optional[str] = None  # EXPENSE or INCOME
    currency: Optional[str] = None
    total: Optional[float] = None
    vat: Optional[float] = None
    status: Optional[str] = None
    rejectionReason: Optional[str] = None
    # No imageUrl: a receipt's photo is the one scanned for it and never changes.
    items: Optional[List[Dict[str, Any]]] = None
    qty: Optional[float] = None


class UserBrief(BaseModel):
    id: str
    name: Optional[str] = None
    email: str

    class Config:
        from_attributes = True


class ReceiptItemResponse(BaseModel):
    id: str
    workspaceId: str
    claimantId: str
    date: str
    receiptNo: Optional[str] = None
    payee: str
    vendorTin: Optional[str] = None
    description: Optional[str] = None
    department: Optional[str] = None
    project: Optional[str] = None
    expenseCode: Optional[str] = None
    paymentMethod: Optional[str] = None
    type: str = "EXPENSE"
    currency: str
    rate: float
    amountExclVat: float
    vat: float
    total: float
    totalBaseEquiv: float
    status: str
    approvedById: Optional[str] = None
    rejectionReason: Optional[str] = None
    imageUrl: str
    rawExtractedJson: Optional[str] = None
    # Line items, read out of rawExtractedJson so the frontend gets a ready list
    items: List[Dict[str, Any]] = []
    qty: Optional[float] = None
    claimant: Optional[UserBrief] = None
    approvedBy: Optional[UserBrief] = None

    class Config:
        from_attributes = True


class ReceiptStats(BaseModel):
    totalSpendKhr: float
    totalSpendUsd: float
    totalVatKhr: float
    pendingCount: int
    approvedCount: int
    rejectedCount: int
    totalCount: int
    categories: Dict[str, float]


class ReceiptsListResponse(BaseModel):
    success: bool
    receipts: List[ReceiptItemResponse]
    stats: Optional[ReceiptStats] = None
