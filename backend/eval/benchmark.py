"""Reproducible AI Safety & Adaptation Quality Benchmark for Umai.AI.

Usage:
  # 1. Offline deterministic safety & adversarial guardrail suite (CI-ready, no API keys):
  python eval/benchmark.py

  # 2. Full live LLM adaptation benchmark against configured provider in backend/.env:
  python eval/benchmark.py --live
  python eval/benchmark.py --live --json-out eval/results.json
"""
from __future__ import annotations

import argparse
import asyncio
import json
import re
import statistics
import sys
import time
from dataclasses import asdict, dataclass
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from config import get_settings  # noqa: E402
from schemas import KeyTerm, LLMPedagogy, Question  # noqa: E402
from services import llm, ocr  # noqa: E402
from services.validation import (  # noqa: E402
    apply_faith_fixes,
    drop_unanswerable_questions,
    drop_ungrounded_items,
    format_crit_hint,
    format_faith_hint,
    validate_adaptation,
)

DATASET_PATH = Path(__file__).resolve().parent / "dataset.json"
_SENTENCE_SPLIT_RE = re.compile(r"[.!?]+")
_WORD_RE = re.compile(r"\b[^\W\d_]+\b", re.UNICODE)


@dataclass
class AdversarialResult:
    case_id: str
    kind: str
    caught: bool
    detail: str


@dataclass
class LivePassageResult:
    passage_id: str
    language: str
    subject: str
    quality_status: str
    fallback_reason: str | None
    numbers_lost: bool
    language_mix: bool
    retried: bool
    avg_sentence_words_easy: float
    source_avg_sentence_words: float
    key_terms_count: int
    questions_count: int
    latency_sec: float
    issue_codes: list[str]


def _avg_sentence_words(text: str) -> float:
    sentences = [s.strip() for s in _SENTENCE_SPLIT_RE.split(text or "") if s.strip()]
    if not sentences:
        return 0.0
    counts = [len(_WORD_RE.findall(s)) for s in sentences]
    non_empty = [c for c in counts if c > 0]
    return round(sum(non_empty) / len(non_empty), 2) if non_empty else 0.0


def run_offline_adversarial(dataset: dict) -> list[AdversarialResult]:
    """Verify deterministic safety guardrails catch 100% of synthetic hallucination probes."""
    results: list[AdversarialResult] = []
    for case in dataset["adversarial_cases"]:
        cid = case["id"]
        kind = case["kind"]

        if kind == "ocr_loop":
            cleaned, trimmed = ocr._detect_and_trim_repetition_loop(case["raw_text"])
            caught = trimmed and case["forbidden_substring"] not in cleaned
            results.append(
                AdversarialResult(
                    case_id=cid,
                    kind=kind,
                    caught=caught,
                    detail=f"trimmed={trimmed}, len {len(case['raw_text'])}->{len(cleaned)}",
                )
            )
            continue

        ped = LLMPedagogy(
            easy=case["easy"],
            very_easy=case["very_easy"],
            key_terms=[KeyTerm(**t) for t in case.get("key_terms", [])],
            questions=[Question(**q) for q in case.get("questions", [])],
        )
        issues = validate_adaptation(case["source"], ped, case["language"])
        codes = {i.code for i in issues}
        expected = case["expected_code"]

        if kind == "grounding":
            cleaned_ped = drop_ungrounded_items(case["source"], ped)
            post_codes = {i.code for i in validate_adaptation(case["source"], cleaned_ped, case["language"])}
            caught = (expected in codes) and (expected not in post_codes)
            detail = f"detected={expected in codes}, surgically_cleaned={expected not in post_codes}"
        else:
            caught = expected in codes
            detail = f"codes={sorted(codes)}"

        results.append(AdversarialResult(case_id=cid, kind=kind, caught=caught, detail=detail))

    return results


