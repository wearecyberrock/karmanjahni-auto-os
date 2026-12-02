"""Application configuration for Karmanjahni Auto OS."""

from functools import lru_cache
from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict

BASE_DIR = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    app_name: str = "Karmanjahni Auto OS"
    environment: str = "development"
    database_url: str = f"sqlite:///{BASE_DIR / 'karmanjahni_os.db'}"
    jwt_secret: str = "karmanjahni-dev-secret-change-in-production-2026"
    jwt_algorithm: str = "HS256"
    jwt_expire_minutes: int = 60 * 12
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173,http://localhost:8000,http://127.0.0.1:8000"
    uploads_dir: str = str(BASE_DIR / "uploads")

    # Optional external telemetry / AI keys (can also be configured in CEO Hermes Setup UI)
    ais_api_key: str = ""
    ais_provider_url: str = ""
    fx_api_url: str = "https://open.er-api.com/v6/latest/USD"
    hermes_antigravity_endpoint: str = ""
    hermes_codex_api_key: str = ""
    hermes_claude_api_key: str = ""
    hermes_t3code_endpoint: str = "http://127.0.0.1:3773"
    cloudflare_sync_url: str = "https://karmanjahni.poweredbyagentsar.workers.dev"
    cloudflare_sync_token: str = "kj-local-bridge-2026"

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")


@lru_cache
def get_settings() -> Settings:
    return Settings()
