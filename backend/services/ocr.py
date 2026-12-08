"""OCR extraction: Vision-LLM primary (when configured) with single-pass Tesseract fallback."""
import asyncio
import base64
import io
import logging
import os
import re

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
_VISION_MIN_LONG_EDGE = 1400
_SPREAD_ASPECT_RATIO = 1.3
_LOW_CONFIDENCE_THRESHOLD = 60

_WORD_RE = re.compile(r"[0-9A-Za-zА-Яа-яЁёӘәҒғҚқҢңӨөҰұҮүҺһІі]+")
_THINK_BLOCK_RE = re.compile(r"<think>.*?</think>\s*", flags=re.DOTALL | re.IGNORECASE)
_CHAR_LOOP_RE = re.compile(r"(.{24,}?)\1{2,}", flags=re.DOTALL)
_HYPHEN_WRAP_RE = re.compile(
    r"([A-Za-zА-Яа-яЁёӘәҒғҚқҢңӨөҰұҮүҺһІі])-\s*\n\s*([a-zа-яёәғқңөұүһі])"
)
_SENTENCE_END_CHARS = ".!?…»\"'"

_VISION_OCR_PROMPT = """\
You are extracting the reading text from a photo of a school textbook (one page or a two-page spread) from Kazakhstan (Russian and/or Kazakh Cyrillic) for a child reading assistant.
Layout filtering rules:
- If the image contains a connected reading passage (textbook paragraph, story, or article, including one continuing from the left page to the right page), transcribe ONLY that connected reading passage in natural reading order (plus its title/author attribution if printed with it).
- For two-page spreads: always check whether the text at the top of the right page begins mid-sentence (for example, with a lowercase letter). If so, scan the bottom of the left page for the opening sentence(s) of that same passage and include them first so the passage starts cleanly from the beginning.
- Omit page chrome and unrelated task clutter: standalone page numbers, running headers/footers, QR codes, rubric tags (e.g. ОҚЫЛЫМ, ТЫҢДАЛЫМ, АЙТЫЛЫМ, ЖАЗЫЛЫМ, МӘТІНМЕН ЖҰМЫС), matching/fill-in tables, and separate listening/speaking exercise lists.
- ONLY if the image has NO connected reading passage at all (pure worksheet/exercises), transcribe the main exercise text without page numbers or headers/footers.
Accuracy rules:
- Preserve exact spelling, numbers, dates, names, and Kazakh Cyrillic letters (ә, ғ, қ, ң, ө, ұ, ү, һ, і). Never substitute Latin lookalike characters inside Cyrillic words.
- Keep natural paragraph breaks (blank line between paragraphs) and seamlessly join sentences that wrap across columns or pages.
- NEVER invent, guess, extrapolate, or continue text beyond what is visibly printed.
- Stop immediately after the last printed word of the extracted passage.
- Do NOT translate, summarize, add commentary, or wrap output in markdown."""


class OcrText(str):
    """Extracted text tagged with the OCR engine ('vision' or 'tesseract')."""

    ocr_source: str = "tesseract"

    def __new__(cls, value: str, ocr_source: str = "tesseract") -> "OcrText":
        obj = super().__new__(cls, value)
        obj.ocr_source = ocr_source
        return obj


def _word_tokens(text: str) -> list[str]:
    return _WORD_RE.findall(text.casefold())


def _jaccard_overlap(tokens_a: list[str], tokens_b: list[str]) -> float:
    set_a, set_b = set(tokens_a), set(tokens_b)
    if not set_a or not set_b:
        return 0.0
    return len(set_a & set_b) / len(set_a | set_b)


