"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { CheckCircle2, Layers, RotateCcw, Sparkles, Volume2 } from "lucide-react";
import { API_URL, ApiError, type Flashcard } from "@/lib/api";
import { getHistory, recordFlip, type HistoryEntry } from "@/lib/profile";
import { recordActivity } from "@/lib/activity";
import { postTTS } from "@/lib/reading";

interface QueueCard {
  /** Stable key: index into the deduped source list, not the queue position. */
  id: number;
  question: string;
  answer: string;
  language: string;
}

/** Fisher-Yates, so every run gets a fresh shuffle. */
function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/** All flashcards across history, deduped by question text (first occurrence wins). */
function collectFlashcards(history: HistoryEntry[]): QueueCard[] {
  const seen = new Set<string>();
  const out: QueueCard[] = [];
  let id = 0;
  for (const entry of history) {
    const cards: Flashcard[] = entry.result.flashcards ?? [];
    for (const card of cards) {
      const key = card.question.trim().toLowerCase();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      out.push({
        id: id++,
        question: card.question,
        answer: card.answer,
        language: entry.language || "ru",
      });
    }
  }
  return out;
}

const CONFETTI_EMOJI = ["🎉", "✨", "🎊", "⭐", "🥳", "🌟"];

function ConfettiBurst() {
  const pieces = useMemo(
    () =>
      Array.from({ length: 24 }, (_, i) => ({
        emoji: CONFETTI_EMOJI[i % CONFETTI_EMOJI.length],
        left: Math.random() * 100,
        delay: Math.random() * 0.4,
        duration: 1.6 + Math.random() * 1.2,
        size: 1.1 + Math.random() * 1.2,
        rotate: Math.random() * 360,
      })),
    [],
  );
  return (
    <div
      className="pointer-events-none absolute inset-0 overflow-hidden rounded-blob"
      aria-hidden="true"
    >
      {pieces.map((p, i) => (
        <span
          key={i}
          className="absolute top-0 animate-[confetti-fall_var(--dur)_ease-in_var(--delay)_forwards]"
          style={
            {
              left: `${p.left}%`,
              fontSize: `${p.size}rem`,
              "--dur": `${p.duration}s`,
              "--delay": `${p.delay}s`,
              transform: `rotate(${p.rotate}deg)`,
              opacity: 0,
            } as React.CSSProperties
          }
        >
          {p.emoji}
        </span>
      ))}
      <style jsx>{`
        @keyframes confetti-fall {
          0% {
            transform: translateY(-10%) rotate(0deg);
            opacity: 1;
          }
          100% {
            transform: translateY(420%) rotate(360deg);
            opacity: 0;
          }
        }
      `}</style>
    </div>
  );
}

type VoiceState = "idle" | "loading" | "ready" | "error" | "guest";

