"""Neural TTS via edge-tts. Saves mp3 + word-timing sidecar into static/, returns URL + timings."""
import json
import logging
from uuid import UUID

import edge_tts

from config import get_settings
from schemas import WordTiming

logger = logging.getLogger(__name__)

_TICKS_PER_MS = 10_000  # edge-tts offsets are 100-ns ticks


def _voice_for(language: str) -> str:
    settings = get_settings()
    return settings.tts_voice_kk if language == "kk" else settings.tts_voice_ru


async def synthesize_with_timings(
    text: str, language: str, file_id: UUID
) -> tuple[str, list[WordTiming]]:
    """Generate speech AND collect word-level timings.

    Returns (audio_url, timings). On failure returns ("", []) — audio/timings are a
    progressive enhancement and must never fail the whole request.

    Side effects on success:
      - writes static/audio/{file_id}.mp3
      - writes static/audio/{file_id}.json  (bare WordTiming[] array, UTF-8)
    """
    settings = get_settings()
    voice = _voice_for(language)
    settings.audio_dir.mkdir(parents=True, exist_ok=True)
    mp3_path = settings.audio_dir / f"{file_id}.mp3"
    json_path = settings.audio_dir / f"{file_id}.json"

    timings: list[WordTiming] = []
    try:
        communicate = edge_tts.Communicate(text, voice, boundary="WordBoundary")
        with open(mp3_path, "wb") as audio_file:
            async for chunk in communicate.stream():
                ctype = chunk["type"]
                if ctype == "audio":
                    audio_file.write(chunk["data"])
                elif ctype == "WordBoundary":
                    start = round(chunk["offset"] / _TICKS_PER_MS)
                    end = round((chunk["offset"] + chunk["duration"]) / _TICKS_PER_MS)
                    timings.append(
                        WordTiming(word=chunk["text"], start_ms=start, end_ms=end)
                    )
    except Exception:
        logger.warning("TTS failed for %s (voice=%s)", file_id, voice, exc_info=True)
        # best-effort: leave no half-written artifacts referenced
        return "", []

    try:
        json_path.write_text(
            json.dumps([t.model_dump() for t in timings], ensure_ascii=False),
            encoding="utf-8",
        )
    except Exception:
        logger.warning("Timings sidecar write failed for %s", file_id, exc_info=True)
        # sidecar is optional (inline timings still returned); do not fail

    return f"/static/audio/{file_id}.mp3", timings


async def synthesize(text: str, language: str, file_id: UUID) -> str:
    """Backward-compatible wrapper: returns only the audio URL (or "").

    Kept so any existing/simple caller that only wants a URL is unaffected.
    """
    audio_url, _ = await synthesize_with_timings(text, language, file_id)
    return audio_url
