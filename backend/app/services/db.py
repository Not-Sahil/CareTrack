from fastapi.security import HTTPAuthorizationCredentials
from supabase import Client

from app.core.exceptions import AppError
from app.core.supabase import (
    create_user_scoped_client,
    get_supabase_admin_client,
)


def get_db_client(access_token: str | None = None) -> Client:
    """Return backend Supabase client (service-role preferred, or user-scoped)."""
    admin_client = get_supabase_admin_client()
    if admin_client is not None:
        return admin_client

    if access_token:
        user_client = create_user_scoped_client(access_token)
        if user_client is not None:
            return user_client

    raise AppError(
        message="Supabase database client is not configured.",
        status_code=503,
        code="supabase_not_configured",
    )


def handle_db_error(exc: Exception, context: str) -> AppError:
    """Translate Supabase/PostgREST errors into structured AppError responses."""
    raw = str(exc)
    if "42501" in raw or "permission denied" in raw.lower():
        return AppError(
            message=(
                f"Database permission denied while {context}. "
                "Run database/stage3_migration.sql (or database/schema.sql) "
                "in Supabase SQL Editor to apply table grants and policies."
            ),
            status_code=503,
            code="database_permission_denied",
        )
    if "23505" in raw or "duplicate key" in raw.lower():
        return AppError(
            message=f"Duplicate record conflict while {context}.",
            status_code=409,
            code="duplicate_record",
        )
    return AppError(
        message=f"Database operation failed while {context}: {raw}",
        status_code=500,
        code="database_error",
    )

