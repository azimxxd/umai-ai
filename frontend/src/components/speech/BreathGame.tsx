"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Mic, RefreshCcw, RotateCcw, Sparkles, Wind } from "lucide-react";
import { recordActivity } from "@/lib/activity";

declare global {
  interface Window {
    __umaiMockBreath?: (level: number) => void;
  }
}

const TOTAL_CANDLES = 5;
const REQUIRED_BLOW_MS = 3000;
const PROGRESS_DRAIN_MS = 1700;
const LEVEL_LERP = 0.18;
const STORAGE_KEY = "umai.breath";

type Sensitivity = "low" | "normal" | "high";
type MicState = "idle" | "loading" | "ready" | "error";

// RMS thresholds are tuned for the analyser's normalized -1..1 samples:
// low sensitivity needs a stronger blow, high sensitivity reacts sooner.
const SENSITIVITY: Record<
  Sensitivity,
  { label: string; threshold: number; hint: string }
> = {
  low: { label: "Низкая", threshold: 0.16, hint: "для сильного выдоха" },
  normal: { label: "Обычная", threshold: 0.1, hint: "для спокойной тренировки" },
  high: { label: "Высокая", threshold: 0.06, hint: "для мягкого выдоха" },
};

const SENSITIVITY_ORDER: Sensitivity[] = ["low", "normal", "high"];

function isSensitivity(value: unknown): value is Sensitivity {
  return value === "low" || value === "normal" || value === "high";
}

function clampLevel(level: number): number {
  if (!Number.isFinite(level)) return 0;
  return Math.min(1, Math.max(0, level));
}

function micErrorMessage(err: unknown): string {
  if (err instanceof DOMException) {
    if (err.name === "NotAllowedError" || err.name === "SecurityError") {
      return "Микрофон не включился. Нажми «Попробовать снова», когда будешь готов.";
    }
    if (err.name === "NotFoundError" || err.name === "DevicesNotFoundError") {
      return "Микрофон не найден. Попробуй на устройстве с микрофоном.";
    }
  }
  return "Не получилось включить микрофон. Попробуй ещё раз, когда будешь готов.";
}

