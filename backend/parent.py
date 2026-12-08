"""Parent-cabinet endpoints: parent login, read-only overview, PIN/code reset.

Mounted under /api. All endpoints except /auth/parent-login require a
parent-scoped token (auth.get_parent). Child endpoints (auth.get_current_user)
reject parent tokens with 403 — the parent reads/mutates child data only
through this router.
"""
import logging
from datetime import datetime, timezone

from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from sqlalchemy import func, select
from sqlalchemy.orm import Session

import auth
from auth_schemas import LessonCompletionOut
from db import get_db
from models import HistoryItem, LessonCompletion, ReadingSession, User, UserStats
from parent_schemas import (
    ChangeCodeIn,
    ChangePinIn,
    DeleteAccountIn,
    OkOut,
    ParentLoginIn,
    ParentLoginOut,
    ParentOverviewOut,
    ScreeningOut,
    SessionUpdateOut,
    StatsOut,
)
from config import get_settings
from services import retention, screening

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api")

MAX_ACTIVITY_DAYS = 60


@router.post("/auth/parent-login", response_model=ParentLoginOut, responses={401: {}, 429: {}})
def parent_login(payload: ParentLoginIn, request: Request, db: Session = Depends(get_db)) -> ParentLoginOut:
    auth.ensure_parent_login_not_limited(payload.nick, request)

    # Generic 401 for wrong-code AND no-account AND no-parent-code cases —
    # do not leak account existence to an attacker.
    unauthorized = HTTPException(status_code=401, detail="Неверный никнейм или родительский код.")

    user = db.execute(select(User).where(User.nick == payload.nick)).scalar_one_or_none()
    if user is None or user.parent_code_hash is None:
        auth.verify_dummy_secret(payload.parent_code)
        auth.note_parent_login_failure(payload.nick, request)
        raise unauthorized
    if not auth.verify_secret(payload.parent_code, user.parent_code_hash):
        auth.note_parent_login_failure(payload.nick, request)
        raise unauthorized

    auth.note_parent_login_success(payload.nick)
    token = auth.create_parent_token(user)
    return ParentLoginOut(token=token, nick=user.nick, name=user.name, avatar=user.avatar)


@router.get("/parent/overview", response_model=ParentOverviewOut, responses={401: {}, 403: {}})
def parent_overview(user: User = Depends(auth.get_parent), db: Session = Depends(get_db)) -> ParentOverviewOut:
    # Side-effect-free: unlike get_stats, do NOT lazily insert a UserStats row.
    stats = db.get(UserStats, user.id)
    stats_out = (
        StatsOut(adapted=stats.adapted, flipped=stats.flipped, listened=stats.listened)
        if stats is not None
        else StatsOut(adapted=0, flipped=0, listened=0)
    )

    history_count = db.execute(
        select(func.count()).select_from(HistoryItem).where(HistoryItem.user_id == user.id)
    ).scalar_one()

    # Distinct local-calendar days (UTC) derived from the server sort key
    # (created_at), not the untrusted client `date` string. Capped/sorted.
    day_rows = (
        db.execute(
            select(func.strftime("%Y-%m-%d", HistoryItem.created_at))
            .where(HistoryItem.user_id == user.id)
            .distinct()
        )
        .scalars()
        .all()
    )
    completion_day_rows = (
        db.execute(
            select(func.strftime("%Y-%m-%d", LessonCompletion.completed_at))
            .where(LessonCompletion.user_id == user.id)
            .distinct()
        )
        .scalars()
        .all()
    )
    activity_dates = sorted({d for d in (*day_rows, *completion_day_rows) if d})[-MAX_ACTIVITY_DAYS:]

    completion_rows = (
        db.execute(
            select(LessonCompletion)
            .where(LessonCompletion.user_id == user.id)
            .order_by(LessonCompletion.completed_at.desc())
            .limit(10)
        )
        .scalars()
        .all()
    )
    completed_lessons = []
    for row in completion_rows:
        dt = row.completed_at
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        completed_lessons.append(
            LessonCompletionOut(
                adaptation_id=row.adaptation_id,
                title=row.title,
                language=row.language,
                correct_count=row.correct_count,
                total_count=row.total_count,
                completed_at=dt.astimezone(timezone.utc).isoformat().replace("+00:00", "Z"),
            )
        )

    created_at = user.created_at
    if created_at.tzinfo is None:
        created_at = created_at.replace(tzinfo=timezone.utc)
    created_at_iso = created_at.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")

    return ParentOverviewOut(
        nick=user.nick,
        name=user.name,
        avatar=user.avatar,
        created_at=created_at_iso,
        stats=stats_out,
        history_count=history_count,
        activity_dates=activity_dates,
        completed_lessons=completed_lessons,
    )


@router.get("/parent/screening", response_model=ScreeningOut, responses={401: {}, 403: {}})
async def parent_screening(
    lang: Literal["ru", "kk"] = Query("ru"),
    user: User = Depends(auth.get_parent),
    db: Session = Depends(get_db),
) -> ScreeningOut:
    """Reading-fluency screening + parent recommendations for the child.

    Deterministic metrics (pure Python) drive an LLM recommendation pass; on any
    LLM failure a template fallback is used, so this endpoint never 5xxs because
    of the model. Result is cached per (child, lang) for 24h.
    """
    sessions = (
        db.execute(
            select(ReadingSession)
            .where(ReadingSession.user_id == user.id)
            .order_by(ReadingSession.created_at.asc())
        )
        .scalars()
        .all()
    )
    return await screening.build_screening(user.id, list(sessions), lang=lang)


@router.post("/parent/change-pin", response_model=OkOut, responses={401: {}, 403: {}, 422: {}})
def change_pin(
    payload: ChangePinIn,
    user: User = Depends(auth.get_parent),
    db: Session = Depends(get_db),
) -> OkOut:
    user.pin_hash = auth.hash_secret(payload.new_pin)
    user.child_session_version += 1
    db.commit()
    # Unlock any PIN-attempt lockout so the child can log in immediately
    # with the new PIN.
    auth.clear_login_lock(user.nick)
    return OkOut(ok=True)


@router.post("/parent/change-code", response_model=SessionUpdateOut, responses={401: {}, 403: {}, 422: {}})
def change_code(
    payload: ChangeCodeIn,
    user: User = Depends(auth.get_parent),
    db: Session = Depends(get_db),
) -> SessionUpdateOut:
    user.parent_code_hash = auth.hash_secret(payload.new_code)
    user.parent_session_version += 1
    db.commit()
    return SessionUpdateOut(ok=True, token=auth.create_parent_token(user))


@router.post("/parent/delete-account", status_code=204, responses={401: {}, 403: {}, 422: {}})
def delete_account(
    payload: DeleteAccountIn,
    user: User = Depends(auth.get_parent),
    db: Session = Depends(get_db),
) -> None:
    """Parent removes the child's account and all its data. The nick must be typed again."""
    if payload.confirm_nick != user.nick:
        raise HTTPException(status_code=422, detail="Никнейм не совпадает.")
    retention.delete_account(db, user, get_settings().audio_dir)
