from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application environment configuration."""

    app_name: str = "CareTrack API"
    app_version: str = "0.1.0"
    api_v1_prefix: str = "/api/v1"
    environment: str = "development"

    supabase_url: str = ""
    supabase_key: str = ""
    supabase_service_role_key: str = ""
    frontend_url: str = "http://localhost:5173"

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    @property
    def cors_origins(self) -> list[str]:
        """Parse comma-separated frontend origins for CORS."""
        origins = [
            origin.strip()
            for origin in self.frontend_url.split(",")
            if origin.strip()
        ]
        return origins or ["http://localhost:5173"]

    @property
    def is_supabase_configured(self) -> bool:
        """Return True when Supabase URL and anon/public key are provided."""
        return bool(self.supabase_url.strip() and self.supabase_key.strip())

    @property
    def is_service_role_configured(self) -> bool:
        """Return True when Supabase service-role key is available on the backend."""
        return bool(
            self.supabase_url.strip() and self.supabase_service_role_key.strip()
        )


@lru_cache
def get_settings() -> Settings:
    """Return cached settings instance."""
    return Settings()
