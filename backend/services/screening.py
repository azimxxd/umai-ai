"""Reading-fluency screening: deterministic analysis + parent-facing AI tips.

Two-stage design, both defensive:

1. Deterministic analysis (pure Python) of a child's ReadingSessions — WCPM
   trend, re-read improvement, recurring missed words, session frequency,
   accuracy. No LLM, no I/O; fully unit-testable from a list of sessions.

2. LLM stage (HF free router, same conventions as services/llm.py:
   prompt-enforced JSON, fence stripping, model-chain fallback, transient
   retry) turns the *metrics summary* — never a raw child-data dump — into
   parent-facing recommendations in Russian. If the LLM is unavailable or
   returns junk, a template-based fallback built from the metric buckets is
   used, so the endpoint NEVER 5xxs because of the model.

Results are cached per child for 24h (in-memory), invalidated early when new
sessions arrive, so re-opening the cabinet does not burn the free tier.

CRITICAL: output is framed as observations, NOT a medical diagnosis. The
prompt forbids diagnostic wording ("дислексия у вашего ребёнка" etc.) and asks
to suggest a specialist only for *persistent* difficulty. See _SYSTEM_PROMPT.
"""
from __future__ import annotations

import json
import logging
import threading
import time
from dataclasses import dataclass
from datetime import datetime, timezone

from pydantic import BaseModel, Field, ValidationError

from config import get_settings
from services.reading_assessment import comparable_sessions
from parent_schemas import (
    RecommendationOut,
    ScreeningMetricsOut,
    ScreeningOut,
    ScreeningWordOut,
)

logger = logging.getLogger(__name__)

# A screening needs at least this many sessions to say anything meaningful.
MIN_SESSIONS = 2
# WCPM slope (words-per-minute change per cold read) dead-band for "flat".
_TREND_DEADBAND = 1.0
# How many recurring difficult words to surface.
_MAX_DIFFICULT_WORDS = 8
# A word is "recurring" once it is missed in this many distinct sessions.
_RECURRING_MIN_SESSIONS = 2
_CACHE_TTL_SECONDS = 24 * 60 * 60


# ---------------------------------------------------------------------------
# Plain snapshot of a ReadingSession (decoupled from the ORM / db session)
# ---------------------------------------------------------------------------

@dataclass(frozen=True)
class SessionSnapshot:
    text_id: str
    trial_number: int
    word_count: int
    correct_words: int
    missed_words: tuple[str, ...]
    wcpm: float
    created_at: datetime
    assessment_source: str = "legacy"
    language: str = "unknown"
    text_level: str = "unknown"


def snapshot(session) -> SessionSnapshot:
    created = session.created_at
    if created.tzinfo is None:
        created = created.replace(tzinfo=timezone.utc)
    missed = tuple(session.missed_words or ())
    return SessionSnapshot(
        text_id=session.text_id,
        trial_number=session.trial_number,
        word_count=session.word_count,
        correct_words=session.correct_words,
        missed_words=missed,
        wcpm=float(session.wcpm),
        created_at=created,
        assessment_source=session.assessment_source,
        language=session.language,
        text_level=session.text_level,
    )


# ---------------------------------------------------------------------------
# Deterministic analysis
# ---------------------------------------------------------------------------

def _normalize_word(raw: str) -> str:
    """Lowercase, trim surrounding punctuation. Returns '' for junk (no letters)."""
    w = raw.strip().lower().strip(".,!?;:\"'«»()[]{}—–-…")
    if not any(ch.isalpha() for ch in w):
        return ""
    return w


def _slope(values: list[float]) -> float:
    """Least-squares slope of `values` against their ordinal index 0..n-1."""
    n = len(values)
    if n < 2:
        return 0.0
    mean_x = (n - 1) / 2
    mean_y = sum(values) / n
    num = sum((i - mean_x) * (v - mean_y) for i, v in enumerate(values))
    den = sum((i - mean_x) ** 2 for i in range(n))
    return num / den if den else 0.0


def _round(x: float | None, ndigits: int = 1) -> float | None:
    return round(x, ndigits) if x is not None else None


