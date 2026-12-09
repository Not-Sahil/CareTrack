from typing import Any, Optional
from supabase import Client, create_client
from app.core.config import get_settings

_supabase_client: Optional[Client] = None
_supabase_admin_client: Optional[Client] = None


def get_supabase_client() -> Optional[Client]:
    """Return a configured Supabase anon/public client, or None if unconfigured."""
    global _supabase_client
    settings = get_settings()

    if not settings.is_supabase_configured:
        return None

    if _supabase_client is None:
        _supabase_client = create_client(
            settings.supabase_url,
            settings.supabase_key,
        )

    return _supabase_client


def get_supabase_admin_client() -> Optional[Client]:
    """Return a backend-only Supabase service-role client, or None if unconfigured."""
    global _supabase_admin_client
    settings = get_settings()

    if not settings.is_service_role_configured:
        return None

    if _supabase_admin_client is None:
        _supabase_admin_client = create_client(
            settings.supabase_url,
            settings.supabase_service_role_key,
        )

    return _supabase_admin_client


def create_user_scoped_client(access_token: str) -> Optional[Client]:
    """Create a request-scoped Supabase client authenticated as the caller's JWT."""
    settings = get_settings()
    if not settings.is_supabase_configured:
        return None

    client = create_client(settings.supabase_url, settings.supabase_key)
    client.postgrest.auth(access_token)
    return client


def check_database_connection() -> dict[str, Any]:
    """Verify PostgreSQL connectivity via the Supabase REST layer."""
    settings = get_settings()
    if not settings.is_supabase_configured:
        return {
            "connected": False,
            "configured": False,
            "detail": "SUPABASE_URL and SUPABASE_KEY are not configured.",
        }

    client = get_supabase_admin_client() or get_supabase_client()
    if client is None:
        return {
            "connected": False,
            "configured": False,
            "detail": "Unable to initialize Supabase client.",
        }

    try:
        client.table("profiles").select("id").limit(1).execute()
        return {
            "connected": True,
            "configured": True,
            "detail": "Connected to Supabase PostgreSQL (profiles table reachable).",
        }
    except Exception as exc:
        return {
            "connected": False,
            "configured": True,
            "detail": f"Supabase query failed: {exc}",
        }
