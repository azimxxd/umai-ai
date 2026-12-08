"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Camera, Check, Layers, X } from "@/components/icons";
import { useLang } from "@/lib/i18n";
import type { KeyTerm } from "@/lib/api";
import { getHistory } from "@/lib/profile";
import { recordActivity } from "@/lib/activity";
import { useProfileTick } from "@/lib/useProfileSync";
import GameResult from "./GameResult";

const MIN_TERMS = 4;
const MAX_QUESTIONS = 10;
const OPTIONS_PER_QUESTION = 3;

interface Question {
  term: string;
  correctExplanation: string;
  options: string[];
}

/** Fisher-Yates shuffle, returns a new array. */
function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/** All key_terms across all history entries, deduped by term (first wins). */
function collectUniqueTerms(history: ReturnType<typeof getHistory>): KeyTerm[] {
  const seen = new Set<string>();
  const terms: KeyTerm[] = [];
  for (const entry of history) {
    for (const kt of entry.result.key_terms ?? []) {
      if (!kt.term || seen.has(kt.term)) continue;
      seen.add(kt.term);
      terms.push(kt);
    }
  }
  return terms;
}

/** Build a round of questions from the term pool. */
function buildRound(pool: KeyTerm[]): Question[] {
  const shuffledPool = shuffle(pool);
  const roundSize = Math.min(MAX_QUESTIONS, shuffledPool.length);
  const roundTerms = shuffledPool.slice(0, roundSize);

  return roundTerms.map((target) => {
    const others = shuffle(
      pool.filter((kt) => kt.term !== target.term),
    ).slice(0, OPTIONS_PER_QUESTION - 1);
    const options = shuffle([
      target.explanation,
      ...others.map((o) => o.explanation),
    ]);
    return { term: target.term, correctExplanation: target.explanation, options };
  });
}

function starsFor(correct: number, total: number): 0 | 1 | 2 | 3 {
  if (total === 0 || correct === 0) return 0;
  const pct = correct / total;
  if (pct >= 0.9) return 3;
  if (pct >= 0.6) return 2;
  return 1;
}

type FeedbackState = { chosen: string; correct: boolean } | null;

