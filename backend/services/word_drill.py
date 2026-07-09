"""Personal syllable drills built from an adapted textbook passage."""
import asyncio
import re
from uuid import uuid4

from schemas import WordDrillResponse, WordDrillWord
from services import llm, tts

_WORD_RE = re.compile(r"[А-Яа-яЁёӘәҒғҚқҢңӨөҰұҮүҺһІі]+")

_RU_VOWELS = set("аеёиоуыэюя")
_KK_VOWELS = set("аәеёиіоөұүуыэюя")
_SIGNS = set("ьъЬЪ")


def _vowels_for(language: str) -> set[str]:
    return _KK_VOWELS if language == "kk" else _RU_VOWELS


def _normalize_word(value: str) -> str:
    return "".join(ch for ch in value.casefold().replace("ё", "е") if ch.isalpha())


def _syllable_count(word: str, language: str) -> int:
    vowels = _vowels_for(language)
    return sum(1 for ch in word.casefold() if ch in vowels)


def pick_hard_words(text: str, language: str, limit: int = 12) -> list[str]:
    """Longest unique Cyrillic words with 3+ vowel-count syllables."""
    seen: dict[str, str] = {}
    for match in _WORD_RE.finditer(text):
        word = match.group(0)
        normalized = _normalize_word(word)
        if not normalized or normalized in seen:
            continue
        if _syllable_count(word, language) < 3:
            continue
        seen[normalized] = word

    words = list(seen.values())
    words.sort(
        key=lambda w: (len(_normalize_word(w)), _syllable_count(w, language)),
        reverse=True,
    )
    return words[:limit]


def split_word_heuristic(word: str, language: str) -> list[str]:
    """Simple vowel-based syllable split that always rejoins to the word."""
    vowels = _vowels_for(language)
    vowel_positions = [
        i for i, ch in enumerate(word) if ch.casefold() in vowels
    ]
    if len(vowel_positions) <= 1:
        return [word]

    syllables: list[str] = []
    start = 0
    for i, current_vowel in enumerate(vowel_positions[:-1]):
        next_vowel = vowel_positions[i + 1]
        consonants_between = next_vowel - current_vowel - 1
        if consonants_between <= 1:
            cut = current_vowel + 1
        else:
            cut = current_vowel + 2
            while cut < next_vowel and word[cut] in _SIGNS:
                cut += 1

        cut = max(start + 1, min(cut, next_vowel))
        syllables.append(word[start:cut])
        start = cut

    syllables.append(word[start:])
    return [part for part in syllables if part]


def _fallback_phrase(word: str, language: str) -> str:
    if language == "kk":
        return f"Мәтінде «{word}» сөзі бар."
    return f"В тексте есть слово «{word}»."


def _valid_syllables(word: str, syllables: object) -> bool:
    if not isinstance(syllables, list) or not syllables:
        return False
    if not all(isinstance(part, str) and part.strip() for part in syllables):
        return False
    return _normalize_word("".join(syllables)) == _normalize_word(word)


def _phrase_from(raw: object, word: str, language: str) -> str:
    phrase = raw.strip() if isinstance(raw, str) else ""
    return phrase or _fallback_phrase(word, language)


def build_drill_items(
    candidates: list[str],
    llm_items: list[dict[str, object]],
    language: str,
    limit: int = 5,
) -> list[WordDrillWord]:
    candidate_by_norm = {_normalize_word(word): word for word in candidates}
    used: set[str] = set()
    items: list[WordDrillWord] = []

    for raw in llm_items:
        raw_word = raw.get("word") if isinstance(raw, dict) else None
        normalized = _normalize_word(raw_word) if isinstance(raw_word, str) else ""
        word = candidate_by_norm.get(normalized)
        if not word or normalized in used:
            continue

        raw_syllables = raw.get("syllables")
        if _valid_syllables(word, raw_syllables):
            syllables = [part.strip() for part in raw_syllables]  # type: ignore[union-attr]
        else:
            syllables = split_word_heuristic(word, language)

        items.append(
            WordDrillWord(
                word=word,
                syllables=syllables,
                phrase=_phrase_from(raw.get("phrase"), word, language),
                audio_url="",
            )
        )
        used.add(normalized)
        if len(items) >= limit:
            return items

    for word in candidates:
        normalized = _normalize_word(word)
        if normalized in used:
            continue
        items.append(
            WordDrillWord(
                word=word,
                syllables=split_word_heuristic(word, language),
                phrase=_fallback_phrase(word, language),
                audio_url="",
            )
        )
        used.add(normalized)
        if len(items) >= limit:
            break

    return items


async def _with_audio(item: WordDrillWord, language: str) -> WordDrillWord:
    audio_url = await tts.synthesize(item.word, language, uuid4())
    return item.model_copy(update={"audio_url": audio_url})


async def build_word_drill(text: str, language: str) -> WordDrillResponse:
    candidates = pick_hard_words(text, language)
    if not candidates:
        return WordDrillResponse(words=[])

    llm_items = await llm.generate_word_drill_words(candidates, language)
    items = build_drill_items(candidates, llm_items, language)
    with_audio = await asyncio.gather(*(_with_audio(item, language) for item in items))
    return WordDrillResponse(words=list(with_audio))
