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
_THOUSANDS_SPACE_RE = re.compile(r"(?<=\d)[\s\u00a0](?=\d{3}(?!\d))")
_LIST_BULLET_NUM_RE = re.compile(r"(?m)^\s*\d{1,2}[.)]\s+")
_TASK_LABEL_NUM_RE = re.compile(
    r"(?i)(?:\b\d{1,2}\s*-\s*(?:тапсырма|жаттығу)\b|\b(?:задание|упражнение|тапсырма|жаттығу)\s*№?\s*\d{1,2}\b)"
)
_STANDALONE_PAGE_NUM_RE = re.compile(r"(?m)^\s*\d{1,4}\s*$")
_WORD_RE = re.compile(r"\b[^\W\d_]+\b", re.UNICODE)
_LETTER_RE = re.compile(r"[^\W\d_]", re.UNICODE)
_PUNCT_RE = re.compile(r"[^\w\s]", re.UNICODE)

_KK_ONLY_LETTERS = set("әғқңөұүһі")
_RU_ONLY_LETTERS = set("эёщ")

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
    """lower + ё->е + strip punctuation + collapse whitespace, for substring checks."""
    text = text.lower().replace("ё", "е")
    text = _PUNCT_RE.sub(" ", text)
    return re.sub(r"\s+", " ", text).strip()


def _stem(word: str) -> str:
    word = word.lower().strip()
    return word[:_STEM_LEN] if len(word) > _STEM_LEN else word


def _strip_structural_numbers(text: str) -> str:
    """Remove textbook layout numbering (list bullets, task headers, standalone page numbers)."""
    cleaned = _STANDALONE_PAGE_NUM_RE.sub(" ", text or "")
    cleaned = _TASK_LABEL_NUM_RE.sub(" ", cleaned)
    cleaned = _LIST_BULLET_NUM_RE.sub(" ", cleaned)
    return cleaned


def _extract_number_tokens(text: str, *, ignore_structural: bool = False) -> set[str]:
    source = _strip_structural_numbers(text) if ignore_structural else (text or "")
    collapsed = _THOUSANDS_SPACE_RE.sub("", source)
    tokens = {_normalize_number_token(t) for t in _NUMBER_RE.findall(collapsed)}
    tokens.discard("")
    return tokens


def _check_numbers_lost(corrected_source: str, easy: str, very_easy: str) -> Issue | None:
    tokens = _extract_number_tokens(corrected_source, ignore_structural=True)
    missing = []
    for name, text in (("easy", easy), ("very_easy", very_easy)):
        present = _extract_number_tokens(text, ignore_structural=False)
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


_KZ_DEVOICE = str.maketrans({"б": "п", "ғ": "қ", "г": "к"})


def _normalize_kz_stem(word: str) -> str:
    w = word.lower().strip().replace("ё", "е")
    if len(w) >= 3 and w[-1] in "бғг":
        w = w[:-1] + w[-1].translate(_KZ_DEVOICE)
    return w


def _term_matches_source(source_words: list[str], term: str) -> bool:
    term_words = _WORD_RE.findall(term.lower())
    stems = []
    for word in term_words:
        norm = _normalize_kz_stem(word)
        stem_len = max(3, min(len(norm) - 1, 5)) if len(norm) >= 4 else len(norm)
        stems.append(norm[:stem_len])
    return bool(stems) and any(
        all(word.startswith(stem) for word, stem in zip(source_words[i:i + len(stems)], stems))
        for i in range(len(source_words) - len(stems) + 1)
    )


def _check_term_not_in_source(corrected_source: str, key_terms: list) -> Issue | None:
    source_words = [_normalize_kz_stem(w) for w in _WORD_RE.findall(corrected_source.lower())]
    bad = []
    for item in key_terms:
        term = getattr(item, "term", None)
        if not term:
            continue
        if not _term_matches_source(source_words, term):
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


