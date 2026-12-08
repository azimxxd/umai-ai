"""Delete generated audio that nobody can reach from their history anymore.

Every adaptation writes static/audio/<id>.mp3 (+ <id>.json timings). Files whose
id is still in someone's history stay; everything else is removed once it is
older than ``max_age_hours``. Signed-in children keep their last 20 pages, and
anonymous or word-drill audio disappears after a couple of days.
"""
import logging
import time
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session

from models import HistoryItem

logger = logging.getLogger(__name__)

_SUFFIXES = (".mp3", ".json", ".mp3.tmp")


def _file_id(path: Path) -> str | None:
    for suffix in _SUFFIXES:
        if path.name.endswith(suffix):
            return path.name[: -len(suffix)]
    return None


def remove_audio(audio_dir: Path, ids: list[str]) -> None:
    for file_id in ids:
        for suffix in _SUFFIXES:
            (audio_dir / f"{file_id}{suffix}").unlink(missing_ok=True)


def prune_audio(audio_dir: Path, db: Session, max_age_hours: float, now: float | None = None) -> int:
    if not audio_dir.is_dir():
        return 0
    cutoff = (now if now is not None else time.time()) - max_age_hours * 3600
    kept = set(db.execute(select(HistoryItem.adaptation_id)).scalars())
    removed = 0
    for path in audio_dir.iterdir():
        file_id = _file_id(path)
        if file_id is None or file_id in kept:
            continue
        try:
            if path.stat().st_mtime < cutoff:
                path.unlink()
                removed += 1
        except FileNotFoundError:
            continue
    if removed:
        logger.info("audio retention: removed %d files older than %sh", removed, max_age_hours)
    return removed


def delete_account(db: Session, user, audio_dir: Path) -> None:
    """Remove a child account with its stats, history, reading sessions and audio."""
    ids = [row.adaptation_id for row in user.history]
    nick = user.nick
    db.delete(user)
    db.commit()
    remove_audio(audio_dir, ids)
    logger.info("account deleted: nick=%s, %d history items", nick, len(ids))
