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


def _run_ocr(image_bytes: bytes) -> str:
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

    try:
        return pytesseract.image_to_string(image, lang=_settings.ocr_languages)
    except pytesseract.TesseractNotFoundError as exc:
        raise HTTPException(
            status_code=500,
            detail=(
                "Tesseract OCR не установлен. Установите его "
                "(winget install UB-Mannheim.TesseractOCR) и добавьте языки kaz+rus, "
                "либо укажите путь в TESSERACT_CMD в backend/.env."
            ),
        ) from exc
    except pytesseract.TesseractError as exc:
        raise HTTPException(
            status_code=500,
            detail=f"Ошибка OCR: {exc}. Проверьте, что языковые пакеты kaz и rus установлены.",
        ) from exc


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
