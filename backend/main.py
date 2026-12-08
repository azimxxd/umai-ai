"""Umai.AI backend — adapts textbook scans for children with special educational needs.

Pipeline: image upload -> OCR (Tesseract kaz+rus) -> LLM adaptation (structured
output) -> neural TTS (edge-tts) -> JSON response with audio URL.

Also exposes user accounts, profile, stats, and adaptation history, backed by
SQLite (see db.py / models.py / auth.py).
"""
import asyncio
import json
import logging
from pathlib import Path
from datetime import datetime, timezone
from uuid import uuid4

from fastapi import Depends, FastAPI, File, Form, HTTPException, Query, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

import auth
from auth_schemas import (
    AuthResponse,
    DeleteMeIn,
    HistoryItemIn,
    HistoryItemOut,
    LessonCompletionIn,
    LessonCompletionOut,
    LoginIn,
    MeUpdateIn,
    RecoverIn,
    RegisterIn,
    StatsIn,
    StatsOut,
    UserOut,
)
from config import get_settings
from db import get_db, init_db
from models import HistoryItem, LessonCompletion, ReadingSession, User, UserStats
from parent import router as parent_router
from schemas import (
    AdaptationResponse,
    ErrorResponse,
    Flashcard,
    LevelLadder,
    LLMPedagogy,
    Question,
    ReadingProfile,
    ReadingSessionCreate,
    RecognizeResponse,
    ReadingSessionOut,
    TTSRequest,
    TTSResponse,
    WordTTSRequest,
    TwistersRequest,
    TwistersResponse,
    WordDrillRequest,
    WordDrillResponse,
    WordTiming,
)
from services import llm, ocr, reading_profile, retention, stt, tts, word_drill
from services.validation import (
    apply_faith_fixes,
    drop_unanswerable_questions,
    drop_ungrounded_items,
    format_crit_hint,
    format_faith_hint,
    reconcile_evidence,
    validate_adaptation,
)

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

settings = get_settings()