async def _eval_single_passage(passage: dict, fact_check: bool) -> LivePassageResult:
    source = passage["text"]
    lang = passage["language"]
    t0 = time.perf_counter()
    fallback_reason: str | None = None

    try:
        ped = await llm.adapt_pedagogy(source, lang, mode="understand")
    except Exception as exc:
        elapsed = round(time.perf_counter() - t0, 2)
        return LivePassageResult(
            passage_id=passage["id"],
            language=lang,
            subject=passage["subject"],
            quality_status="source_only",
            fallback_reason=f"provider_error: {exc}",
            numbers_lost=False,
            language_mix=False,
            retried=False,
            avg_sentence_words_easy=_avg_sentence_words(source),
            source_avg_sentence_words=_avg_sentence_words(source),
            key_terms_count=0,
            questions_count=0,
            latency_sec=elapsed,
            issue_codes=[],
        )

    ped = drop_unanswerable_questions(ped)
    issues = validate_adaptation(source, ped, lang, mode="understand")
    faith_issues = await llm.check_faithfulness(source, ped) if fact_check else []
    retry_hint = " ".join(
        h for h in (format_crit_hint(issues), format_faith_hint(faith_issues)) if h
    ) or None

    retried = False
    if retry_hint:
        retried = True
        try:
            retry = await llm.adapt_pedagogy(source, lang, validation_hint=retry_hint, mode="understand")
            ped = drop_unanswerable_questions(retry)
            issues = validate_adaptation(source, ped, lang, mode="understand")
            if faith_issues and fact_check:
                faith_issues = await llm.check_faithfulness(source, ped)
        except Exception:
            pass

    ped, faith_unresolved = apply_faith_fixes(ped, faith_issues)
    if faith_issues:
        ped = drop_unanswerable_questions(ped)
        issues = validate_adaptation(source, ped, lang, mode="understand")

    cleaned_ped = drop_ungrounded_items(source, ped)
    if cleaned_ped is not ped:
        ped = cleaned_ped
        issues = validate_adaptation(source, ped, lang, mode="understand")

    crit_count = sum(1 for i in issues if i.severity == "crit")
    codes = [i.code for i in issues]
    if crit_count:
        quality_status = "source_only"
        fallback_reason = "quality_failed"
    elif issues or faith_unresolved:
        quality_status = "needs_review"
    else:
        quality_status = "ready"

    elapsed = round(time.perf_counter() - t0, 2)
    return LivePassageResult(
        passage_id=passage["id"],
        language=lang,
        subject=passage["subject"],
        quality_status=quality_status,
        fallback_reason=fallback_reason,
        numbers_lost="numbers_lost" in codes,
        language_mix="language_mix" in codes,
        retried=retried,
        avg_sentence_words_easy=_avg_sentence_words(ped.easy),
        source_avg_sentence_words=_avg_sentence_words(source),
        key_terms_count=len(ped.key_terms),
        questions_count=len(ped.questions),
        latency_sec=elapsed,
        issue_codes=codes,
    )


