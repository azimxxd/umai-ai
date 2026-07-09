"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, Loader2, RotateCcw, Volume2 } from "lucide-react";
import { API_URL, ApiError } from "@/lib/api";
import { useLang } from "@/lib/i18n";
import {
  postWordDrill,
  type WordDrillResult,
  type WordDrillWord,
} from "@/lib/reading";

type LoadState = "loading" | "ready" | "empty" | "error";

function cacheKey(adaptationId: string): string {
  return `umai.wordDrill:${adaptationId}`;
}

function isWordDrillWord(value: unknown): value is WordDrillWord {
  if (!value || typeof value !== "object") return false;
  const word = value as Partial<WordDrillWord>;
  return (
    typeof word.word === "string" &&
    Array.isArray(word.syllables) &&
    word.syllables.every((part) => typeof part === "string") &&
    typeof word.phrase === "string" &&
    typeof word.audio_url === "string"
  );
}

function isWordDrillResult(value: unknown): value is WordDrillResult {
  if (!value || typeof value !== "object") return false;
  const result = value as Partial<WordDrillResult>;
  return Array.isArray(result.words) && result.words.every(isWordDrillWord);
}

function readCached(adaptationId: string): WordDrillResult | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(cacheKey(adaptationId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    return isWordDrillResult(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function writeCached(adaptationId: string, result: WordDrillResult): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(cacheKey(adaptationId), JSON.stringify(result));
  } catch {
    // Drill cache is only an optimization; storage failures should not block practice.
  }
}

function audioSrc(audioUrl: string): string {
  return /^https?:\/\//.test(audioUrl) ? audioUrl : `${API_URL}${audioUrl}`;
}

export default function WordDrill({
  adaptationId,
  text,
  language,
  onStartReading,
}: {
  adaptationId: string;
  text: string;
  language: string;
  onStartReading: () => void;
}) {
  const { t } = useLang();
  const [state, setState] = useState<LoadState>("loading");
  const [words, setWords] = useState<WordDrillWord[]>([]);
  const [index, setIndex] = useState(0);
  const [activeSyllable, setActiveSyllable] = useState<number | null>(null);
  const [errorKey, setErrorKey] = useState("result.drill.error");
  const [audioUnavailable, setAudioUnavailable] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const current = words[index];
  const finished = state === "ready" && words.length > 0 && index >= words.length;

  const resetProgress = useCallback(() => {
    setIndex(0);
    setActiveSyllable(null);
    setAudioUnavailable(false);
  }, []);

  const load = useCallback(async () => {
    setState("loading");
    resetProgress();

    const cached = readCached(adaptationId);
    if (cached) {
      setWords(cached.words);
      setState(cached.words.length > 0 ? "ready" : "empty");
      return;
    }

    try {
      const result = await postWordDrill(text, language);
      writeCached(adaptationId, result);
      setWords(result.words);
      setState(result.words.length > 0 ? "ready" : "empty");
    } catch (err) {
      const status = err instanceof ApiError ? err.status : 0;
      if (status === 401) setErrorKey("result.drill.guest");
      else if (status === 429) setErrorKey("result.drill.quota");
      else setErrorKey("result.drill.error");
      setState("error");
    }
  }, [adaptationId, language, resetProgress, text]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    return () => {
      audioRef.current?.pause();
    };
  }, []);

  const progressLabel = useMemo(
    () =>
      t("result.drill.progress", {
        current: Math.min(index + 1, Math.max(words.length, 1)),
        total: Math.max(words.length, 1),
      }),
    [index, t, words.length],
  );

  const playCurrent = useCallback(() => {
    if (!current?.audio_url) {
      setAudioUnavailable(true);
      return;
    }
    setAudioUnavailable(false);
    const audio = audioRef.current ?? new Audio();
    audioRef.current = audio;
    audio.pause();
    audio.currentTime = 0;
    audio.src = audioSrc(current.audio_url);
    void audio.play().catch(() => setAudioUnavailable(true));
  }, [current]);

  const nextWord = useCallback(() => {
    audioRef.current?.pause();
    setAudioUnavailable(false);
    setActiveSyllable(null);
    setIndex((value) => value + 1);
  }, []);

  if (state === "loading") {
    return (
      <div className="flex min-h-64 flex-col items-center justify-center gap-3 text-center">
        <Loader2 className="h-8 w-8 animate-spin text-brand-500" aria-hidden="true" />
        <p className="text-base font-extrabold text-ink/70">
          {t("result.drill.loading")}
        </p>
      </div>
    );
  }

  if (state === "error") {
    return (
      <div className="mx-auto flex max-w-md flex-col items-center gap-4 rounded-2xl bg-coral-50 px-5 py-6 text-center">
        <p className="text-base font-extrabold text-ink">{t(errorKey)}</p>
        <button
          type="button"
          onClick={() => void load()}
          className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-white px-5 text-sm font-extrabold text-ink shadow-clay-soft transition hover:scale-[1.02] focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
        >
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
          {t("result.drill.retry")}
        </button>
      </div>
    );
  }

  if (state === "empty") {
    return (
      <div className="mx-auto max-w-md rounded-2xl bg-sunny-100 px-5 py-6 text-center">
        <p className="text-base font-extrabold text-ink">
          {t("result.drill.empty")}
        </p>
      </div>
    );
  }

  if (finished) {
    return (
      <div className="mx-auto flex max-w-md flex-col items-center gap-4 py-8 text-center">
        <div className="flex h-16 w-16 items-center justify-center rounded-full bg-mint-100 text-mint-600 shadow-clay-soft">
          <Check className="h-8 w-8" aria-hidden="true" />
        </div>
        <p className="text-2xl font-black text-ink">
          {t("result.drill.finished", { n: words.length })}
        </p>
        <button
          type="button"
          onClick={onStartReading}
          className="flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-mint-400 to-sky-500 px-5 py-3 text-base font-extrabold text-white shadow-clay-soft transition hover:scale-[1.02] focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
        >
          {t("result.drill.readPage")}
        </button>
        <button
          type="button"
          onClick={resetProgress}
          className="h-11 rounded-xl bg-white px-5 text-sm font-extrabold text-ink shadow-clay-soft focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
        >
          {t("result.drill.restart")}
        </button>
      </div>
    );
  }

  return (
    <div className="mx-auto flex max-w-xl flex-col gap-5">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-black uppercase tracking-wide text-ink/60">
          {progressLabel}
        </p>
        <div className="flex gap-1" aria-hidden="true">
          {words.map((word, i) => (
            <span
              key={`${word.word}-${i}`}
              className={`h-2 w-7 rounded-full ${
                i <= index ? "bg-mint-400" : "bg-slate-200"
              }`}
            />
          ))}
        </div>
      </div>

      <div className="rounded-2xl bg-white p-5 shadow-clay-soft">
        <div className="mb-5 flex flex-wrap justify-center gap-2">
          {current.syllables.map((syllable, i) => (
            <button
              key={`${current.word}-${i}-${syllable}`}
              type="button"
              aria-pressed={activeSyllable === i}
              onClick={() => setActiveSyllable(i)}
              className={`min-h-14 rounded-2xl px-4 text-2xl font-black transition focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 ${
                activeSyllable === i
                  ? "bg-gradient-to-r from-sunny-400 to-sunny-500 text-ink-fixed shadow-clay-sunny"
                  : "bg-brand-50 text-brand-700 hover:bg-brand-100"
              }`}
            >
              {syllable}
            </button>
          ))}
        </div>
        <p className="text-center text-lg font-extrabold leading-relaxed text-ink/75">
          {current.phrase}
        </p>
      </div>

      {audioUnavailable && (
        <p className="rounded-xl bg-sunny-100 px-3 py-2 text-center text-sm font-bold text-ink/70">
          {t("result.drill.audioUnavailable")}
        </p>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <button
          type="button"
          onClick={playCurrent}
          className="flex min-h-14 items-center justify-center gap-2 rounded-2xl bg-white px-5 py-3 text-base font-extrabold text-ink shadow-clay-soft transition hover:scale-[1.02] focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
        >
          <Volume2 className="h-5 w-5" aria-hidden="true" />
          {t("result.drill.listen")}
        </button>
        <button
          type="button"
          onClick={nextWord}
          className="flex min-h-14 items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-mint-400 to-sky-500 px-5 py-3 text-base font-extrabold text-white shadow-clay-soft transition hover:scale-[1.02] focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
        >
          <Check className="h-5 w-5" aria-hidden="true" />
          {t("result.drill.read")}
        </button>
      </div>
    </div>
  );
}