def _find_loop_cut_index(units: list[str], jaccard_threshold: float = 0.55) -> int | None:
    """Return index where a runaway repetition/template loop begins, or None.

    Catches three general LLM decoding failure modes without touching normal text:
    1. Identical non-trivial unit (>=4 words) repeated >=3 times anywhere.
    2. Three consecutive units (>=5 words) sharing the exact same 4-word opening.
    3. Three consecutive units (>=6 words) with high pairwise word-set Jaccard overlap.
    """
    seen_exact: dict[tuple[str, ...], int] = {}
    prefix_run_start = 0
    prefix_run_len = 0
    prev_prefix: tuple[str, ...] | None = None

    jaccard_run_start = 0
    jaccard_run_len = 0
    prev_tokens: list[str] | None = None

    for idx, unit in enumerate(units):
        tokens = _word_tokens(unit)
        if len(tokens) >= 4:
            exact_key = tuple(tokens)
            seen_exact[exact_key] = seen_exact.get(exact_key, 0) + 1
            if seen_exact[exact_key] >= 3:
                return idx

        if len(tokens) >= 5:
            prefix = tuple(tokens[:4])
            if prefix == prev_prefix:
                prefix_run_len += 1
            else:
                prev_prefix = prefix
                prefix_run_start = idx
                prefix_run_len = 1
            if prefix_run_len >= 3:
                return prefix_run_start + 1
        else:
            prev_prefix = None
            prefix_run_len = 0

        if len(tokens) >= 6:
            if prev_tokens is not None and _jaccard_overlap(prev_tokens, tokens) >= jaccard_threshold:
                jaccard_run_len += 1
            else:
                jaccard_run_start = idx
                jaccard_run_len = 1
            prev_tokens = tokens
            if jaccard_run_len >= 3:
                return jaccard_run_start + 1
        else:
            prev_tokens = None
            jaccard_run_len = 0

    return None


def _dehyphenate(text: str) -> str:
    """Repair words hyphenated across printed line breaks (e.g. 'та-\\nрихтан' -> 'тарихтан')."""
    return _HYPHEN_WRAP_RE.sub(r"\1\2", text)


def _join_spread_pages(pages: list[str]) -> str:
    """Join multi-page spread outputs cleanly, stitching sentences split across the spine."""
    cleaned = [_dehyphenate(p).strip() for p in pages if p and p.strip()]
    if not cleaned:
        return ""
    merged = cleaned[0]
    for nxt in cleaned[1:]:
        if merged and merged[-1] not in _SENTENCE_END_CHARS and nxt[0].islower():
            if merged.endswith("-"):
                merged = merged[:-1] + nxt
            else:
                merged = f"{merged} {nxt}"
        else:
            merged = f"{merged}\n\n{nxt}"
    return merged.strip()


def _detect_and_trim_repetition_loop(text: str) -> tuple[str, bool]:
    """Strip autoregressive repetition loops from Vision-LLM OCR output.

    Returns (cleaned_text, was_trimmed).
    """
    cleaned = _THINK_BLOCK_RE.sub("", text).strip()
    if not cleaned:
        return "", False

    trimmed = False

    # 1. Paragraph-level loop detection
    paragraphs = [p.strip() for p in re.split(r"\n{2,}", cleaned) if p.strip()]
    if len(paragraphs) >= 3:
        cut = _find_loop_cut_index(paragraphs, jaccard_threshold=0.55)
        if cut is not None:
            paragraphs = paragraphs[:cut]
            trimmed = True

    # 2. Line-level loop detection within each paragraph (and across single-newline blocks)
    out_paragraphs: list[str] = []
    for para in paragraphs:
        lines = [ln.strip() for ln in para.splitlines() if ln.strip()]
        if len(lines) >= 3:
            cut = _find_loop_cut_index(lines, jaccard_threshold=0.58)
            if cut is not None:
                out_paragraphs.append("\n".join(lines[:cut]))
                trimmed = True
                break  # once decoding loops, subsequent paragraphs are loop tail

        # 3. Sentence-level loop detection within a single dense paragraph
        sentences = [s.strip() for s in re.split(r"(?<=[.!?])\s+", para) if s.strip()]
        if len(sentences) >= 3:
            cut = _find_loop_cut_index(sentences, jaccard_threshold=0.60)
            if cut is not None:
                out_paragraphs.append(" ".join(sentences[:cut]))
                trimmed = True
                break

        out_paragraphs.append(para)

    result = "\n\n".join(p for p in out_paragraphs if p).strip()

    # 4. Raw character-level loop safety net (e.g. unpunctuated repeating chunks)
    deduped = _CHAR_LOOP_RE.sub(r"\1", result)
    if deduped != result:
        result = deduped.strip()
        trimmed = True

    return result, trimmed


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