export default function QuizGame() {
  const { t } = useLang();
  const [history, setHistory] = useState<ReturnType<typeof getHistory> | null>(
    null,
  );
  const tick = useProfileTick();

  useEffect(() => {
    setHistory(getHistory());
  }, [tick]);

  // recordActivity (on finish) dispatches the same "profile-updated" event
  // that drives `tick`, so history gets re-fetched right as the finish
  // screen appears. getHistory() always returns a fresh array, so without
  // this content check every finish would immediately rebuild `pool` (new
  // reference) → rebuild `round` → the reset effect below would wipe the
  // finish screen the instant it showed. Keep the same pool reference when
  // the terms haven't actually changed so a truly new round only starts
  // from new data or "Ещё раз".
  const poolRef = useRef<KeyTerm[]>([]);
  const pool = useMemo(() => {
    const next = history ? collectUniqueTerms(history) : [];
    const prev = poolRef.current;
    const unchanged =
      prev.length === next.length &&
      prev.every(
        (p, i) => p.term === next[i].term && p.explanation === next[i].explanation,
      );
    if (unchanged) return prev;
    poolRef.current = next;
    return next;
  }, [history]);

  // Round is (re)built once we know the pool has enough terms; "roundKey"
  // lets "Ещё раз" force a fresh shuffled round without remounting the page.
  const [roundKey, setRoundKey] = useState(0);
  const round = useMemo(
    () => (pool.length >= MIN_TERMS ? buildRound(pool) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pool, roundKey],
  );

  const [step, setStep] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [feedback, setFeedback] = useState<FeedbackState>(null);
  const [finished, setFinished] = useState(false);
  const [recorded, setRecorded] = useState(false);

  // Reset progress whenever a fresh round is built (new round or new data).
  useEffect(() => {
    setStep(0);
    setCorrectCount(0);
    setFeedback(null);
    setFinished(false);
    setRecorded(false);
  }, [round]);

  const stars = starsFor(correctCount, round.length);

  useEffect(() => {
    if (finished && !recorded) {
      recordActivity("quiz", { stars });
      setRecorded(true);
    }
  }, [finished, recorded, stars]);

  // ---------- Loading ----------
  if (history === null) {
    return (
      <div
        className="space-y-4 rounded-blob bg-white p-4 sm:p-6"
        aria-busy="true"
      >
        <div aria-hidden="true" className="h-3 w-24 rounded bg-brand-100" />
        <div aria-hidden="true" className="h-24 rounded-2xl bg-brand-100" />
        {[0, 1, 2].map((i) => <div key={i} aria-hidden="true" className="h-12 rounded-xl bg-brand-50" />)}
      </div>
    );
  }

  // ---------- Not enough terms ----------
  if (pool.length < MIN_TERMS) {
    return (
      <section
        aria-label={t("cards.quiz.empty.title")}
        className="flex flex-col items-center gap-4 rounded-blob bg-white p-6 sm:p-10 text-center shadow-clay-soft"
      >
        <div className="rounded-blob bg-sunny-100 p-6 shadow-clay-soft">
          <Layers className="h-8 w-8 text-ink" aria-hidden="true" />
        </div>
        <h2 className="heading-5 text-ink">
          {t("cards.quiz.empty.title")}
        </h2>
        <p className="max-w-xs body-3 text-ink/70">
          {t("cards.quiz.empty.body")}
        </p>
        <Link
          href="/dashboard"
          className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-brand-500 px-4 py-2 button-md text-white shadow-clay motion-safe:transition-transform hover:opacity-90 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 motion-safe:active:scale-[0.98] hover:bg-brand-600"
        >
          <Camera className="h-5 w-5" aria-hidden="true" />
          {t("home.action.capturePage")}
        </Link>
      </section>
    );
  }

  // ---------- Finish screen ----------
  if (finished) {
    return (
      <GameResult
        stars={stars}
        onRepeat={() => setRoundKey((k) => k + 1)}
        exitHref="/cards"
        labels={{
          title: t("cards.quiz.score", { n: correctCount, total: round.length }),
          body: stars === 0 ? t("cards.quiz.retryHint") : undefined,
        }}
      />
    );
  }

  // ---------- Question screen ----------
  const question = round[step];
  const progressLabel = t("cards.quiz.progress", { n: step + 1, total: round.length });

  function handleAnswer(option: string) {
    if (feedback) return; // already answered, waiting for "next"
    const correct = option === question.correctExplanation;
    if (correct) setCorrectCount((c) => c + 1);
    setFeedback({ chosen: option, correct });
    window.setTimeout(() => {
      setFeedback(null);
      setStep((s) => {
        const next = s + 1;
        if (next >= round.length) {
          setFinished(true);
          return s;
        }
        return next;
      });
    }, 1100);
  }

  return (
    <section aria-label={t("cards.quiz.title")} className="flex flex-col gap-4 rounded-blob bg-white p-4 shadow-clay-soft sm:p-6">
      <div className="space-y-2">
        <p className="caption-1 text-ink/70" aria-live="polite">{progressLabel}</p>
        <div
          role="progressbar"
          aria-label={progressLabel}
          aria-valuenow={step}
          aria-valuemax={round.length}
          className="h-2 overflow-hidden rounded-full bg-brand-100"
        >
          <div className="h-full rounded-full bg-brand-500" style={{ width: `${(step / round.length) * 100}%` }} />
        </div>
      </div>

      <div className="space-y-2 rounded-2xl bg-brand-50 p-4 text-center sm:p-6">
        <p className="body-3 text-ink/70">{t("cards.quiz.question")}</p>
        <h2 className="heading-4 break-words text-ink">{question.term}</h2>
      </div>

      <div className="flex flex-col gap-3">
        {question.options.map((option, index) => {
          const isCorrect = !!feedback && option === question.correctExplanation;
          const isIncorrect = feedback?.chosen === option && !feedback.correct;
          const stateClass = isCorrect
            ? "border-mint-400 bg-mint-50 text-mint-700"
            : isIncorrect
              ? "border-coral-300 bg-coral-50 text-coral-600"
              : "border-brand-200 bg-white text-ink enabled:hover:bg-brand-50";

          return (
            <button
              key={index}
              type="button"
              disabled={!!feedback}
              onClick={() => handleAnswer(option)}
              className={`flex min-h-12 items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left button-md motion-safe:transition-transform motion-safe:enabled:active:scale-[0.98] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 ${stateClass}`}
            >
              <span className="min-w-0 break-words">{option}</span>
              {isCorrect && <Check className="h-5 w-5 shrink-0" />}
              {isIncorrect && <X className="h-5 w-5 shrink-0" />}
            </button>
          );
        })}
        <p role="status" className="sr-only">
          {feedback && (feedback.correct ? t("cards.quiz.correct") : question.correctExplanation)}
        </p>
      </div>
    </section>
  );
}
