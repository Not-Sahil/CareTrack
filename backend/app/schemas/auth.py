import re
from typing import Optional
from pydantic import BaseModel, Field, field_validator
from app.core.security import StaffRole

EMAIL_PATTERN = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


class LoginRequest(BaseModel):
    """Validated credentials payload for email/password login."""

    email: str = Field(..., min_length=5, max_length=254)
    password: str = Field(..., min_length=6, max_length=128)

    @field_validator("email")
    @classmethod
    def validate_email_format(cls, value: str) -> str:
        normalized = value.strip().lower()
        if not EMAIL_PATTERN.match(normalized):
            raise ValueError("Invalid email address format.")
        return normalized


class UserProfileOut(BaseModel):
    """Public staff profile returned to authenticated clients."""

    id: str
    email: str
    full_name: str
    role: StaffRole
    department: Optional[str] = None
    is_active: bool = True


class LoginResponse(BaseModel):
    """Authenticated session payload."""

    access_token: str
    refresh_token: Optional[str] = None
    token_type: str = "bearer"
    expires_in: Optional[int] = None
    user: UserProfileOut


class LogoutResponse(BaseModel):
    """Logout confirmation payload."""

    success: bool = True
    message: str


class DatabaseHealthResponse(BaseModel):
    """Database connectivity diagnostic response."""

    connected: bool
    configured: bool
    detail: str

