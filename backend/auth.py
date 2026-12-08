"""Password/PIN hashing, JWT issuing, current-user dependency, and login rate limiting.

Rate limiter is an in-memory, module-level structure guarded by a single
threading.Lock. Sync FastAPI routes run in Starlette's threadpool, i.e. real
OS threads, so a plain dict without locking would race. This also means the
counters are per-process: under multi-worker uvicorn (multiple processes)
each worker has its own counters and effective limits multiply by worker
count. The current deployment is single-process, so this is acceptable; if
that changes, move the limiter to a shared store (e.g. Redis).
"""
import logging
import threading
import time
from datetime import datetime, timezone

import bcrypt
import jwt
from fastapi import Depends, HTTPException, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from config import get_settings
from db import get_db
from models import User

logger = logging.getLogger(__name__)

_bearer_scheme = HTTPBearer(auto_error=False)


# ---------------------------------------------------------------------------
# Hashing
# ---------------------------------------------------------------------------

def hash_secret(raw: str) -> str:
    return bcrypt.hashpw(raw.encode("utf-8"), bcrypt.gensalt(rounds=12)).decode("utf-8")


_DUMMY_HASH = hash_secret("umai-dummy-timing-guard")


def verify_secret(raw: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(raw.encode("utf-8"), hashed.encode("utf-8"))
    except ValueError:
        return False


def verify_dummy_secret(raw: str) -> None:
    """Burn constant bcrypt work when user or secret is missing to avoid timing leaks."""
    verify_secret(raw, _DUMMY_HASH)


# ---------------------------------------------------------------------------
# JWT
# ---------------------------------------------------------------------------

def create_token(user: User) -> str:
    settings = get_settings()
    now = int(time.time())
    payload = {
        "sub": str(user.id),
        "nick": user.nick,
        "iat": now,
        "exp": now + settings.jwt_expire_days * 86400,
        "session_version": user.child_session_version,
    }
    return jwt.encode(payload, settings.resolve_jwt_secret(), algorithm="HS256")


def create_parent_token(user: User) -> str:
    """Parent-scoped token: same secret, `role: parent` claim, SHORT expiry.

    Child tokens (create_token) deliberately carry NO `role` claim, so
    existing + future child tokens stay indistinguishable and both parse as
    "child" in get_current_user.
    """
    settings = get_settings()
    now = int(time.time())
    payload = {
        "sub": str(user.id),
        "nick": user.nick,
        "role": "parent",
        "iat": now,
        "exp": now + settings.parent_jwt_expire_hours * 3600,
        "session_version": user.parent_session_version,
    }
    return jwt.encode(payload, settings.resolve_jwt_secret(), algorithm="HS256")


def _decode_token(
    credentials: HTTPAuthorizationCredentials | None,
    db: Session,
) -> tuple[User, dict]:
    """Shared decode+load for get_current_user/get_parent. Raises 401 on
    missing/invalid/expired token or unknown user."""
    unauthorized = HTTPException(status_code=401, detail="Требуется вход.")

    if credentials is None or not credentials.credentials:
        raise unauthorized

    settings = get_settings()
    try:
        payload = jwt.decode(
            credentials.credentials,
            settings.resolve_jwt_secret(),
            algorithms=["HS256"],
        )
        user_id = int(payload["sub"])
    except (jwt.PyJWTError, KeyError, ValueError, TypeError):
        raise unauthorized

    user = db.get(User, user_id)
    if user is None:
        raise unauthorized

    expected_version = (
        user.parent_session_version if payload.get("role") == "parent"
        else user.child_session_version
    )
    if payload.get("session_version", 0) != expected_version:
        raise unauthorized

    return user, payload


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    """Child-cabinet dependency. Backward compatible: tokens with no `role`
    claim (all existing + future child tokens) pass through unchanged. A
    parent token is explicitly rejected — child endpoints (incl. reads)
    require a child token."""
    user, payload = _decode_token(credentials, db)
    if payload.get("role") == "parent":
        raise HTTPException(
            status_code=403,
            detail="Родительский токен не даёт доступа к детскому кабинету.",
        )
    return user


def get_optional_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer_scheme),
    db: Session = Depends(get_db),
) -> User | None:
    """Like get_current_user but returns None instead of 401 when there's no
    valid child token, for endpoints that work in guest mode too (e.g.
    /api/adapt). Also returns None for parent-role tokens — child endpoints
    only accept child identity."""
    if credentials is None or not credentials.credentials:
        return None
    try:
        user, payload = _decode_token(credentials, db)
    except HTTPException:
        return None
    if payload.get("role") == "parent":
        return None
    return user


