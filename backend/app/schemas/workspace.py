from datetime import datetime
from pydantic import BaseModel, Field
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
    companyTin: Optional[str] = Field(default=None, max_length=50)
    companyAddress: Optional[str] = Field(default=None, max_length=500)
    nameKm: Optional[str] = Field(default=None, max_length=200)


class WorkspaceUpdateRequest(BaseModel):
    name: Optional[str] = None
    baseCurrency: Optional[str] = None
    exchangeRate: Optional[float] = None
    rateMode: Optional[str] = None
    flagMissingTin: Optional[bool] = None
    companyTin: Optional[str] = Field(default=None, max_length=50)
    companyAddress: Optional[str] = Field(default=None, max_length=500)
    nameKm: Optional[str] = Field(default=None, max_length=200)
    departments: Optional[List[str]] = None
    expenseCodes: Optional[List[str]] = None
    projects: Optional[List[str]] = None
    columns: Optional[List[ColumnSchema]] = None


class WorkspaceInviteRequest(BaseModel):
    email: str = Field(..., min_length=3, max_length=254)
    role: Optional[str] = "MEMBER"


class WorkspaceSwitchRequest(BaseModel):
    workspaceId: str = Field(..., max_length=64)


class WorkspaceDeleteRequest(BaseModel):
    confirmName: str = Field(..., max_length=200)  # the workspace's name, typed to confirm


class ActiveWorkspacesRequest(BaseModel):
    workspaceIds: List[str] = Field(..., max_length=100)


class MemberBrief(BaseModel):
    id: str
    name: Optional[str] = None
    email: str
    image: Optional[str] = None
    role: str
    department: Optional[str] = None
    isPlanOwner: bool = False  # the workspace runs on this person's plan; they can't be removed

    class Config:
        from_attributes = True


class InviteBrief(BaseModel):
    """A pending invite as the workspace owner sees it on the Team page."""
    id: str
    email: str
    role: str
    status: str
    invitedBy: Optional[str] = None
    expiresAt: Optional[datetime] = None
    isExpired: bool = False


class MyInvite(BaseModel):
    """A pending invite addressed to the signed-in user (shown during onboarding)."""
    id: str
    workspaceName: str
    invitedBy: Optional[str] = None
    role: str
    expiresAt: Optional[datetime] = None


class InviteDetails(BaseModel):
    """What the /join/<id> page needs. The email is masked unless it belongs to the viewer."""
    id: str
    workspaceName: str
    invitedBy: Optional[str] = None
    email: str
    status: str  # PENDING, ACCEPTED, CANCELLED, EXPIRED
    expiresAt: Optional[datetime] = None
    signedIn: bool = False
    emailMatches: bool = False
    isMember: bool = False
    viewerEmail: Optional[str] = None
