"""Personal syllable drills built from an adapted textbook passage."""
import asyncio
import logging
import re
from uuid import uuid4

from schemas import KeyTerm, WordDrillResponse, WordDrillWord
from services import llm, tts

logger = logging.getLogger(__name__)

_WORD_RE = re.compile(r"[А-Яа-яЁёӘәҒғҚқҢңӨөҰұҮүҺһІі]+")
_SENTENCE_RE = re.compile(r"[^.!?…]+(?:[.!?…]+|$)")

_RU_VOWELS = set("аеёиоуыэюя")
_KK_VOWELS = set("аәеёиіоөұүуыэюя")
_SIGNS = set("ьъЬЪ")
_KK_LETTERS = set("әғқңөұүһі")
_STOP_WORDS = {
    "был", "была", "были", "быть", "для", "его", "как", "она", "они", "это",
    "бар", "бұл", "және", "мен", "сол", "үшін",
}


def _vowels_for(language: str) -> set[str]:
    return _KK_VOWELS if language == "kk" else _RU_VOWELS


def _normalize_word(value: str) -> str:
    return "".join(ch for ch in value.casefold().replace("ё", "е") if ch.isalpha())


def _syllable_count(word: str, language: str) -> int:
    vowels = _vowels_for(language)
    return sum(1 for ch in word.casefold() if ch in vowels)


def _consonant_clusters(word: str, language: str) -> int:
    """Count adjacent consonant pairs in a normalized word."""
    vowels = _vowels_for(language)
    letters = [ch for ch in word.casefold() if ch.isalpha()]
    return sum(
        1
        for left, right in zip(letters, letters[1:])
        if left not in vowels | _SIGNS and right not in vowels | _SIGNS
    )


def _missed_word_features(
    missed_words: list[str] | None,
) -> tuple[frozenset[str], frozenset[str]]:
    """Normalize missed_words into a lookup set and a set of 4-grams (substrings
    of length 4) derived from them, used to boost difficulty scoring below."""
    missed_norms = frozenset(_normalize_word(word) for word in (missed_words or []))
    missed_4grams: set[str] = set()
    for normalized in missed_norms:
        if len(normalized) >= 4:
            for i in range(len(normalized) - 3):
                missed_4grams.add(normalized[i : i + 4])
    return missed_norms, frozenset(missed_4grams)


def _difficulty_score(
    word: str,
    language: str,
    key_term_norms: set[str],
    missed_norms: frozenset[str] = frozenset(),
    missed_4grams: frozenset[str] = frozenset(),
) -> float:
    """Score decoding difficulty and educational relevance for one word.

    missed_norms/missed_4grams (from services.reading_profile.top_missed_words
    via _missed_word_features) add a bonus for words the child has previously
    missed, or words that merely share a 4-gram with one — empty frozensets
    (the default) leave the score unchanged from before this feature existed.
    """
    normalized = _normalize_word(word)
    is_missed = normalized in missed_norms
    shares_4gram = False
    if not is_missed and missed_4grams and len(normalized) >= 4:
        word_4grams = {normalized[i : i + 4] for i in range(len(normalized) - 3)}
        shares_4gram = bool(word_4grams & missed_4grams)
    return round(
        4 * _syllable_count(word, language)
        + 0.7 * min(len(normalized), 12)
        + 2 * _consonant_clusters(word, language)
        + 3 * sum(ch in _SIGNS for ch in word.casefold())
        + 2 * sum(ch in _KK_LETTERS for ch in word.casefold())
        + 12 * (normalized in key_term_norms)
        - 8 * (normalized in _STOP_WORDS)
        + 10 * is_missed
        + 4 * shares_4gram,
        1,
    )


