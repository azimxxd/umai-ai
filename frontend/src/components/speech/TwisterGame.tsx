"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Mic, Square, ThumbsUp, RotateCcw, Sparkles, Star, Volume2 } from "lucide-react";
import { API_URL, ApiError } from "@/lib/api";
import { getReadingSettings, postTTS } from "@/lib/reading";
import { getToken } from "@/lib/auth";
import { recordActivity } from "@/lib/activity";
import {
  speechSupported,
  matchWords,
  startRecognition,
  type RecognitionHandle,
} from "@/lib/speech";
import { twistersForSounds, type Twister } from "@/data/speech/ru";
import {
  appendExtraTwisters,
  getExtraTwisters,
  getSpeechSettings,
  saveSpeechSettings,
} from "@/lib/speechSettings";
import { useLang } from "@/lib/i18n";
import SoundPicker from "@/components/speech/SoundPicker";

const SESSION_SIZE = 5;
const MAX_ATTEMPTS = 3;
const FONT_SIZE_CLASS: Record<1 | 2 | 3, string> = {
  1: "text-2xl",
  2: "text-3xl",
  3: "text-4xl",
};

/** Fisher-Yates shuffle, returns a new array. */
function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function buildSession(): Twister[] {
  const settings = getSpeechSettings();
  const pool = [...twistersForSounds(settings.sounds), ...getExtraTwisters()];
  const source = pool.length > 0 ? pool : twistersForSounds([]);
  return shuffle(source).slice(0, SESSION_SIZE);
}

function accuracyLabel(
  pct: number,
  t: (key: string, vars?: Record<string, string | number>) => string,
): string {
  if (pct >= 0.8) return t("twister.feedback.great");
  if (pct >= 0.5) return t("twister.feedback.good");
  return t("twister.feedback.retry");
}

function starsFor(avgAccuracy: number): 1 | 2 | 3 {
  if (avgAccuracy >= 0.8) return 3;
  if (avgAccuracy >= 0.6) return 2;
  return 1;
}