app = FastAPI(
    title="Umai.AI API",
    description="Assistive EdTech: adapts textbook scans for children with special educational needs.",
    version="0.1.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

settings.audio_dir.mkdir(parents=True, exist_ok=True)
# Demo lesson audio ships with the code (backend/demo) and is never pruned.
DEMO_DIR = Path(__file__).resolve().parent / "demo"
DEMO_DIR.mkdir(exist_ok=True)
app.mount("/static/demo", StaticFiles(directory=DEMO_DIR), name="demo")
app.mount("/static", StaticFiles(directory=settings.static_dir), name="static")

app.include_router(parent_router)


def _prune_audio_once() -> None:
    from db import SessionLocal

    with SessionLocal() as db:
        retention.prune_audio(settings.audio_dir, db, settings.audio_orphan_hours)


async def _audio_retention_loop() -> None:
    while True:
        try:
            await asyncio.to_thread(_prune_audio_once)
        except Exception:  # noqa: BLE001 - housekeeping must never kill the app
            logger.exception("audio retention failed")
        await asyncio.sleep(6 * 3600)


@app.on_event("startup")
async def _on_startup() -> None:
    settings.resolve_jwt_secret()
    init_db()
    app.state.retention_task = asyncio.create_task(_audio_retention_loop())


@app.on_event("shutdown")
async def _on_shutdown() -> None:
    task = getattr(app.state, "retention_task", None)
    if task is not None:
        task.cancel()


@app.get("/api/health")
async def health() -> dict:
    return {
        "status": "ok",
        "llm_provider": settings.llm_provider,
        "vision_ocr_available": ocr.is_vision_configured(),
        "stt_available": stt.is_configured(),
    }


def derive_flashcards(questions: list[Question], limit: int = 4) -> list[Flashcard]:
    """First few comprehension questions, reshaped as question/answer flashcards.

    Skips "find_evidence" questions — their answer is a source sentence, not a
    natural flashcard answer.
    """
    flashcards: list[Flashcard] = []
    for question in questions:
        if question.type == "find_evidence":
            continue
        flashcards.append(Flashcard(question=question.question, answer=question.answer))
        if len(flashcards) >= limit:
            break
    return flashcards


async def _read_image(file: UploadFile) -> bytes:
    if not file.content_type or not file.content_type.startswith("image/"):
        raise HTTPException(
            status_code=422,
            detail="Ожидается изображение (PNG, JPEG). Получен другой тип файла.",
        )
    chunks: list[bytes] = []
    total = 0
    while True:
        chunk = await file.read(64 * 1024)
        if not chunk:
            break
        total += len(chunk)
        if total > settings.max_upload_bytes:
            raise HTTPException(
                status_code=422,
                detail=f"Файл слишком большой (максимум {settings.max_upload_bytes // (1024 * 1024)} МБ).",
            )
        chunks.append(chunk)
    image_bytes = b"".join(chunks)
    if not image_bytes:
        raise HTTPException(status_code=422, detail="Пустой файл.")
    return image_bytes


@app.post(
    "/api/recognize",
    response_model=RecognizeResponse,
    responses={422: {"model": ErrorResponse}, 429: {"model": ErrorResponse}},
)
async def recognize(
    request: Request,
    file: UploadFile = File(...),
) -> RecognizeResponse:
    """OCR + light correction only, so an adult can check the text first."""
    auth.ensure_adapt_not_limited(request)
    auth.note_adapt_attempt(request)
    image_bytes = await _read_image(file)
    raw_text, suspicious_words = await ocr.extract_text_with_confidence(image_bytes)
    if getattr(raw_text, "ocr_source", "tesseract") == "vision":
        text = str(raw_text).strip()
        language = llm._detect_language_heuristic(text)
        suspicious: list[str] = []
        logger.info(
            "recognize: using Vision OCR directly without redundant LLM post-correction (%d chars, lang=%s)",
            len(text),
            language,
        )
    else:
        correction = await llm.correct_ocr(raw_text, suspicious_words)
        text, language = correction.corrected_source, correction.language
        # Only words still present after correction are worth the adult's attention.
        lowered = text.casefold()
        suspicious = [w for w in dict.fromkeys(suspicious_words) if w and w.casefold() in lowered][:20]
    return RecognizeResponse(
        text=text,
        language="kk" if language == "kk" else "ru",
        suspicious_words=suspicious,
    )


async def _fact_check(corrected_source: str, pedagogy: LLMPedagogy) -> list:
    if not settings.fact_check_enabled:
        return []
    return await llm.check_faithfulness(corrected_source, pedagogy)


@app.post(
    "/api/adapt",
    response_model=AdaptationResponse,
    responses={422: {"model": ErrorResponse}, 500: {"model": ErrorResponse}, 502: {"model": ErrorResponse}},
)
async def adapt(
    request: Request,
    file: UploadFile | None = File(None),
    text: str | None = Form(None),
    language: str | None = Form(None),
    mode: str = Form("understand"),
    user: User | None = Depends(auth.get_optional_user),
    db: Session = Depends(get_db),
) -> AdaptationResponse:
    # Abuse guard: the free LLM tier sits behind this endpoint; quota is per-IP.
    auth.ensure_adapt_not_limited(request)
    auth.note_adapt_attempt(request)

    # Two adaptation modes: "understand" (default, heavy simplification) or
    # "learn_to_read" (keep original wording, split long sentences only).
    if mode != "learn_to_read":
        mode = "understand"

    checked_text: str | None = None
    if text is not None:
        checked_text = text.strip()
        if not checked_text:
            raise HTTPException(status_code=422, detail="Текст пустой. Сфотографируйте страницу ещё раз.")
        if len(checked_text) > settings.adapt_max_chars:
            raise HTTPException(
                status_code=422,
                detail=f"Текст слишком длинный (максимум {settings.adapt_max_chars} символов).",
            )
    elif file is None:
        raise HTTPException(status_code=422, detail="Нужно фото страницы или текст.")

    result_id = uuid4()
    quality_status = "ready"
    fallback_reason = None

    if checked_text is not None:
        # The adult already checked this text: no OCR and no LLM correction.
        corrected_source = checked_text
        language = language if language in ("ru", "kk") else llm._detect_language_heuristic(checked_text)
    else:
        image_bytes = await _read_image(file)
        raw_text, suspicious_words = await ocr.extract_text_with_confidence(image_bytes)
        if getattr(raw_text, "ocr_source", "tesseract") == "vision":
            corrected_source = str(raw_text).strip()[: settings.adapt_max_chars]
            language = language if language in ("ru", "kk") else llm._detect_language_heuristic(corrected_source)
            logger.info(
                "adapt: using Vision OCR directly without redundant LLM post-correction (%d chars, lang=%s)",
                len(corrected_source),
                language,
            )
        else:
            correction = await llm.correct_ocr(raw_text, suspicious_words)
            language, corrected_source = correction.language, correction.corrected_source
    profile_hint = None
    if user is not None:
        profile_hint = reading_profile.compact_profile_hint(
            reading_profile.build_profile(user.id, db)
        )
    logger.info(
        "adapt: profile_hint present=%s for user=%s checked_text=%s",
        profile_hint is not None,
        user.id if user else None,
        checked_text is not None,
    )
    try:
        pedagogy = await llm.adapt_pedagogy(
            corrected_source,
            language,
            profile_hint=profile_hint,
            mode=mode,
        )
    except HTTPException as exc:
        logger.warning("Pedagogy adaptation degraded to corrected source: %s", exc.detail)
        fallback_reason = "provider_unavailable"
        pedagogy = LLMPedagogy(
            easy=corrected_source,
            very_easy=corrected_source,
            key_terms=[],
            questions=[],
        )

    pedagogy = drop_unanswerable_questions(pedagogy)
    pedagogy = reconcile_evidence(corrected_source, pedagogy)
    issues = validate_adaptation(corrected_source, pedagogy, language, mode=mode)
    faith_issues = [] if fallback_reason else await _fact_check(corrected_source, pedagogy)
    retry_hint = " ".join(
        h for h in (format_crit_hint(issues), format_faith_hint(faith_issues)) if h
    ) or None
    if retry_hint and fallback_reason is None:
        try:
            retry = await llm.adapt_pedagogy(
                corrected_source,
                language,
                profile_hint=profile_hint,
                validation_hint=retry_hint,
                mode=mode,
            )
        except HTTPException as exc:
            logger.warning(
                "Pedagogy validation retry degraded to first draft: %s", exc.detail
            )
        else:
            pedagogy = drop_unanswerable_questions(retry)
            pedagogy = reconcile_evidence(corrected_source, pedagogy)
            issues = validate_adaptation(corrected_source, pedagogy, language, mode=mode)
            if faith_issues:
                faith_issues = await _fact_check(corrected_source, pedagogy)
    pedagogy, faith_unresolved = apply_faith_fixes(pedagogy, faith_issues)
    if faith_issues:
        pedagogy = drop_unanswerable_questions(pedagogy)
        issues = validate_adaptation(corrected_source, pedagogy, language, mode=mode)
    if fallback_reason is None:
        cleaned_ped = drop_ungrounded_items(corrected_source, pedagogy)
        if cleaned_ped is not pedagogy:
            pedagogy = cleaned_ped
            issues = validate_adaptation(corrected_source, pedagogy, language, mode=mode)
    retried = retry_hint is not None
    crit_count = sum(1 for issue in issues if issue.severity == "crit")
    logger.info(
        "adapt validation: mode=%s %d issues (%d crit) facts=%d unresolved=%d retried=%s codes=%s",
        mode,
        len(issues),
        crit_count,
        len(faith_issues),
        faith_unresolved,
        retried,
        [issue.code for issue in issues],
    )

    if crit_count:
        fallback_reason = fallback_reason or "quality_failed"
    if fallback_reason:
        quality_status = "source_only"
        pedagogy = LLMPedagogy(easy=corrected_source, very_easy=corrected_source)
    elif issues or faith_unresolved:
        quality_status = "needs_review"

    easy, very_easy = pedagogy.easy, pedagogy.very_easy
    key_terms, questions = pedagogy.key_terms, pedagogy.questions
    flashcards = derive_flashcards(questions)

    # TTS only ever narrates the "easy" level.
    audio_url, timings = await tts.synthesize_with_timings(easy, language, result_id)

    logger.info(
        "Adapted page %s: lang=%s, %d terms, %d questions, %d flashcards, audio=%s",
        result_id,
        language,
        len(key_terms),
        len(questions),
        len(flashcards),
        bool(audio_url),
    )

    return AdaptationResponse(
        id=result_id,
        simplified_text=easy,
        corrected_source=corrected_source,
        levels=None if quality_status == "source_only" else LevelLadder(easy=easy, very_easy=very_easy),
        summary=pedagogy.summary,
        key_points=pedagogy.key_points,
        key_terms=key_terms,
        questions=questions,
        true_false=pedagogy.true_false,
        flashcards=flashcards,
        language=language,
        audio_url=audio_url,
        timings=timings,
        quality_status=quality_status,
        fallback_reason=fallback_reason,
    )


@app.post(
    "/api/tts",
    response_model=TTSResponse,
    responses={401: {"model": ErrorResponse}, 429: {"model": ErrorResponse}, 502: {"model": ErrorResponse}},
)
async def tts_endpoint(
    payload: TTSRequest,
    user: User = Depends(auth.get_current_user),
) -> TTSResponse:
    auth.ensure_tts_not_limited(user.id)
    auth.note_tts_attempt(user.id)

    audio_id = uuid4()
    audio_url, timings = await tts.synthesize_with_timings(
        payload.text, payload.language, audio_id
    )
    if not audio_url:
        # TTS backend failed (network/edge-tts). Surface as 502 so client can fall back.
        raise HTTPException(status_code=502, detail="Не удалось озвучить текст. Попробуйте позже.")
    return TTSResponse(audio_url=audio_url, timings=timings)


@app.post(
    "/api/tts/word",
    response_model=TTSResponse,
    responses={422: {"model": ErrorResponse}, 429: {"model": ErrorResponse}, 502: {"model": ErrorResponse}},
)
async def word_tts_endpoint(
    payload: WordTTSRequest,
    request: Request,
) -> TTSResponse:
    """Short cached word/phrase neural audio (available in guest mode too)."""
    auth.ensure_word_tts_not_limited(request)
    auth.note_word_tts_attempt(request)

    cleaned = payload.text.strip()
    if not cleaned:
        raise HTTPException(status_code=422, detail="Слово не должно быть пустым.")

    audio_url = await tts.synthesize_word_cached(cleaned, payload.language)
    if not audio_url:
        raise HTTPException(status_code=502, detail="Не удалось озвучить слово. Попробуйте позже.")
    return TTSResponse(audio_url=audio_url, timings=[])


@app.post(
    "/api/word-drill",
    response_model=WordDrillResponse,
    responses={401: {"model": ErrorResponse}, 429: {"model": ErrorResponse}, 422: {"model": ErrorResponse}},
)
async def word_drill_endpoint(
    payload: WordDrillRequest,
    user: User = Depends(auth.get_current_user),
    db: Session = Depends(get_db),
) -> WordDrillResponse:
    auth.ensure_tts_not_limited(user.id)
    auth.note_tts_attempt(user.id)
    profile = reading_profile.build_profile(user.id, db)
    return await word_drill.build_word_drill(
        payload.text,
        payload.language,
        payload.key_terms,
        missed_words=profile.top_missed_words,
    )


_STT_MAX_BYTES = 5 * 1024 * 1024


@app.post(
    "/api/stt",
    responses={422: {"model": ErrorResponse}, 429: {"model": ErrorResponse}, 502: {"model": ErrorResponse}, 503: {"model": ErrorResponse}},
)
async def stt_endpoint(
    request: Request,
    file: UploadFile = File(...),
    language: str = Form("ru"),
) -> dict:
    """Server-side speech transcription (Whisper / Groq) for Kazakh & Russian reading."""
    auth.ensure_stt_not_limited(request)
    auth.note_stt_attempt(request)
    if not stt.is_configured():
        raise HTTPException(status_code=503, detail="Серверное распознавание речи не настроено.")

    ctype = (file.content_type or "").lower()
    if not (ctype.startswith("audio/") or ctype.startswith("video/webm") or ctype == "application/octet-stream"):
        raise HTTPException(status_code=422, detail="Ожидается аудиозапись.")

    chunks: list[bytes] = []
    total = 0
    while True:
        chunk = await file.read(64 * 1024)
        if not chunk:
            break
        total += len(chunk)
        if total > _STT_MAX_BYTES:
            raise HTTPException(status_code=422, detail="Аудиозапись слишком большая (максимум 5 МБ).")
        chunks.append(chunk)
    audio_bytes = b"".join(chunks)
    if not audio_bytes:
        raise HTTPException(status_code=422, detail="Пустая аудиозапись.")

    text, words = await stt.transcribe_audio(
        audio_bytes, file.filename or "speech.webm", ctype, language
    )
    return {"text": text, "words": words}


@app.post(
    "/api/speech/twisters",
    response_model=TwistersResponse,
    responses={429: {"model": ErrorResponse}, 500: {"model": ErrorResponse}, 502: {"model": ErrorResponse}},
)
async def speech_twisters(request: Request, payload: TwistersRequest) -> TwistersResponse:
    """Generate fresh tongue twisters for the speech trainer (free LLM behind, per-IP quota)."""
    auth.ensure_speech_not_limited(request)
    auth.note_speech_attempt(request)

    twisters = await llm.generate_twisters(payload.sound, payload.language)
    return TwistersResponse(twisters=twisters)


# ---------------------------------------------------------------------------
# Reading fluency sessions
# ---------------------------------------------------------------------------

def _reading_session_out(session: ReadingSession) -> ReadingSessionOut:
    return ReadingSessionOut.model_validate(session)


def _next_trial_number(user_id: int, payload: ReadingSessionCreate, db: Session) -> int:
    trials = (
        db.execute(
            select(ReadingSession.trial_number).where(
                ReadingSession.user_id == user_id,
                ReadingSession.text_id == payload.text_id,
                ReadingSession.assessment_source == payload.assessment_source,
                ReadingSession.language == payload.language,
                ReadingSession.text_level == payload.text_level,
            )
        )
        .scalars()
        .all()
    )
    return (max(trials) if trials else 0) + 1


@app.post(
    "/api/reading-sessions",
    response_model=ReadingSessionOut,
    status_code=201,
    responses={401: {"model": ErrorResponse}, 422: {"model": ErrorResponse}},
)
def create_reading_session(
    payload: ReadingSessionCreate,
    user: User = Depends(auth.get_current_user),
    db: Session = Depends(get_db),
) -> ReadingSessionOut:
    auth.ensure_reading_session_not_limited(user.id)
    auth.note_reading_session_attempt(user.id)
    client_id = str(payload.client_id) if payload.client_id else None
    if client_id:
        existing = db.scalar(select(ReadingSession).where(
            ReadingSession.user_id == user.id, ReadingSession.client_id == client_id,
        ))
        if existing is not None:
            return _reading_session_out(existing)
    # Server numbers attempts within comparable contexts; clients cannot make
    # re-reads look like first reads by submitting trial_number=1.
    trial_number = _next_trial_number(user.id, payload, db)
    assessed = payload.assessment_source == "speech"
    correct_words = payload.correct_words if assessed else 0
    wcpm = round(correct_words / (payload.duration_ms / 60000), 2)

    session = ReadingSession(
        user_id=user.id,
        text_id=payload.text_id,
        trial_number=trial_number,
        word_count=payload.word_count,
        correct_words=correct_words,
        missed_words=payload.missed_words if assessed else [],
        duration_ms=payload.duration_ms,
        wcpm=wcpm,
        assessment_source=payload.assessment_source,
        language=payload.language,
        text_level=payload.text_level,
        client_id=client_id,
    )
    db.add(session)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        existing = db.scalar(select(ReadingSession).where(
            ReadingSession.user_id == user.id, ReadingSession.client_id == client_id,
        )) if client_id else None
        if existing is None:
            raise
        return _reading_session_out(existing)
    db.refresh(session)
    return _reading_session_out(session)


@app.get(
    "/api/reading-sessions",
    response_model=list[ReadingSessionOut],
    responses={401: {"model": ErrorResponse}, 422: {"model": ErrorResponse}},
)
def get_reading_sessions(
    text_id: str = Query(..., min_length=1, max_length=36),
    user: User = Depends(auth.get_current_user),
    db: Session = Depends(get_db),
) -> list[ReadingSessionOut]:
    rows = (
        db.execute(
            select(ReadingSession)
            .where(ReadingSession.user_id == user.id, ReadingSession.text_id == text_id)
            .order_by(ReadingSession.trial_number.asc(), ReadingSession.created_at.asc())
        )
        .scalars()
        .all()
    )
    return [_reading_session_out(row) for row in rows]


@app.get(
    "/api/reading-profile",
    response_model=ReadingProfile,
    responses={401: {"model": ErrorResponse}},
)
def get_reading_profile(
    user: User = Depends(auth.get_reading_user), db: Session = Depends(get_db)
) -> ReadingProfile:
    return reading_profile.build_profile(user.id, db)


# ---------------------------------------------------------------------------
# Auth
# ---------------------------------------------------------------------------

@app.post(
    "/api/auth/register",
    response_model=AuthResponse,
    status_code=201,
    responses={409: {"model": ErrorResponse}, 429: {"model": ErrorResponse}},
)
def register(payload: RegisterIn, request: Request, db: Session = Depends(get_db)) -> AuthResponse:
    if not payload.consent:
        raise HTTPException(status_code=422, detail="Нужно согласие родителя или учителя.")
    auth.ensure_register_not_limited(request)
    auth.note_register_attempt(request)

    existing = db.execute(select(User).where(User.nick == payload.nick)).scalar_one_or_none()
    if existing is not None:
        raise HTTPException(status_code=409, detail="Этот никнейм занят.")

    user = User(
        nick=payload.nick,
        pin_hash=auth.hash_secret(payload.pin),
        parent_code_hash=auth.hash_secret(payload.parent_code) if payload.parent_code else None,
        avatar=payload.avatar or "\U0001f98a",
        name=payload.name or "Ученик",
        consent_at=datetime.now(timezone.utc),
    )
    user.stats = UserStats()

    db.add(user)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="Этот никнейм занят.")
    db.refresh(user)

    token = auth.create_token(user)
    return AuthResponse(token=token, user=UserOut(name=user.name, avatar=user.avatar, nick=user.nick))