def pick_hard_words(
    text: str,
    language: str,
    key_terms: list[KeyTerm] | None = None,
    limit: int = 5,
    missed_words: list[str] | None = None,
) -> list[str]:
    """Top unique Cyrillic words with at least two syllables by difficulty."""
    key_term_norms = {
        _normalize_word(key_term.term) for key_term in key_terms or []
    }
    missed_norms, missed_4grams = _missed_word_features(missed_words)
    seen: dict[str, str] = {}
    for match in _WORD_RE.finditer(text):
        word = match.group(0)
        normalized = _normalize_word(word)
        if not normalized or normalized in seen:
            continue
        if _syllable_count(word, language) < 2:
            continue
        seen[normalized] = word

    words = list(seen.values())
    words.sort(
        key=lambda word: _difficulty_score(
            word, language, key_term_norms, missed_norms, missed_4grams
        ),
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


def _source_phrase(text: str, word: str, language: str) -> str:
    """Return the source sentence containing the selected drill word."""
    normalized_word = _normalize_word(word)
    for match in _SENTENCE_RE.finditer(text):
        sentence = " ".join(match.group(0).split())
        sentence_words = {
            _normalize_word(candidate) for candidate in _WORD_RE.findall(sentence)
        }
        if normalized_word in sentence_words:
            return sentence
    return _fallback_phrase(word, language)


def build_drill_items(
    candidates: list[str],
    llm_items: list[dict[str, object]],
    language: str,
    key_terms: list[KeyTerm] | None = None,
    limit: int = 5,
    source_text: str | None = None,
    missed_words: list[str] | None = None,
) -> list[WordDrillWord]:
    key_terms = key_terms or []
    key_term_by_norm = {_normalize_word(term.term): term for term in key_terms}
    key_term_norms = set(key_term_by_norm)
    missed_norms, missed_4grams = _missed_word_features(missed_words)

    def enrich(word: str) -> dict[str, object]:
        term = key_term_by_norm.get(_normalize_word(word))
        correct_meaning = term.explanation.strip() if term is not None else ""
        if not correct_meaning or len(key_terms) < 2:
            return {
                "meaning_options": None,
                "correct_meaning": None,
                "difficulty_score": _difficulty_score(
                    word, language, key_term_norms, missed_norms, missed_4grams
                ),
            }
        distractors: list[str] = []
        seen_meanings = {correct_meaning}
        for other in key_terms:
            explanation = other.explanation.strip()
            if (
                _normalize_word(other.term) == _normalize_word(word)
                or not explanation
                or explanation in seen_meanings
            ):
                continue
            distractors.append(explanation)
            seen_meanings.add(explanation)
            if len(distractors) >= 2:
                break
        options = [correct_meaning, *distractors]
        return {
            "meaning_options": options if len(options) >= 2 else None,
            "correct_meaning": correct_meaning if len(options) >= 2 else None,
            "difficulty_score": _difficulty_score(
                word, language, key_term_norms, missed_norms, missed_4grams
            ),
        }

    def phrase_for(raw: object, word: str) -> str:
        if isinstance(raw, str):
            candidate = " ".join(raw.split())
            if candidate and len(candidate) <= 160:
                norm_word = _normalize_word(word)
                candidate_words = {_normalize_word(tok) for tok in _WORD_RE.findall(candidate)}
                if norm_word and norm_word in candidate_words:
                    return candidate
        if source_text:
            return _source_phrase(source_text, word, language)
        return _phrase_from(raw, word, language)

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
                phrase=phrase_for(raw.get("phrase"), word),
                audio_url="",
                **enrich(word),
            )
        )
        used.add(normalized)
        if len(items) >= limit:
            break

    for word in candidates:
        normalized = _normalize_word(word)
        if normalized in used:
            continue
        items.append(
            WordDrillWord(
                word=word,
                syllables=split_word_heuristic(word, language),
                phrase=phrase_for(None, word),
                audio_url="",
                **enrich(word),
            )
        )
        used.add(normalized)
        if len(items) >= limit:
            break

    order = {_normalize_word(word): index for index, word in enumerate(candidates)}
    items.sort(key=lambda item: order[_normalize_word(item.word)])
    return items


async def _with_audio(item: WordDrillWord, language: str) -> WordDrillWord:
    try:
        audio_url = await tts.synthesize(item.word, language, uuid4())
    except Exception as exc:
        logger.warning("Word drill TTS failed; continuing without audio: %s", exc)
        audio_url = ""
    return item.model_copy(update={"audio_url": audio_url})


async def build_word_drill(
    text: str,
    language: str,
    key_terms: list[KeyTerm] | None = None,
    missed_words: list[str] | None = None,
) -> WordDrillResponse:
    candidates = pick_hard_words(
        text, language, key_terms, limit=12, missed_words=missed_words
    )
    if not candidates:
        return WordDrillResponse(words=[])

    llm_items = await llm.generate_word_drill_words(candidates, language)
    items = build_drill_items(
        candidates,
        llm_items,
        language,
        key_terms,
        source_text=text,
        missed_words=missed_words,
    )
    with_audio = await asyncio.gather(*(_with_audio(item, language) for item in items))
    return WordDrillResponse(words=list(with_audio))