/** Lightweight CSS/emoji confetti burst — mirrors QuizGame's inline version. */
function ConfettiBurst() {
  const pieces = useMemo(
    () =>
      Array.from({ length: 16 }, (_, i) => ({
        id: i,
        left: Math.round(Math.random() * 100),
        delay: Math.round(Math.random() * 300),
        duration: 1300 + Math.round(Math.random() * 800),
        emoji: ["🎉", "⭐", "✨", "🎊"][i % 4],
        size: 15 + Math.round(Math.random() * 12),
      })),
    [],
  );
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
      {pieces.map((p) => (
        <span
          key={p.id}
          className="twister-confetti-piece"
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
        .twister-confetti-piece {
          position: absolute;
          top: -10%;
          animation-name: twister-confetti-fall;
          animation-timing-function: ease-in;
          animation-fill-mode: forwards;
        }
        @keyframes twister-confetti-fall {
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
          .twister-confetti-piece {
            animation: none;
            opacity: 0;
          }
        }
      `}</style>
    </div>
  );
}

export default function TwisterGame() {
  const { lang, t } = useLang();
  const [settingsReady, setSettingsReady] = useState(false);
  const [needsSoundPicker, setNeedsSoundPicker] = useState(false);
  const [selectedSounds, setSelectedSounds] = useState<string[]>([]);
  const [queue, setQueue] = useState<Twister[]>([]);
  const [index, setIndex] = useState(0);
  const [attempt, setAttempt] = useState(1);
  const [matched, setMatched] = useState<boolean[]>([]);
  const [listening, setListening] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);
  const [voiceState, setVoiceState] = useState<"idle" | "loading" | "error" | "guest">("idle");
  const [feedback, setFeedback] = useState<string | null>(null);
  const [accuracies, setAccuracies] = useState<number[]>([]);
  const [finished, setFinished] = useState(false);
  const [recorded, setRecorded] = useState(false);
  const [fetchingMore, setFetchingMore] = useState(false);
  const [moreError, setMoreError] = useState<string | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioCacheRef = useRef<Map<string, string>>(new Map());
  const recognitionRef = useRef<RecognitionHandle | null>(null);
  const playedOnceRef = useRef<Set<string>>(new Set());

  const current = queue[index];
  const targetWords = useMemo(
    () => (current ? current.text.split(/\s+/).filter(Boolean) : []),
    [current],
  );
  const fontSize = getReadingSettings().fontSize;
  const canUseMic = speechSupported();

  useEffect(() => {
    const settings = getSpeechSettings();
    const needsPicker = settings.sounds.length === 0;
    setSelectedSounds(settings.sounds);
    setNeedsSoundPicker(needsPicker);
    setQueue(needsPicker ? [] : buildSession());
    setSettingsReady(true);
  }, []);

  // Reset per-twister state when moving to a new item in the queue.
  useEffect(() => {
    setAttempt(1);
    setMatched(targetWords.map(() => false));
    setFeedback(null);
    setMicError(null);
  }, [index, targetWords]);

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
    };
  }, []);

  useEffect(() => {
    if (finished && !recorded) {
      const avg =
        accuracies.length > 0
          ? accuracies.reduce((a, b) => a + b, 0) / accuracies.length
          : 0;
      recordActivity("speech", { stars: starsFor(avg) });
      setRecorded(true);
    }
  }, [finished, recorded, accuracies]);

  async function playReference() {
    if (!current) return;
    const cacheKey = current.text;
    const cached = audioCacheRef.current.get(cacheKey);
    const applyRate = playedOnceRef.current.has(cacheKey) ? 1 : 0.75;
    playedOnceRef.current.add(cacheKey);
    if (cached) {
      if (audioRef.current) {
        audioRef.current.playbackRate = applyRate;
        audioRef.current.src = cached;
        void audioRef.current.play().catch(() => {});
      }
      return;
    }
    setVoiceState("loading");
    try {
      const result = await postTTS(current.text, lang);
      const fullUrl = `${API_URL}${result.audio_url}`;
      audioCacheRef.current.set(cacheKey, fullUrl);
      setVoiceState("idle");
      if (audioRef.current) {
        audioRef.current.playbackRate = applyRate;
        audioRef.current.src = fullUrl;
        void audioRef.current.play().catch(() => {});
      }
    } catch (err) {
      setVoiceState(err instanceof ApiError && err.status === 401 ? "guest" : "error");
    }
  }

  function finishAttempt(matchedFlags: boolean[]) {
    const correctCount = matchedFlags.filter(Boolean).length;
    const pct = targetWords.length > 0 ? correctCount / targetWords.length : 0;
    setMatched(matchedFlags);
    setFeedback(accuracyLabel(pct, t));

    const advance = pct >= 0.5 || attempt >= MAX_ATTEMPTS;
    if (advance) {
      setAccuracies((prev) => [...prev, pct]);
      window.setTimeout(() => {
        setIndex((i) => {
          const next = i + 1;
          if (next >= queue.length) {
            setFinished(true);
            return i;
          }
          return next;
        });
      }, 1300);
    } else {
      window.setTimeout(() => {
        setAttempt((a) => a + 1);
        setFeedback(null);
        setMatched(targetWords.map(() => false));
      }, 1300);
    }
  }

  function startListening() {
    if (!canUseMic || !current) return;
    setMicError(null);
    setListening(true);
    const handle = startRecognition({
      lang,
      onResult: (words, final) => {
        const flags = matchWords(targetWords, words);
        setMatched(flags);
        if (final) {
          setListening(false);
          finishAttempt(flags);
        }
      },
      onError: (m) => {
        setMicError(m);
        setListening(false);
      },
      onEnd: () => {
        setListening(false);
      },
    });
      recognitionRef.current = handle;
    if (!handle) {
      setListening(false);
      setMicError(t("twister.micUnavailable"));
    }
  }

  function stopListening() {
    recognitionRef.current?.stop();
    setListening(false);
  }

  function confirmSounds(picked: string[]) {
    if (picked.length === 0) return;
    recognitionRef.current?.stop();
    audioCacheRef.current.clear();
    playedOnceRef.current.clear();
    saveSpeechSettings({ sounds: picked });
    setSelectedSounds(picked);
    setQueue(buildSession());
    setNeedsSoundPicker(false);
    setIndex(0);
    setAttempt(1);
    setMatched([]);
    setListening(false);
    setMicError(null);
    setVoiceState("idle");
    setFeedback(null);
    setAccuracies([]);
    setFinished(false);
    setRecorded(false);
    setMoreError(null);
  }

  /** No-mic fallback: self-assessment buttons instead of recognition. */
  function selfAssess(success: boolean) {
    const flags = success ? targetWords.map(() => true) : targetWords.map(() => false);
    finishAttempt(flags);
  }

  async function fetchMore() {
    setFetchingMore(true);
    setMoreError(null);
    try {
      const settings = getSpeechSettings();
      const sound = settings.sounds[0] ?? t("speech.defaultSound");
      const token = getToken();
      const res = await fetch(`${API_URL}/api/speech/twisters`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ sound, language: lang }),
      });
      if (res.status === 429) {
        setMoreError(t("twister.aiBusy"));
        return;
      }
      if (!res.ok) {
        setMoreError(t("twister.aiFailed"));
        return;
      }
      const data = (await res.json()) as { twisters?: string[] };
      const items = (data.twisters ?? []).map((text) => ({ text, sound }));
      if (items.length > 0) appendExtraTwisters(items);
      setQueue(buildSession());
      setIndex(0);
      setAccuracies([]);
      setFinished(false);
      setRecorded(false);
    } catch {
      setMoreError(t("twister.serverUnavailable"));
    } finally {
      setFetchingMore(false);
    }
  }

  function restart() {
    setQueue(buildSession());
    setIndex(0);
    setAccuracies([]);
    setFinished(false);
    setRecorded(false);
  }

  if (!settingsReady) {
    return (
      <section
        aria-busy="true"
        className="flex flex-1 items-center justify-center rounded-blob bg-white p-10 shadow-clay-soft"
      >
        <div className="h-16 w-16 animate-pulse rounded-blob bg-brand-100" />
      </section>
    );
  }

  if (needsSoundPicker) {
    return (
      <SoundPicker
        initialSelected={selectedSounds}
        onDone={confirmSounds}
        ariaLabelKey="soundPicker.twisters.aria"
        titleKey="soundPicker.twisters.title"
        descriptionKey="soundPicker.twisters.description"
        doneKey="soundPicker.start"
      />
    );
  }

  // ---------- empty queue (no sounds picked / no matching content) ----------
  if (queue.length === 0) {
    return (
      <section
        aria-label={t("twister.empty.aria")}
        className="flex flex-1 flex-col items-center justify-center gap-4 rounded-blob bg-white p-10 text-center shadow-clay-soft"
      >
        <p className="text-lg font-extrabold text-ink/80">
          {t("twister.empty.title")}
        </p>
        <p className="max-w-xs text-sm font-semibold leading-relaxed text-ink/60">
          {t("twister.empty.body")}
        </p>
        <button
          type="button"
          onClick={() => {
            setSelectedSounds(getSpeechSettings().sounds);
            setQueue([]);
            setNeedsSoundPicker(true);
          }}
          className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-coral-400 to-coral-500 px-6 py-3 text-base font-extrabold text-white shadow-clay-coral transition hover:scale-105 focus:outline-none focus-visible:ring-4 focus-visible:ring-coral-300"
        >
          {t("twister.empty.select")}
        </button>
      </section>
    );
  }

  // ---------- finish screen ----------
  if (finished) {
    const avg =
      accuracies.length > 0
        ? accuracies.reduce((a, b) => a + b, 0) / accuracies.length
        : 0;
    const stars = starsFor(avg);
    return (
      <section
        aria-label={t("twister.result.aria")}
        className="relative flex flex-1 flex-col items-center justify-center gap-5 overflow-hidden rounded-blob bg-white p-10 text-center shadow-clay-soft"
      >
        {stars >= 2 && <ConfettiBurst />}
        <div className="rounded-blob bg-gradient-to-br from-coral-400 to-coral-500 p-5 shadow-clay-coral">
          <Sparkles className="h-10 w-10 text-white" aria-hidden="true" />
        </div>
        <div className="flex items-center gap-2" role="img" aria-label={t("twister.stars.aria", { stars })}>
          {[1, 2, 3].map((n) => (
            <Star
              key={n}
              className={`h-10 w-10 ${
                n <= stars ? "fill-sunny-400 text-sunny-500" : "fill-slate-200 text-slate-200"
              }`}
              aria-hidden="true"
            />
          ))}
        </div>
        <p className="text-lg font-extrabold text-ink/80">
          {stars === 3
            ? t("twister.result.3")
            : stars === 2
              ? t("twister.result.2")
              : t("twister.result.1")}
        </p>
        {moreError && (
          <p className="max-w-xs text-sm font-semibold text-ink/60">{moreError}</p>
        )}
        <div className="flex w-full flex-col gap-3 sm:flex-row">
          <button
            type="button"
            onClick={restart}
            className="flex-1 rounded-2xl bg-slate-100 px-6 py-3 text-base font-extrabold text-ink/70 transition hover:bg-slate-200 focus:outline-none focus-visible:ring-4 focus-visible:ring-coral-300"
          >
            <RotateCcw className="mr-1.5 inline h-4 w-4" aria-hidden="true" />
            {t("speech.common.again")}
          </button>
          <button
            type="button"
            onClick={fetchMore}
            disabled={fetchingMore}
            className="flex-1 rounded-2xl bg-gradient-to-r from-coral-400 to-coral-500 px-6 py-3 text-base font-extrabold text-white shadow-clay-coral transition hover:scale-105 focus:outline-none focus-visible:ring-4 focus-visible:ring-coral-300 disabled:opacity-60"
          >
            <Sparkles className="mr-1.5 inline h-4 w-4" aria-hidden="true" />
            {fetchingMore ? t("twister.more.loading") : t("twister.more")}
          </button>
          <Link
            href="/speech"
            className="flex-1 rounded-2xl bg-slate-100 px-6 py-3 text-base font-extrabold text-ink/70 transition hover:bg-slate-200 focus:outline-none focus-visible:ring-4 focus-visible:ring-coral-300"
          >
            {t("speech.common.back")}
          </Link>
        </div>
      </section>
    );
  }

  // ---------- exercise screen ----------
  return (
    <section
      aria-label={t("twister.aria")}
      className="flex flex-1 flex-col gap-5 rounded-blob bg-white p-6 shadow-clay-soft"
    >
      <div className="flex flex-col gap-1 text-sm font-extrabold text-ink/70">
        <span>{t("twister.status", { current: index + 1, total: queue.length })}</span>
        {attempt > 1 && (
          <span className="text-utility font-bold text-ink/60">
            {t("twister.gentleAttempt", { attempt, max: MAX_ATTEMPTS })}
          </span>
        )}
      </div>
      <div className="h-2.5 w-full overflow-hidden rounded-full bg-coral-50">
        <div
          className="h-full rounded-full bg-gradient-to-r from-coral-400 to-coral-500 transition-all duration-300"
          style={{ width: `${Math.round((index / queue.length) * 100)}%` }}
        />
      </div>

      <div className="flex flex-col items-center gap-3 rounded-blob bg-gradient-to-br from-coral-50 to-white px-6 py-8 text-center shadow-clay-soft">
        <p className={`${FONT_SIZE_CLASS[fontSize]} font-black leading-snug text-ink`}>
          {targetWords.map((w, i) => (
            <span
              key={i}
              className={matched[i] ? "rounded-lg bg-mint-100 text-mint-700" : ""}
            >
              {w}{" "}
            </span>
          ))}
        </p>
      </div>

      {feedback && (
        <p className="text-center text-base font-extrabold text-coral-600">{feedback}</p>
      )}
      {micError && (
        <p className="text-center text-sm font-semibold text-ink/60">{micError}</p>
      )}
      {voiceState === "guest" && (
        <p className="text-center text-sm font-semibold text-ink/60">
          {t("twister.guest")}
        </p>
      )}
      {voiceState === "error" && (
        <p className="text-center text-sm font-semibold text-ink/60">
          {t("twister.voiceError")}
        </p>
      )}

      <div className="flex flex-col gap-3 sm:flex-row">
        <button
          type="button"
          onClick={() => playReference()}
          disabled={voiceState === "loading"}
          className="flex-1 rounded-2xl bg-coral-50 px-6 py-4 text-base font-extrabold text-coral-600 shadow-clay-soft transition hover:scale-[1.02] focus:outline-none focus-visible:ring-4 focus-visible:ring-coral-300 disabled:opacity-60"
        >
          <Volume2 className="mr-2 inline h-5 w-5" aria-hidden="true" />
          {voiceState === "loading" ? t("twister.listen.loading") : t("twister.listen")}
        </button>

        {canUseMic ? (
          listening ? (
            <button
              type="button"
              onClick={stopListening}
              className="flex-1 rounded-2xl bg-coral-100 px-6 py-4 text-base font-extrabold text-coral-600 shadow-clay-soft transition hover:scale-[1.02] focus:outline-none focus-visible:ring-4 focus-visible:ring-coral-300"
            >
              <Square className="mr-2 inline h-5 w-5" aria-hidden="true" />
              {t("twister.stop")}
            </button>
          ) : (
            <button
              type="button"
              onClick={startListening}
              className="flex-1 rounded-2xl bg-gradient-to-r from-coral-400 to-coral-500 px-6 py-4 text-base font-extrabold text-white shadow-clay-coral transition hover:scale-[1.02] focus:outline-none focus-visible:ring-4 focus-visible:ring-coral-300"
            >
              <Mic className="mr-2 inline h-5 w-5" aria-hidden="true" />
              {t("twister.try")}
            </button>
          )
        ) : (
          <div className="flex flex-1 flex-col gap-2">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => selfAssess(true)}
                className="flex-1 rounded-2xl bg-gradient-to-r from-coral-400 to-coral-500 px-4 py-4 text-base font-extrabold text-white shadow-clay-coral transition hover:scale-[1.02] focus:outline-none focus-visible:ring-4 focus-visible:ring-coral-300"
              >
                <ThumbsUp className="mr-1.5 inline h-4 w-4" aria-hidden="true" />
                {t("twister.self.good")}
              </button>
              <button
                type="button"
                onClick={() => selfAssess(false)}
                className="flex-1 rounded-2xl bg-slate-100 px-4 py-4 text-base font-extrabold text-ink/70 transition hover:bg-slate-200 focus:outline-none focus-visible:ring-4 focus-visible:ring-coral-300"
              >
                <RotateCcw className="mr-1.5 inline h-4 w-4" aria-hidden="true" />
                {t("twister.self.retry")}
              </button>
            </div>
            <p className="text-center text-utility font-semibold text-ink/60">
              {t("twister.noMic")}
            </p>
          </div>
        )}
      </div>

      {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
      <audio ref={audioRef} className="hidden" />
    </section>
  );
}