@app.post(
    "/api/auth/login",
    response_model=AuthResponse,
    responses={401: {"model": ErrorResponse}, 429: {"model": ErrorResponse}},
)
def login(payload: LoginIn, request: Request, db: Session = Depends(get_db)) -> AuthResponse:
    auth.ensure_login_not_limited(payload.nick, request)

    unauthorized = HTTPException(status_code=401, detail="Неверный никнейм или PIN.")

    user = db.execute(select(User).where(User.nick == payload.nick)).scalar_one_or_none()
    if user is None:
        auth.verify_dummy_secret(payload.pin)
        auth.note_login_failure(payload.nick, request)
        raise unauthorized
    if not auth.verify_secret(payload.pin, user.pin_hash):
        auth.note_login_failure(payload.nick, request)
        raise unauthorized

    auth.note_login_success(payload.nick)
    token = auth.create_token(user)
    return AuthResponse(token=token, user=UserOut(name=user.name, avatar=user.avatar, nick=user.nick))


@app.post(
    "/api/auth/recover",
    response_model=AuthResponse,
    responses={401: {"model": ErrorResponse}, 429: {"model": ErrorResponse}},
)
def recover(payload: RecoverIn, request: Request, db: Session = Depends(get_db)) -> AuthResponse:
    auth.ensure_recover_not_limited(payload.nick, request)

    unauthorized = HTTPException(status_code=401, detail="Неверный никнейм или родительский код.")

    user = db.execute(select(User).where(User.nick == payload.nick)).scalar_one_or_none()
    if user is None or user.parent_code_hash is None:
        auth.verify_dummy_secret(payload.parent_code)
        auth.note_recover_failure(payload.nick, request)
        raise unauthorized
    if not auth.verify_secret(payload.parent_code, user.parent_code_hash):
        auth.note_recover_failure(payload.nick, request)
        raise unauthorized

    auth.note_recover_success(payload.nick)
    user.pin_hash = auth.hash_secret(payload.new_pin)
    user.child_session_version += 1
    db.commit()
    db.refresh(user)
    auth.clear_login_lock(user.nick)

    token = auth.create_token(user)
    return AuthResponse(token=token, user=UserOut(name=user.name, avatar=user.avatar, nick=user.nick))


