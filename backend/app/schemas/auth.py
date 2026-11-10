from pydantic import BaseModel, Field
from typing import Optional


class GoogleAuthorizeUrlRequest(BaseModel):
    redirect_uri: str = Field(..., max_length=500)
    state: str = Field(..., min_length=16, max_length=200)


class GoogleAuthorizeUrlResponse(BaseModel):
    url: str


class GoogleCallbackRequest(BaseModel):
    code: str = Field(..., max_length=2000)
    redirect_uri: str = Field(..., max_length=500)


class UserResponse(BaseModel):
    userId: str
    email: str
    name: str
    role: str
    department: Optional[str] = None
    workspaceId: Optional[str] = None
    workspaceName: Optional[str] = None

    class Config:
        from_attributes = True


class AuthResponse(BaseModel):
    success: bool
    user: Optional[UserResponse] = None
    error: Optional[str] = None