def _encode_vision_jpeg(image: Image.Image, *, min_long_edge: int = _VISION_MIN_LONG_EDGE) -> bytes:
    img = image.copy()
    if img.mode != "RGB":
        img = img.convert("RGB")
    long_edge = max(img.size)
    if long_edge > _VISION_MAX_DIMENSION:
        img.thumbnail((_VISION_MAX_DIMENSION, _VISION_MAX_DIMENSION), Image.Resampling.LANCZOS)
    elif 0 < long_edge < min_long_edge:
        scale = min_long_edge / long_edge
        new_size = (int(img.width * scale), int(img.height * scale))
        img = img.resize(new_size, Image.Resampling.LANCZOS)
    out = io.BytesIO()
    img.save(out, format="JPEG", quality=90)
    return out.getvalue()


def _prepare_vision_pages(image_bytes: bytes, *, split_spread: bool = True) -> list[bytes]:
    """Open, EXIF-orient, and optionally split wide 2-page spreads into left/right pages."""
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

    width, height = image.size
    is_wide = height > 0 and width > height * _SPREAD_ASPECT_RATIO
    if split_spread and is_wide:
        left = image.crop((0, 0, int(width * 0.51), height))
        right = image.crop((int(width * 0.49), 0, width, height))
        logger.info("Vision OCR detected wide spread (%dx%d) — splitting into 2 pages", width, height)
        return [_encode_vision_jpeg(left), _encode_vision_jpeg(right)]

    min_edge = _VISION_MAX_DIMENSION if is_wide else _VISION_MIN_LONG_EDGE
    return [_encode_vision_jpeg(image, min_long_edge=min_edge)]


_LEFT_OPENING_PROMPT = """\
You are looking at the LEFT page of a two-page school textbook spread (Russian and/or Kazakh Cyrillic).
The reading passage on the right page begins mid-sentence with:
"{continuation}"

If the opening sentence(s) of that exact same reading passage appear at the bottom of this left page, transcribe ONLY those opening sentence(s) verbatim (skip exercises, tables, headers, footers, rubric tags, and page numbers).
If the left page does NOT contain the opening of that passage, return an empty string.
Do NOT repeat the continuation from the right page. Do NOT invent text or wrap output in markdown."""


def _first_alpha_is_lower(text: str) -> bool:
    for ch in text:
        if ch.isalpha():
            return ch.islower()
    return False


def _crop_left_spread_half(image_bytes: bytes) -> bytes | None:
    try:
        image = Image.open(io.BytesIO(image_bytes))
    except Exception:
        return None
    image = ImageOps.exif_transpose(image)
    if image.mode != "RGB":
        image = image.convert("RGB")
    width, height = image.size
    if height <= 0 or width <= height * _SPREAD_ASPECT_RATIO:
        return None
    left = image.crop((0, 0, int(width * 0.51), height))
    return _encode_vision_jpeg(left)
def _prepare_vision_jpeg(image_bytes: bytes) -> bytes:
    """Single-image JPEG preparation helper (kept for backwards compatibility)."""
    return _prepare_vision_pages(image_bytes)[0]


def _api_error_text(exc: Exception) -> str:
    """Extract error body even when a provider (e.g. Gemini OpenAI-compat) wraps JSON in a list."""
    resp = getattr(exc, "response", None)
    body = getattr(resp, "text", "") if resp is not None else ""
    return f"{exc} {body}".lower()


