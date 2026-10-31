from pydantic import BaseModel
from typing import Optional, List, Any


class ColumnSchema(BaseModel):
    id: Optional[str] = None
    key: str
    label: str
    isVisible: bool = True
    isRequired: bool = False
    order: int = 0

    class Config:
        from_attributes = True


class WorkspaceCreateRequest(BaseModel):
    name: str
    baseCurrency: Optional[str] = "KHR"
    exchangeRate: Optional[float] = 4100.0
    departments: Optional[List[str]] = None
    categories: Optional[List[str]] = None
    expenseCodes: Optional[List[str]] = None


class WorkspaceUpdateRequest(BaseModel):
    name: Optional[str] = None
    baseCurrency: Optional[str] = None
    exchangeRate: Optional[float] = None
    rateMode: Optional[str] = None
    flagMissingTin: Optional[bool] = None
    departments: Optional[List[str]] = None
    expenseCodes: Optional[List[str]] = None
    projects: Optional[List[str]] = None
    columns: Optional[List[ColumnSchema]] = None


class WorkspaceInviteRequest(BaseModel):
    email: Optional[str] = None
    role: Optional[str] = "MEMBER"
    inviteCode: Optional[str] = None


class MemberBrief(BaseModel):
    id: str
    name: Optional[str] = None
    email: str
    image: Optional[str] = None
    role: str
    department: Optional[str] = None

    class Config:
        from_attributes = True


class InviteBrief(BaseModel):
    id: str
    email: str
    role: str
    status: str

    class Config:
        from_attributes = True
