from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.core.config import get_settings
from app.core.exceptions import register_exception_handlers
from app.core.supabase import get_supabase_client
from app.routes import api_router
from app.schemas.common import HealthResponse


def create_app() -> FastAPI:
    """Application factory for CareTrack FastAPI service."""
    settings = get_settings()

    app = FastAPI(
        title=settings.app_name,
        version=settings.app_version,
        description="CareTrack Hospital Patient Monitoring & Discharge Management API",
        docs_url="/docs",
        redoc_url="/redoc",
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    register_exception_handlers(app)

    @app.get("/health", response_model=HealthResponse, tags=["Health"])
    async def health_check() -> HealthResponse:
        """Service health check endpoint."""
        supabase_ready = get_supabase_client() is not None
        return HealthResponse(
            status="ok",
            service=settings.app_name,
            version=settings.app_version,
            supabase_configured=supabase_ready,
        )

    app.include_router(api_router, prefix=settings.api_v1_prefix)
    return app


app = create_app()