async def _transcribe_vision_page(
    client,
    model: str,
    jpeg_bytes: bytes,
    max_tokens: int = 3000,
    use_freq_penalty: bool = True,
    use_low_reasoning: bool = False,
    allow_rate_limit_wait: bool = True,
    prompt: str = _VISION_OCR_PROMPT,
) -> tuple[str, int, bool]:
    from openai import BadRequestError, RateLimitError

    b64 = base64.b64encode(jpeg_bytes).decode("ascii")
    messages = [
        {
            "role": "user",
            "content": [
                {"type": "text", "text": prompt},
                {
                    "type": "image_url",
                    "image_url": {"url": f"data:image/jpeg;base64,{b64}"},
                },
            ],
        }
    ]
    req_kwargs: dict = {
        "model": model,
        "max_tokens": max_tokens,
        "temperature": 0.0,
        "messages": messages,
    }
    if use_freq_penalty:
        req_kwargs["frequency_penalty"] = 0.25
    if use_low_reasoning:
        req_kwargs["reasoning_effort"] = "low"

    response = None
    for attempt in range(4):
        try:
            response = await client.chat.completions.create(**req_kwargs)
            break
        except BadRequestError:
            if "frequency_penalty" in req_kwargs:
                req_kwargs.pop("frequency_penalty", None)
                use_freq_penalty = False
                continue
            if "reasoning_effort" in req_kwargs:
                req_kwargs.pop("reasoning_effort", None)
                continue
            raise
        except RateLimitError as exc:
            err = _api_error_text(exc)
            if ("max_tokens" in err or "output tokens" in err) and req_kwargs["max_tokens"] > 900:
                logger.warning("Vision OCR hitting provider OTPM cap; retrying page with max_tokens=900")
                req_kwargs["max_tokens"] = 900
                continue
            if allow_rate_limit_wait and attempt < 2 and "exceeded your current quota" not in err:
                logger.warning("Vision OCR rate-limited (429); waiting 4.0s before retry")
                await asyncio.sleep(4.0)
                continue
            raise
    if response is None:
        raise RuntimeError("Vision OCR returned no response")

    content = response.choices[0].message.content
    if isinstance(content, list):
        parts = [
            part.get("text", "")
            for part in content
            if isinstance(part, dict) and part.get("type") == "text"
        ]
        content = "\n".join(parts)
    return (content or "").strip(), req_kwargs["max_tokens"], use_freq_penalty