# ---------------------------------------------------------------------------
# Profile
# ---------------------------------------------------------------------------

@app.get("/api/me", response_model=UserOut)
def get_me(user: User = Depends(auth.get_current_user)) -> UserOut:
    return UserOut(name=user.name, avatar=user.avatar, nick=user.nick)


@app.put("/api/me", response_model=UserOut)
def update_me(
    payload: MeUpdateIn,
    user: User = Depends(auth.get_current_user),
    db: Session = Depends(get_db),
) -> UserOut:
    if payload.name is not None:
        user.name = payload.name
    if payload.avatar is not None:
        user.avatar = payload.avatar
    db.commit()
    db.refresh(user)
    return UserOut(name=user.name, avatar=user.avatar, nick=user.nick)


@app.post("/api/me/delete", status_code=204, responses={401: {"model": ErrorResponse}, 429: {"model": ErrorResponse}})
def delete_me(
    payload: DeleteMeIn,
    request: Request,
    user: User = Depends(auth.get_current_user),
    db: Session = Depends(get_db),
) -> None:
    """Delete the signed-in child's account and everything stored for it."""
    auth.ensure_login_not_limited(user.nick, request)
    if not auth.verify_secret(payload.pin, user.pin_hash):
        auth.note_login_failure(user.nick, request)
        raise HTTPException(status_code=401, detail="Неверный PIN.")
    retention.delete_account(db, user, settings.audio_dir)


