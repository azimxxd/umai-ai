"""Optional server-side Speech-to-Text (Whisper / Groq Whisper OpenAI-compatible).

Used especially for Kazakh (`kk`) reading fluency in `ReadingMode` when
configured via STT_API_KEY (+ optional STT_BASE_URL / STT_MODEL) or OPENAI_API_KEY.
"""
import io
import logging
import re

from fastapi import HTTPException

from config import Settings, get_settings

logger = logging.getLogger(__name__)

_WORD_SPLIT_RE = re.compile(r"[^\w]+", flags=re.UNICODE)


def _resolve_stt_config(settings: Settings | None = None) -> tuple[str, str, str] | None:
    cfg = settings or get_settings()
    if cfg.stt_api_key:
        return (
            cfg.stt_api_key,
            cfg.stt_base_url or "https://api.openai.com/v1",
            cfg.stt_model or "whisper-1",
        )
    if cfg.openai_api_key:
        return (
            cfg.openai_api_key,
            "https://api.openai.com/v1",
            cfg.stt_model or "whisper-1",
        )
    return None


def is_configured(settings: Settings | None = None) -> bool:
    return _resolve_stt_config(settings) is not None


async def transcribe_audio(
    audio_bytes: bytes,
    filename: str,
    content_type: str,
    language: str,
) -> tuple[str, list[str]]:
    """Transcribe child speech audio via OpenAI-compatible Whisper API."""
    from openai import AsyncOpenAI

    cfg = _resolve_stt_config()
    if cfg is None:
        raise HTTPException(
            status_code=503,
            detail="Серверное распознавание речи не настроено.",
        )
    api_key, base_url, model = cfg
    lang_code = "kk" if language == "kk" else "ru"

    bio = io.BytesIO(audio_bytes)
    bio.name = filename or "speech.webm"

    client = AsyncOpenAI(
        api_key=api_key,
        base_url=base_url,
        timeout=45.0,
        max_retries=1,
    )
    try:
        resp = await client.audio.transcriptions.create(
            model=model,
            file=bio,
            language=lang_code,
        )
        text = (getattr(resp, "text", None) or "").strip()
    except Exception as exc:
        logger.warning("STT transcription failed: %s", exc)
        raise HTTPException(
            status_code=502,
            detail="Не удалось распознать запись речи.",
        ) from exc
    finally:
        close = getattr(client, "close", None)
        if callable(close):
            await close()

    words = [w for w in _WORD_SPLIT_RE.split(text.lower()) if w]
    return text, words