async def _extract_text_vision(image_bytes: bytes) -> str:
    from openai import APIConnectionError, APIStatusError, APITimeoutError, AsyncOpenAI, RateLimitError

    cfg = _resolve_vision_config()
    if cfg is None:
        raise RuntimeError("Vision OCR is not configured")
    api_key, base_url, model = cfg
    is_gemini = "generativelanguage.googleapis.com" in (base_url or "")
    # Gemini handles high-res full spreads natively in 1 call (halving RPM usage and
    # reading cross-spine sentences seamlessly); smaller OpenAI-compat models benefit
    # from splitting wide 2-page spreads into separate pages.
    pages = await asyncio.to_thread(_prepare_vision_pages, image_bytes, split_spread=not is_gemini)

    model_candidates = [model]
    if is_gemini:
        for fallback_model in (
            "gemini-3.5-flash",
            "gemini-3.5-flash-lite",
            "gemini-3.1-flash-lite",
            "gemini-flash-lite-latest",
            "gemini-flash-latest",
        ):
            if fallback_model not in model_candidates:
                model_candidates.append(fallback_model)

    client = AsyncOpenAI(
        api_key=api_key,
        base_url=base_url,
        timeout=25.0 if len(model_candidates) > 1 else 45.0,
        max_retries=0,
    )
    try:
        effective_max_tokens = 8192 if is_gemini else 3000
        use_freq_penalty = not is_gemini
        raw_pages: list[str] = []
        for idx, jpeg_bytes in enumerate(pages):
            if idx > 0 and is_gemini:
                await asyncio.sleep(0.5)
            last_exc: Exception | None = None
            raw_page = ""
            for m_idx, active_model in enumerate(model_candidates):
                try:
                    raw_page, effective_max_tokens, use_freq_penalty = await _transcribe_vision_page(
                        client,
                        active_model,
                        jpeg_bytes,
                        max_tokens=effective_max_tokens,
                        use_freq_penalty=use_freq_penalty,
                        use_low_reasoning=is_gemini,
                        allow_rate_limit_wait=(m_idx == len(model_candidates) - 1),
                    )
                    last_exc = None
                    break
                except (RateLimitError, APIStatusError, APITimeoutError, APIConnectionError) as exc:
                    status = getattr(exc, "status_code", 0)
                    retryable = (
                        isinstance(exc, (RateLimitError, APITimeoutError, APIConnectionError))
                        or status in (429, 500, 502, 503, 504)
                    )
                    last_exc = exc
                    if retryable and m_idx < len(model_candidates) - 1:
                        logger.warning(
                            "Vision OCR model %s unavailable (%s); falling back to %s",
                            active_model,
                            status or type(exc).__name__,
                            model_candidates[m_idx + 1],
                        )
                        continue
                    raise
            if last_exc is not None:
                raise last_exc
            raw_pages.append(raw_page)

        extracted_pages: list[str] = []
        for idx, raw_page in enumerate(raw_pages, start=1):
            cleaned_page, was_trimmed = _detect_and_trim_repetition_loop(raw_page)
            if was_trimmed:
                logger.warning(
                    "Vision OCR page %d/%d trimmed repetition loop (%d -> %d chars)",
                    idx,
                    len(pages),
                    len(raw_page),
                    len(cleaned_page),
                )
            if cleaned_page:
                extracted_pages.append(cleaned_page)
        combined = _join_spread_pages(extracted_pages)
        # Universal cross-spine recovery: if an unsplit 2-page spread begins mid-sentence
        # (first alphabetic char is lowercase), check the left page once for its opening lines.
        if is_gemini and len(pages) == 1 and combined and _first_alpha_is_lower(combined):
            left_jpeg = await asyncio.to_thread(_crop_left_spread_half, image_bytes)
            if left_jpeg is not None:
                snippet = " ".join(combined[:90].split())
                opening_prompt = _LEFT_OPENING_PROMPT.format(continuation=snippet)
                for m_idx, active_model in enumerate(model_candidates):
                    try:
                        opening_raw, _, _ = await _transcribe_vision_page(
                            client,
                            active_model,
                            left_jpeg,
                            max_tokens=1024,
                            use_freq_penalty=False,
                            use_low_reasoning=True,
                            allow_rate_limit_wait=False,
                            prompt=opening_prompt,
                        )
                        opening_clean, _ = _detect_and_trim_repetition_loop(opening_raw)
                        if opening_clean and not _first_alpha_is_lower(opening_clean):
                            logger.info(
                                "Vision OCR recovered cross-spine opening (%d chars) from left page",
                                len(opening_clean),
                            )
                            combined = _join_spread_pages([opening_clean, combined])
                        break
                    except Exception as exc:
                        if m_idx == len(model_candidates) - 1:
                            logger.debug("Left-page opening recovery skipped: %s", exc)
        combined, was_trimmed_all = _detect_and_trim_repetition_loop(combined)
        if was_trimmed_all:
            logger.warning("Vision OCR combined spread trimmed cross-page repetition loop")
        return combined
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
    vision_error: Exception | None = None
    if cfg.ocr_provider in ("auto", "vision") and _resolve_vision_config(cfg) is not None:
        try:
            text = await _extract_text_vision(image_bytes)
            if text:
                logger.info("Vision OCR extracted %d characters", len(text))
                return OcrText(text, ocr_source="vision"), []
            if cfg.ocr_provider == "vision":
                raise HTTPException(
                    status_code=422,
                    detail="Текст на изображении не распознан. Попробуйте более чёткий скан.",
                )
        except HTTPException as exc:
            if cfg.ocr_provider == "vision":
                raise
            vision_error = exc
            logger.warning("Vision OCR HTTP failure; falling back to Tesseract")
        except Exception as exc:
            if cfg.ocr_provider == "vision":
                logger.warning("Vision OCR failed in strict mode: %s", exc)
                raise HTTPException(
                    status_code=502,
                    detail="Не удалось распознать страницу. Попробуйте ещё раз через пару секунд.",
                ) from exc
            vision_error = exc
            logger.warning("Vision OCR failed (%s); falling back to Tesseract", exc)

    loop = asyncio.get_running_loop()
    try:
        text, suspicious = await loop.run_in_executor(None, _run_ocr_with_confidence, image_bytes)
    except HTTPException as exc:
        if vision_error is not None and exc.status_code == 500:
            # Vision OCR failed transiently and Tesseract isn't installed locally:
            # surface a clean retryable 502 instead of a confusing Tesseract setup error.
            raise HTTPException(
                status_code=502,
                detail="Сервис распознавания временно перегружен. Попробуйте ещё раз через несколько секунд.",
            ) from vision_error
        raise
    text = text.strip()

    if not text:
        raise HTTPException(
            status_code=422,
            detail="Текст на изображении не распознан. Попробуйте более чёткий скан.",
        )

    logger.info(
        "OCR extracted %d characters, %d suspicious words", len(text), len(suspicious)
    )
    return OcrText(text, ocr_source="tesseract"), suspicious
