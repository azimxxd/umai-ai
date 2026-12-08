"""Pydantic request/response models for auth, profile, stats, and history endpoints."""
from pydantic import BaseModel, Field, field_validator

NICK_PATTERN = r"^[A-Za-z0-9_]{3,20}$"
PIN_PATTERN = r"^\d{4}$"
PARENT_CODE_PATTERN = r"^[A-Za-z0-9]{6,32}$"


class RegisterIn(BaseModel):
    nick: str = Field(pattern=NICK_PATTERN)
    pin: str = Field(pattern=PIN_PATTERN)
    parent_code: str | None = Field(default=None, pattern=PARENT_CODE_PATTERN)
    name: str | None = None
    avatar: str | None = None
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
    name: str | None = None
    avatar: str | None = None


class StatsIn(BaseModel):
    adapted: int = Field(ge=0)
    flipped: int = Field(ge=0)
    listened: int = Field(ge=0)


class HistoryItemIn(BaseModel):
    id: str
    date: str
    language: str
    preview: str
    result: dict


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
