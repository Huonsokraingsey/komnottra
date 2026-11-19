from pydantic import BaseModel, Field
from typing import List, Optional


class GoogleAuthorizeUrlRequest(BaseModel):
    redirect_uri: str = Field(..., max_length=500)
    state: str = Field(..., min_length=16, max_length=200)


class GoogleAuthorizeUrlResponse(BaseModel):
    url: str


class GoogleCallbackRequest(BaseModel):
    code: str = Field(..., max_length=2000)
    redirect_uri: str = Field(..., max_length=500)


class WorkspaceBrief(BaseModel):
    """One of the workspaces the user belongs to (for the workspace switcher)."""
    id: str
    name: str
    role: str  # the user's role in that workspace
    locked: bool = False
    isPlanOwner: bool = False  # the workspace uses this user's plan


class UserResponse(BaseModel):
    userId: str
    email: str
    name: str
    # Role, department and workspace below are for the workspace the user is working in now.
    role: Optional[str] = None
    department: Optional[str] = None
    workspaceId: Optional[str] = None
    workspaceName: Optional[str] = None
    workspaceLocked: bool = False
    isPlanOwner: bool = False
    isAdmin: bool = False  # listed in ADMIN_EMAILS: sees the Admin link
    workspaces: List[WorkspaceBrief] = []

    class Config:
        from_attributes = True


class AuthResponse(BaseModel):
    success: bool
    user: Optional[UserResponse] = None
    error: Optional[str] = None
