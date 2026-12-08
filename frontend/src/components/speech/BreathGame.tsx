"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Mic, RefreshCcw, Wind } from "@/components/icons";
import { recordActivity } from "@/lib/activity";
import { useLang } from "@/lib/i18n";
import GameResult from "@/components/shared/GameResult";
import SpeechProgress from "./SpeechProgress";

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
  { threshold: number }
> = {
  low: { threshold: 0.16 },
  normal: { threshold: 0.1 },
  high: { threshold: 0.06 },
};

function isSensitivity(value: unknown): value is Sensitivity {
  return value === "low" || value === "normal" || value === "high";
}

function clampLevel(level: number): number {
  if (!Number.isFinite(level)) return 0;
  return Math.min(1, Math.max(0, level));
}

function micErrorMessage(
  err: unknown,
  t: (key: string, vars?: Record<string, string | number>) => string,
): string {
  if (err instanceof DOMException) {
    if (err.name === "NotAllowedError" || err.name === "SecurityError") {
      return t("breath.mic.permission");
    }
    if (err.name === "NotFoundError" || err.name === "DevicesNotFoundError") {
      return t("breath.mic.notFound");
    }
  }
  return t("breath.mic.generic");
}

interface CandleSvgProps {
  extinguished: boolean;
  ariaLabel: string;
  level: number;
  progress: number;
  smokeKey: number;
  threshold: number;
}

function CandleSvg({
  extinguished,
  ariaLabel,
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
      aria-label={ariaLabel}
      className="h-48 w-full max-w-xs sm:h-64"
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
            transform 200ms cubic-bezier(0.22, 1, 0.36, 1),
            opacity 420ms cubic-bezier(0.22, 1, 0.36, 1);
        }
        .breath-smoke {
          fill: #94a3b8;
          opacity: 0;
          animation-duration: 400ms;
          animation-timing-function: cubic-bezier(0.22, 1, 0.36, 1);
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
            transform: none !important;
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
  const { t } = useLang();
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
      setMicError(t("breath.mic.unsupported"));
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
      setMicError(micErrorMessage(err, t));
    }
  }, [stopMic, t]);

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
      <GameResult
        onRepeat={restart}
        exitHref="/cards"
        labels={{
          title: t("breath.result.title"),
          body: t("breath.result.body"),
        }}
      />
    );
  }

  return (
    <section
      aria-label={t("breath.aria")}
      className="flex flex-col gap-6 rounded-blob bg-white p-4 shadow-clay-soft sm:p-6"
    >
      <SpeechProgress
        label={t("breath.counter", { current: candleNumber, total: TOTAL_CANDLES })}
        completed={candleNumber - 1}
        total={TOTAL_CANDLES}
      />

      <div className="flex flex-col items-center gap-4 rounded-2xl bg-brand-50 px-4 py-8 text-center shadow-clay-soft">
        <div className="inline-flex items-center gap-2 rounded-2xl bg-white px-4 py-2 body-4 text-ink/70 shadow-clay-soft">
          <Wind className="h-5 w-5 text-brand-600" aria-hidden="true" />
          {isBlowing ? t("breath.status.active") : t("breath.status.idle")}
        </div>

        <CandleSvg
          extinguished={extinguished}
          ariaLabel={t(extinguished ? "breath.candle.extinguished" : "breath.candle.burning")}
          level={level}
          progress={progress}
          smokeKey={smokeKey}
          threshold={threshold}
        />

        <div className="w-full max-w-sm">
          <div className="mb-2 flex items-center justify-between caption-3 text-ink/60">
            <span>{t("breath.hold")}</span>
            <span>{progressPct}%</span>
          </div>
          <div role="progressbar" aria-label={t("breath.hold")} aria-valuenow={progressPct} className="h-2 w-full overflow-hidden rounded-full bg-sky-100">
            <div
              className="h-full rounded-full bg-sky-500"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      </div>

      <div className="rounded-2xl bg-sky-50 p-4 text-center">
        {micState === "loading" && (
          <p className="body-4 text-ink/60" aria-live="polite">
            {t("breath.mic.loading")}
          </p>
        )}
        {micState === "ready" && (
          <p className="body-4 text-mint-700" aria-live="polite">
            {t("breath.mic.ready")}
          </p>
        )}
        {micState === "idle" && (
          <p className="body-4 text-ink/60" aria-live="polite">
            {t("breath.mic.idle")}
          </p>
        )}
        {micState === "error" && (
          <div className="flex flex-col items-center gap-3" aria-live="polite">
            <p className="max-w-sm body-3 text-ink/60">
              {micError}
            </p>
            <button
              type="button"
              onClick={() => void startMic()}
              className="min-h-12 inline-flex items-center justify-center gap-2 rounded-2xl bg-brand-500 px-6 py-3 button-sm text-white shadow-clay-soft motion-safe:transition-transform hover:bg-brand-600 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 motion-safe:active:scale-[0.98]"
            >
              <Mic className="h-5 w-5" aria-hidden="true" />
              {t("breath.mic.retry")}
            </button>
          </div>
        )}
      </div>

      <button
        type="button"
        onClick={restart}
        className="min-h-12 rounded-2xl bg-brand-50 px-6 py-4 button-md text-ink/70 motion-safe:transition-transform hover:bg-brand-100 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 motion-safe:active:scale-[0.98]"
      >
        <RefreshCcw className="mr-2 inline h-5 w-5" aria-hidden="true" />
        {t("speech.common.restart")}
      </button>
    </section>
  );
}