def analyze(sessions: list[SessionSnapshot]) -> ScreeningMetricsOut:
    """Pure deterministic metrics. Cold-start-safe (works with 0+ sessions)."""
    ordered = sorted(sessions, key=lambda s: s.created_at)
    total = len(ordered)

    now = datetime.now(timezone.utc)
    days = {s.created_at.date() for s in ordered}
    last_7d = sum(1 for s in ordered if (now - s.created_at).days < 7)
    days_since_last = (now.date() - ordered[-1].created_at.date()).days if ordered else None
    assessed = comparable_sessions(ordered)

    # --- WCPM trend over COLD reads (trial 1 only): re-reads inflate speed, so
    #     the honest fluency signal is the first, unrehearsed pass of each text.
    cold = [s for s in assessed if s.trial_number == 1]
    cold_wcpm = [s.wcpm for s in cold]
    trend: str | None = None
    wcpm_first = wcpm_latest = wcpm_best = wcpm_avg = None
    if cold_wcpm:
        wcpm_first = cold_wcpm[0]
        wcpm_latest = cold_wcpm[-1]
        wcpm_best = max(cold_wcpm)
        wcpm_avg = sum(cold_wcpm) / len(cold_wcpm)
        if len(cold_wcpm) >= 2:
            s = _slope(cold_wcpm)
            trend = "up" if s >= _TREND_DEADBAND else "down" if s <= -_TREND_DEADBAND else "flat"

    # --- Re-read improvement: per text, best later trial vs trial 1.
    by_text: dict[str, dict[int, float]] = {}
    for s in assessed:
        by_text.setdefault(s.text_id, {})[s.trial_number] = s.wcpm
    gains: list[float] = []
    for trials in by_text.values():
        if 1 in trials:
            later = [w for t, w in trials.items() if t >= 2]
            if later:
                gains.append(max(later) - trials[1])
    reread_texts = len(gains)
    reread_avg_gain = sum(gains) / len(gains) if gains else None
    reread_improved = (reread_avg_gain > 0) if gains else None

    # --- Recurring missed words: counted per distinct session.
    word_sessions: dict[str, int] = {}
    for s in assessed:
        seen = {_normalize_word(w) for w in s.missed_words}
        seen.discard("")
        for w in seen:
            word_sessions[w] = word_sessions.get(w, 0) + 1
    recurring = sorted(
        ((w, c) for w, c in word_sessions.items() if c >= _RECURRING_MIN_SESSIONS),
        key=lambda wc: (-wc[1], wc[0]),
    )[:_MAX_DIFFICULT_WORDS]
    difficult_words = [ScreeningWordOut(word=w, sessions=c) for w, c in recurring]

    # --- Accuracy: mean correct/word_count over sessions with words.
    accs = [s.correct_words / s.word_count for s in assessed if s.word_count > 0]
    accuracy_avg_pct = round(100 * sum(accs) / len(accs), 1) if accs else None

    return ScreeningMetricsOut(
        sessions_total=total,
        assessed_sessions=len(assessed),
        sessions_last_7d=last_7d,
        distinct_days=len(days),
        days_since_last=days_since_last,
        wcpm_trend=trend,
        wcpm_first=_round(wcpm_first),
        wcpm_latest=_round(wcpm_latest),
        wcpm_best=_round(wcpm_best),
        wcpm_average=_round(wcpm_avg),
        cold_reads=len(cold),
        reread_texts=reread_texts,
        reread_avg_gain=_round(reread_avg_gain),
        reread_improved=reread_improved,
        accuracy_avg_pct=accuracy_avg_pct,
        difficult_words=difficult_words,
    )


# ---------------------------------------------------------------------------
# LLM stage (Hugging Face free router — mirrors services/llm.py conventions)
# ---------------------------------------------------------------------------

