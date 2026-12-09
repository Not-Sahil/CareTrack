from typing import Optional
from pydantic import BaseModel


class HealthResponse(BaseModel):
    """Health check response schema."""

    status: str
    service: str
    version: str
    supabase_configured: bool


class ModuleStatusResponse(BaseModel):
    """Response schema for scaffolded API route modules."""

    module: str
    status: str
    message: str
    requested_by_role: Optional[str] = None
