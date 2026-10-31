from pydantic import BaseModel, EmailStr, Field
from typing import Optional


class UserLoginRequest(BaseModel):
    email: Optional[EmailStr] = None
    password: Optional[str] = None
    demoUser: Optional[str] = None


class UserRegisterRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=100)
    email: EmailStr
    password: str = Field(..., min_length=6, max_length=128)
    role: Optional[str] = "MEMBER"
    inviteCode: Optional[str] = None
    companyName: Optional[str] = None
    department: Optional[str] = None


class UserResponse(BaseModel):
    userId: str
    email: str
    name: str
    role: str
    department: Optional[str] = None
    workspaceId: Optional[str] = None
    workspaceName: Optional[str] = None
    inviteCode: Optional[str] = None

    class Config:
        from_attributes = True


class AuthResponse(BaseModel):
    success: bool
    user: Optional[UserResponse] = None
    error: Optional[str] = None
