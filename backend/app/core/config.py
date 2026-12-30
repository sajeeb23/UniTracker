from __future__ import annotations

from functools import lru_cache
from typing import List

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    # App
    app_name: str = "UniTracker API"
    environment: str = "development"
    api_v1_prefix: str = "/api/v1"
    cors_origins: str = "http://localhost:3000,http://localhost,exp://localhost:8081"

    # Database & Redis
    database_url: str = "postgresql+asyncpg://unitracker:unitracker_dev_change_me@localhost:5432/unitracker"
    database_sync_url: str = "postgresql+psycopg2://unitracker:unitracker_dev_change_me@localhost:5432/unitracker"
    redis_url: str = "redis://:redis_dev_change_me@localhost:6379/0"

    # Temporary: run without login, everything belongs to one local user.
    # Never enable this on a server other people can reach.
    auth_disabled: bool = True

    # Security & JWT
    jwt_secret_key: str = Field(default="dev-insecure-change-me-in-production-min-32-chars", min_length=16)
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 30
    refresh_token_expire_days: int = 30
    oauth_encryption_key: str = ""

    # Private S3 / MinIO Object Storage
    s3_endpoint: str = "http://localhost:9000"
    s3_access_key: str = "minioadmin"
    s3_secret_key: str = "minioadmin_change_me"
    s3_bucket: str = "unitracker-private"
    s3_region: str = "us-east-1"
    max_pdf_upload_mb: int = 20

    # Google OAuth (Login decoupled from Classroom)
    google_client_id: str = ""
    google_client_secret: str = ""
    google_login_redirect_uri: str = "http://localhost/api/v1/auth/oauth/google/callback"
    google_classroom_redirect_uri: str = "http://localhost/api/v1/integrations/classroom/callback"

    # Push Notifications
    vapid_public_key: str = ""
    vapid_private_key: str = ""
    vapid_subject: str = "mailto:admin@example.com"
    fcm_project_id: str = ""
    fcm_service_account_json_path: str = ""

    # Optional AI Notice Parser
    notice_parser_provider: str = "none"  # none | gemini | openai_compatible | ollama
    gemini_api_key: str = ""
    gemini_model: str = "gemini-2.0-flash"
    openai_base_url: str = "https://api.openai.com/v1"
    openai_api_key: str = ""
    openai_model: str = "gpt-4o-mini"
    ollama_base_url: str = "http://host.docker.internal:11434"
    ollama_model: str = "llama3.2:3b"

    @property
    def cors_origin_list(self) -> List[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
