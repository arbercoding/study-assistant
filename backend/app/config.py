import os
import secrets
from pathlib import Path
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
ROOT_DIR = BASE_DIR.parent

# Load .env from backend/ first, then root as fallback
load_dotenv(BASE_DIR / ".env")
load_dotenv(ROOT_DIR / ".env")


def _load_secret_key() -> str:
    env_key = os.getenv("SECRET_KEY", "").strip()
    if env_key and env_key != "change-me-to-a-long-random-secret-key":
        return env_key
    # Persist an auto-generated local dev key (never hardcoded in source)
    dev_key_file = BASE_DIR / ".dev_secret_key"
    if dev_key_file.exists():
        stored = dev_key_file.read_text(encoding="utf-8").strip()
        if stored:
            return stored
    generated = secrets.token_urlsafe(48)
    try:
        dev_key_file.write_text(generated, encoding="utf-8")
        os.chmod(dev_key_file, 0o600)
    except OSError:
        pass
    return generated


class Settings:
    APP_NAME: str = "StudyFlow AI"
    VERSION: str = "1.0.0"

    SECRET_KEY: str = _load_secret_key()
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "10080"))

    DATABASE_URL: str = os.getenv("DATABASE_URL", f"sqlite:///{BASE_DIR / 'studyflow.db'}")

    UPLOAD_DIR: Path = Path(os.getenv("UPLOAD_DIR", str(BASE_DIR / "uploads"))).resolve()
    MAX_UPLOAD_MB: int = int(os.getenv("MAX_UPLOAD_MB", "25"))
    MAX_UPLOAD_BYTES: int = MAX_UPLOAD_MB * 1024 * 1024

    CORS_ORIGINS: list[str] = [
        origin.strip()
        for origin in os.getenv(
            "CORS_ORIGINS",
            "http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173,http://127.0.0.1:4173",
        ).split(",")
        if origin.strip()
    ]

    AI_PROVIDER: str = os.getenv("AI_PROVIDER", "auto").strip().lower()
    GEMINI_API_KEY: str = os.getenv("GEMINI_API_KEY", "").strip()
    GEMINI_MODEL: str = os.getenv("GEMINI_MODEL", "gemini-2.0-flash").strip()
    OPENAI_API_KEY: str = os.getenv("OPENAI_API_KEY", "").strip()
    OPENAI_MODEL: str = os.getenv("OPENAI_MODEL", "gpt-4o-mini").strip()

    @property
    def active_ai_provider(self) -> str:
        if self.AI_PROVIDER == "gemini" and self.GEMINI_API_KEY:
            return "gemini"
        if self.AI_PROVIDER == "openai" and self.OPENAI_API_KEY:
            return "openai"
        if self.AI_PROVIDER == "local":
            return "local"
        if self.GEMINI_API_KEY:
            return "gemini"
        if self.OPENAI_API_KEY:
            return "openai"
        return "local"

    @property
    def active_ai_model(self) -> str:
        provider = self.active_ai_provider
        if provider == "gemini":
            return self.GEMINI_MODEL
        if provider == "openai":
            return self.OPENAI_MODEL
        return "studyflow-local-rag-v1"


settings = Settings()
settings.UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
