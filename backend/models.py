"""SQLAlchemy ORM models: users, their stats, and adaptation history."""
from datetime import datetime, timezone

from sqlalchemy import DateTime, Float, ForeignKey, Index, Integer, JSON, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from db import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    nick: Mapped[str] = mapped_column(String(20), unique=True, index=True, nullable=False)
    pin_hash: Mapped[str] = mapped_column(Text, nullable=False)
    parent_code_hash: Mapped[str | None] = mapped_column(Text, nullable=True)
    avatar: Mapped[str] = mapped_column(String(8), default="\U0001f98a", nullable=False)
    name: Mapped[str] = mapped_column(String(40), default="Ученик", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, nullable=False)
    child_session_version: Mapped[int] = mapped_column(Integer, default=0, server_default="0", nullable=False)
    parent_session_version: Mapped[int] = mapped_column(Integer, default=0, server_default="0", nullable=False)
    # When a parent confirmed consent at sign-up; None for accounts made before consent existed.
    consent_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)

    stats: Mapped["UserStats"] = relationship(
        back_populates="user",
        uselist=False,
        cascade="all, delete-orphan",
    )
    history: Mapped[list["HistoryItem"]] = relationship(
        back_populates="user",
        cascade="all, delete-orphan",
    )
    reading_sessions: Mapped[list["ReadingSession"]] = relationship(
        back_populates="user",
        cascade="all, delete-orphan",
    )
    lesson_completions: Mapped[list["LessonCompletion"]] = relationship(
        back_populates="user",
        cascade="all, delete-orphan",
    )


class UserStats(Base):
    __tablename__ = "stats"

    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    adapted: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    flipped: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    listened: Mapped[int] = mapped_column(Integer, default=0, nullable=False)

    user: Mapped["User"] = relationship(back_populates="stats")


class HistoryItem(Base):
    __tablename__ = "history"
    __table_args__ = (
        UniqueConstraint("user_id", "adaptation_id", name="uq_user_adaptation"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    adaptation_id: Mapped[str] = mapped_column(String(36), nullable=False)
    date: Mapped[str] = mapped_column(String(32), nullable=False)  # client ISO string, verbatim
    language: Mapped[str] = mapped_column(String(8), nullable=False)
    preview: Mapped[str] = mapped_column(String(120), nullable=False)
    result_json: Mapped[str] = mapped_column(Text, nullable=False)  # full AdaptationResponse JSON
    created_at: Mapped[datetime] = mapped_column(
        DateTime, default=utcnow, index=True, nullable=False
    )  # server sort key

    user: Mapped["User"] = relationship(back_populates="history")


class ReadingSession(Base):
    __tablename__ = "reading_sessions"
    __table_args__ = (Index("uq_reading_delivery", "user_id", "client_id", unique=True),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    # Existing adapted passage id: HistoryItem.adaptation_id / AdaptationResponse.id.
    text_id: Mapped[str] = mapped_column(String(36), index=True, nullable=False)
    trial_number: Mapped[int] = mapped_column(Integer, nullable=False)
    word_count: Mapped[int] = mapped_column(Integer, nullable=False)
    correct_words: Mapped[int] = mapped_column(Integer, nullable=False)
    missed_words: Mapped[list[str]] = mapped_column(JSON, default=list, nullable=False)
    duration_ms: Mapped[int] = mapped_column(Integer, nullable=False)
    wcpm: Mapped[float] = mapped_column(Float, nullable=False)
    assessment_source: Mapped[str] = mapped_column(String(16), default="legacy", server_default="legacy", nullable=False)
    language: Mapped[str] = mapped_column(String(8), default="unknown", server_default="unknown", nullable=False)
    text_level: Mapped[str] = mapped_column(String(16), default="unknown", server_default="unknown", nullable=False)
    client_id: Mapped[str | None] = mapped_column(String(36), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime, default=utcnow, index=True, nullable=False
    )

    user: Mapped["User"] = relationship(back_populates="reading_sessions")


class LessonCompletion(Base):
    __tablename__ = "lesson_completions"
    __table_args__ = (
        UniqueConstraint("user_id", "adaptation_id", name="uq_user_lesson_completion"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    adaptation_id: Mapped[str] = mapped_column(String(36), nullable=False)
    title: Mapped[str] = mapped_column(String(120), nullable=False)
    language: Mapped[str] = mapped_column(String(8), default="ru", nullable=False)
    correct_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    total_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    completed_at: Mapped[datetime] = mapped_column(
        DateTime, default=utcnow, index=True, nullable=False
    )

    user: Mapped["User"] = relationship(back_populates="lesson_completions")
