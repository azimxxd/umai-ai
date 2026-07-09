"""Pydantic models for API responses and LLM structured output."""
from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator


class KeyTerm(BaseModel):
    """A key term from the text with a child-friendly explanation."""

    term: str = Field(description="The key term exactly as it appears in the text")
    explanation: str = Field(
        description="A simple explanation of the term, understandable by a child"
    )


class Flashcard(BaseModel):
    """A question/answer flashcard generated from the text content."""

    question: str = Field(description="A short, simple question about the text")
    answer: str = Field(description="A short, factual answer from the text")


class LLMAdaptation(BaseModel):
    """The structure the LLM must return (no id/audio — those are added later)."""

    language: str = Field(
        description='Detected language of the source text: "kk" for Kazakh, "ru" for Russian'
    )
    simplified_text: str = Field(
        description="The adapted text: max 7-10 words per sentence, no metaphors, "
        "explicit logical connections, 100% factually faithful to the source"
    )
    key_terms: list[KeyTerm] = Field(
        description="3-8 key terms from the text with simple explanations"
    )
    flashcards: list[Flashcard] = Field(
        description="3-6 question/answer flashcards based strictly on the text"
    )


class WordTiming(BaseModel):
    """A single word's audio timing, positional (index into the adapted text)."""

    word: str
    start_ms: int
    end_ms: int


class AdaptationResponse(BaseModel):
    """Full API response for POST /api/adapt."""

    id: UUID
    simplified_text: str
    key_terms: list[KeyTerm]
    flashcards: list[Flashcard]
    language: str
    audio_url: str
    timings: list[WordTiming] = Field(default_factory=list)  # empty if TTS off/failed


class TTSRequest(BaseModel):
    text: str = Field(min_length=1, max_length=5000)
    language: str = Field(default="ru")  # "kk" | "ru"; anything != "kk" -> ru voice


class TTSResponse(BaseModel):
    audio_url: str
    timings: list[WordTiming] = Field(default_factory=list)


class WordDrillRequest(BaseModel):
    text: str = Field(min_length=1, max_length=5000)
    language: Literal["ru", "kk"] = "ru"


class WordDrillWord(BaseModel):
    word: str
    syllables: list[str] = Field(min_length=1)
    phrase: str
    audio_url: str


class WordDrillResponse(BaseModel):
    words: list[WordDrillWord]


class ReadingSessionCreate(BaseModel):
    text_id: str = Field(min_length=1, max_length=36)
    trial_number: int | None = Field(default=None, ge=1)
    word_count: int = Field(ge=0)
    correct_words: int = Field(ge=0)
    missed_words: list[str] = Field(default_factory=list)
    duration_ms: int = Field(gt=0)

    @model_validator(mode="after")
    def _correct_words_cannot_exceed_total(self) -> "ReadingSessionCreate":
        if self.correct_words > self.word_count:
            raise ValueError("correct_words cannot exceed word_count")
        return self


class ReadingSessionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: int
    text_id: str
    trial_number: int
    word_count: int
    correct_words: int
    missed_words: list[str]
    duration_ms: int
    wcpm: float
    created_at: datetime


class TwistersRequest(BaseModel):
    """POST /api/speech/twisters — generate tongue twisters for a target sound."""

    sound: str = Field(min_length=1, max_length=3)
    language: str = Field(default="ru")  # "kk" | "ru"


class TwistersResponse(BaseModel):
    twisters: list[str] = Field(min_length=1, max_length=5)


class ErrorResponse(BaseModel):
    detail: str