def get_reading_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    """Both child and parent may read the same child's assessment summary."""
    user, _ = _decode_token(credentials, db)
    return user


def get_parent(
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    """Parent-cabinet dependency. Requires `role: parent` claim."""
    user, payload = _decode_token(credentials, db)
    if payload.get("role") != "parent":
        raise HTTPException(status_code=403, detail="Требуется вход для родителей.")
    return user


# ---------------------------------------------------------------------------
# Rate limiter (in-memory, per-process — see module docstring)
# ---------------------------------------------------------------------------

_LOCK = threading.Lock()
_RECORDS: dict[str, dict] = {}

_NICK_MAX_FAILURES = 5
_NICK_LOCK_SECONDS = 15 * 60
_IP_MAX_FAILURES = 20
_IP_WINDOW_SECONDS = 15 * 60
_IP_LOCK_SECONDS = 15 * 60
_REGISTER_MAX = 10
_REGISTER_WINDOW_SECONDS = 60 * 60
_TTS_MAX = 30                      # requests
_TTS_WINDOW_SECONDS = 60 * 60      # per rolling hour


def _prune_expired(now: float) -> None:
    """Drop records that are neither locked nor within their window. Must be called under _LOCK."""
    stale = [
        key
        for key, rec in _RECORDS.items()
        if (rec.get("locked_until") is None or rec["locked_until"] <= now)
        and now - rec["window_start"] > max(
            _IP_WINDOW_SECONDS, _NICK_LOCK_SECONDS, _REGISTER_WINDOW_SECONDS,
            _TTS_WINDOW_SECONDS,
        )
    ]
    for key in stale:
        del _RECORDS[key]


def _client_ip(request: Request) -> str:
    # NOTE: behind a reverse proxy this needs X-Forwarded-For handling — out of scope here.
    return request.client.host if request.client else "unknown"


def _ensure_not_locked(key: str) -> None:
    now = time.time()
    with _LOCK:
        _prune_expired(now)
        rec = _RECORDS.get(key)
        if rec and rec.get("locked_until") and rec["locked_until"] > now:
            retry_after = int(rec["locked_until"] - now) + 1
            raise HTTPException(
                status_code=429,
                detail="Слишком много попыток. Попробуйте позже.",
                headers={"Retry-After": str(retry_after)},
            )


def _note_failure(key: str, max_failures: int, window_seconds: int, lock_seconds: int) -> None:
    now = time.time()
    with _LOCK:
        _prune_expired(now)
        rec = _RECORDS.get(key)
        if rec is None or now - rec["window_start"] > window_seconds:
            rec = {"count": 0, "window_start": now, "locked_until": None}
            _RECORDS[key] = rec

        rec["count"] += 1
        if rec["count"] >= max_failures:
            rec["locked_until"] = now + lock_seconds


def _clear(key: str) -> None:
    with _LOCK:
        _RECORDS.pop(key, None)


def ensure_login_not_limited(nick: str, request: Request) -> None:
    """Must be called BEFORE any PIN hash verification."""
    _ensure_not_locked(f"login:nick:{nick}")
    _ensure_not_locked(f"login:ip:{_client_ip(request)}")


def note_login_failure(nick: str, request: Request) -> None:
    _note_failure(f"login:nick:{nick}", _NICK_MAX_FAILURES, _NICK_LOCK_SECONDS, _NICK_LOCK_SECONDS)
    _note_failure(f"login:ip:{_client_ip(request)}", _IP_MAX_FAILURES, _IP_WINDOW_SECONDS, _IP_LOCK_SECONDS)


def note_login_success(nick: str) -> None:
    """Clears the per-nick record. Per-IP record is NOT cleared (matches spec)."""
    _clear(f"login:nick:{nick}")


def ensure_recover_not_limited(nick: str, request: Request) -> None:
    _ensure_not_locked(f"recover:nick:{nick}")
    _ensure_not_locked(f"recover:ip:{_client_ip(request)}")


def note_recover_failure(nick: str, request: Request) -> None:
    _note_failure(f"recover:nick:{nick}", _NICK_MAX_FAILURES, _NICK_LOCK_SECONDS, _NICK_LOCK_SECONDS)
    _note_failure(f"recover:ip:{_client_ip(request)}", _IP_MAX_FAILURES, _IP_WINDOW_SECONDS, _IP_LOCK_SECONDS)


def note_recover_success(nick: str) -> None:
    _clear(f"recover:nick:{nick}")


def ensure_register_not_limited(request: Request) -> None:
    _ensure_not_locked(f"register:ip:{_client_ip(request)}")


def note_register_attempt(request: Request) -> None:
    """Registration counts EVERY attempt (not just failures) toward the per-IP quota."""
    _note_failure(
        f"register:ip:{_client_ip(request)}",
        _REGISTER_MAX,
        _REGISTER_WINDOW_SECONDS,
        _REGISTER_WINDOW_SECONDS,
    )


def ensure_tts_not_limited(user_id: int) -> None:
    """Call BEFORE synthesizing. 429 if the user exceeded the hourly TTS quota."""
    _ensure_not_locked(f"tts:user:{user_id}")


def note_tts_attempt(user_id: int) -> None:
    """Count every TTS call toward the per-user hourly quota (abuse guard on free TTS)."""
    _note_failure(
        f"tts:user:{user_id}",
        _TTS_MAX,
        _TTS_WINDOW_SECONDS,
        _TTS_WINDOW_SECONDS,   # lock duration == window: once over 30/h, blocked until window rolls
    )


def ensure_adapt_not_limited(request: Request) -> None:
    """Call BEFORE the OCR→LLM pipeline. 429 if this IP exceeded the hourly quota.

    /api/adapt is reachable without auth (guest mode), so the quota is per-IP —
    the free LLM tier is the resource being protected."""
    _ensure_not_locked(f"adapt:ip:{_client_ip(request)}")


def note_adapt_attempt(request: Request) -> None:
    """Count every adapt call toward the per-IP hourly quota."""
    from config import get_settings

    _note_failure(
        f"adapt:ip:{_client_ip(request)}",
        get_settings().adapt_rate_per_hour,
        _TTS_WINDOW_SECONDS,
        _TTS_WINDOW_SECONDS,  # over the hourly cap → blocked until the window rolls
    )


def ensure_speech_not_limited(request: Request) -> None:
    """429 if this IP exceeded the hourly twister-generation quota."""
    _ensure_not_locked(f"speech:ip:{_client_ip(request)}")


def note_speech_attempt(request: Request) -> None:
    _note_failure(
        f"speech:ip:{_client_ip(request)}",
        10,  # generations per hour — plenty for a child, useless for abuse
        _TTS_WINDOW_SECONDS,
        _TTS_WINDOW_SECONDS,
    )


def ensure_parent_login_not_limited(nick: str, request: Request) -> None:
    """Separate `parent:` namespace so parent-login attempts don't consume
    the child recover/login quota. Same thresholds as recover."""
    _ensure_not_locked(f"parent:nick:{nick}")
    _ensure_not_locked(f"parent:ip:{_client_ip(request)}")


def note_parent_login_failure(nick: str, request: Request) -> None:
    _note_failure(f"parent:nick:{nick}", _NICK_MAX_FAILURES, _NICK_LOCK_SECONDS, _NICK_LOCK_SECONDS)
    _note_failure(f"parent:ip:{_client_ip(request)}", _IP_MAX_FAILURES, _IP_WINDOW_SECONDS, _IP_LOCK_SECONDS)


def note_parent_login_success(nick: str) -> None:
    _clear(f"parent:nick:{nick}")


def clear_login_lock(nick: str) -> None:
    """Alias for the child-login nick lock, used by change-pin so a
    PIN-locked child can log in immediately with the new PIN."""
    _clear(f"login:nick:{nick}")


def ensure_reading_session_not_limited(user_id: int) -> None:
    _ensure_not_locked(f"reading:user:{user_id}")


def note_reading_session_attempt(user_id: int) -> None:
    _note_failure(
        f"reading:user:{user_id}",
        120,
        _TTS_WINDOW_SECONDS,
        _TTS_WINDOW_SECONDS,
    )


def ensure_stt_not_limited(request: Request) -> None:
    _ensure_not_locked(f"stt:ip:{_client_ip(request)}")


def note_stt_attempt(request: Request) -> None:
    _note_failure(
        f"stt:ip:{_client_ip(request)}",
        60,
        _TTS_WINDOW_SECONDS,
        _TTS_WINDOW_SECONDS,
    )


def ensure_word_tts_not_limited(request: Request) -> None:
    """429 if this IP exceeded the hourly short-word TTS quota."""
    _ensure_not_locked(f"wordtts:ip:{_client_ip(request)}")


def note_word_tts_attempt(request: Request) -> None:
    _note_failure(
        f"wordtts:ip:{_client_ip(request)}",
        120,
        _TTS_WINDOW_SECONDS,
        _TTS_WINDOW_SECONDS,
    )
