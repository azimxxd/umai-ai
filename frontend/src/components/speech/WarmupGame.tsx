"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { PlayCircle, RotateCcw, SkipForward, Sparkles, Volume2 } from "lucide-react";
import { API_URL, ApiError } from "@/lib/api";
import { getReadingSettings, postTTS } from "@/lib/reading";
import { recordActivity } from "@/lib/activity";
import { useLang } from "@/lib/i18n";
import { WARMUP_EXERCISES } from "@/data/speech/warmup";

const FONT_SIZE_CLASS: Record<1 | 2 | 3, string> = {
  1: "text-2xl",
  2: "text-3xl",
  3: "text-4xl",
};

const RING_RADIUS = 52;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

type Phase = "intro" | "timer";
type VoiceState = "idle" | "loading" | "error" | "guest";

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

export default function WarmupGame() {
  const { lang, t } = useLang();
  const [index, setIndex] = useState(0);
  const [phase, setPhase] = useState<Phase>("intro");
  const [remaining, setRemaining] = useState(WARMUP_EXERCISES[0]?.seconds ?? 0);
  const [finished, setFinished] = useState(false);
  const [recorded, setRecorded] = useState(false);
  const [voiceState, setVoiceState] = useState<VoiceState>("idle");
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  const [ringStarted, setRingStarted] = useState(false);
  const [celebrating, setCelebrating] = useState(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioCacheRef = useRef<Map<string, string>>(new Map());
  const voiceRequestRef = useRef(0);
  const intervalRef = useRef<number | null>(null);
  const finishTimeoutRef = useRef<number | null>(null);
  const advanceTimeoutRef = useRef<number | null>(null);
  const frameRef = useRef<number | null>(null);

  const current = WARMUP_EXERCISES[index];
  const total = WARMUP_EXERCISES.length;
  const fontSize = getReadingSettings().fontSize;
  const ringOffset =
    current && prefersReducedMotion
      ? RING_CIRCUMFERENCE * (1 - remaining / current.seconds)
      : ringStarted
        ? RING_CIRCUMFERENCE
        : 0;

  function clearTimerHandles() {
    if (intervalRef.current !== null) {
      window.clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    if (finishTimeoutRef.current !== null) {
      window.clearTimeout(finishTimeoutRef.current);
      finishTimeoutRef.current = null;
    }
    if (advanceTimeoutRef.current !== null) {
      window.clearTimeout(advanceTimeoutRef.current);
      advanceTimeoutRef.current = null;
    }
    if (frameRef.current !== null) {
      window.cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
    }
  }

  function stopAudio() {
    voiceRequestRef.current += 1;
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.removeAttribute("src");
      audioRef.current.load();
    }
  }

  function advanceExercise() {
    clearTimerHandles();
    stopAudio();
    setCelebrating(false);
    setRingStarted(false);
    setPhase("intro");
    setVoiceState((state) => (state === "guest" ? "guest" : "idle"));
    setIndex((prev) => {
      const next = prev + 1;
      if (next >= total) {
        setFinished(true);
        return prev;
      }
      setRemaining(WARMUP_EXERCISES[next].seconds);
      return next;
    });
  }

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setPrefersReducedMotion(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    return () => {
      clearTimerHandles();
      stopAudio();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (finished && !recorded) {
      recordActivity("speech");
      setRecorded(true);
    }
  }, [finished, recorded]);

  async function playInstruction() {
    if (!current || voiceState === "guest") return;
    const text = `${current.title}. ${current.instruction}`;
    const cacheKey = text;
    const cached = audioCacheRef.current.get(cacheKey);
    const requestId = voiceRequestRef.current + 1;
    voiceRequestRef.current = requestId;

    if (cached) {
      if (audioRef.current) {
        audioRef.current.src = cached;
        void audioRef.current.play().catch(() => {});
      }
      return;
    }

    setVoiceState("loading");
    try {
      const result = await postTTS(text, lang);
      if (requestId !== voiceRequestRef.current) return;
      const fullUrl = `${API_URL}${result.audio_url}`;
      audioCacheRef.current.set(cacheKey, fullUrl);
      setVoiceState("idle");
      if (audioRef.current) {
        audioRef.current.src = fullUrl;
        void audioRef.current.play().catch(() => {});
      }
    } catch (err) {
      if (requestId !== voiceRequestRef.current) return;
      setVoiceState(err instanceof ApiError && err.status === 401 ? "guest" : "error");
    }
  }

  function startTimer() {
    if (!current) return;
    clearTimerHandles();
    stopAudio();
    setRemaining(current.seconds);
    setPhase("timer");
    setCelebrating(false);
    setRingStarted(false);

    frameRef.current = window.requestAnimationFrame(() => {
      frameRef.current = window.requestAnimationFrame(() => {
        frameRef.current = null;
        setRingStarted(true);
      });
    });

    intervalRef.current = window.setInterval(() => {
      setRemaining((value) => Math.max(value - 1, 0));
    }, 1000);

    finishTimeoutRef.current = window.setTimeout(() => {
      if (intervalRef.current !== null) {
        window.clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
      setRemaining(0);
      setCelebrating(true);
      advanceTimeoutRef.current = window.setTimeout(
        () => advanceExercise(),
        prefersReducedMotion ? 250 : 850,
      );
    }, current.seconds * 1000);
  }

  function restart() {
    clearTimerHandles();
    stopAudio();
    setIndex(0);
    setRemaining(WARMUP_EXERCISES[0]?.seconds ?? 0);
    setPhase("intro");
    setFinished(false);
    setRecorded(false);
    setCelebrating(false);
    setRingStarted(false);
    setVoiceState((state) => (state === "guest" ? "guest" : "idle"));
  }

  if (!current) {
    return null;
  }

  if (finished) {
    return (
      <section
        aria-label={t("warmup.result.aria")}
        className="relative flex flex-1 flex-col items-center justify-center gap-5 overflow-hidden rounded-blob bg-white p-10 text-center shadow-clay-soft"
      >
        <ConfettiBurst />
        <div className="rounded-blob bg-gradient-to-br from-coral-400 to-coral-500 p-5 shadow-clay-coral">
          <Sparkles className="h-10 w-10 text-white" aria-hidden="true" />
        </div>
        <div>
          <h2 className="text-title font-black text-ink">{t("warmup.result.title")}</h2>
          <p className="mt-2 text-sm font-semibold text-ink/60">
            {t("warmup.result.body")}
          </p>
        </div>
        <div className="flex w-full flex-col gap-3 sm:flex-row">
          <button
            type="button"
            onClick={restart}
            className="flex-1 rounded-2xl bg-slate-100 px-6 py-3 text-base font-extrabold text-ink/70 transition hover:bg-slate-200 focus:outline-none focus-visible:ring-4 focus-visible:ring-coral-300"
          >
            <RotateCcw className="mr-1.5 inline h-4 w-4" aria-hidden="true" />
            {t("speech.common.again")}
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

  return (
    <section
      aria-label={t("warmup.aria")}
      className="flex flex-1 flex-col gap-5 rounded-blob bg-white p-6 shadow-clay-soft"
    >
      <div className="flex items-center justify-between text-utility font-extrabold text-ink/60">
        <span>
          {t("warmup.progress", { current: index + 1, total })}
        </span>
        <span>{t("warmup.secondsCount", { seconds: current.seconds })}</span>
      </div>
      <div className="h-2.5 w-full overflow-hidden rounded-full bg-coral-50">
        <div
          className="h-full rounded-full bg-gradient-to-r from-coral-400 to-coral-500 transition-all duration-300"
          style={{ width: `${Math.round((index / total) * 100)}%` }}
        />
      </div>

      {phase === "intro" ? (
        <div className="flex flex-col items-center gap-5 rounded-blob bg-gradient-to-br from-coral-50 to-white px-6 py-8 text-center shadow-clay-soft">
          <div className="text-8xl leading-none" aria-hidden="true">
            {current.emoji}
          </div>
          <div>
            <h2 className="text-2xl font-black text-ink">{current.title}</h2>
            <p className={`${FONT_SIZE_CLASS[fontSize]} mt-4 font-black leading-snug text-ink`}>
              {current.instruction}
            </p>
          </div>

          {voiceState === "guest" && (
            <p className="text-center text-sm font-semibold text-ink/60">
              {t("warmup.guest")}
            </p>
          )}
          {voiceState === "error" && (
            <p className="text-center text-sm font-semibold text-ink/60">
              {t("warmup.voiceError")}
            </p>
          )}

          <div className="flex w-full flex-col gap-3 sm:flex-row">
            {voiceState !== "guest" && (
              <button
                type="button"
                onClick={() => playInstruction()}
                disabled={voiceState === "loading"}
                className="flex-1 rounded-2xl bg-gradient-to-r from-coral-400 to-coral-500 px-6 py-4 text-base font-extrabold text-white shadow-clay-coral transition hover:scale-[1.02] focus:outline-none focus-visible:ring-4 focus-visible:ring-coral-300 disabled:opacity-60"
              >
                <Volume2 className="mr-2 inline h-5 w-5" aria-hidden="true" />
                {voiceState === "loading" ? t("warmup.voiceLoading") : t("warmup.playSound")}
              </button>
            )}
            <button
              type="button"
              onClick={startTimer}
              className="flex-1 rounded-2xl bg-gradient-to-r from-coral-400 to-coral-500 px-6 py-4 text-base font-extrabold text-white shadow-clay-coral transition hover:scale-[1.02] focus:outline-none focus-visible:ring-4 focus-visible:ring-coral-300"
            >
              <PlayCircle className="mr-2 inline h-5 w-5" aria-hidden="true" />
              {t("warmup.start")}
            </button>
            <button
              type="button"
              onClick={advanceExercise}
              className="flex-1 rounded-2xl bg-slate-100 px-6 py-4 text-base font-extrabold text-ink/70 transition hover:bg-slate-200 focus:outline-none focus-visible:ring-4 focus-visible:ring-coral-300"
            >
              <SkipForward className="mr-2 inline h-5 w-5" aria-hidden="true" />
              {t("warmup.skip")}
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col items-center gap-5 rounded-blob bg-gradient-to-br from-coral-50 to-white px-6 py-8 text-center shadow-clay-soft">
          <div className="text-7xl leading-none" aria-hidden="true">
            {current.emoji}
          </div>
          <h2 className="text-2xl font-black text-ink">{current.title}</h2>
          <div className="relative h-56 w-56 sm:h-64 sm:w-64">
            <svg className="h-full w-full" viewBox="0 0 120 120" role="img" aria-label={t("warmup.timer")}>
              <circle
                cx="60"
                cy="60"
                r={RING_RADIUS}
                fill="none"
                stroke="rgb(238 242 255)"
                strokeWidth="10"
              />
              <circle
                cx="60"
                cy="60"
                r={RING_RADIUS}
                fill="none"
                stroke="url(#warmup-ring-gradient)"
                strokeLinecap="round"
                strokeWidth="10"
                strokeDasharray={`${RING_CIRCUMFERENCE} ${RING_CIRCUMFERENCE}`}
                strokeDashoffset={ringOffset}
                style={{
                  transition: prefersReducedMotion
                    ? "none"
                    : `stroke-dashoffset ${current.seconds}s linear`,
                }}
                transform="rotate(-90 60 60)"
              />
              <defs>
                <linearGradient id="warmup-ring-gradient" x1="0" x2="1" y1="0" y2="1">
                  <stop offset="0%" stopColor="rgb(251 113 133)" />
                  <stop offset="100%" stopColor="rgb(244 63 94)" />
                </linearGradient>
              </defs>
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-6xl font-black text-ink">{remaining}</span>
              <span className="text-sm font-extrabold text-ink/60">{t("warmup.seconds")}</span>
            </div>
            {celebrating && (
              <div className="absolute inset-0 flex items-center justify-center rounded-full bg-white/75">
                <span className="warmup-celebration text-7xl" aria-hidden="true">
                  ✨
                </span>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={advanceExercise}
            className="w-full rounded-2xl bg-slate-100 px-6 py-4 text-base font-extrabold text-ink/70 transition hover:bg-slate-200 focus:outline-none focus-visible:ring-4 focus-visible:ring-coral-300 sm:w-auto"
          >
            <SkipForward className="mr-2 inline h-5 w-5" aria-hidden="true" />
            {t("warmup.skip")}
          </button>
          <style jsx>{`
            .warmup-celebration {
              animation: warmup-celebration-pop 750ms ease-out forwards;
            }
            @keyframes warmup-celebration-pop {
              0% {
                transform: scale(0.6);
                opacity: 0;
              }
              45% {
                transform: scale(1.18);
                opacity: 1;
              }
              100% {
                transform: scale(1);
                opacity: 0;
              }
            }
            @media (prefers-reduced-motion: reduce) {
              .warmup-celebration {
                animation: none;
                opacity: 1;
              }
            }
          `}</style>
        </div>
      )}

      {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
      <audio ref={audioRef} className="hidden" />
    </section>
  );
}
