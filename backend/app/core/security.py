from enum import Enum
from typing import Callable, Optional

from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel

from app.core.config import get_settings
from app.core.exceptions import AppError
from app.core.supabase import (
    create_user_scoped_client,
    get_supabase_admin_client,
    get_supabase_client,
)


class StaffRole(str, Enum):
    """Supported clinical and operational roles."""

    NURSE = "nurse"
    DOCTOR = "doctor"
    ADMIN = "admin"


class AuthenticatedUser(BaseModel):
    """Authenticated user context resolved from Supabase Auth and profiles."""

    id: str
    email: str
    full_name: str
    role: StaffRole
    department: Optional[str] = None
    is_active: bool = True


bearer_scheme = HTTPBearer(auto_error=False)


def _extract_user_id_and_email(user_obj: object) -> tuple[str, str, dict]:
    user_id = getattr(user_obj, "id", None)
    email = getattr(user_obj, "email", None) or ""
    metadata = getattr(user_obj, "user_metadata", None) or {}
    if not user_id:
        raise AppError(
            message="Invalid authentication token payload.",
            status_code=401,
            code="invalid_token",
        )
    return str(user_id), str(email), dict(metadata)


def resolve_user_profile(
    user_id: str,
    email: str,
    metadata: dict,
    access_token: str,
) -> AuthenticatedUser:
    """Load the authoritative staff profile and role from public.profiles."""
    db_client = get_supabase_admin_client() or create_user_scoped_client(access_token)
    if db_client is None:
        raise AppError(
            message="Supabase client is not configured.",
            status_code=503,
            code="supabase_not_configured",
        )

    response = (
        db_client.table("profiles")
        .select("id, email, full_name, role, department, is_active")
        .eq("id", user_id)
        .limit(1)
        .execute()
    )
    rows = getattr(response, "data", None) or []

    if not rows:
        raise AppError(
            message="Staff profile not found for this account.",
            status_code=403,
            code="profile_not_found",
        )

    profile = rows[0]
    if not profile.get("is_active", True):
        raise AppError(
            message="This staff account has been deactivated.",
            status_code=403,
            code="account_inactive",
        )

    try:
        role = StaffRole(profile["role"])
    except (KeyError, ValueError) as exc:
        raise AppError(
            message="Account has an invalid or unassigned role.",
            status_code=403,
            code="invalid_role",
        ) from exc

    return AuthenticatedUser(
        id=str(profile["id"]),
        email=profile.get("email") or email,
        full_name=profile.get("full_name")
        or metadata.get("full_name")
        or email,
        role=role,
        department=profile.get("department"),
        is_active=bool(profile.get("is_active", True)),
    )


async def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
) -> AuthenticatedUser:
    """Validate Bearer JWT with Supabase Auth and return the active staff profile."""
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise AppError(
            message="Authentication credentials were not provided.",
            status_code=401,
            code="not_authenticated",
        )

    settings = get_settings()
    if not settings.is_supabase_configured:
        raise AppError(
            message="Supabase authentication is not configured on the backend.",
            status_code=503,
            code="supabase_not_configured",
        )

    supabase = get_supabase_client()
    if supabase is None:
        raise AppError(
            message="Supabase client unavailable.",
            status_code=503,
            code="supabase_unavailable",
        )

    token = credentials.credentials
    try:
        auth_response = supabase.auth.get_user(token)
        supabase_user = getattr(auth_response, "user", None)
    except Exception as exc:
        raise AppError(
            message="Invalid or expired authentication token.",
            status_code=401,
            code="invalid_token",
        ) from exc

    if supabase_user is None:
        raise AppError(
            message="Invalid or expired authentication token.",
            status_code=401,
            code="invalid_token",
        )

    user_id, email, metadata = _extract_user_id_and_email(supabase_user)
    return resolve_user_profile(user_id, email, metadata, token)


def require_roles(*allowed_roles: StaffRole) -> Callable[..., AuthenticatedUser]:
    """FastAPI dependency enforcing role-based authorization."""

    async def role_checker(
        current_user: AuthenticatedUser = Depends(get_current_user),
    ) -> AuthenticatedUser:
        if current_user.role not in allowed_roles:
            allowed_list = ", ".join(r.value for r in allowed_roles)
            raise AppError(
                message=f"Access denied. Required role: {allowed_list}.",
                status_code=403,
                code="insufficient_permissions",
            )
        return current_user

    return role_checker

