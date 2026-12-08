"""Reading-fluency profile derived from a child's ReadingSession history.

Feeds a short hint into the LLM adaptation prompt (compact_profile_hint) and
a `top_missed_words` list used to boost word-drill difficulty scoring.
"""
from collections import Counter

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from models import ReadingSession
from schemas import ReadingProfile
from services.reading_assessment import comparable_sessions

# Top-5 most frequent Russian letters — excluded from problem_letters counting
# unless the letter is Kazakh-specific (those never collide with this set).
_RU_TOP5_EXCLUDE = set("оеаин")
_KK_LETTERS = set("әғқңөұүһі")

_RECENT_WINDOW = 10
_TREND_GROUP = 5
_TREND_THRESHOLD = 0.05  # >5% change to call it up/down instead of flat


def build_profile(user_id: int, db: Session) -> ReadingProfile:
    """Build a ReadingProfile for the given user from their reading_sessions rows."""
    sessions_count = db.execute(
        select(func.count()).select_from(ReadingSession).where(ReadingSession.user_id == user_id)
    ).scalar_one()

    all_rows = list(db.scalars(
        select(ReadingSession).where(ReadingSession.user_id == user_id)
        .order_by(ReadingSession.created_at.asc())
    ))
    assessed_rows = comparable_sessions(all_rows)

    if not assessed_rows:
        return ReadingProfile(
            sessions_count=sessions_count,
            avg_wcpm=None,
            wcpm_trend=None,
            accuracy=None,
            top_missed_words=[],
            problem_letters=[],
            level=None,
        )

    # Speed trends use only first reads, in the latest language/level cohort.
    recent_rows = [row for row in assessed_rows if row.trial_number == 1][-_RECENT_WINDOW:][::-1]
    if not recent_rows:
        recent_rows = assessed_rows[-1:]

    avg_wcpm = round(sum(row.wcpm for row in recent_rows) / len(recent_rows), 2)

    wcpm_trend: str | None = None
    if len(recent_rows) >= _TREND_GROUP + 1:
        # recent_rows is ordered most-recent-first: [0:5] = most recent 5,
        # [5:] = previous group (sessions 6..N, whatever is available).
        recent_group = recent_rows[:_TREND_GROUP]
        previous_group = recent_rows[_TREND_GROUP:]
        recent_mean = sum(row.wcpm for row in recent_group) / len(recent_group)
        previous_mean = sum(row.wcpm for row in previous_group) / len(previous_group)
        if previous_mean == 0:
            wcpm_trend = "flat"
        else:
            delta = (recent_mean - previous_mean) / previous_mean
            if delta > _TREND_THRESHOLD:
                wcpm_trend = "up"
            elif delta < -_TREND_THRESHOLD:
                wcpm_trend = "down"
            else:
                wcpm_trend = "flat"

    total_correct = sum(row.correct_words for row in recent_rows)
    total_words = sum(row.word_count for row in recent_rows)
    accuracy = round(100 * total_correct / total_words, 1) if total_words > 0 else None

    all_missed_lists = [row.missed_words for row in assessed_rows]

    word_counter: Counter[str] = Counter()
    first_seen_word: dict[str, int] = {}
    letter_counter: Counter[str] = Counter()
    first_seen_letter: dict[str, int] = {}
    word_order = 0
    letter_order = 0

    for missed_words in all_missed_lists:
        for word in missed_words or []:
            if not word:
                continue
            word_counter[word] += 1
            if word not in first_seen_word:
                first_seen_word[word] = word_order
                word_order += 1

            for ch in word.lower():
                if ch in _KK_LETTERS:
                    pass  # always counted, regardless of the ru exclusion list
                elif ch in _RU_TOP5_EXCLUDE:
                    continue
                elif not ch.isalpha():
                    continue
                letter_counter[ch] += 1
                if ch not in first_seen_letter:
                    first_seen_letter[ch] = letter_order
                    letter_order += 1

    top_missed_words = sorted(
        word_counter.keys(), key=lambda w: (-word_counter[w], first_seen_word[w])
    )[:10]

    problem_letters = sorted(
        letter_counter.keys(), key=lambda ch: (-letter_counter[ch], first_seen_letter[ch])
    )[:5]

    if avg_wcpm < 40:
        level = "beginner"
    elif avg_wcpm <= 80:
        level = "growing"
    else:
        level = "confident"

    return ReadingProfile(
        sessions_count=sessions_count,
        assessed_sessions_count=len(assessed_rows),
        avg_wcpm=avg_wcpm,
        wcpm_trend=wcpm_trend,
        accuracy=accuracy,
        top_missed_words=top_missed_words,
        problem_letters=problem_letters,
        level=level,
    )


def compact_profile_hint(profile: ReadingProfile) -> str | None:
    """Short English one-liner for the LLM adaptation prompt.

    None if there aren't enough sessions (< 3) to be a reliable signal. The
    caller adds its own "\\n\\n" separator, so this never contains newlines.
    """
    if profile.assessed_sessions_count < 3:
        return None

    lead_bits = [f"{profile.assessed_sessions_count} comparable automated assessments"]
    if profile.avg_wcpm is not None:
        wcpm_bit = f"avg {profile.avg_wcpm:g} WCPM"
        if profile.wcpm_trend is not None:
            wcpm_bit += f" (trend: {profile.wcpm_trend})"
        lead_bits.append(wcpm_bit)
    if profile.accuracy is not None:
        lead_bits.append(f"accuracy {profile.accuracy:g}%")

    hint = "Approximate speech recognition estimates: " + ", ".join(lead_bits) + "."

    if profile.top_missed_words:
        safe_words = [
            "".join(ch for ch in w if ch.isalpha() or ch in ("-", " "))[:32].strip()
            for w in profile.top_missed_words[:5]
        ]
        safe_words = [w for w in safe_words if w]
        if safe_words:
            hint += " Frequently missed words: " + ", ".join(safe_words) + "."
    if profile.problem_letters:
        safe_letters = [ch for ch in profile.problem_letters if ch.isalpha()][:5]
        if safe_letters:
            hint += " Difficult letters: " + ", ".join(safe_letters) + "."
    if profile.top_missed_words or profile.problem_letters:
        hint += " Keep sentences short and explain such words before use."

    return hint[:350]
