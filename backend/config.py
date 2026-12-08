"""Application configuration loaded from environment / .env file."""
import logging
import secrets
from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict

BASE_DIR = Path(__file__).resolve().parent

_DEV_FALLBACK: str | None = None


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=BASE_DIR / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # LLM provider switch: "anthropic", "openai", "gemini" or "hf" (Hugging Face router)
    llm_provider: Literal["anthropic", "openai", "hf", "gemini"] = "hf"
    anthropic_api_key: str = ""
    openai_api_key: str = ""
    gemini_api_key: str = ""
    hf_token: str = ""
    # Any OpenAI-compatible endpoint works here (HF router by default)
    hf_base_url: str = "https://router.huggingface.co/v1"
    gemini_base_url: str = "https://generativelanguage.googleapis.com/v1beta/openai/"
    anthropic_model: str = "claude-sonnet-4-5"
    openai_model: str = "gpt-4o"
    gemini_model: str = "gemini-2.5-flash"
    # Served via the OpenAI-compatible HF router; Qwen is strong in ru/kk
    hf_model: str = "Qwen/Qwen2.5-72B-Instruct"
    # Tried in order when the primary model errors (429/5xx/timeout)
    hf_fallback_models: str = (
        "meta-llama/Llama-3.3-70B-Instruct,Qwen/Qwen2.5-7B-Instruct"
    )
    # OCR provider switch: "auto" (Vision LLM when configured, else Tesseract), "vision", or "tesseract"
    ocr_provider: Literal["auto", "vision", "tesseract"] = "auto"
    vision_ocr_api_key: str = ""
    vision_ocr_base_url: str = ""
    vision_ocr_model: str = ""
    # Optional server-side STT (Whisper / Groq Whisper OpenAI-compatible)
    stt_api_key: str = ""
    stt_base_url: str = ""
    stt_model: str = "whisper-1"
    # Abuse guards for /api/adapt
    # /api/recognize and /api/adapt share this per-IP quota (one page = 2 calls).
    adapt_rate_per_hour: int = 40
    # Second LLM pass that flags facts the source page does not support.
    fact_check_enabled: bool = True
    # Model tried first for the fact check (a lighter one keeps the main model's quota free).
    fact_check_model: str = ""
    # Audio not referenced by any history row is deleted after this many hours.
    audio_orphan_hours: float = 48
    adapt_max_chars: int = 8000

    @property
    def hf_model_chain(self) -> list[str]:
        chain = [self.hf_model.strip()]
        for m in self.hf_fallback_models.split(","):
            m = m.strip()
            if m and m not in chain:
                chain.append(m)
        return chain

    # OCR — path to tesseract.exe; empty string means "use PATH"
    tesseract_cmd: str = ""
    ocr_languages: str = "kaz+rus"
    # Optional custom tessdata folder (when kaz/rus packs can't go to Program Files)
    tessdata_dir: str = ""

    # TTS voices
    tts_voice_kk: str = "kk-KZ-AigulNeural"
    tts_voice_ru: str = "ru-RU-SvetlanaNeural"

    # Static files (generated audio)
    static_dir: Path = BASE_DIR / "static"

    # CORS — comma-separated list of allowed origins
    cors_origins: str = "http://localhost:3000,capacitor://localhost,http://localhost"

    max_upload_bytes: int = 10 * 1024 * 1024  # 10 MB

    jwt_secret: str = ""
    umai_env: Literal["development", "production"] = "development"
    data_dir: Path = BASE_DIR / "data"
    jwt_expire_days: int = 30
    parent_jwt_expire_hours: int = 12

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def audio_dir(self) -> Path:
        return self.static_dir / "audio"

    def resolve_jwt_secret(self) -> str:
        global _DEV_FALLBACK
        if self.umai_env == "production" and len(self.jwt_secret.encode("utf-8")) < 32:
            raise RuntimeError("Production requires a persistent JWT_SECRET of at least 32 bytes.")
        if self.jwt_secret:
            return self.jwt_secret
        if _DEV_FALLBACK is None:
            _DEV_FALLBACK = secrets.token_urlsafe(32)
            logging.getLogger(__name__).warning(
                "JWT_SECRET not set — generated an ephemeral dev secret. "
                "Tokens invalidate on restart. Set JWT_SECRET in production."
            )
        return _DEV_FALLBACK


@lru_cache
def get_settings() -> Settings:
    return Settings()
