"""OCR extraction: Vision-LLM primary (when configured) with single-pass Tesseract fallback."""
import asyncio
import base64
import io
import logging
import os

import pytesseract
from fastapi import HTTPException
from PIL import Image, ImageOps

from config import Settings, get_settings

logger = logging.getLogger(__name__)

_settings = get_settings()
if _settings.tesseract_cmd:
    pytesseract.pytesseract.tesseract_cmd = _settings.tesseract_cmd
if _settings.tessdata_dir:
    # More reliable than --tessdata-dir: pytesseract mangles quoted paths on Windows
    os.environ["TESSDATA_PREFIX"] = _settings.tessdata_dir

_VISION_MAX_DIMENSION = 2048
_LOW_CONFIDENCE_THRESHOLD = 60

_VISION_OCR_PROMPT = """\
You are transcribing a photo of a school textbook page from Kazakhstan (Russian and/or Kazakh Cyrillic).
Output ONLY the plain text visible on the page, preserving:
- exact spelling, numbers, dates, names, and Kazakh Cyrillic letters (ә, ғ, қ, ң, ө, ұ, ү, һ, і);
- natural paragraph breaks (blank line between paragraphs).
Do NOT translate, summarize, add commentary, or wrap output in markdown."""


def _resolve_vision_config(settings: Settings | None = None) -> tuple[str, str, str] | None:
    cfg = settings or get_settings()
    if cfg.vision_ocr_api_key:
        return (
            cfg.vision_ocr_api_key,
            cfg.vision_ocr_base_url or "https://api.openai.com/v1",
            cfg.vision_ocr_model or "gpt-4o-mini",
        )
    if cfg.gemini_api_key:
        return (
            cfg.gemini_api_key,
            cfg.gemini_base_url,
            cfg.vision_ocr_model or cfg.gemini_model,
        )
    if cfg.openai_api_key:
        return (
            cfg.openai_api_key,
            "https://api.openai.com/v1",
            cfg.vision_ocr_model or "gpt-4o-mini",
        )
    return None


def is_vision_configured(settings: Settings | None = None) -> bool:
    cfg = settings or get_settings()
    return cfg.ocr_provider != "tesseract" and _resolve_vision_config(cfg) is not None


def _prepare_vision_jpeg(image_bytes: bytes) -> bytes:
    try:
        image = Image.open(io.BytesIO(image_bytes))
    except Exception as exc:
        raise HTTPException(
            status_code=422,
            detail="Не удалось открыть изображение. Загрузите файл PNG или JPEG.",
        ) from exc

    image = ImageOps.exif_transpose(image)
    if image.mode != "RGB":
        image = image.convert("RGB")
    if max(image.size) > _VISION_MAX_DIMENSION:
        image.thumbnail((_VISION_MAX_DIMENSION, _VISION_MAX_DIMENSION), Image.Resampling.LANCZOS)
    out = io.BytesIO()
    image.save(out, format="JPEG", quality=88)
    return out.getvalue()


async def _extract_text_vision(image_bytes: bytes) -> str:
    from openai import AsyncOpenAI

    cfg = _resolve_vision_config()
    if cfg is None:
        raise RuntimeError("Vision OCR is not configured")
    api_key, base_url, model = cfg
    jpeg_bytes = await asyncio.to_thread(_prepare_vision_jpeg, image_bytes)
    b64 = base64.b64encode(jpeg_bytes).decode("ascii")

    client = AsyncOpenAI(
        api_key=api_key,
        base_url=base_url,
        timeout=60.0,
        max_retries=1,
    )
    try:
        response = await client.chat.completions.create(
            model=model,
            max_tokens=3000,
            temperature=0.0,
            messages=[
                {
                    "role": "user",
                    "content": [
                        {"type": "text", "text": _VISION_OCR_PROMPT},
                        {
                            "type": "image_url",
                            "image_url": {"url": f"data:image/jpeg;base64,{b64}"},
                        },
                    ],
                }
            ],
        )
        content = response.choices[0].message.content
        if isinstance(content, list):
            parts = [
                part.get("text", "")
                for part in content
                if isinstance(part, dict) and part.get("type") == "text"
            ]
            content = "\n".join(parts)
        return (content or "").strip()
    finally:
        close = getattr(client, "close", None)
        if callable(close):
            await close()


def _preprocess(image_bytes: bytes) -> Image.Image:
    try:
        image = Image.open(io.BytesIO(image_bytes))
    except Exception as exc:
        raise HTTPException(
            status_code=422,
            detail="Не удалось открыть изображение. Загрузите файл PNG или JPEG.",
        ) from exc

    # Light preprocessing improves recognition on textbook scans
    image = ImageOps.exif_transpose(image)
    image = ImageOps.grayscale(image)
    image = ImageOps.autocontrast(image)
    return image


