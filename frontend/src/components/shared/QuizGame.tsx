"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Sparkles, Star, Trophy } from "lucide-react";
import type { KeyTerm } from "@/lib/api";
import { getHistory } from "@/lib/profile";
import { recordActivity } from "@/lib/activity";
import { useProfileTick } from "@/lib/useProfileSync";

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

/** Lightweight CSS/emoji confetti burst — no new npm packages. */
function ConfettiBurst() {
  const pieces = useMemo(
    () =>
      Array.from({ length: 18 }, (_, i) => ({
        id: i,
        left: Math.round(Math.random() * 100),
        delay: Math.round(Math.random() * 300),
        duration: 1400 + Math.round(Math.random() * 900),
        emoji: ["🎉", "⭐", "✨", "🎊"][i % 4],
        size: 16 + Math.round(Math.random() * 14),
      })),
    [],
  );
  return (
    <div
      className="pointer-events-none absolute inset-0 overflow-hidden"
      aria-hidden="true"
    >
      {pieces.map((p) => (
        <span
          key={p.id}
          className="quiz-confetti-piece"
          style={{
            left: `${p.left}%`,
            fontSize: `${p.size}px`,
            animationDelay: `${p.delay}ms`,
            animationDuration: `${p.duration}ms`,
          }}
        >
          {p.emoji}
        </span>
      ))}
      <style jsx>{`
        .quiz-confetti-piece {
          position: absolute;
          top: -10%;
          animation-name: quiz-confetti-fall;
          animation-timing-function: ease-in;
          animation-fill-mode: forwards;
        }
        @keyframes quiz-confetti-fall {
          0% {
            transform: translateY(0) rotate(0deg);
            opacity: 1;
          }
          100% {
            transform: translateY(420px) rotate(340deg);
            opacity: 0;
          }
        }
        @media (prefers-reduced-motion: reduce) {
          .quiz-confetti-piece {
            animation: none;
            opacity: 0;
          }
        }
      `}</style>
    </div>
  );
}

type FeedbackState = { chosen: string; correct: boolean } | null;

