"""OCR extraction via Tesseract (kaz+rus) — full Kazakh Cyrillic support."""
import asyncio
import io
import logging
import os

import pytesseract
from fastapi import HTTPException
from PIL import Image, ImageOps

from config import get_settings

logger = logging.getLogger(__name__)

_settings = get_settings()
if _settings.tesseract_cmd:
    pytesseract.pytesseract.tesseract_cmd = _settings.tesseract_cmd
if _settings.tessdata_dir:
    # More reliable than --tessdata-dir: pytesseract mangles quoted paths on Windows
    os.environ["TESSDATA_PREFIX"] = _settings.tessdata_dir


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
        raise HTTPException(
            status_code=500,
            detail=(
                "Tesseract OCR не установлен. Установите его "
                "(winget install UB-Mannheim.TesseractOCR) и добавьте языки kaz+rus, "
                "либо укажите путь в TESSERACT_CMD в backend/.env."
            ),
        ) from exc
    if isinstance(exc, pytesseract.TesseractError):
        raise HTTPException(
            status_code=500,
            detail=f"Ошибка OCR: {exc}. Проверьте, что языковые пакеты kaz и rus установлены.",
        ) from exc


def _run_ocr(image_bytes: bytes) -> str:
    image = _preprocess(image_bytes)
    try:
        return pytesseract.image_to_string(image, lang=_settings.ocr_languages)
    except (pytesseract.TesseractNotFoundError, pytesseract.TesseractError) as exc:
        _reraise_tesseract_errors(exc)
        raise  # unreachable, keeps type-checkers happy


# Words below this Tesseract word-confidence score are flagged as "suspicious"
# for the LLM correction step to prioritize.
_LOW_CONFIDENCE_THRESHOLD = 60


def _run_ocr_with_confidence(image_bytes: bytes) -> tuple[str, list[str]]:
    image = _preprocess(image_bytes)
    try:
        text = pytesseract.image_to_string(image, lang=_settings.ocr_languages)
        data = pytesseract.image_to_data(
            image, lang=_settings.ocr_languages, output_type=pytesseract.Output.DICT
        )
    except (pytesseract.TesseractNotFoundError, pytesseract.TesseractError) as exc:
        _reraise_tesseract_errors(exc)
        raise  # unreachable

    suspicious: list[str] = []
    for word, conf in zip(data.get("text", []), data.get("conf", [])):
        word = word.strip()
        if not word or len(word) < 2:
            continue
        if not any(ch.isalnum() for ch in word):
            continue  # pure punctuation/symbols
        try:
            conf_value = float(conf)
        except (TypeError, ValueError):
            continue
        if conf_value == -1:
            continue
        if conf_value < _LOW_CONFIDENCE_THRESHOLD:
            suspicious.append(word)

    return text, suspicious


async def extract_text(image_bytes: bytes) -> str:
    """Extract raw text from an image. Runs Tesseract in a thread pool."""
    loop = asyncio.get_running_loop()
    text = await loop.run_in_executor(None, _run_ocr, image_bytes)
    text = text.strip()

    if not text:
        raise HTTPException(
            status_code=422,
            detail="Текст на изображении не распознан. Попробуйте более чёткий скан.",
        )

    logger.info("OCR extracted %d characters", len(text))
    return text


async def extract_text_with_confidence(image_bytes: bytes) -> tuple[str, list[str]]:
    """Extract raw text plus a list of low-confidence ("suspicious") words.

    Same preprocessing and language settings as extract_text. Runs Tesseract
    twice internally (image_to_string + image_to_data) in a single thread-pool
    call so the shared preprocessing only happens once.
    """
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
