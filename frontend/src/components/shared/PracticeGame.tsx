"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Camera, CheckCircle2, Layers, RotateCcw, Volume2 } from "@/components/icons";
import { useLang } from "@/lib/i18n";
import { API_URL, ApiError, type Flashcard } from "@/lib/api";
import { getHistory, recordFlip, type HistoryEntry } from "@/lib/profile";
import { recordActivity } from "@/lib/activity";
import { postTTS } from "@/lib/reading";
import GameResult from "./GameResult";
import { FlipCardButton } from "./FlipCard";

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

type VoiceState = "idle" | "loading" | "ready" | "error" | "guest";

export default function PracticeGame() {
  const { t } = useLang();
  const [history, setHistory] = useState<HistoryEntry[] | null>(null);
  useEffect(() => setHistory(getHistory()), []);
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

  if (history === null || (total > 0 && !current && !finished)) {
    return (
      <div
        className="space-y-4 rounded-blob bg-white p-4 sm:p-6"
        aria-busy="true"
      >
        <div aria-hidden="true" className="h-3 w-24 rounded bg-brand-100" />
        <div aria-hidden="true" className="h-48 w-full rounded-2xl bg-brand-50" />
        <div aria-hidden="true" className="h-12 rounded-xl bg-brand-100" />
      </div>
    );
  }

  // ---------- empty state ----------
  if (total === 0) {
    return (
      <div className="flex flex-col items-center gap-4 rounded-blob bg-white p-6 sm:p-10 text-center">
        <div className="rounded-blob bg-sunny-100 p-6 shadow-clay-soft">
          <Layers className="h-10 w-10 text-ink" aria-hidden="true" />
        </div>
        <h2 className="heading-5 text-ink">{t("cards.practice.empty.title")}</h2>
        <p className="max-w-xs body-3 text-ink/70">
          {t("cards.practice.empty.body")}
        </p>
        <Link
          href="/dashboard"
          className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-brand-500 px-4 py-2 button-md text-white shadow-clay motion-safe:transition-transform hover:opacity-90 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 motion-safe:active:scale-[0.98] hover:bg-brand-600"
        >
          <Camera className="h-5 w-5" aria-hidden="true" />
          {t("home.action.capturePage")}
        </Link>
      </div>
    );
  }

  // ---------- finish screen ----------
  if (finished) {
    return (
      <GameResult
        onRepeat={startRun}
        exitHref="/cards"
        labels={{
          title: t("cards.practice.done"),
          body: t("cards.practice.firstTry", { n: firstTryCorrect.size, total }),
        }}
      />
    );
  }

  // ---------- active run ----------
  if (!current) return null;

  const progressPct = total > 0 ? Math.round((doneCount / total) * 100) : 0;
  const voiceDisabled = voiceState === "loading";
  const voiceTitle =
    voiceState === "guest"
      ? t("cards.voice.guest")
      : voiceState === "error"
        ? t("cards.voice.error")
        : t("cards.voice.play");

  return (
    <section className="flex flex-col gap-4 rounded-blob bg-white p-4 shadow-clay-soft sm:p-6">
      <div className="space-y-2">
        <p className="caption-1 text-ink/70" aria-live="polite">{t("cards.practice.left", { n: uniqueRemaining, total })}</p>
        <div
          role="progressbar"
          aria-valuenow={doneCount}
          aria-valuemax={total}
          aria-label={t("cards.practice.progress")}
          className="h-2 overflow-hidden rounded-full bg-brand-100"
        >
          <div className="h-full rounded-full bg-brand-500" style={{ width: `${progressPct}%` }} />
        </div>
      </div>

      <div className="rounded-2xl border border-brand-200 p-2">
        <FlipCardButton card={current} flipped={flipped} onFlip={handleFlip} />
      </div>
      <button
        type="button"
        onClick={playVoice}
        disabled={voiceDisabled}
        aria-busy={voiceDisabled}
        className="flex min-h-12 items-center justify-center gap-2 self-center rounded-xl bg-sky-50 px-4 py-2 button-md text-ink motion-safe:transition-transform hover:bg-sky-100 motion-safe:active:scale-[0.98] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 disabled:cursor-not-allowed disabled:opacity-60"
      >
        <Volume2 className="h-5 w-5 shrink-0" />
        {t("cards.voice.play")}
      </button>
      {(voiceState === "guest" || voiceState === "error") && (
        <p role="status" className="body-6 text-center text-ink/70">{voiceTitle}</p>
      )}
      {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
      <audio ref={audioRef} className="hidden" />

      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => advance(false)}
          className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-brand-50 px-3 py-2 button-md text-brand-700 motion-safe:transition-transform hover:bg-brand-100 motion-safe:active:scale-[0.98] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
        >
          <RotateCcw className="h-5 w-5 shrink-0" />
          {t("cards.practice.again")}
        </button>
        <button
          type="button"
          onClick={() => advance(true)}
          className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-brand-500 px-3 py-2 button-md text-white motion-safe:transition-transform hover:bg-brand-600 motion-safe:active:scale-[0.98] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
        >
          <CheckCircle2 className="h-5 w-5 shrink-0" />
          {t("cards.practice.know")}
        </button>
      </div>
    </section>
  );
}