def _reraise_tesseract_errors(exc: Exception) -> None:
    if isinstance(exc, pytesseract.TesseractNotFoundError):
        logger.error("Tesseract binary not found: %s", exc)
        raise HTTPException(
            status_code=500,
            detail=(
                "Tesseract OCR не установлен. Установите его "
                "(winget install UB-Mannheim.TesseractOCR) и добавьте языки kaz+rus, "
                "либо укажите путь в TESSERACT_CMD в backend/.env."
            ),
        ) from exc
    if isinstance(exc, pytesseract.TesseractError):
        logger.error("Tesseract OCR failed: %s", exc)
        raise HTTPException(
            status_code=500,
            detail="Ошибка распознавания текста. Проверьте, что языковые пакеты kaz и rus установлены.",
        ) from exc


def _reconstruct_from_tesseract_data(data: dict) -> tuple[str, list[str]]:
    """Build paragraph text and low-confidence word list from a single image_to_data output."""
    words_col = data.get("text", [])
    confs_col = data.get("conf", [])
    blocks_col = data.get("block_num", [])
    pars_col = data.get("par_num", [])
    lines_col = data.get("line_num", [])

    suspicious: list[str] = []
    paragraphs: list[list[str]] = []
    current_para_key: tuple[int, int] | None = None
    current_line_key: tuple[int, int, int] | None = None
    current_line_words: list[str] = []
    current_para_lines: list[str] = []

    def _flush_line() -> None:
        if current_line_words:
            current_para_lines.append(" ".join(current_line_words))
            current_line_words.clear()

    def _flush_para() -> None:
        _flush_line()
        if current_para_lines:
            paragraphs.append(list(current_para_lines))
            current_para_lines.clear()

    for idx, raw_word in enumerate(words_col):
        word = (raw_word or "").strip()
        if not word:
            continue
        block = int(blocks_col[idx]) if idx < len(blocks_col) else 0
        par = int(pars_col[idx]) if idx < len(pars_col) else 0
        line = int(lines_col[idx]) if idx < len(lines_col) else 0
        para_key = (block, par)
        line_key = (block, par, line)

        if current_para_key is not None and para_key != current_para_key:
            _flush_para()
        elif current_line_key is not None and line_key != current_line_key:
            _flush_line()

        current_para_key = para_key
        current_line_key = line_key
        current_line_words.append(word)

        if len(word) >= 2 and any(ch.isalnum() for ch in word):
            raw_conf = confs_col[idx] if idx < len(confs_col) else -1
            try:
                conf_value = float(raw_conf)
            except (TypeError, ValueError):
                continue
            if conf_value != -1 and conf_value < _LOW_CONFIDENCE_THRESHOLD:
                suspicious.append(word)

    _flush_para()
    text = "\n\n".join("\n".join(para_lines) for para_lines in paragraphs)
    return text, suspicious


def _run_ocr_with_confidence(image_bytes: bytes) -> tuple[str, list[str]]:
    image = _preprocess(image_bytes)
    cfg = get_settings()
    try:
        data = pytesseract.image_to_data(
            image, lang=cfg.ocr_languages, output_type=pytesseract.Output.DICT
        )
    except (pytesseract.TesseractNotFoundError, pytesseract.TesseractError) as exc:
        _reraise_tesseract_errors(exc)
        raise  # unreachable
    return _reconstruct_from_tesseract_data(data)


async def extract_text(image_bytes: bytes) -> str:
    """Extract raw text from an image."""
    text, _ = await extract_text_with_confidence(image_bytes)
    return text


async def extract_text_with_confidence(image_bytes: bytes) -> tuple[str, list[str]]:
    """Extract raw text plus low-confidence ('suspicious') words.

    Uses Vision LLM when configured (unless ocr_provider=='tesseract'), falling
    back to single-pass Tesseract in 'auto' mode.
    """
    cfg = get_settings()
    if cfg.ocr_provider in ("auto", "vision") and _resolve_vision_config(cfg) is not None:
        try:
            text = await _extract_text_vision(image_bytes)
            if text:
                logger.info("Vision OCR extracted %d characters", len(text))
                return text, []
            if cfg.ocr_provider == "vision":
                raise HTTPException(
                    status_code=422,
                    detail="Текст на изображении не распознан. Попробуйте более чёткий скан.",
                )
        except HTTPException:
            if cfg.ocr_provider == "vision":
                raise
            logger.warning("Vision OCR HTTP failure; falling back to Tesseract")
        except Exception as exc:
            if cfg.ocr_provider == "vision":
                logger.warning("Vision OCR failed in strict mode: %s", exc)
                raise HTTPException(
                    status_code=502,
                    detail="Не удалось распознать страницу. Попробуйте ещё раз.",
                ) from exc
            logger.warning("Vision OCR failed (%s); falling back to Tesseract", exc)

    loop = asyncio.get_running_loop()
    text, suspicious = await loop.run_in_executor(None, _run_ocr_with_confidence, image_bytes)
    text = text.strip()

    if not text:
        raise HTTPException(
            status_code=422,
            detail="Текст на изображении не распознан. Попробуйте более чёткий скан.",
        )

    logger.info(
        "OCR extracted %d characters, %d suspicious words", len(text), len(suspicious)
    )
    return text, suspicious
