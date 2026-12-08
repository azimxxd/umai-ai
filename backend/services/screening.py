"""Reading-fluency screening: deterministic analysis + parent-facing AI tips.

Two-stage design, both defensive:

1. Deterministic analysis (pure Python) of a child's ReadingSessions — WCPM
   trend, re-read improvement, recurring missed words, session frequency,
   accuracy. No LLM, no I/O; fully unit-testable from a list of sessions.

2. LLM stage (routed via services.llm._run_structured across any configured
   provider) turns the *metrics summary* — never a raw child-data dump — into
   parent-facing recommendations in Russian or Kazakh. If the LLM is unavailable
   or returns junk, a localized template fallback is used so the endpoint
   NEVER 5xxs because of the model.

Results are cached per (child, lang) for 24h (in-memory), invalidated early when
new sessions arrive.

CRITICAL: output is framed as observations, NOT a medical diagnosis.
"""
from __future__ import annotations

import logging
import threading
import time
from dataclasses import dataclass
from datetime import datetime, timezone

from pydantic import BaseModel, Field

from config import get_settings
from parent_schemas import (
    RecommendationOut,
    ScreeningMetricsOut,
    ScreeningOut,
    ScreeningWordOut,
)
from services.reading_assessment import comparable_sessions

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


class _LLMRecommendation(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    why: str = Field(min_length=1, max_length=400)
    how: str = Field(min_length=1, max_length=600)


class ScreeningLLMOutput(BaseModel):
    summary: str = Field(min_length=1, max_length=800)
    strengths: list[str] = Field(default_factory=list)
    concerns: list[str] = Field(default_factory=list)
    recommendations: list[_LLMRecommendation] = Field(min_length=1, max_length=5)


_SYSTEM_PROMPT_RU = """\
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
"""

_SYSTEM_PROMPT_KK = """\
Сіз бастауыш сынып оқушысының АТА-АНАСЫНА арналған оқу қолданбасындағы \
мейірімді көмекшісіз. Сізге баланың оқуы туралы ТЕК жалпыланған метрикалар \
беріледі. Барлық жауапты таза, табиғи ҚАЗАҚ тілінде жазыңыз.

ҚАТАҢ ҚАУІПСІЗДІК ЕРЕЖЕЛЕРІ:
1. Сіз дәрігер ЕМЕССІЗ және диагноз ҚОЙМАЙСЫЗ. «Балаңызда дислексия бар», \
«СДВГ/тежелу бар» немесе кез келген медициналық диагноз жазуға ҚАТАҢ ТЫЙЫМ \
САЛЫНАДЫ. Қорытынды емес, оқу деректері бойынша БАҚЫЛАУ ретінде жазыңыз.
2. Егер тұрақты қиындықтар байқалса — қорқытпай, «тұрақты қиындықтар кезінде \
логопедке немесе маманға жүгінген жөн» деп жұмсақ кеңес беріңіз.
3. Қолдау көрсететін, сабырлы, қарапайым тілмен «Сіз» деп жазыңыз. Баланың \
еңбегін бағалаңыз.
4. recommendations — бақыланған деректерге сүйенетін 3-4 НАҚТЫ үй жаттығуы \
(оқу жылдамдығы, қайталап оқу, қиын сөздер, тұрақтылық). Әрқайсысы 10-15 \
минуттық қарапайым қадамдармен жазылсын.
5. strengths пен concerns — қысқа сөйлемдер (1 жолдан). Дерек болмаса тізімді \
қысқа немесе бос қалдырыңыз, ойдан қоспаңыз.
"""


async def generate_recommendations(summary_text: str, lang: str = "ru") -> ScreeningLLMOutput | None:
    """Ask the configured LLM provider for parent recommendations.

    Returns None on missing credentials or failure (caller falls back to templates).
    """
    from services import llm

    settings = get_settings()
    if not llm._provider_key_present(settings):
        logger.info("Screening LLM skipped: provider key missing — using template fallback.")
        return None

    system = _SYSTEM_PROMPT_KK if lang == "kk" else _SYSTEM_PROMPT_RU
    try:
        return await llm._run_structured(
            system_prompt=system,
            user_content=summary_text,
            model_cls=ScreeningLLMOutput,
            max_tokens=1200,
            temperature=0.5,
        )
    except Exception as exc:
        logger.warning("Screening LLM unavailable, using fallback: %s", exc)
        return None


_TREND_RU = {"up": "растёт", "flat": "стабильна", "down": "снижается"}
_TREND_KK = {"up": "өсуде", "flat": "тұрақты", "down": "төмендеуде"}


def build_metrics_summary(m: ScreeningMetricsOut, lang: str = "ru") -> str:
    if lang == "kk":
        lines = ["Баланың оқу деректерінің жалпы жиынтығы (шикі мәтінсіз):"]
        freq = (
            f"- Барлық оқу сессиясы: {m.sessions_total}; соңғы 7 күнде: {m.sessions_last_7d}; "
            f"сабақ болған күндер: {m.distinct_days}"
        )
        if m.days_since_last is not None:
            freq += f"; соңғы сессия {m.days_since_last} күн бұрын өтті"
        lines.append(freq + ".")

        if m.wcpm_latest is not None:
            trend = _TREND_KK.get(m.wcpm_trend or "", "дерек аз")
            lines.append(
                f"- Оқу жылдамдығы (минутына сөз, алғашқы оқулар): басында {m.wcpm_first}, "
                f"қазір {m.wcpm_latest}, ең жақсысы {m.wcpm_best}, орташасы {m.wcpm_average}. Үрдіс: {trend}."
            )
        else:
            lines.append("- Оқу жылдамдығы: әзірге дерек аз.")

        if m.reread_texts:
            helps = "иә" if m.reread_improved else "әзірге байқалмады"
            gain = m.reread_avg_gain
            lines.append(
                f"- Мәтінді қайталап оқу: {m.reread_texts} мәтінде, орташа өсім "
                f"{'+' if (gain or 0) >= 0 else ''}{gain} сөз/мин. Қайта оқу көмектеседі: {helps}."
            )
        else:
            lines.append("- Бір мәтінді қайталап оқу әлі болған жоқ.")

        if m.accuracy_avg_pct is not None:
            lines.append(f"- Оқу дәлдігі (орташа): {m.accuracy_avg_pct}%.")

        if m.difficult_words:
            words = ", ".join(f"{w.word} ({w.sessions})" for w in m.difficult_words)
            lines.append(f"- Бірнеше рет қиындық тудырған сөздер: {words}.")
        else:
            lines.append("- Қайталанатын қиын сөздер анықталмады.")
        return "\n".join(lines)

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


def build_fallback(m: ScreeningMetricsOut, lang: str = "ru") -> ScreeningLLMOutput:
    strengths: list[str] = []
    concerns: list[str] = []
    recs: list[_LLMRecommendation] = []

    if lang == "kk":
        if m.wcpm_trend == "up":
            strengths.append("Оқу жылдамдығы біртіндеп артып келеді — жақсы өсім бар.")
        if m.reread_improved:
            strengths.append("Қайталап оқу көмектеседі: екінші ретте мәтін сенімдірек оқылады.")
        if m.accuracy_avg_pct is not None and m.accuracy_avg_pct >= 85:
            strengths.append(f"Оқу дәлдігі жақсы (шамамен {round(m.accuracy_avg_pct)}%).")
        if m.sessions_last_7d >= 3:
            strengths.append("Сабақтар жүйелі өтіп жатыр — бұл өте маңызды.")

        if m.wcpm_trend == "down":
            concerns.append("Соңғы мәтіндерде оқу жылдамдығы сәл төмендеген.")
        elif m.wcpm_trend == "flat":
            concerns.append("Оқу жылдамдығы әзірге бір деңгейде тұр.")
        if m.difficult_words:
            top = ", ".join(w.word for w in m.difficult_words[:4])
            concerns.append(f"Бірнеше сабақта қайталанған қиын сөздер: {top}.")
        if m.accuracy_avg_pct is not None and m.accuracy_avg_pct < 80:
            concerns.append("Оқу кезінде қателер жиі кездеседі.")
        if m.sessions_last_7d < 2:
            concerns.append("Осы аптада оқу жаттығулары аз болды.")

        recs.append(_LLMRecommendation(
            title="Мәтінді дауыстап қайталап оқу",
            why="Бір мәтінді 2-3 рет оқу баланың сенімділігі мен жылдамдығын арттырады.",
            how="Қысқа үзінді таңдаңыз. Бала оны 10 минутта 2-3 рет дауыстап оқып шықсын, әр талпыныс үшін мақтаңыз.",
        ))
        if m.difficult_words:
            top = ", ".join(w.word for w in m.difficult_words[:5])
            recs.append(_LLMRecommendation(
                title="Қиын сөздер қоржыны",
                why=f"Кейбір сөздер қайталап қиындық тудырды: {top}.",
                how="Осындай 5 сөзді қағазға жазыңыз. Күніне 5 минут буынға бөліп, кейін тұтас оқып жаттығыңыз.",
            ))
        recs.append(_LLMRecommendation(
            title="Кезектесіп бірге оқу",
            why="Ата-анамен бірге оқу баланың қобалжуын басып, сабырлы қарқын береді.",
            how="10-15 минут бойы бір-бір сөйлемнен кезектесіп оқыңыз. Жолдан адаспау үшін саусақпен жүргізіп отырыңыз.",
        ))
        if m.sessions_last_7d < 3:
            recs.append(_LLMRecommendation(
                title="Күн сайын қысқа жаттығу",
                why="Аптасына бір рет 1 сағаттан гөрі күн сайын 10 минут оқу пайдалырақ.",
                how="Күнделікті тұрақты уақыт белгілеп (мысалы, кешкі астан кейін), 10 минут бірге оқыңыз.",
            ))
        elif not m.difficult_words:
            recs.append(_LLMRecommendation(
                title="Жайлы қарқынмен минуттық оқу",
                why="Сынақ сияқты емес, ойын түрінде санау баланы ынталандырады.",
                how="1 минут оқып, сөз санын санаңыз. Тек баланың өзінің алдыңғы нәтижесімен ғана салыстырыңыз.",
            ))

        if m.wcpm_trend == "up":
            summary = (
                "Оқу деректері бойынша жақсы өсім байқалады: бала сенімдірек оқи бастады. "
                "Осы қарқынды үйдегі қысқа әрі тұрақты жаттығулармен қолдаңыз."
            )
        elif m.wcpm_trend == "down":
            summary = (
                "Соңғы мәтіндерде жылдамдық сәл төмендеген — бұл қалыпты жағдай, алаңдауға негіз жоқ. "
                "Сабырлы, тұрақты жаттығулар қарқынды қайтаруға көмектеседі."
            )
        elif m.wcpm_trend == "flat":
            summary = (
                "Бала оқумен жүйелі айналысып жүр; жылдамдық әзірге бір деңгейде. "
                "Үйдегі күн сайынғы қысқа жаттығулар алға жылжуға көмектеседі."
            )
        else:
            summary = "Сабақтар сақталды. Жылдамдық өзгерісін бағалау үшін салыстырмалы алғашқы оқулар әзірге жеткіліксіз."
        if m.difficult_words or m.wcpm_trend in ("down", "flat"):
            summary += (
                " Бұл диагноз емес, тек оқу деректері бойынша бақылаулар. "
                "Тұрақты қиындықтар кезінде логопедке немесе маманға жүгінген жөн."
            )
        return ScreeningLLMOutput(
            summary=summary,
            strengths=strengths,
            concerns=concerns,
            recommendations=recs[:4],
        )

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


_cache_lock = threading.Lock()
_cache: dict[tuple[int, str], tuple[str, float, ScreeningOut]] = {}


def _signature(sessions: list[SessionSnapshot]) -> str:
    if not sessions:
        return "empty"
    last = max(sessions, key=lambda s: s.created_at)
    return f"{len(sessions)}:{last.created_at.isoformat()}:{last.wcpm}"


def _cache_get(user_id: int, lang: str, sig: str) -> ScreeningOut | None:
    with _cache_lock:
        entry = _cache.get((user_id, lang))
    if not entry:
        return None
    cached_sig, ts, payload = entry
    if cached_sig != sig or (time.time() - ts) > _CACHE_TTL_SECONDS:
        return None
    return payload


def _cache_put(user_id: int, lang: str, sig: str, payload: ScreeningOut) -> None:
    with _cache_lock:
        _cache[(user_id, lang)] = (sig, time.time(), payload)


def clear_cache(user_id: int | None = None) -> None:
    """Test/maintenance helper — drop one child's or all cached screenings."""
    with _cache_lock:
        if user_id is None:
            _cache.clear()
        else:
            for key in [k for k in _cache if k[0] == user_id]:
                _cache.pop(key, None)


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


async def build_screening(user_id: int, orm_sessions: list, lang: str = "ru") -> ScreeningOut:
    """Full screening for one child. Never raises on LLM issues."""
    norm_lang = "kk" if lang == "kk" else "ru"
    sessions = [snapshot(s) for s in orm_sessions]
    sig = _signature(sessions)

    cached = _cache_get(user_id, norm_lang, sig)
    if cached is not None:
        return cached

    metrics = analyze(sessions)

    if metrics.assessed_sessions < MIN_SESSIONS:
        insufficient_msg = (
            "Салыстырмалы автобағалау әзірге аз. Бір тілде және бір деңгейдегі мәтін бойынша "
            "дауысты тануы бар кемінде екі талпыныс қажет. Өзін-өзі бағалау дәлдікті өлшемейді."
            if norm_lang == "kk"
            else "Пока мало сопоставимых автооценок. Нужны хотя бы две попытки с распознаванием речи "
                 "на одном языке и уровне текста. Самоотчёты не измеряют точность."
        )
        result = ScreeningOut(
            status="insufficient_data",
            sessions_total=metrics.sessions_total,
            generated_at=_now_iso(),
            source="none",
            metrics=metrics,
            summary=insufficient_msg,
            strengths=[],
            concerns=[],
            recommendations=[],
        )
        _cache_put(user_id, norm_lang, sig, result)
        return result

    summary_text = build_metrics_summary(metrics, lang=norm_lang)
    llm_out = await generate_recommendations(summary_text, lang=norm_lang)
    source = "ai"
    if llm_out is None:
        llm_out = build_fallback(metrics, lang=norm_lang)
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
    _cache_put(user_id, norm_lang, sig, result)
    return result