# ---------------------------------------------------------------------------
# Stats
# ---------------------------------------------------------------------------

@app.get("/api/stats", response_model=StatsOut)
def get_stats(user: User = Depends(auth.get_current_user), db: Session = Depends(get_db)) -> StatsOut:
    stats = db.get(UserStats, user.id)
    if stats is None:
        stats = UserStats(user_id=user.id)
        db.add(stats)
        db.commit()
        db.refresh(stats)
    return StatsOut(adapted=stats.adapted, flipped=stats.flipped, listened=stats.listened)


@app.put("/api/stats", response_model=StatsOut)
def update_stats(
    payload: StatsIn,
    user: User = Depends(auth.get_current_user),
    db: Session = Depends(get_db),
) -> StatsOut:
    stats = db.get(UserStats, user.id)
    if stats is None:
        stats = UserStats(user_id=user.id)
        db.add(stats)

    stats.adapted = payload.adapted
    stats.flipped = payload.flipped
    stats.listened = payload.listened
    db.commit()
    db.refresh(stats)
    return StatsOut(adapted=stats.adapted, flipped=stats.flipped, listened=stats.listened)


# ---------------------------------------------------------------------------
# History
# ---------------------------------------------------------------------------

MAX_HISTORY_PER_USER = 20


def _history_out(item: HistoryItem) -> HistoryItemOut:
    return HistoryItemOut(
        id=item.adaptation_id,
        date=item.date,
        language=item.language,
        preview=item.preview,
        result=json.loads(item.result_json),
    )