def drop_ungrounded_items(corrected_source: str, ped: LLMPedagogy) -> LLMPedagogy:
    """After retry, drop only questions with bad evidence or ungrounded terms
    instead of discarding the whole simplified lesson."""
    source_norm = _normalize_search_text(corrected_source or "")
    source_words = [_normalize_kz_stem(w) for w in _WORD_RE.findall((corrected_source or "").lower())]

    questions = getattr(ped, "questions", None) or []
    kept_questions = [
        q for q in questions
        if not getattr(q, "evidence", None)
        or _normalize_search_text(q.evidence or "") in source_norm
    ]

    key_terms = getattr(ped, "key_terms", None) or []
    kept_terms = [
        t for t in key_terms
        if not getattr(t, "term", None) or _term_matches_source(source_words, t.term)
    ]

    if len(kept_questions) == len(questions) and len(kept_terms) == len(key_terms):
        return ped
    return ped.model_copy(update={"questions": kept_questions, "key_terms": kept_terms})


def _meaningful_stems(text: str) -> list[str]:
    stems: list[str] = []
    for raw in _WORD_RE.findall((text or "").lower()):
        if len(raw) < 3:
            continue
        norm = _normalize_kz_stem(raw)
        stems.append(norm[:5] if len(norm) >= 4 else norm)
    return stems


def _stem_matches(ev_stem: str, sent_stems: list[str]) -> bool:
    return any(s == ev_stem or (min(len(s), len(ev_stem)) >= 3 and (s.startswith(ev_stem) or ev_stem.startswith(s))) for s in sent_stems)


def _match_source_sentence(
    corrected_source: str,
    evidence: str,
    *,
    min_ratio: float = 0.72,
) -> str | None:
    """Match an LLM evidence quote to its verbatim source sentence when minor
    OCR noise or clause trimming broke exact substring lookup."""
    if not corrected_source or not evidence:
        return None
    source_norm = _normalize_search_text(corrected_source)
    ev_norm = _normalize_search_text(evidence)
    if not ev_norm:
        return None
    if ev_norm in source_norm:
        return evidence

    ev_stems = _meaningful_stems(evidence)
    if len(ev_stems) < 2:
        return None
    ev_nums = _extract_number_tokens(evidence, ignore_structural=False)

    best_sentence: str | None = None
    best_score = (0.0, 0)
    for raw_sent in re.split(r"(?<=[.!?…])\s+|\n+", corrected_source):
        sent = raw_sent.strip()
        if not sent:
            continue
        if ev_nums and not (ev_nums <= _extract_number_tokens(sent, ignore_structural=False)):
            continue
        sent_stems = _meaningful_stems(sent)
        if not sent_stems:
            continue
        matched = sum(1 for es in ev_stems if _stem_matches(es, sent_stems))
        if len(ev_stems) >= 3:
            ratio = matched / len(ev_stems)
            if matched < 3 or ratio < min_ratio:
                continue
        else:
            if matched != 2:
                continue
            ratio = 1.0
        score = (ratio, matched)
        if score > best_score:
            best_score = score
            best_sentence = sent
    return best_sentence


def reconcile_evidence(corrected_source: str, ped: LLMPedagogy) -> LLMPedagogy:
    """Snap near-verbatim evidence quotes (minor OCR noise, trimmed clause, or
    accidental quote from `easy`) back to the exact source sentence so real
    comprehension questions are not discarded, while keeping fabricated quotes
    unmatched for validate_adaptation/drop_ungrounded_items to reject."""
    questions = getattr(ped, "questions", None) or []
    if not questions or not corrected_source:
        return ped

    easy_norm = _normalize_search_text(getattr(ped, "easy", "") or "")
    changed = False
    updated = []
    for q in questions:
        ev = getattr(q, "evidence", None)
        if not ev:
            updated.append(q)
            continue
        matched = _match_source_sentence(corrected_source, ev, min_ratio=0.72)
        if matched is None and easy_norm and _normalize_search_text(ev) in easy_norm:
            matched = _match_source_sentence(corrected_source, ev, min_ratio=0.55)
        if matched is not None and matched != ev:
            changed = True
            updated.append(q.model_copy(update={"evidence": matched}))
        else:
            updated.append(q)

    return ped.model_copy(update={"questions": updated}) if changed else ped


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


# ---------- Fact-check results (LLM second opinion) ----------

_SENTENCE_SPLIT = re.compile(r"(?<=[.!?…])\s+|\n+")


def _norm_quote(text: str) -> str:
    return re.sub(r"\s+", " ", text).strip().casefold()


