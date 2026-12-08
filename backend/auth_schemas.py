"""Pydantic request/response models for auth, profile, stats, and history endpoints."""
from typing import Any
from pydantic import BaseModel, Field, field_validator

NICK_PATTERN = r"^[A-Za-z0-9_]{3,20}$"
PIN_PATTERN = r"^\d{4}$"
PARENT_CODE_PATTERN = r"^[A-Za-z0-9]{6,32}$"
UUID_PATTERN = r"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$"


class RegisterIn(BaseModel):
    nick: str = Field(pattern=NICK_PATTERN)
    pin: str = Field(pattern=PIN_PATTERN)
    parent_code: str | None = Field(default=None, pattern=PARENT_CODE_PATTERN)
    name: str | None = Field(default=None, max_length=40)
    avatar: str | None = Field(default=None, max_length=16)
    # A parent or teacher confirms they agree to the data being stored.
    consent: bool = False

    @field_validator("nick")
    @classmethod
    def _lowercase_nick(cls, v: str) -> str:
        return v.lower()


class LoginIn(BaseModel):
    nick: str = Field(pattern=NICK_PATTERN)
    pin: str = Field(pattern=PIN_PATTERN)

    @field_validator("nick")
    @classmethod
    def _lowercase_nick(cls, v: str) -> str:
        return v.lower()


class RecoverIn(BaseModel):
    nick: str = Field(pattern=NICK_PATTERN)
    parent_code: str = Field(pattern=PARENT_CODE_PATTERN)
    new_pin: str = Field(pattern=PIN_PATTERN)

    @field_validator("nick")
    @classmethod
    def _lowercase_nick(cls, v: str) -> str:
        return v.lower()


class DeleteMeIn(BaseModel):
    pin: str = Field(pattern=PIN_PATTERN)


class MeUpdateIn(BaseModel):
    name: str | None = Field(default=None, max_length=40)
    avatar: str | None = Field(default=None, max_length=16)


class StatsIn(BaseModel):
    adapted: int = Field(ge=0)
    flipped: int = Field(ge=0)
    listened: int = Field(ge=0)


class HistoryItemIn(BaseModel):
    id: str = Field(pattern=UUID_PATTERN)
    date: str = Field(min_length=1, max_length=40)
    language: str = Field(min_length=1, max_length=16)
    preview: str = Field(max_length=200)
    result: dict[str, Any]

    @field_validator("result")
    @classmethod
    def _bound_result_size(cls, value: dict[str, Any]) -> dict[str, Any]:
        import json

        encoded = json.dumps(value, ensure_ascii=False)
        if len(encoded.encode("utf-8")) > 200_000:
            raise ValueError("result payload exceeds 200 KB limit")
        return value


class UserOut(BaseModel):
    name: str
    avatar: str
    nick: str


class StatsOut(BaseModel):
    adapted: int
    flipped: int
    listened: int


class AuthResponse(BaseModel):
    token: str
    user: UserOut


class HistoryItemOut(BaseModel):
    id: str
    date: str
    language: str
    preview: str
    result: dict


class LessonCompletionIn(BaseModel):
    adaptation_id: str = Field(pattern=UUID_PATTERN)
    title: str = Field(min_length=1, max_length=120)
    language: str = Field(min_length=2, max_length=8)
    correct_count: int = Field(ge=0, le=100)
    total_count: int = Field(ge=0, le=100)


class LessonCompletionOut(BaseModel):
    adaptation_id: str
    title: str
    language: str
    correct_count: int
    total_count: int
    completed_at: str
