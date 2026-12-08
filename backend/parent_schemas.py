"""Pydantic request/response models for the parent-cabinet endpoints.

Kept separate from auth_schemas.py (child auth flow) to keep that file's
diff surface untouched. Shared regex constants are imported read-only.
"""
from typing import Literal

from pydantic import BaseModel, Field, field_validator

from auth_schemas import LessonCompletionOut, NICK_PATTERN, PARENT_CODE_PATTERN, PIN_PATTERN


class ParentLoginIn(BaseModel):
    nick: str = Field(pattern=NICK_PATTERN)
    parent_code: str = Field(pattern=PARENT_CODE_PATTERN)

    @field_validator("nick")
    @classmethod
    def _lowercase_nick(cls, v: str) -> str:
        return v.lower()


class ParentLoginOut(BaseModel):
    token: str
    nick: str
    name: str
    avatar: str


class StatsOut(BaseModel):
    adapted: int
    flipped: int
    listened: int


class ParentOverviewOut(BaseModel):
    nick: str
    name: str
    avatar: str
    created_at: str
    stats: StatsOut
    history_count: int
    activity_dates: list[str]
    completed_lessons: list[LessonCompletionOut] = Field(default_factory=list)


# ---------------------------------------------------------------------------
# Screening & recommendations (GET /api/parent/screening)
# ---------------------------------------------------------------------------

class ScreeningWordOut(BaseModel):
    word: str
    sessions: int  # in how many distinct sessions the word was missed


class ScreeningMetricsOut(BaseModel):
    sessions_total: int
    assessed_sessions: int = 0
    sessions_last_7d: int
    distinct_days: int
    days_since_last: int | None = None
    # WCPM (words correct per minute) over first, unrehearsed reads only.
    wcpm_trend: Literal["up", "flat", "down"] | None = None
    wcpm_first: float | None = None
    wcpm_latest: float | None = None
    wcpm_best: float | None = None
    wcpm_average: float | None = None
    cold_reads: int = 0
    reread_texts: int = 0
    reread_avg_gain: float | None = None
    reread_improved: bool | None = None
    accuracy_avg_pct: float | None = None
    difficult_words: list[ScreeningWordOut] = Field(default_factory=list)


class RecommendationOut(BaseModel):
    title: str
    why: str
    how: str


class ScreeningOut(BaseModel):
    status: Literal["ok", "insufficient_data"]
    sessions_total: int
    generated_at: str
    source: Literal["ai", "fallback", "none"]
    metrics: ScreeningMetricsOut
    summary: str
    strengths: list[str] = Field(default_factory=list)
    concerns: list[str] = Field(default_factory=list)
    recommendations: list[RecommendationOut] = Field(default_factory=list)


class ChangePinIn(BaseModel):
    new_pin: str = Field(pattern=PIN_PATTERN)


class ChangeCodeIn(BaseModel):
    new_code: str = Field(pattern=PARENT_CODE_PATTERN)


class OkOut(BaseModel):
    ok: bool = True


class SessionUpdateOut(OkOut):
    token: str


class DeleteAccountIn(BaseModel):
    confirm_nick: str = Field(pattern=NICK_PATTERN)

    @field_validator("confirm_nick")
    @classmethod
    def _lowercase_nick(cls, v: str) -> str:
        return v.lower()