class _LLMRecommendation(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    why: str = Field(min_length=1, max_length=400)
    how: str = Field(min_length=1, max_length=600)


class ScreeningLLMOutput(BaseModel):
    summary: str = Field(min_length=1, max_length=800)
    strengths: list[str] = Field(default_factory=list)
    concerns: list[str] = Field(default_factory=list)
    recommendations: list[_LLMRecommendation] = Field(min_length=1, max_length=5)


_SYSTEM_PROMPT = """\
Ты — доброжелательный помощник для РОДИТЕЛЯ младшего школьника в приложении для \
чтения. Ты получаешь ТОЛЬКО обобщённые метрики чтения ребёнка (без сырых данных) \
и пишешь короткие, тёплые, практичные рекомендации на русском языке.

СТРОГИЕ ПРАВИЛА БЕЗОПАСНОСТИ:
1. Ты НЕ врач и НЕ ставишь диагнозов. КАТЕГОРИЧЕСКИ запрещено писать «дислексия \
у вашего ребёнка», «у ребёнка дислексия/СДВГ/задержка» или любой медицинский \
диагноз. Пиши как НАБЛЮДЕНИЯ по данным чтения, а не как заключение.
2. Если видны устойчивые трудности — мягко посоветуй «при устойчивых трудностях \
обратитесь к логопеду или специалисту», без запугивания и без диагноза.
3. Тон поддерживающий и спокойный, простые слова, обращайся к родителю на «вы». \
Не обесценивай усилия ребёнка.
4. Рекомендации — 3-4 КОНКРЕТНЫХ домашних занятия, привязанных к наблюдаемым \
данным (скорость, повторное чтение, трудные слова, регулярность). Каждая: что \
делать и как, простыми шагами на 10-15 минут.
5. strengths и concerns — короткие фразы (по 1 строке). Если сильных сторон или \
трудностей не видно — оставь список коротким или пустым, ничего не выдумывай.

ФОРМАТ ОТВЕТА. Верни ТОЛЬКО валидный JSON без markdown-ограждений и пояснений:
{schema}
"""


async def generate_recommendations(summary_text: str) -> ScreeningLLMOutput | None:
    """Ask the HF chain for parent recommendations. Returns None on any failure
    (caller falls back to templates). Never raises."""
    from openai import AsyncOpenAI

    settings = get_settings()
    if not settings.hf_token:
        logger.info("Screening LLM skipped: no HF token — using template fallback.")
        return None

    system = _SYSTEM_PROMPT.format(
        schema=json.dumps(ScreeningLLMOutput.model_json_schema(), ensure_ascii=False)
    )
    client = AsyncOpenAI(
        base_url="https://router.huggingface.co/v1",
        api_key=settings.hf_token,
        timeout=90.0,
    )

    last_error: Exception | None = None
    for model in settings.hf_model_chain:
        for _attempt in range(2):
            try:
                response = await client.chat.completions.create(
                    model=model,
                    max_tokens=1200,
                    temperature=0.5,
                    messages=[
                        {"role": "system", "content": system},
                        {"role": "user", "content": summary_text},
                    ],
                )
                content = response.choices[0].message.content or ""
                return ScreeningLLMOutput.model_validate_json(_strip_json_fences(content))
            except (ValidationError, ValueError, json.JSONDecodeError) as exc:
                last_error = exc
                logger.warning("Screening LLM output invalid (model=%s): %s", model, exc)
            except Exception as exc:  # transport/provider error → next model
                last_error = exc
                logger.warning("Screening LLM model %s failed: %s — next model", model, exc)
                break

    logger.warning("Screening LLM exhausted, using fallback. Last error: %s", last_error)
    return None


def _strip_json_fences(text: str) -> str:
    """Unwrap ``` fences / prefix chatter — same heuristic as services/llm.py."""
    cleaned = text.strip()
    if cleaned.startswith("```"):
        nl = cleaned.find("\n")
        if nl != -1:
            cleaned = cleaned[nl + 1:]
        if cleaned.rstrip().endswith("```"):
            cleaned = cleaned.rstrip()[:-3]
    start, end = cleaned.find("{"), cleaned.rfind("}")
    if start > 0 and end != -1:
        cleaned = cleaned[start:end + 1]
    return cleaned.strip()


# ---------------------------------------------------------------------------
# Metrics -> Russian summary for the LLM (NOT a raw child-data dump)
# ---------------------------------------------------------------------------

_TREND_RU = {"up": "растёт", "flat": "стабильна", "down": "снижается"}


def build_metrics_summary(m: ScreeningMetricsOut) -> str:
    lines = ["Обобщённые данные чтения ребёнка (агрегировано, без сырого текста):"]
    freq = f"- Всего сессий чтения: {m.sessions_total}; за последние 7 дней: {m.sessions_last_7d}; разных дней с занятиями: {m.distinct_days}"
    if m.days_since_last is not None:
        freq += f"; последняя сессия была {m.days_since_last} дн. назад"
    lines.append(freq + ".")

    if m.wcpm_latest is not None:
        trend = _TREND_RU.get(m.wcpm_trend or "", "недостаточно данных")
        lines.append(
            f"- Скорость чтения (слов в минуту, первые прочтения): было {m.wcpm_first}, "
            f"стало {m.wcpm_latest}, лучшая {m.wcpm_best}, средняя {m.wcpm_average}. Тренд: {trend}."
        )
    else:
        lines.append("- Скорость чтения: данных пока мало.")

    if m.reread_texts:
        helps = "да" if m.reread_improved else "почти нет"
        gain = m.reread_avg_gain
        lines.append(
            f"- Повторное чтение того же текста: на {m.reread_texts} текст(ах), средний прирост "
            f"{'+' if (gain or 0) >= 0 else ''}{gain} слов/мин. Перечитывание помогает: {helps}."
        )
    else:
        lines.append("- Повторных прочтений одного текста пока не было.")

    if m.accuracy_avg_pct is not None:
        lines.append(f"- Средняя точность чтения: {m.accuracy_avg_pct}%.")

    if m.difficult_words:
        words = ", ".join(f"{w.word} ({w.sessions})" for w in m.difficult_words)
        lines.append(f"- Слова, которые повторно вызывали трудности (в скольких сессиях): {words}.")
    else:
        lines.append("- Повторяющихся трудных слов не выявлено.")

    return "\n".join(lines)


# ---------------------------------------------------------------------------
# Deterministic fallback (used when the LLM is unavailable / invalid)
# ---------------------------------------------------------------------------

def build_fallback(m: ScreeningMetricsOut) -> ScreeningLLMOutput:
    strengths: list[str] = []
    concerns: list[str] = []
    recs: list[_LLMRecommendation] = []

    if m.wcpm_trend == "up":
        strengths.append("Скорость чтения постепенно растёт — виден прогресс.")
    if m.reread_improved:
        strengths.append("Ребёнку помогает перечитывание: со второго раза текст идёт увереннее.")
    if m.accuracy_avg_pct is not None and m.accuracy_avg_pct >= 85:
        strengths.append(f"Хорошая точность чтения (около {round(m.accuracy_avg_pct)}%).")
    if m.sessions_last_7d >= 3:
        strengths.append("Занятия проходят регулярно — это очень важно.")

    if m.wcpm_trend == "down":
        concerns.append("Скорость чтения в последних текстах немного снизилась.")
    elif m.wcpm_trend == "flat":
        concerns.append("Скорость чтения пока держится на одном уровне.")
    if m.difficult_words:
        top = ", ".join(w.word for w in m.difficult_words[:4])
        concerns.append(f"Повторяются одни и те же трудные слова: {top}.")
    if m.accuracy_avg_pct is not None and m.accuracy_avg_pct < 80:
        concerns.append("Пока встречается много неточностей при чтении.")
    if m.sessions_last_7d < 2:
        concerns.append("На этой неделе занятий чтением было мало.")

    # Recommendation bank keyed to observed buckets (3-4 chosen).
    recs.append(_LLMRecommendation(
        title="Повторное чтение вслух",
        why="Перечитывание одного текста 2-3 раза заметно повышает беглость и уверенность.",
        how="Выберите короткий текст. Пусть ребёнок прочитает его вслух 2-3 раза за 10 минут. Хвалите за каждый заход.",
    ))
    if m.difficult_words:
        top = ", ".join(w.word for w in m.difficult_words[:5])
        recs.append(_LLMRecommendation(
            title="Копилка трудных слов",
            why=f"Некоторые слова повторно даются тяжело: {top}.",
            how="Выпишите 5 таких слов на карточки. Читайте их по слогам, затем целиком, 5 минут в день, играя.",
        ))
    recs.append(_LLMRecommendation(
        title="Чтение по очереди с вами",
        why="Чтение вслух с родителем снижает тревогу и задаёт спокойный темп.",
        how="Читайте по одному предложению по очереди 10-15 минут. Ведите пальцем по строке, чтобы не терять место.",
    ))
    if m.sessions_last_7d < 3:
        recs.append(_LLMRecommendation(
            title="Короткие занятия каждый день",
            why="Регулярность важнее длительности: лучше 10 минут ежедневно, чем час раз в неделю.",
            how="Договоритесь о постоянном времени (например, после ужина) и читайте по 10 минут каждый день.",
        ))
    elif not m.difficult_words:
        recs.append(_LLMRecommendation(
            title="Чтение на время — по-доброму",
            why="Мягкое измерение скорости мотивирует, если превратить это в игру, а не в экзамен.",
            how="Читайте 1 минуту и считайте слова. Сравнивайте только с собственным прошлым результатом ребёнка.",
        ))

    if m.wcpm_trend == "up":
        summary = ("По данным чтения виден хороший прогресс: ребёнок читает всё увереннее. "
                   "Поддержите этот темп короткими регулярными занятиями дома.")
    elif m.wcpm_trend == "down":
        summary = ("В последних текстах скорость чтения немного снизилась — это часто бывает и не повод "
                   "для тревоги. Спокойные регулярные занятия помогут вернуть темп.")
    elif m.wcpm_trend == "flat":
        summary = ("Ребёнок занимается чтением; скорость пока держится на одном уровне. "
                   "Небольшие ежедневные упражнения дома помогут двигаться вперёд.")
    else:
        summary = "Занятия сохранены. Пока недостаточно сопоставимых первых чтений, чтобы оценить изменение скорости."
    if m.difficult_words or m.wcpm_trend in ("down", "flat"):
        summary += (" Это наблюдения по данным чтения, а не диагноз. При устойчивых трудностях "
                    "стоит обратиться к логопеду или специалисту.")

    return ScreeningLLMOutput(
        summary=summary,
        strengths=strengths,
        concerns=concerns,
        recommendations=recs[:4],
    )


# ---------------------------------------------------------------------------
# 24h in-memory cache (invalidated early when new sessions arrive)
# ---------------------------------------------------------------------------

_cache_lock = threading.Lock()
_cache: dict[int, tuple[str, float, ScreeningOut]] = {}


def _signature(sessions: list[SessionSnapshot]) -> str:
    if not sessions:
        return "empty"
    last = max(sessions, key=lambda s: s.created_at)
    return f"{len(sessions)}:{last.created_at.isoformat()}:{last.wcpm}"


def _cache_get(user_id: int, sig: str) -> ScreeningOut | None:
    with _cache_lock:
        entry = _cache.get(user_id)
    if not entry:
        return None
    cached_sig, ts, payload = entry
    if cached_sig != sig or (time.time() - ts) > _CACHE_TTL_SECONDS:
        return None
    return payload


def _cache_put(user_id: int, sig: str, payload: ScreeningOut) -> None:
    with _cache_lock:
        _cache[user_id] = (sig, time.time(), payload)


def clear_cache(user_id: int | None = None) -> None:
    """Test/maintenance helper — drop one child's or all cached screenings."""
    with _cache_lock:
        if user_id is None:
            _cache.clear()
        else:
            _cache.pop(user_id, None)


# ---------------------------------------------------------------------------
# Orchestrator
# ---------------------------------------------------------------------------

def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


async def build_screening(user_id: int, orm_sessions: list) -> ScreeningOut:
    """Full screening for one child. Never raises on LLM issues."""
    sessions = [snapshot(s) for s in orm_sessions]
    sig = _signature(sessions)

    cached = _cache_get(user_id, sig)
    if cached is not None:
        return cached

    metrics = analyze(sessions)

    # Cold start: not enough data to say anything responsibly.
    if metrics.assessed_sessions < MIN_SESSIONS:
        result = ScreeningOut(
            status="insufficient_data",
            sessions_total=metrics.sessions_total,
            generated_at=_now_iso(),
            source="none",
            metrics=metrics,
            summary=(
                "Пока мало сопоставимых автооценок. Нужны хотя бы две попытки с распознаванием речи "
                "на одном языке и уровне текста. Самоотчёты не измеряют точность."
            ),
            strengths=[],
            concerns=[],
            recommendations=[],
        )
        _cache_put(user_id, sig, result)
        return result

    summary_text = build_metrics_summary(metrics)
    llm_out = await generate_recommendations(summary_text)
    source = "ai"
    if llm_out is None:
        llm_out = build_fallback(metrics)
        source = "fallback"

    result = ScreeningOut(
        status="ok",
        sessions_total=metrics.sessions_total,
        generated_at=_now_iso(),
        source=source,
        metrics=metrics,
        summary=llm_out.summary,
        strengths=llm_out.strengths,
        concerns=llm_out.concerns,
        recommendations=[
            RecommendationOut(title=r.title, why=r.why, how=r.how)
            for r in llm_out.recommendations
        ],
    )
    _cache_put(user_id, sig, result)
    return result