export default function QuizGame() {
  const [history, setHistory] = useState<ReturnType<typeof getHistory> | null>(
    null,
  );
  const tick = useProfileTick();

  useEffect(() => {
    setHistory(getHistory());
  }, [tick]);

  const pool = useMemo(
    () => (history ? collectUniqueTerms(history) : []),
    [history],
  );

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
        className="flex flex-1 items-center justify-center p-10"
        aria-busy="true"
      >
        <div className="h-16 w-16 animate-pulse rounded-blob bg-brand-100" />
      </div>
    );
  }

  // ---------- Not enough terms ----------
  if (pool.length < MIN_TERMS) {
    return (
      <section
        aria-label="Недостаточно терминов"
        className="flex flex-1 flex-col items-center justify-center gap-4 rounded-blob bg-white p-10 text-center shadow-clay-soft"
      >
        <div className="animate-float rounded-blob bg-gradient-to-br from-sunny-400 to-sunny-500 p-5 shadow-clay-sunny">
          <Sparkles className="h-9 w-9 text-ink-fixed" aria-hidden="true" />
        </div>
        <p className="text-lg font-extrabold text-ink/80">
          Пока маловато слов для квиза
        </p>
        <p className="max-w-xs text-sm font-semibold leading-relaxed text-ink/60">
          Сначала адаптируй страницу — квиз соберётся из терминов твоего
          словаря.
        </p>
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-brand-400 to-brand-600 px-6 py-3 text-base font-extrabold text-white shadow-clay transition hover:scale-105 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
        >
          <Sparkles className="h-5 w-5" aria-hidden="true" />
          Сначала адаптируй страницу
        </Link>
      </section>
    );
  }

  // ---------- Finish screen ----------
  if (finished) {
    return (
      <section
        aria-label="Результат квиза"
        className="relative flex flex-1 flex-col items-center justify-center gap-5 overflow-hidden rounded-blob bg-white p-10 text-center shadow-clay-soft"
      >
        {stars >= 2 && <ConfettiBurst />}
        <div className="rounded-blob bg-gradient-to-br from-sunny-400 to-sunny-500 p-5 shadow-clay-sunny">
          <Trophy className="h-10 w-10 text-ink-fixed" aria-hidden="true" />
        </div>
        <div
          className="flex items-center gap-2"
          role="img"
          aria-label={`${stars} из 3 звёзд`}
        >
          {[1, 2, 3].map((n) => (
            <Star
              key={n}
              className={`h-10 w-10 ${
                n <= stars
                  ? "fill-sunny-400 text-sunny-500"
                  : "fill-slate-200 text-slate-200"
              }`}
              aria-hidden="true"
            />
          ))}
        </div>
        <p className="text-2xl font-black text-ink">
          {correctCount} из {round.length}
        </p>
        <p className="max-w-xs text-sm font-semibold leading-relaxed text-ink/60">
          {stars === 3
            ? "Отлично! Ты настоящий знаток!"
            : stars === 2
              ? "Хороший результат, продолжай в том же духе!"
              : stars === 1
                ? "Неплохое начало, попробуй ещё раз!"
                : "Не расстраивайся, повтори словарь и попробуй снова!"}
        </p>
        <div className="flex w-full flex-col gap-3 sm:flex-row">
          <button
            type="button"
            onClick={() => setRoundKey((k) => k + 1)}
            className="flex-1 rounded-2xl bg-gradient-to-r from-brand-400 to-brand-600 px-6 py-3 text-base font-extrabold text-white shadow-clay transition hover:scale-105 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
          >
            Ещё раз
          </button>
          <Link
            href="/cards"
            className="flex-1 rounded-2xl bg-slate-100 px-6 py-3 text-base font-extrabold text-ink/70 transition hover:bg-slate-200 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
          >
            Назад
          </Link>
        </div>
      </section>
    );
  }

  // ---------- Question screen ----------
  const question = round[step];
  const progressPct = Math.round((step / round.length) * 100);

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
    <section
      aria-label="Квиз"
      className="flex flex-1 flex-col gap-5 rounded-blob bg-white p-6 shadow-clay-soft"
    >
      {/* ---------- Progress ---------- */}
      <div>
        <div className="mb-1.5 flex items-center justify-between text-xs font-extrabold text-ink/60">
          <span>
            Вопрос {step + 1} из {round.length}
          </span>
          <span>
            {correctCount} <Star className="inline h-3 w-3 fill-sunny-400 text-sunny-500" aria-hidden="true" />
          </span>
        </div>
        <div className="h-2.5 w-full overflow-hidden rounded-full bg-brand-50">
          <div
            className="h-full rounded-full bg-gradient-to-r from-brand-400 to-brand-600 transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>

      {/* ---------- Term ---------- */}
      <div className="flex flex-col items-center gap-2 rounded-blob bg-gradient-to-br from-brand-400 to-brand-600 px-6 py-8 text-center shadow-clay">
        <p className="text-xs font-extrabold uppercase tracking-widest text-white/90">
          Что означает это слово?
        </p>
        <p className="text-3xl font-black leading-snug text-white">
          {question.term}
        </p>
      </div>

      {/* ---------- Options ---------- */}
      <div className="flex flex-col gap-3">
        {question.options.map((option) => {
          const isChosen = feedback?.chosen === option;
          const isCorrectOption = option === question.correctExplanation;
          let stateClass =
            "bg-slate-50 text-ink/80 hover:bg-brand-50 focus-visible:ring-4 focus-visible:ring-brand-300";
          if (feedback) {
            if (isChosen && feedback.correct) {
              stateClass = "quiz-pulse-correct bg-mint-100 text-ink ring-2 ring-mint-500";
            } else if (isChosen && !feedback.correct) {
              stateClass = "quiz-shake bg-red-50 text-ink ring-2 ring-red-400";
            } else if (isCorrectOption) {
              stateClass = "bg-mint-100 text-ink ring-2 ring-mint-500";
            } else {
              stateClass = "bg-slate-50 text-ink/60";
            }
          }
          return (
            <button
              key={option}
              type="button"
              disabled={!!feedback}
              onClick={() => handleAnswer(option)}
              className={`rounded-2xl px-5 py-4 text-left text-base font-bold leading-snug shadow-clay-soft transition focus:outline-none ${stateClass}`}
            >
              {option}
            </button>
          );
        })}
      </div>

      <style jsx>{`
        .quiz-shake {
          animation: quiz-shake-kf 420ms ease-in-out;
        }
        @keyframes quiz-shake-kf {
          0%,
          100% {
            transform: translateX(0);
          }
          20% {
            transform: translateX(-8px);
          }
          40% {
            transform: translateX(8px);
          }
          60% {
            transform: translateX(-6px);
          }
          80% {
            transform: translateX(6px);
          }
        }
        .quiz-pulse-correct {
          animation: quiz-pulse-kf 420ms ease-in-out;
        }
        @keyframes quiz-pulse-kf {
          0% {
            transform: scale(1);
          }
          40% {
            transform: scale(1.04);
          }
          100% {
            transform: scale(1);
          }
        }
        @media (prefers-reduced-motion: reduce) {
          .quiz-shake,
          .quiz-pulse-correct {
            animation: none;
          }
        }
      `}</style>
    </section>
  );
}