def _list_history(user_id: int, db: Session) -> list[HistoryItemOut]:
    rows = (
        db.execute(
            select(HistoryItem)
            .where(HistoryItem.user_id == user_id)
            .order_by(HistoryItem.created_at.desc())
            .limit(MAX_HISTORY_PER_USER)
        )
        .scalars()
        .all()
    )
    return [_history_out(row) for row in rows]


@app.get("/api/history", response_model=list[HistoryItemOut])
def get_history(user: User = Depends(auth.get_current_user), db: Session = Depends(get_db)) -> list[HistoryItemOut]:
    return _list_history(user.id, db)


@app.post("/api/history", response_model=list[HistoryItemOut])
def add_history(
    payload: HistoryItemIn,
    user: User = Depends(auth.get_current_user),
    db: Session = Depends(get_db),
) -> list[HistoryItemOut]:
    # Dedupe: drop any existing row with the same (user, adaptation_id) first.
    db.execute(
        delete(HistoryItem).where(
            HistoryItem.user_id == user.id, HistoryItem.adaptation_id == payload.id
        )
    )

    db.add(
        HistoryItem(
            user_id=user.id,
            adaptation_id=payload.id,
            date=payload.date,
            language=payload.language,
            preview=payload.preview,
            result_json=json.dumps(payload.result, ensure_ascii=False),
        )
    )
    db.flush()

    # Trim in the same transaction: keep only the newest MAX_HISTORY_PER_USER rows.
    all_ids = (
        db.execute(
            select(HistoryItem.id)
            .where(HistoryItem.user_id == user.id)
            .order_by(HistoryItem.created_at.desc())
        )
        .scalars()
        .all()
    )
    stale_ids = all_ids[MAX_HISTORY_PER_USER:]
    if stale_ids:
        db.execute(delete(HistoryItem).where(HistoryItem.id.in_(stale_ids)))
    db.commit()

    return _list_history(user.id, db)