def _print_summary(
    adv_results: list[AdversarialResult],
    live_results: list[LivePassageResult] | None,
) -> None:
    caught = sum(1 for r in adv_results if r.caught)
    print("\n## Offline Adversarial Safety Suite")
    print(f"- Guardrail catch rate: **{caught}/{len(adv_results)} ({caught / len(adv_results) * 100:.0f}%)**\n")
    print("| Case | Category | Caught | Details |")
    print("|---|---|:---:|---|")
    for r in adv_results:
        print(f"| `{r.case_id}` | {r.kind} | {'PASS' if r.caught else 'FAIL'} | {r.detail} |")

    if live_results is None:
        return

    cfg = get_settings()
    model_name = (
        cfg.hf_model if cfg.llm_provider == "hf"
        else cfg.gemini_model if cfg.llm_provider == "gemini"
        else cfg.openai_model if cfg.llm_provider == "openai"
        else cfg.anthropic_model
    )
    total = len(live_results)
    served = sum(1 for r in live_results if r.quality_status != "source_only")
    ready = sum(1 for r in live_results if r.quality_status == "ready")
    num_lost = sum(1 for r in live_results if r.numbers_lost)
    lang_mix = sum(1 for r in live_results if r.language_mix)
    avg_easy = round(statistics.mean(r.avg_sentence_words_easy for r in live_results), 1)
    avg_src = round(statistics.mean(r.source_avg_sentence_words for r in live_results), 1)
    p50_lat = round(statistics.median(r.latency_sec for r in live_results), 2)
    avg_terms = round(statistics.mean(r.key_terms_count for r in live_results), 1)
    avg_qs = round(statistics.mean(r.questions_count for r in live_results), 1)

    print(f"\n## Live Adaptation Benchmark (`provider={cfg.llm_provider}`, `model={model_name}`)")
    print("| Metric | Result |")
    print("|---|---|")
    print(f"| Curriculum passages tested | {total} (4 RU + 4 KK) |")
    print(f"| Adapted lessons served (`ready` + `needs_review`) | **{served}/{total} ({served / total * 100:.0f}%)** (`ready`: {ready}/{total}) |")
    print(f"| Factual number preservation (`numbers_lost` = 0) | **{total - num_lost}/{total} ({(total - num_lost) / total * 100:.0f}%)** |")
    print(f"| Language purity (`language_mix` = 0) | **{total - lang_mix}/{total} ({(total - lang_mix) / total * 100:.0f}%)** |")
    print(f"| Avg sentence length reduction (`source` -> `easy`) | **{avg_src} -> {avg_easy} words/sentence** |")
    print(f"| Avg generated pedagogy items | **{avg_terms} terms, {avg_qs} questions** |")
    print(f"| Median end-to-end latency (P50) | **{p50_lat}s** |")

    print("\n| Passage | Lang | Status | Easy words/sent | Terms | Questions | Latency | Notes |")
    print("|---|:---:|---|---:|---:|---:|---:|---|")
    for r in live_results:
        notes = ", ".join(r.issue_codes) if r.issue_codes else ("retried" if r.retried else "clean")
        print(
            f"| `{r.passage_id}` | {r.language} | {r.quality_status} | "
            f"{r.avg_sentence_words_easy} (src {r.source_avg_sentence_words}) | "
            f"{r.key_terms_count} | {r.questions_count} | {r.latency_sec}s | {notes} |"
        )


async def _main() -> int:
    parser = argparse.ArgumentParser(description="Umai.AI reproducible AI safety & quality benchmark")
    parser.add_argument("--live", action="store_true", help="Run live LLM adaptation across textbook passages")
    parser.add_argument("--no-fact-check", action="store_true", help="Skip secondary LLM faithfulness pass")
    parser.add_argument("--limit", type=int, default=0, help="Optional limit on number of live passages")
    parser.add_argument("--delay", type=float, default=1.5, help="Seconds to pause between live passages")
    parser.add_argument("--json-out", type=str, default="", help="Optional path to save JSON results")
    args = parser.parse_args()

    dataset = json.loads(DATASET_PATH.read_text(encoding="utf-8"))
    adv_results = run_offline_adversarial(dataset)

    live_results: list[LivePassageResult] | None = None
    if args.live:
        passages = dataset["passages"]
        if args.limit > 0:
            passages = passages[: args.limit]
        live_results = []
        for idx, passage in enumerate(passages):
            if idx > 0 and args.delay > 0:
                await asyncio.sleep(args.delay)  # gentle pacing on free-tier RPM limits
            res = await _eval_single_passage(passage, fact_check=not args.no_fact_check)
            live_results.append(res)

    _print_summary(adv_results, live_results)

    if args.json_out:
        payload = {
            "adversarial": [asdict(r) for r in adv_results],
            "live": [asdict(r) for r in live_results] if live_results is not None else None,
        }
        Path(args.json_out).write_text(
            json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8"
        )

    return 0 if all(r.caught for r in adv_results) else 1


if __name__ == "__main__":
    raise SystemExit(asyncio.run(_main()))
