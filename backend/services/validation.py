"""Deterministic, offline quality checks for LLM-adapted text (no network/LLM
calls).

Run after adapt_pedagogy() to catch common failure modes (dropped numbers,
dropped proper names, overly long sentences, language drift, hallucinated
evidence/terms, broken multiple-choice options) before the result reaches the
user. Critical issues trigger one retry and must be resolved before serving
the adaptation. Warnings are exposed through the response quality status.
"""
from __future__ import annotations

import re
from dataclasses import dataclass

from schemas import LLMPedagogy

_NUMBER_RE = re.compile(r"\d[\d.,:%-]*")
_WORD_RE = re.compile(r"\b[^\W\d_]+\b", re.UNICODE)
_LETTER_RE = re.compile(r"[^\W\d_]", re.UNICODE)
_PUNCT_RE = re.compile(r"[^\w\s]", re.UNICODE)

_KK_ONLY_LETTERS = set("әғқңөұүһі")
_RU_ONLY_LETTERS = set("ыэёщ")

_STEM_LEN = 6
_MAX_SENTENCE_WORDS = 14
_MAX_SENTENCE_WORDS_LEARN_TO_READ = 25
_MAX_NAMES_REPORTED = 5


@dataclass
class Issue:
    code: str
    severity: str  # "crit" | "warn"
    detail: str


def _normalize_number_token(token: str) -> str:
    """Strip trailing punctuation (. , : -) that isn't part of the number itself."""
    return token.rstrip(".,:-")


def _normalize_search_text(text: str) -> str:
    """lower + strip punctuation + collapse whitespace, for substring checks."""
    text = text.lower()
    text = _PUNCT_RE.sub(" ", text)
    return re.sub(r"\s+", " ", text).strip()


def _stem(word: str) -> str:
    word = word.lower().strip()
    return word[:_STEM_LEN] if len(word) > _STEM_LEN else word


def _check_numbers_lost(corrected_source: str, easy: str, very_easy: str) -> Issue | None:
    tokens = {_normalize_number_token(t) for t in _NUMBER_RE.findall(corrected_source)}
    tokens.discard("")
    missing = []
    for name, text in (("easy", easy), ("very_easy", very_easy)):
        present = {_normalize_number_token(t) for t in _NUMBER_RE.findall(text)}
        absent = sorted(tokens - present)
        if absent:
            missing.append(f"{name}: {', '.join(absent)}")
    if not missing:
        return None
    return Issue(code="numbers_lost", severity="crit", detail="; ".join(missing))


def _find_capitalized_tokens(text: str) -> list[str]:
    """Heuristic proper-noun finder: capitalized word not preceded (skipping
    spaces/tabs) by '.', '!', '?' or a newline, and not at the very start of
    the text."""
    tokens = []
    for m in _WORD_RE.finditer(text):
        word = m.group()
        if not word[0].isupper():
            continue
        i = m.start() - 1
        while i >= 0 and text[i] in " \t":
            i -= 1
        if i < 0:
            continue  # start of text
        prev = text[i]
        if prev in ".!?\n":
            continue  # start of a sentence/paragraph
        tokens.append(word)
    return tokens


def _check_names_lost(corrected_source: str, easy: str, very_easy: str) -> Issue | None:
    names = _find_capitalized_tokens(corrected_source)
    easy_lower = easy.lower()
    very_easy_lower = very_easy.lower()
    missing: list[str] = []
    seen_stems: set[str] = set()
    for name in names:
        stem = _stem(name)
        if not stem or stem in seen_stems:
            continue
        seen_stems.add(stem)
        if stem not in easy_lower and stem not in very_easy_lower:
            missing.append(name)
            if len(missing) >= _MAX_NAMES_REPORTED:
                break
    if not missing:
        return None
    return Issue(code="names_lost", severity="warn", detail=", ".join(missing))


def _check_sentence_length(easy: str, max_words: int = _MAX_SENTENCE_WORDS) -> Issue | None:
    sentences = [s.strip() for s in re.split(r"[.!?]+", easy or "") if s.strip()]
    offenders = [s for s in sentences if len(s.split()) > max_words]
    if not offenders:
        return None
    first = offenders[0]
    if len(first) > 120:
        first = first[:120] + "..."
    return Issue(
        code="sentence_length",
        severity="warn",
        detail=f"{len(offenders)} sentence(s) longer than {max_words} words, e.g.: {first}",
    )


def _check_language_mix(easy: str, language: str) -> Issue | None:
    letters = _LETTER_RE.findall((easy or "").lower())
    if not letters:
        return None
    total = len(letters)
    if language == "ru":
        foreign = sum(1 for ch in letters if ch in _KK_ONLY_LETTERS)
        threshold = 0.01
    elif language == "kk":
        foreign = sum(1 for ch in letters if ch in _RU_ONLY_LETTERS)
        threshold = 0.03
    else:
        return None
    ratio = foreign / total
    if ratio <= threshold:
        return None
    return Issue(
        code="language_mix",
        severity="warn",
        detail=f"{ratio:.1%} of letters in 'easy' look like the wrong language for '{language}'",
    )


