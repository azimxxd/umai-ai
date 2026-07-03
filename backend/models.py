"""SQLAlchemy ORM models: users, their stats, and adaptation history."""
from datetime import datetime, timezone

from sqlalchemy import DateTime, ForeignKey, Integer, String, Text, UniqueConstraint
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

    stats: Mapped["UserStats"] = relationship(
        back_populates="user",
        uselist=False,
        cascade="all, delete-orphan",
    )
    history: Mapped[list["HistoryItem"]] = relationship(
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
