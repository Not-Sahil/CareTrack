from fastapi import APIRouter, Depends

from app.core.exceptions import AppError
from app.core.security import (
    AuthenticatedUser,
    get_current_user,
    resolve_user_profile,
)
from app.core.supabase import check_database_connection, get_supabase_client
from app.schemas.auth import (
    DatabaseHealthResponse,
    LoginRequest,
    LoginResponse,
    LogoutResponse,
    UserProfileOut,
)
from app.schemas.common import ModuleStatusResponse
from app.schemas.discharge import NotificationOut
from app.services.db import get_db_client, handle_db_error

router = APIRouter(prefix="/auth", tags=["Authentication"])


@router.get("/status", response_model=ModuleStatusResponse)
async def auth_module_status() -> ModuleStatusResponse:
    """Authentication module readiness endpoint."""
    return ModuleStatusResponse(
        module="authentication",
        status="active",
        message="Supabase JWT authentication and role-based access control enabled.",
    )


@router.get("/db-health", response_model=DatabaseHealthResponse)
async def database_health() -> DatabaseHealthResponse:
    """Verify Supabase PostgreSQL database connectivity."""
    result = check_database_connection()
    return DatabaseHealthResponse(**result)


@router.post("/login", response_model=LoginResponse)
async def login(payload: LoginRequest) -> LoginResponse:
    """Authenticate staff credentials via Supabase Auth and resolve role profile."""
    supabase = get_supabase_client()
    if supabase is None:
        raise AppError(
            message="Supabase authentication is not configured on the backend.",
            status_code=503,
            code="supabase_not_configured",
        )

    try:
        auth_res = supabase.auth.sign_in_with_password(
            {"email": payload.email, "password": payload.password}
        )
    except Exception as exc:
        raise AppError(
            message="Invalid email or password.",
            status_code=401,
            code="invalid_credentials",
        ) from exc

    session = getattr(auth_res, "session", None)
    user = getattr(auth_res, "user", None)
    if session is None or user is None or not getattr(session, "access_token", None):
        raise AppError(
            message="Authentication failed: no active session returned.",
            status_code=401,
            code="invalid_credentials",
        )

    profile = resolve_user_profile(
        user_id=str(user.id),
        email=str(getattr(user, "email", payload.email) or payload.email),
        metadata=dict(getattr(user, "user_metadata", None) or {}),
        access_token=session.access_token,
    )

    return LoginResponse(
        access_token=session.access_token,
        refresh_token=getattr(session, "refresh_token", None),
        expires_in=getattr(session, "expires_in", None),
        user=UserProfileOut(**profile.model_dump()),
    )


@router.post("/logout", response_model=LogoutResponse)
async def logout(
    _current_user: AuthenticatedUser = Depends(get_current_user),
) -> LogoutResponse:
    """Sign out the authenticated session."""
    supabase = get_supabase_client()
    if supabase is not None:
        try:
            supabase.auth.sign_out()
        except Exception:
            # Stateless JWT clients still discard tokens locally even if upstream revoke fails
            pass

    return LogoutResponse(success=True, message="Signed out successfully.")


@router.get("/me", response_model=UserProfileOut)
async def get_my_profile(
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> UserProfileOut:
    """Return the authenticated staff user's profile and role."""
    return UserProfileOut(**current_user.model_dump())


@router.get("/notifications", response_model=list[NotificationOut])
async def list_my_notifications(
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> list[NotificationOut]:
    """Return notifications addressed to the authenticated staff member."""
    db = get_db_client()
    try:
        res = (
            db.table("notifications")
            .select("id, recipient_id, patient_id, type, title, message, is_read, created_at")
            .eq("recipient_id", current_user.id)
            .order("created_at", desc=True)
            .limit(20)
            .execute()
        )
    except Exception as exc:
        raise handle_db_error(exc, "loading notifications") from exc

    return [
        NotificationOut(
            id=str(row["id"]),
            recipient_id=str(row["recipient_id"]),
            patient_id=str(row["patient_id"]) if row.get("patient_id") else None,
            type=row["type"],
            title=row["title"],
            message=row["message"],
            is_read=bool(row.get("is_read", False)),
            created_at=str(row["created_at"]),
        )
        for row in (res.data or [])
    ]


@router.patch("/notifications/{notification_id}/read", response_model=LogoutResponse)
async def mark_notification_read(
    notification_id: str,
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> LogoutResponse:
    """Mark a notification as read for the authenticated staff member."""
    db = get_db_client()
    try:
        db.table("notifications").update({"is_read": True}).eq(
            "id", notification_id
        ).eq("recipient_id", current_user.id).execute()
    except Exception as exc:
        raise handle_db_error(exc, "marking notification as read") from exc
    return LogoutResponse(success=True, message="Notification marked as read.")
