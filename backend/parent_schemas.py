"""Pydantic request/response models for the parent-cabinet endpoints.

Kept separate from auth_schemas.py (child auth flow) to keep that file's
diff surface untouched. Shared regex constants are imported read-only.
"""
from pydantic import BaseModel, Field, field_validator

from auth_schemas import NICK_PATTERN, PARENT_CODE_PATTERN, PIN_PATTERN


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


class ChangePinIn(BaseModel):
    new_pin: str = Field(pattern=PIN_PATTERN)


class ChangeCodeIn(BaseModel):
    new_code: str = Field(pattern=PARENT_CODE_PATTERN)


class OkOut(BaseModel):
    ok: bool = True
