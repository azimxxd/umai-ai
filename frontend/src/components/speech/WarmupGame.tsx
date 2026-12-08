"use client";

import { useEffect, useRef, useState } from "react";
import { Check, PlayCircle, SkipForward, Volume2 } from "@/components/icons";
import { API_URL, ApiError } from "@/lib/api";
import { getReadingSettings, postTTS } from "@/lib/reading";
import { recordActivity } from "@/lib/activity";
import { useLang } from "@/lib/i18n";
import GameResult from "@/components/shared/GameResult";
import SpeechProgress from "./SpeechProgress";
import { WARMUP_EXERCISES } from "@/data/speech/warmup";

const FONT_SIZE_CLASS: Record<1 | 2 | 3, string> = {
  1: "heading-5",
  2: "heading-4",
  3: "heading-3",
};

const RING_RADIUS = 52;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

type Phase = "intro" | "timer";
type VoiceState = "idle" | "loading" | "error" | "guest";

export default function WarmupGame() {
  const { lang, t } = useLang();
  const [index, setIndex] = useState(0);
  const [phase, setPhase] = useState<Phase>("intro");
  const [remaining, setRemaining] = useState(WARMUP_EXERCISES[0]?.seconds ?? 0);
  const [finished, setFinished] = useState(false);
  const [recorded, setRecorded] = useState(false);
  const [voiceState, setVoiceState] = useState<VoiceState>("idle");
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  const [celebrating, setCelebrating] = useState(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioCacheRef = useRef<Map<string, string>>(new Map());
  const voiceRequestRef = useRef(0);
  const intervalRef = useRef<number | null>(null);
  const finishTimeoutRef = useRef<number | null>(null);
  const advanceTimeoutRef = useRef<number | null>(null);

  const current = WARMUP_EXERCISES[index];
  const total = WARMUP_EXERCISES.length;
  const fontSize = getReadingSettings().fontSize;
  const ringOffset = current ? RING_CIRCUMFERENCE * (1 - remaining / current.seconds) : 0;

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
    setVoiceState((state) => (state === "guest" ? "guest" : "idle"));
  }

  if (!current) {
    return null;
  }

  if (finished) {
    return (
      <GameResult
        onRepeat={restart}
        exitHref="/cards"
        labels={{
          title: t("warmup.result.title"),
          body: t("warmup.result.body"),
        }}
      />
    );
  }

  return (
    <section
      aria-label={t("warmup.aria")}
      className="flex flex-col gap-6 rounded-blob bg-white p-4 shadow-clay-soft sm:p-6"
    >
      <SpeechProgress
        label={t("warmup.progress", { current: index + 1, total })}
        completed={index}
        total={total}
      />

      {phase === "intro" ? (
        <div className="flex flex-col items-center gap-6 rounded-2xl bg-brand-50 px-4 py-8 text-center shadow-clay-soft">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/tutorial/speech-warmup-clay.webp" alt="" width={96} height={96} className="h-24 w-24 rounded-xl object-cover" />
          <div>
            <h2 className="heading-5 text-ink">{current.title}</h2>
            <p className="mt-1 caption-1 text-ink/70">{t("warmup.secondsCount", { seconds: current.seconds })}</p>
            <p className={`${FONT_SIZE_CLASS[fontSize]} mt-4 text-ink`}>
              {current.instruction}
            </p>
          </div>

          {voiceState === "guest" && (
            <p className="text-center body-4 text-ink/60">
              {t("warmup.guest")}
            </p>
          )}
          {voiceState === "error" && (
            <p className="text-center body-4 text-ink/60">
              {t("warmup.voiceError")}
            </p>
          )}

          <div className="flex w-full flex-col gap-3 sm:flex-row">
            {voiceState !== "guest" && (
              <button
                type="button"
                onClick={() => playInstruction()}
                disabled={voiceState === "loading"}
                className="min-h-12 flex-1 rounded-2xl bg-sky-50 px-4 py-3 button-md text-ink motion-safe:transition-transform hover:bg-sky-100 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 disabled:opacity-60 motion-safe:active:scale-[0.98] disabled:cursor-not-allowed disabled:active:scale-100"
              >
                <Volume2 className="mr-2 inline h-5 w-5" aria-hidden="true" />
                {voiceState === "loading" ? t("warmup.voiceLoading") : t("warmup.playSound")}
              </button>
            )}
            <button
              type="button"
              onClick={startTimer}
              className="min-h-12 flex-1 rounded-2xl bg-brand-500 px-6 py-4 button-md text-white shadow-clay-soft motion-safe:transition-transform hover:bg-brand-600 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 motion-safe:active:scale-[0.98]"
            >
              <PlayCircle className="mr-2 inline h-5 w-5" aria-hidden="true" />
              {t("warmup.start")}
            </button>
            <button
              type="button"
              onClick={advanceExercise}
              className="min-h-12 flex-1 rounded-2xl bg-brand-50 px-6 py-4 button-md text-ink/70 motion-safe:transition-transform hover:bg-brand-100 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 motion-safe:active:scale-[0.98]"
            >
              <SkipForward className="mr-2 inline h-5 w-5" aria-hidden="true" />
              {t("warmup.skip")}
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col items-center gap-6 rounded-2xl bg-brand-50 px-4 py-8 text-center shadow-clay-soft">
          <h2 className="heading-5 text-ink">{current.title}</h2>
          <div className="relative aspect-square w-full max-w-48 sm:max-w-64">
            <svg className="h-full w-full" viewBox="0 0 120 120" role="img" aria-label={t("warmup.timer")}>
              <circle
                cx="60"
                cy="60"
                r={RING_RADIUS}
                fill="none"
                stroke="currentColor"
                className="text-brand-200"
                strokeWidth="10"
              />
              <circle
                cx="60"
                cy="60"
                r={RING_RADIUS}
                fill="none"
                stroke="currentColor"
                className="text-brand-500"
                strokeLinecap="round"
                strokeWidth="10"
                strokeDasharray={`${RING_CIRCUMFERENCE} ${RING_CIRCUMFERENCE}`}
                strokeDashoffset={ringOffset}
                transform="rotate(-90 60 60)"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="heading-1 text-ink">{remaining}</span>
              <span className="body-4 text-ink/60">{t("warmup.seconds")}</span>
            </div>
            {celebrating && (
              <div className="absolute inset-0 flex items-center justify-center rounded-full bg-white/75">
                <Check className="h-16 w-16 text-mint-700 motion-safe:animate-fade-in" />
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={advanceExercise}
            className="min-h-12 w-full rounded-2xl bg-brand-50 px-6 py-4 button-md text-ink/70 motion-safe:transition-transform hover:bg-brand-100 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 sm:w-auto motion-safe:active:scale-[0.98]"
          >
            <SkipForward className="mr-2 inline h-5 w-5" aria-hidden="true" />
            {t("warmup.skip")}
          </button>
        </div>
      )}

      {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
      <audio ref={audioRef} className="hidden" />
    </section>
  );
}