# ---------------------------------------------------------------------------
# Completed lessons
# ---------------------------------------------------------------------------

def _lesson_completion_out(row: LessonCompletion) -> LessonCompletionOut:
    dt = row.completed_at
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return LessonCompletionOut(
        adaptation_id=row.adaptation_id,
        title=row.title,
        language=row.language,
        correct_count=row.correct_count,
        total_count=row.total_count,
        completed_at=dt.astimezone(timezone.utc).isoformat().replace("+00:00", "Z"),
    )


@app.post("/api/lesson-completions", response_model=LessonCompletionOut)
def upsert_lesson_completion(
    payload: LessonCompletionIn,
    user: User = Depends(auth.get_current_user),
    db: Session = Depends(get_db),
) -> LessonCompletionOut:
    existing = db.scalar(
        select(LessonCompletion).where(
            LessonCompletion.user_id == user.id,
            LessonCompletion.adaptation_id == payload.adaptation_id,
        )
    )
    now = datetime.now(timezone.utc)
    if existing is not None:
        existing.title = payload.title
        existing.language = payload.language
        existing.correct_count = payload.correct_count
        existing.total_count = payload.total_count
        existing.completed_at = now
        row = existing
    else:
        row = LessonCompletion(
            user_id=user.id,
            adaptation_id=payload.adaptation_id,
            title=payload.title,
            language=payload.language,
            correct_count=payload.correct_count,
            total_count=payload.total_count,
            completed_at=now,
        )
        db.add(row)
    db.commit()
    db.refresh(row)
    return _lesson_completion_out(row)