export default function PracticeGame() {
  const [history] = useState<HistoryEntry[] | null>(() =>
    typeof window === "undefined" ? null : getHistory(),
  );
  const allCards = useMemo(
    () => (history ? collectFlashcards(history) : []),
    [history],
  );
  const total = allCards.length;

  const [queue, setQueue] = useState<QueueCard[] | null>(null);
  const [firstTryCorrect, setFirstTryCorrect] = useState<Set<number>>(new Set());
  const [flipped, setFlipped] = useState(false);
  const [finished, setFinished] = useState(false);
  const flippedCountedRef = useRef<Set<number>>(new Set());
  const finishRecordedRef = useRef(false);

  const [voiceState, setVoiceState] = useState<VoiceState>("idle");
  const audioCacheRef = useRef<Map<string, string>>(new Map());
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const startRun = useCallback(() => {
    setQueue(shuffle(allCards));
    setFirstTryCorrect(new Set());
    setFlipped(false);
    setFinished(false);
    flippedCountedRef.current = new Set();
    finishRecordedRef.current = false;
    setVoiceState("idle");
  }, [allCards]);

  // Lazily start the run once cards are known (avoids starting with an empty queue).
  if (queue === null && total > 0) {
    startRun();
  }

  const current = queue && queue.length > 0 ? queue[0] : null;
  const uniqueRemaining = queue
    ? new Set(queue.map((c) => c.id)).size
    : 0;
  const doneCount = total - uniqueRemaining;

  const handleFlip = () => {
    if (!current) return;
    if (!flippedCountedRef.current.has(current.id)) {
      flippedCountedRef.current.add(current.id);
      recordFlip();
    }
    setFlipped((f) => !f);
  };

  const advance = (knewIt: boolean) => {
    if (!current || !queue) return;

    if (knewIt) {
      // "First try" = «Ещё раз» was never pressed for this card (see the
      // else-branch below, which removes it from this set).
      setFirstTryCorrect((prev) => {
        if (prev.has(current.id)) return prev;
        return new Set(prev).add(current.id);
      });
      const rest = queue.slice(1).filter((c) => c.id !== current.id);
      setQueue(rest);
      if (rest.length === 0) {
        setFinished(true);
      }
    } else {
      // "Ещё раз" — send to the end of the queue, drop first-try credit.
      setFirstTryCorrect((prev) => {
        if (!prev.has(current.id)) return prev;
        const next = new Set(prev);
        next.delete(current.id);
        return next;
      });
      const rest = [...queue.slice(1), current];
      setQueue(rest);
    }
    setFlipped(false);
  };

  if (finished && !finishRecordedRef.current) {
    finishRecordedRef.current = true;
    recordActivity("practice");
  }

  const playVoice = async () => {
    if (!current) return;
    const cacheKey = current.question;
    const cached = audioCacheRef.current.get(cacheKey);
    if (cached) {
      if (audioRef.current) {
        audioRef.current.src = cached;
        void audioRef.current.play().catch(() => {});
      }
      return;
    }
    setVoiceState("loading");
    try {
      const result = await postTTS(current.question, current.language || "ru");
      const fullUrl = `${API_URL}${result.audio_url}`;
      audioCacheRef.current.set(cacheKey, fullUrl);
      setVoiceState("ready");
      if (audioRef.current) {
        audioRef.current.src = fullUrl;
        void audioRef.current.play().catch(() => {});
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setVoiceState("guest");
      } else {
        setVoiceState("error");
      }
    }
  };

  // ---------- loading ----------
  if (history === null) {
    return (
      <div
        className="mx-auto flex max-w-xl flex-1 items-center justify-center p-6"
        aria-busy="true"
      >
        <div className="h-56 w-full animate-pulse rounded-blob bg-brand-100" />
      </div>
    );
  }

  // ---------- empty state ----------
  if (total === 0) {
    return (
      <div className="mx-auto flex max-w-xl flex-1 flex-col items-center justify-center gap-4 p-6 text-center">
        <div className="animate-float rounded-blob bg-gradient-to-br from-sunny-400 to-sunny-500 p-6 shadow-clay-sunny">
          <Layers className="h-10 w-10 text-ink-fixed" aria-hidden="true" />
        </div>
        <p className="text-xl font-extrabold text-ink/80">
          Пока нечего повторять
        </p>
        <p className="max-w-xs text-sm font-semibold leading-relaxed text-ink/60">
          Сначала адаптируй страницу учебника — и здесь появятся карточки для
          тренировки.
        </p>
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-brand-400 to-brand-600 px-6 py-3 text-base font-extrabold text-white shadow-clay transition hover:scale-105 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
        >
          <Sparkles className="h-5 w-5" aria-hidden="true" />
          Сначала адаптируй страницу
        </Link>
      </div>
    );
  }

  // ---------- finish screen ----------
  if (finished) {
    return (
      <div className="mx-auto flex w-full max-w-xl flex-1 flex-col items-center justify-center gap-6 p-6 text-center">
        <div className="relative w-full overflow-hidden rounded-blob bg-gradient-to-br from-brand-400 to-brand-600 p-8 shadow-clay">
          <ConfettiBurst />
          <p className="text-5xl">🏆</p>
          <p className="mt-3 text-2xl font-black text-white">Готово!</p>
          <p className="mt-2 text-lg font-extrabold text-white/90">
            {firstTryCorrect.size} из {total} с первого раза
          </p>
        </div>
        <div className="flex w-full flex-col gap-3 sm:flex-row">
          <button
            type="button"
            onClick={startRun}
            className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-mint-400 to-sky-500 px-6 py-4 text-base font-extrabold text-white shadow-clay-soft transition hover:scale-105 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
          >
            <RotateCcw className="h-5 w-5" aria-hidden="true" />
            Ещё раз
          </button>
          <Link
            href="/cards"
            className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-white px-6 py-4 text-base font-extrabold text-ink shadow-clay-soft transition hover:scale-105 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
          >
            Назад
          </Link>
        </div>
      </div>
    );
  }

  // ---------- active run ----------
  if (!current) {
    return (
      <div
        className="mx-auto flex max-w-xl flex-1 items-center justify-center p-6"
        aria-busy="true"
      >
        <div className="h-56 w-full animate-pulse rounded-blob bg-brand-100" />
      </div>
    );
  }

  const progressPct = total > 0 ? Math.round((doneCount / total) * 100) : 0;
  const voiceDisabled = voiceState === "loading";
  const voiceTitle =
    voiceState === "guest"
      ? "Озвучка доступна после входа в аккаунт"
      : voiceState === "error"
        ? "Не удалось озвучить, попробуй ещё раз"
        : "Озвучить вопрос";

  return (
    <div className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-5 p-4 sm:p-6">
      {/* ---------- progress ---------- */}
      <div>
        <div className="mb-2 flex items-center justify-between text-sm font-extrabold text-ink/60">
          <span>Осталось {uniqueRemaining} из {total}</span>
          <span>{progressPct}%</span>
        </div>
        <div
          role="progressbar"
          aria-valuenow={progressPct}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Прогресс повторения"
          className="h-3 w-full overflow-hidden rounded-full bg-white shadow-clay-soft"
        >
          <div
            className="h-full rounded-full bg-gradient-to-r from-mint-400 to-sky-500 transition-all duration-500"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>

      {/* ---------- card ---------- */}
      <div className="relative flex flex-1 flex-col items-center justify-center gap-5 py-4">
        <button
          type="button"
          onClick={playVoice}
          disabled={voiceDisabled}
          title={voiceTitle}
          aria-label={voiceTitle}
          className={`absolute right-0 top-0 z-10 rounded-2xl p-3 shadow-clay-soft transition focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 ${
            voiceState === "guest"
              ? "cursor-not-allowed bg-white/60 text-ink/60"
              : "bg-white text-brand-600 hover:scale-110"
          } ${voiceDisabled ? "animate-pulse" : ""}`}
        >
          <Volume2 className="h-5 w-5" aria-hidden="true" />
        </button>

        <button
          type="button"
          aria-pressed={flipped}
          aria-label={`Карточка: ${flipped ? "ответ" : "вопрос"}. Нажмите, чтобы перевернуть.`}
          onClick={handleFlip}
          className={`flip-card h-64 w-full max-w-md text-left focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 ${
            flipped ? "flipped" : ""
          }`}
        >
          <div className="flip-card-inner relative h-full w-full">
            <div className="flip-card-face absolute inset-0 flex flex-col justify-between rounded-blob bg-gradient-to-br from-brand-400 to-brand-600 p-6 shadow-clay">
              <p className="text-xs font-extrabold uppercase tracking-widest text-white/90">
                Вопрос
              </p>
              <p className="text-xl font-extrabold leading-snug text-white">
                {current.question}
              </p>
              <p className="text-xs font-bold text-white/90">
                Нажми, чтобы увидеть ответ
              </p>
            </div>
            <div className="flip-card-face flip-card-back absolute inset-0 flex flex-col justify-between rounded-blob bg-gradient-to-br from-sunny-400 to-sunny-500 p-6 shadow-clay-sunny">
              <p className="text-xs font-extrabold uppercase tracking-widest text-ink-fixed/60">
                Ответ
              </p>
              <p className="text-xl font-extrabold leading-snug text-ink-fixed">
                {current.answer}
              </p>
              <p className="text-xs font-bold text-ink-fixed/60">
                Нажми, чтобы вернуться
              </p>
            </div>
          </div>
        </button>

        {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
        <audio ref={audioRef} className="hidden" />
      </div>

      {/* ---------- answer buttons ---------- */}
      <div className="flex gap-3">
        <button
          type="button"
          onClick={() => advance(false)}
          className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-white px-4 py-4 text-base font-extrabold text-ink shadow-clay-soft transition hover:scale-105 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
        >
          <RotateCcw className="h-5 w-5" aria-hidden="true" />
          Ещё раз
        </button>
        <button
          type="button"
          onClick={() => advance(true)}
          className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-mint-400 to-sky-500 px-4 py-4 text-base font-extrabold text-white shadow-clay-soft transition hover:scale-105 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
        >
          <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
          Знаю
        </button>
      </div>
    </div>
  );
}