def format_faith_hint(faith_issues: list) -> str | None:
    """Retry hint listing unsupported statements found by the fact check."""
    if not faith_issues:
        return None
    lines = "; ".join(f'"{i.quote}" ({i.problem})' for i in faith_issues[:8])
    return (
        "A fact check found statements that the source does not support: "
        f"{lines}. Rewrite without them. Use only facts from the source; if you "
        "explain a word, the explanation must be correct."
    )


def _drop_sentences(text: str, quote: str) -> tuple[str, bool]:
    """Remove the sentence(s) or parenthetical containing quote. Returns (text, changed)."""
    q = _norm_quote(quote)
    if not q:
        return text, False
    # A wrong inline explanation "(...)" is removed on its own, keeping the sentence.
    for m in re.finditer(r"\s*\([^()]*\)", text):
        if q in _norm_quote(m.group(0)):
            return text[: m.start()] + text[m.end():], True
    paragraphs = text.split("\n")
    changed = False
    out_paragraphs = []
    for para in paragraphs:
        sentences = [s for s in re.split(r"(?<=[.!?…])\s+", para) if s]
        kept = [s for s in sentences if q not in _norm_quote(s)]
        if len(kept) != len(sentences):
            changed = True
        if kept or not sentences:
            out_paragraphs.append(" ".join(kept))
    new_text = "\n".join(p for p in out_paragraphs if p.strip() or not changed)
    return new_text, changed


def apply_faith_fixes(ped, faith_issues: list):
    """Remove unsupported content flagged by the fact check.

    Key terms, true/false items, and questions that contain a flagged quote are
    dropped. In the reading levels, the flagged parenthetical or sentence is
    removed, but never more than a third of the sentences (then the text is left as is).
    Returns (new_pedagogy, unresolved_count).
    """
    if not faith_issues:
        return ped, 0
    easy, very_easy = ped.easy, ped.very_easy
    summary = getattr(ped, "summary", "") or ""
    key_points = list(getattr(ped, "key_points", None) or [])
    key_terms = list(ped.key_terms)
    questions = list(ped.questions)
    true_false = list(getattr(ped, "true_false", None) or [])
    unresolved = 0
    for issue in faith_issues:
        q = _norm_quote(issue.quote)
        if not q:
            continue
        if issue.field in ("easy", "very_easy"):
            original = easy if issue.field == "easy" else very_easy
            new_text, changed = _drop_sentences(original, issue.quote)
            before = len([s for s in _SENTENCE_SPLIT.split(original) if s.strip()])
            after = len([s for s in _SENTENCE_SPLIT.split(new_text) if s.strip()])
            if changed and new_text.strip() and before - after <= max(1, before // 3):
                if issue.field == "easy":
                    easy = new_text
                else:
                    very_easy = new_text
            else:
                unresolved += 1
        elif issue.field == "summary":
            removed = False
            if summary and q in _norm_quote(summary):
                summary, _ = _drop_sentences(summary, issue.quote)
                removed = True
            kept_points = [pt for pt in key_points if q not in _norm_quote(pt)]
            if len(kept_points) != len(key_points):
                key_points = kept_points
                removed = True
            if not removed:
                unresolved += 1
        elif issue.field == "true_false":
            kept_tf = [
                tf for tf in true_false
                if q not in _norm_quote(f"{tf.statement} {tf.explanation}")
            ]
            if len(kept_tf) == len(true_false):
                unresolved += 1
            true_false = kept_tf
        elif issue.field == "key_term":
            kept = [
                t for t in key_terms
                if q not in _norm_quote(" ".join(filter(None, [t.term, t.explanation, t.example, t.context_sentence])))
            ]
            if len(kept) == len(key_terms):
                unresolved += 1
            key_terms = kept
        else:
            kept = [
                x for x in questions
                if q not in _norm_quote(" ".join(filter(None, [x.question, x.answer, x.evidence, x.hint])))
            ]
            if len(kept) == len(questions):
                unresolved += 1
            questions = kept
    return (
        ped.model_copy(
            update={
                "easy": easy,
                "very_easy": very_easy,
                "summary": summary,
                "key_points": key_points,
                "key_terms": key_terms,
                "questions": questions,
                "true_false": true_false,
            }
        ),
        unresolved,
    )