def _check_evidence_not_found(corrected_source: str, questions: list) -> Issue | None:
    source_norm = _normalize_search_text(corrected_source)
    bad = []
    for q in questions:
        evidence = getattr(q, "evidence", None)
        if not evidence:
            continue
        evidence_norm = _normalize_search_text(evidence)
        if evidence_norm and evidence_norm not in source_norm:
            question_text = getattr(q, "question", "") or ""
            bad.append(f'"{evidence}" (question: "{question_text}")')
    if not bad:
        return None
    return Issue(code="evidence_not_found", severity="crit", detail="; ".join(bad))


def _check_term_not_in_source(corrected_source: str, key_terms: list) -> Issue | None:
    source_words = _WORD_RE.findall(corrected_source.lower())
    bad = []
    for item in key_terms:
        term = getattr(item, "term", None)
        if not term:
            continue
        term_words = _WORD_RE.findall(term.lower())
        stems = [_stem(word) for word in term_words]
        if not stems or not any(
            all(word.startswith(stem) for word, stem in zip(source_words[i:i + len(stems)], stems))
            for i in range(len(source_words) - len(stems) + 1)
        ):
            bad.append(term)
    if not bad:
        return None
    return Issue(code="term_not_in_source", severity="crit", detail=", ".join(bad))


_OPTION_TRIM = " \t\n.,;:!?«»\"'()"


def _norm_option(value: str) -> str:
    return " ".join(value.strip(_OPTION_TRIM).lower().split())


def _answer_in_options(q) -> bool:
    options = getattr(q, "options", None)
    answer = getattr(q, "answer", None)
    if not options or answer is None:
        return True
    return _norm_option(answer) in {_norm_option(o) for o in options if isinstance(o, str)}


def drop_unanswerable_questions(ped):
    """Remove multiple-choice questions whose answer is not among their options.

    One malformed question must not discard the whole lesson: the rest of the
    adaptation is still usable, so only the broken question is excluded.
    """
    questions = getattr(ped, "questions", None)
    if not questions:
        return ped
    kept = [q for q in questions if _answer_in_options(q)]
    if len(kept) == len(questions):
        return ped
    return ped.model_copy(update={"questions": kept})


def _check_options_missing_answer(questions: list) -> Issue | None:
    bad = []
    for q in questions:
        options = getattr(q, "options", None)
        answer = getattr(q, "answer", None)
        if not options or answer is None:
            continue
        if not _answer_in_options(q):
            question_text = getattr(q, "question", "") or ""
            bad.append(f'question "{question_text}" answer="{answer}" options={options}')
    if not bad:
        return None
    return Issue(code="options_missing_answer", severity="crit", detail="; ".join(bad))


def validate_adaptation(
    corrected_source: str, ped: LLMPedagogy, language: str, mode: str = "understand"
) -> list[Issue]:
    """Run all deterministic quality checks; return the Issues found (may be empty).

    Pure Python, no network/LLM calls. Defensive against missing/optional
    fields on LLMPedagogy/Question — LLM output may not populate everything.

    mode: "understand" (default) checks "easy" against the normal 14-word
    sentence-length limit. "learn_to_read" keeps close-to-original wording in
    "easy" by design, so that check uses a looser threshold instead.
    """
    corrected_source = corrected_source or ""
    easy = getattr(ped, "easy", "") or ""
    very_easy = getattr(ped, "very_easy", "") or ""
    questions = getattr(ped, "questions", None) or []

    sentence_length_max = (
        _MAX_SENTENCE_WORDS_LEARN_TO_READ if mode == "learn_to_read" else _MAX_SENTENCE_WORDS
    )

    checks = (
        _check_numbers_lost(corrected_source, easy, very_easy),
        _check_names_lost(corrected_source, easy, very_easy),
        _check_sentence_length(easy, sentence_length_max),
        _check_language_mix(easy, language),
        _check_evidence_not_found(corrected_source, questions),
        _check_term_not_in_source(corrected_source, ped.key_terms),
        _check_options_missing_answer(questions),
    )
    return [issue for issue in checks if issue is not None]


def format_crit_hint(issues: list[Issue]) -> str | None:
    """Build an English retry hint from crit-severity issues only.

    Returns None if there are no crit issues.
    """
    crits = [i for i in issues if i.severity == "crit"]
    if not crits:
        return None

    parts: list[str] = []

    numbers_issue = next((i for i in crits if i.code == "numbers_lost"), None)
    if numbers_issue:
        parts.append(
            "Your previous draft lost these numbers from the source: "
            f"{numbers_issue.detail}. Include every number, date and name "
            "from the source."
        )

    options_issues = [i for i in crits if i.code == "options_missing_answer"]
    if options_issues:
        if len(options_issues) == 1:
            parts.append(
                "Also: one question's options do not contain its answer - "
                "fix the options."
            )
        else:
            parts.append(
                f"Also: {len(options_issues)} questions' options do not "
                "contain their answer - fix the options."
            )

    handled_codes = {"numbers_lost", "options_missing_answer"}
    for issue in crits:
        if issue.code not in handled_codes:
            parts.append(f"Also fix: {issue.detail}")

    return " ".join(parts)