/** Lightweight CSS/emoji confetti burst — mirrors QuizGame's inline version. */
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
          className="breath-confetti-piece"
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
        .breath-confetti-piece {
          position: absolute;
          top: -10%;
          animation-name: breath-confetti-fall;
          animation-timing-function: ease-in;
          animation-fill-mode: forwards;
        }
        @keyframes breath-confetti-fall {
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
          .breath-confetti-piece {
            animation: none;
            opacity: 0;
          }
        }
      `}</style>
    </div>
  );
}

interface CandleSvgProps {
  extinguished: boolean;
  level: number;
  progress: number;
  smokeKey: number;
  threshold: number;
}

function CandleSvg({
  extinguished,
  level,
  progress,
  smokeKey,
  threshold,
}: CandleSvgProps) {
  const thresholdRatio = Math.min(1.4, level / Math.max(threshold, 0.001));
  const overThreshold = Math.max(0, Math.min(1, (level - threshold) / threshold));
  const bend = level >= threshold ? -12 - overThreshold * 26 : -thresholdRatio * 4;
  const scaleY =
    level >= threshold ? 1 - overThreshold * 0.48 : 1 - thresholdRatio * 0.08;
  const scaleX = 1 + Math.min(1, thresholdRatio) * 0.14;
  const flameTransform = `translateX(${bend.toFixed(1)}px) scale(${scaleX.toFixed(
    3,
  )}, ${scaleY.toFixed(3)})`;
  const glowOpacity = extinguished ? 0 : Math.max(0.12, 0.38 - progress * 0.18);

  return (
    <svg
      viewBox="0 0 220 250"
      role="img"
      aria-label={extinguished ? "Свеча потушена" : "Горящая свеча"}
      className="h-72 w-full max-w-[280px]"
    >
      <ellipse cx="110" cy="221" rx="68" ry="13" fill="#dbeafe" opacity="0.55" />
      <ellipse cx="110" cy="126" rx="60" ry="82" fill="#fde68a" opacity={glowOpacity} />

      <rect x="71" y="91" width="78" height="124" rx="23" fill="#fff7ed" />
      <path
        d="M72 103C83 118 96 111 103 100C111 116 133 117 148 101V192C148 205 138 215 125 215H95C82 215 72 205 72 192V103Z"
        fill="#fed7aa"
        opacity="0.72"
      />
      <ellipse cx="110" cy="94" rx="39" ry="15" fill="#fffbeb" />
      <path
        d="M82 95C91 87 130 87 139 95C130 103 91 103 82 95Z"
        fill="#fef3c7"
      />
      <path
        d="M86 111C93 118 98 120 103 111C108 125 119 125 124 112C130 119 137 118 144 110"
        fill="none"
        stroke="#fdba74"
        strokeLinecap="round"
        strokeWidth="5"
      />
      <path
        d="M110 89C109 82 110 76 114 70"
        fill="none"
        stroke="#57341f"
        strokeLinecap="round"
        strokeWidth="5"
      />

      <g
        className="breath-flame"
        style={{
          opacity: extinguished ? 0 : 1,
          transform: flameTransform,
          transformOrigin: "110px 86px",
        }}
      >
        <path
          d="M111 22C134 47 129 73 110 84C88 70 91 47 111 22Z"
          fill="#f97316"
        />
        <path
          d="M113 36C126 53 120 73 109 80C96 68 101 52 113 36Z"
          fill="#facc15"
        />
        <path
          d="M111 49C119 61 115 72 109 76C103 68 105 58 111 49Z"
          fill="#fff7ad"
          opacity="0.92"
        />
      </g>

      {extinguished && smokeKey > 0 && (
        <g key={smokeKey} aria-hidden="true">
          <circle className="breath-smoke breath-smoke-one" cx="104" cy="62" r="5" />
          <circle className="breath-smoke breath-smoke-two" cx="113" cy="58" r="6" />
          <circle className="breath-smoke breath-smoke-three" cx="121" cy="64" r="4.5" />
        </g>
      )}

      <style jsx>{`
        .breath-flame {
          transition:
            transform 130ms ease-out,
            opacity 420ms ease-out;
        }
        .breath-smoke {
          fill: #94a3b8;
          opacity: 0;
          animation-duration: 950ms;
          animation-timing-function: ease-out;
          animation-fill-mode: forwards;
        }
        .breath-smoke-one {
          animation-name: breath-smoke-one-rise;
        }
        .breath-smoke-two {
          animation-name: breath-smoke-two-rise;
          animation-delay: 80ms;
        }
        .breath-smoke-three {
          animation-name: breath-smoke-three-rise;
          animation-delay: 150ms;
        }
        @keyframes breath-smoke-one-rise {
          0% {
            transform: translate(0, 0) scale(0.7);
            opacity: 0.55;
          }
          100% {
            transform: translate(-18px, -36px) scale(1.45);
            opacity: 0;
          }
        }
        @keyframes breath-smoke-two-rise {
          0% {
            transform: translate(0, 0) scale(0.7);
            opacity: 0.48;
          }
          100% {
            transform: translate(6px, -42px) scale(1.55);
            opacity: 0;
          }
        }
        @keyframes breath-smoke-three-rise {
          0% {
            transform: translate(0, 0) scale(0.75);
            opacity: 0.42;
          }
          100% {
            transform: translate(20px, -32px) scale(1.35);
            opacity: 0;
          }
        }
        @media (prefers-reduced-motion: reduce) {
          .breath-flame {
            transition: none;
          }
          .breath-smoke {
            animation: none;
            opacity: 0;
          }
        }
      `}</style>
    </svg>
  );
}

export default function BreathGame() {
  const [sensitivity, setSensitivity] = useState<Sensitivity>("normal");
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [micState, setMicState] = useState<MicState>("idle");
  const [micError, setMicError] = useState<string | null>(null);
  const [level, setLevel] = useState(0);
  const [progress, setProgress] = useState(0);
  const [isBlowing, setIsBlowing] = useState(false);
  const [candleNumber, setCandleNumber] = useState(1);
  const [extinguished, setExtinguished] = useState(false);
  const [smokeKey, setSmokeKey] = useState(0);
  const [finished, setFinished] = useState(false);

  const analyserRef = useRef<AnalyserNode | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const sourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const sampleBufferRef = useRef<Float32Array<ArrayBuffer> | null>(null);
  const rafRef = useRef<number | null>(null);
  const previousTimeRef = useRef<number | null>(null);
  const rawLevelRef = useRef(0);
  const smoothLevelRef = useRef(0);
  const progressRef = useRef(0);
  const mockLevelRef = useRef(0);
  const mockUntilRef = useRef(0);
  const candleNumberRef = useRef(1);
  const sensitivityRef = useRef<Sensitivity>("normal");
  const mountedRef = useRef(false);
  const transitioningRef = useRef(false);
  const finishedRef = useRef(false);
  const recordedSessionRef = useRef(false);
  const timeoutRefs = useRef<number[]>([]);

  const threshold = SENSITIVITY[sensitivity].threshold;
  const progressPct = Math.round(progress * 100);
  const sessionPct = Math.round(((candleNumber - 1) / TOTAL_CANDLES) * 100);

  const stopMic = useCallback(() => {
    if (sourceRef.current) {
      try {
        sourceRef.current.disconnect();
      } catch {
        // A disconnected source can throw in some browsers; cleanup should stay quiet.
      }
      sourceRef.current = null;
    }
    analyserRef.current = null;
    sampleBufferRef.current = null;
    rawLevelRef.current = 0;

    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }

    const ctx = audioContextRef.current;
    audioContextRef.current = null;
    if (ctx && ctx.state !== "closed") {
      try {
        void ctx.close().catch(() => {});
      } catch {
        // Closing is best-effort; never interrupt the exercise UI.
      }
    }
  }, []);

  const startMic = useCallback(async () => {
    if (typeof window === "undefined" || typeof navigator === "undefined") return;

    stopMic();
    setMicState("loading");
    setMicError(null);

    if (!navigator.mediaDevices?.getUserMedia) {
      setMicState("error");
      setMicError("Этот браузер не умеет включать микрофон. Попробуй другое устройство.");
      return;
    }

    let stream: MediaStream | null = null;
    let ctx: AudioContext | null = null;
    let source: MediaStreamAudioSourceNode | null = null;

    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mountedRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      const AudioContextCtor = window.AudioContext;
      if (!AudioContextCtor) {
        throw new Error("AudioContext is unavailable");
      }

      ctx = new AudioContextCtor();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      analyser.smoothingTimeConstant = 0.25;
      source = ctx.createMediaStreamSource(stream);
      source.connect(analyser);

      if (ctx.state === "suspended") {
        await ctx.resume().catch(() => undefined);
      }

      if (!mountedRef.current) {
        source.disconnect();
        stream.getTracks().forEach((track) => track.stop());
        if (ctx.state !== "closed") void ctx.close().catch(() => {});
        return;
      }

      streamRef.current = stream;
      audioContextRef.current = ctx;
      analyserRef.current = analyser;
      sourceRef.current = source;
      sampleBufferRef.current = new Float32Array(analyser.fftSize);
      setMicState("ready");
    } catch (err) {
      if (source) {
        try {
          source.disconnect();
        } catch {
          // Source cleanup is best-effort after a failed setup.
        }
      }
      if (stream) stream.getTracks().forEach((track) => track.stop());
      if (ctx && ctx.state !== "closed") void ctx.close().catch(() => {});
      if (!mountedRef.current) return;
      setMicState("error");
      setMicError(micErrorMessage(err));
    }
  }, [stopMic]);

  const completeCandle = useCallback(() => {
    if (transitioningRef.current || finishedRef.current) return;

    transitioningRef.current = true;
    progressRef.current = 1;
    setProgress(1);
    setIsBlowing(false);
    setExtinguished(true);
    setSmokeKey((key) => key + 1);

    const timeout = window.setTimeout(() => {
      if (!mountedRef.current) return;

      if (candleNumberRef.current >= TOTAL_CANDLES) {
        finishedRef.current = true;
        setFinished(true);
      } else {
        candleNumberRef.current += 1;
        progressRef.current = 0;
        setCandleNumber(candleNumberRef.current);
        setProgress(0);
        setExtinguished(false);
      }

      transitioningRef.current = false;
    }, 900);

    timeoutRefs.current.push(timeout);
  }, []);

  const restart = useCallback(() => {
    timeoutRefs.current.forEach((timeout) => window.clearTimeout(timeout));
    timeoutRefs.current = [];
    transitioningRef.current = false;
    finishedRef.current = false;
    recordedSessionRef.current = false;
    candleNumberRef.current = 1;
    progressRef.current = 0;
    previousTimeRef.current = null;
    setCandleNumber(1);
    setProgress(0);
    setExtinguished(false);
    setFinished(false);
    setSmokeKey(0);
    setIsBlowing(false);
    void startMic();
  }, [startMic]);

  useEffect(() => {
    sensitivityRef.current = sensitivity;
  }, [sensitivity]);

  useEffect(() => {
    if (typeof window === "undefined") return;

    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { sensitivity?: unknown };
        if (isSensitivity(parsed.sensitivity)) {
          setSensitivity(parsed.sensitivity);
        }
      }
    } catch {
      // Settings are a convenience; invalid storage should not block play.
    } finally {
      setSettingsLoaded(true);
    }
  }, []);

  useEffect(() => {
    if (!settingsLoaded || typeof window === "undefined") return;

    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ sensitivity }));
    } catch {
      // Best-effort persistence only.
    }
  }, [settingsLoaded, sensitivity]);

  useEffect(() => {
    if (typeof window === "undefined") return;

    // DEV verification hook: call window.__umaiMockBreath(0.2) in DevTools
    // to feed a mock RMS level for 200ms when a real microphone is unavailable.
    const mockBreath = (nextLevel: number) => {
      mockLevelRef.current = clampLevel(nextLevel);
      mockUntilRef.current = performance.now() + 200;
    };

    window.__umaiMockBreath = mockBreath;
    return () => {
      if (window.__umaiMockBreath === mockBreath) {
        delete window.__umaiMockBreath;
      }
    };
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;

    mountedRef.current = true;

    const tick = (now: number) => {
      const analyser = analyserRef.current;
      const buffer = sampleBufferRef.current;

      if (analyser && buffer) {
        analyser.getFloatTimeDomainData(buffer);
        let sum = 0;
        for (let i = 0; i < buffer.length; i += 1) {
          sum += buffer[i] * buffer[i];
        }
        rawLevelRef.current = Math.sqrt(sum / buffer.length);
      }

      const targetLevel =
        now <= mockUntilRef.current ? mockLevelRef.current : rawLevelRef.current;
      const nextLevel =
        smoothLevelRef.current + (targetLevel - smoothLevelRef.current) * LEVEL_LERP;
      smoothLevelRef.current = nextLevel;
      setLevel(nextLevel);

      const dt =
        previousTimeRef.current === null
          ? 0
          : Math.min(100, now - previousTimeRef.current);
      previousTimeRef.current = now;

      const currentThreshold = SENSITIVITY[sensitivityRef.current].threshold;
      const blowingNow = nextLevel >= currentThreshold;

      if (!finishedRef.current && !transitioningRef.current) {
        progressRef.current = blowingNow
          ? Math.min(1, progressRef.current + dt / REQUIRED_BLOW_MS)
          : Math.max(0, progressRef.current - dt / PROGRESS_DRAIN_MS);
        setProgress(progressRef.current);
        setIsBlowing(blowingNow);

        if (progressRef.current >= 1) {
          completeCandle();
        }
      } else {
        setIsBlowing(false);
      }

      rafRef.current = window.requestAnimationFrame(tick);
    };

    rafRef.current = window.requestAnimationFrame(tick);
    void startMic();

    return () => {
      mountedRef.current = false;
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current);
      timeoutRefs.current.forEach((timeout) => window.clearTimeout(timeout));
      timeoutRefs.current = [];
      stopMic();
    };
  }, [completeCandle, startMic, stopMic]);

  useEffect(() => {
    if (!finished) return;

    stopMic();
    if (!recordedSessionRef.current) {
      recordedSessionRef.current = true;
      recordActivity("speech");
    }
  }, [finished, stopMic]);

  if (finished) {
    return (
      <section
        aria-label="Результат дыхательной тренировки"
        className="relative flex flex-1 flex-col items-center justify-center gap-5 overflow-hidden rounded-blob bg-white p-10 text-center shadow-clay-soft"
      >
        <ConfettiBurst />
        <div className="rounded-blob bg-gradient-to-br from-sunny-300 to-sunny-500 p-5 shadow-clay-sunny">
          <Sparkles className="h-10 w-10 text-ink" aria-hidden="true" />
        </div>
        <div>
          <p className="text-2xl font-black text-ink">Ты задул 5 свечей!</p>
          <p className="mt-2 max-w-xs text-sm font-semibold leading-relaxed text-ink/50">
            Дыхание получилось ровным и сильным. Можно сыграть ещё один раз.
          </p>
        </div>
        <div className="flex w-full flex-col gap-3 sm:flex-row">
          <button
            type="button"
            onClick={restart}
            className="flex-1 rounded-2xl bg-gradient-to-r from-brand-400 to-brand-600 px-6 py-4 text-base font-extrabold text-white shadow-clay transition hover:scale-105 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
          >
            <RotateCcw className="mr-1.5 inline h-5 w-5" aria-hidden="true" />
            Ещё раз
          </button>
          <Link
            href="/speech"
            className="flex-1 rounded-2xl bg-slate-100 px-6 py-4 text-base font-extrabold text-ink/70 transition hover:bg-slate-200 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
          >
            Назад
          </Link>
        </div>
      </section>
    );
  }

  return (
    <section
      aria-label="Задуй свечу"
      className="flex flex-1 flex-col gap-5 rounded-blob bg-white p-6 shadow-clay-soft"
    >
      <div>
        <div className="mb-1.5 flex items-center justify-between text-xs font-extrabold text-ink/50">
          <span>
            Свеча {candleNumber} из {TOTAL_CANDLES}
          </span>
          <span>{SENSITIVITY[sensitivity].label}</span>
        </div>
        <div className="h-2.5 w-full overflow-hidden rounded-full bg-brand-50">
          <div
            className="h-full rounded-full bg-gradient-to-r from-brand-400 to-brand-600 transition-all duration-300"
            style={{ width: `${sessionPct}%` }}
          />
        </div>
      </div>

      <div className="flex flex-col items-center gap-4 rounded-blob bg-gradient-to-br from-brand-50 via-white to-sunny-50 px-6 py-7 text-center shadow-clay-soft">
        <div className="inline-flex items-center gap-2 rounded-2xl bg-white px-4 py-2 text-sm font-extrabold text-ink/60 shadow-clay-soft">
          <Wind className="h-5 w-5 text-sky-500" aria-hidden="true" />
          {isBlowing ? "Отлично, держи ветерок!" : "Дуй мягко и ровно"}
        </div>

        <CandleSvg
          extinguished={extinguished}
          level={level}
          progress={progress}
          smokeKey={smokeKey}
          threshold={threshold}
        />

        <div className="w-full max-w-sm">
          <div className="mb-2 flex items-center justify-between text-xs font-extrabold text-ink/50">
            <span>Держи выдох 3 секунды</span>
            <span>{progressPct}%</span>
          </div>
          <div className="h-4 w-full overflow-hidden rounded-full bg-white shadow-inner">
            <div
              className="h-full rounded-full bg-gradient-to-r from-mint-400 via-sky-400 to-brand-500 transition-all duration-150"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      </div>

      <div className="rounded-blob bg-brand-50 p-3">
        <p className="mb-2 px-1 text-xs font-extrabold uppercase tracking-widest text-ink/45">
          Чувствительность
        </p>
        <div className="grid grid-cols-3 gap-2">
          {SENSITIVITY_ORDER.map((option) => {
            const active = option === sensitivity;
            return (
              <button
                key={option}
                type="button"
                onClick={() => setSensitivity(option)}
                className={`rounded-2xl px-3 py-3 text-sm font-extrabold transition focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 ${
                  active
                    ? "bg-gradient-to-r from-brand-400 to-brand-600 text-white shadow-clay"
                    : "bg-white text-ink/65 shadow-clay-soft hover:bg-brand-100"
                }`}
                aria-pressed={active}
                title={SENSITIVITY[option].hint}
              >
                {SENSITIVITY[option].label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="rounded-blob bg-slate-50 p-4 text-center shadow-clay-soft">
        {micState === "loading" && (
          <p className="text-sm font-extrabold text-ink/55" aria-live="polite">
            Включаем микрофон…
          </p>
        )}
        {micState === "ready" && (
          <p className="text-sm font-extrabold text-mint-700" aria-live="polite">
            Микрофон готов
          </p>
        )}
        {micState === "idle" && (
          <p className="text-sm font-extrabold text-ink/55" aria-live="polite">
            Готовим свечу
          </p>
        )}
        {micState === "error" && (
          <div className="flex flex-col items-center gap-3" aria-live="polite">
            <p className="max-w-sm text-sm font-semibold leading-relaxed text-ink/55">
              {micError}
            </p>
            <button
              type="button"
              onClick={() => void startMic()}
              className="inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-mint-400 to-sky-500 px-5 py-3 text-sm font-extrabold text-white shadow-clay transition hover:scale-105 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
            >
              <Mic className="h-5 w-5" aria-hidden="true" />
              Попробовать снова
            </button>
          </div>
        )}
      </div>

      <button
        type="button"
        onClick={restart}
        className="rounded-2xl bg-slate-100 px-6 py-4 text-base font-extrabold text-ink/70 transition hover:bg-slate-200 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
      >
        <RefreshCcw className="mr-1.5 inline h-5 w-5" aria-hidden="true" />
        Начать заново
      </button>
    </section>
  );
}
