"""Pydantic models for API responses and LLM structured output."""
from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


class KeyTerm(BaseModel):
    """A key term from the text with a child-friendly explanation."""

    term: str = Field(description="The key term exactly as it appears in the text")
    explanation: str = Field(
        description="A simple explanation of the term, understandable by a child"
    )
    context_sentence: str | None = Field(
        default=None, description="The sentence from the source where the term appears"
    )
    example: str | None = Field(
        default=None, description="A short everyday example using the word"
    )
    base_form: str | None = Field(
        default=None, description="The dictionary/base form (nominative singular / infinitive)"
    )


class Flashcard(BaseModel):
    """A question/answer flashcard generated from the text content."""

    question: str = Field(description="A short, simple question about the text")
    answer: str = Field(description="A short, factual answer from the text")


QuestionType = Literal["fact", "sequence", "cause", "vocab", "inference", "find_evidence"]


class Question(BaseModel):
    """A single comprehension question checking a specific reading skill."""

    type: QuestionType
    question: str
    answer: str
    options: list[str] | None = None
    evidence: str | None = None
    hint: str | None = None


class LevelLadder(BaseModel):
    """The same content at two simplified reading levels."""

    easy: str
    very_easy: str


class LLMCorrection(BaseModel):
    """OCR post-correction step output (HF path only)."""

    language: str  # normalized in code: "kk" if Kazakh-only letters present, else "ru"
    corrected_source: str


class TrueFalseItem(BaseModel):
    """A true/false statement checking factual understanding of the text."""

    statement: str
    is_true: bool
    explanation: str


class LLMPedagogy(BaseModel):
    """Pedagogy step output: reading levels + summary + key terms + questions + true/false
    (HF path only)."""

    easy: str
    very_easy: str
    summary: str = ""
    key_points: list[str] = Field(default_factory=list)
    key_terms: list[KeyTerm] = Field(default_factory=list)
    questions: list[Question] = Field(default_factory=list)
    true_false: list[TrueFalseItem] = Field(default_factory=list)


class FaithIssue(BaseModel):
    """One statement in the adaptation that the source page does not support."""

    field: Literal["easy", "very_easy", "summary", "key_term", "question", "true_false"]
    quote: str = Field(description="The exact problematic fragment, copied verbatim from the adaptation")
    problem: str = Field(description="Short reason: added fact, contradicts source, or wrong definition")


class LLMFaithCheck(BaseModel):
    """Fact-check step output: statements not supported by the source page."""

    issues: list[FaithIssue] = Field(default_factory=list)


class RecognizeResponse(BaseModel):
    """OCR step on its own, so an adult can check the text before the lesson."""

    text: str
    language: Literal["ru", "kk"]
    suspicious_words: list[str] = Field(default_factory=list)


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
    corrected_source: str = ""
    levels: LevelLadder | None = None
    summary: str = ""
    key_points: list[str] = Field(default_factory=list)
    key_terms: list[KeyTerm]
    questions: list[Question] = Field(default_factory=list)
    true_false: list[TrueFalseItem] = Field(default_factory=list)
    flashcards: list[Flashcard]
    language: str
    audio_url: str
    timings: list[WordTiming] = Field(default_factory=list)  # empty if TTS off/failed
    quality_status: Literal["ready", "needs_review", "source_only"] = "ready"
    fallback_reason: Literal["provider_unavailable", "quality_failed", "legacy_provider"] | None = None


class TTSRequest(BaseModel):
    text: str = Field(min_length=1, max_length=5000)
    language: str = Field(default="ru")  # "kk" | "ru"; anything != "kk" -> ru voice


class WordTTSRequest(BaseModel):
    text: str = Field(min_length=1, max_length=80)
    language: str = Field(default="ru")  # "kk" | "ru"; anything != "kk" -> ru voice


class TTSResponse(BaseModel):
    audio_url: str
    timings: list[WordTiming] = Field(default_factory=list)


class WordDrillRequest(BaseModel):
    text: str = Field(min_length=1, max_length=5000)
    language: Literal["ru", "kk"] = "ru"
    key_terms: list[KeyTerm] | None = None


class WordDrillWord(BaseModel):
    word: str
    syllables: list[str] = Field(min_length=1)
    phrase: str
    audio_url: str
    meaning_options: list[str] | None = None
    correct_meaning: str | None = None
    difficulty_score: float | None = None


class WordDrillResponse(BaseModel):
    words: list[WordDrillWord]


class ReadingSessionCreate(BaseModel):
    text_id: str = Field(min_length=1, max_length=36)
    trial_number: int | None = Field(default=None, ge=1)
    word_count: int = Field(ge=0)
    correct_words: int = Field(ge=0)
    missed_words: list[str] = Field(default_factory=list, max_length=200)
    duration_ms: int = Field(gt=0)
    assessment_source: Literal["legacy", "speech", "self_report"] = "legacy"
    language: Literal["ru", "kk", "unknown"] = "unknown"
    text_level: Literal["easy", "very_easy", "unknown"] = "unknown"
    client_id: UUID | None = None

    @field_validator("missed_words")
    @classmethod
    def _clean_missed_words(cls, value: list[str]) -> list[str]:
        if len(value) > 200:
            raise ValueError("missed_words cannot exceed 200 entries")
        return [w.strip()[:64] for w in value if isinstance(w, str) and w.strip()]

    @model_validator(mode="after")
    def _correct_words_cannot_exceed_total(self) -> "ReadingSessionCreate":
        if self.correct_words > self.word_count:
            raise ValueError("correct_words cannot exceed word_count")
        if self.assessment_source == "speech" and (
            self.language == "unknown" or self.text_level == "unknown"
        ):
            raise ValueError("speech assessments require language and text_level")
        return self


class ReadingSessionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: int
    text_id: str
    trial_number: int
    word_count: int
    correct_words: int | None
    missed_words: list[str]
    duration_ms: int
    wcpm: float | None
    created_at: datetime
    assessment_source: Literal["legacy", "speech", "self_report"]
    language: str
    text_level: str

    @model_validator(mode="after")
    def _unmeasured_attempt(self) -> "ReadingSessionOut":
        if self.assessment_source != "speech":
            self.correct_words = None
            self.wcpm = None
            self.missed_words = []
        return self


class ReadingProfile(BaseModel):
    """Summary of a child's reading-fluency history, derived from their
    ReadingSession rows. Used both as an API response and to build a short
    LLM prompt hint / word-drill scoring boost."""

    sessions_count: int
    assessed_sessions_count: int = 0
    avg_wcpm: float | None
    wcpm_trend: Literal["up", "down", "flat"] | None
    accuracy: float | None  # percentage (0-100), rounded to 1 decimal
    top_missed_words: list[str]
    problem_letters: list[str]
    level: Literal["beginner", "growing", "confident"] | None


class TwistersRequest(BaseModel):
    """POST /api/speech/twisters — generate tongue twisters for a target sound."""

    sound: str = Field(
        min_length=1,
        max_length=3,
        pattern=r"^[А-Яа-яЁёӘәҒғҚқҢңӨөҰұҮүҺһІі]{1,3}$",
    )
    language: str = Field(default="ru")  # "kk" | "ru"


class TwistersResponse(BaseModel):
    twisters: list[str] = Field(min_length=1, max_length=5)


class ErrorResponse(BaseModel):
    detail: str
