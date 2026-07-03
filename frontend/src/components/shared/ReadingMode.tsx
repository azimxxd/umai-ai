"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Pause,
  Play,
  RotateCcw,
  Settings,
  Volume2,
  X,
} from "lucide-react";
import { API_URL, ApiError, type WordTiming } from "@/lib/api";
import { recordListen } from "@/lib/profile";
import { recordActivity } from "@/lib/activity";
import {
  DEFAULT_READING,
  buildSentenceFallback,
  buildWords,
  fetchTimingsSidecar,
  findActive,
  getReadingSettings,
  postTTS,
  saveReadingSettings,
  type ReadingSettings,
  type SentenceTiming,
  type Word,
} from "@/lib/reading";

export interface ReadingModeProps {
  open: boolean;
  onClose: () => void;
  text: string; // result.simplified_text — source of truth for words
  language: string; // "kk" | "ru"
  audioUrl?: string; // result.audio_url — if present, use directly
  timings?: WordTiming[]; // result.timings — inline, preferred
  adaptationId: string; // result.id — used to fetch fresh TTS if no audioUrl
}

const FONT_SCALE: Record<1 | 2 | 3, string> = {
  1: "1.6rem",
  2: "2rem",
  3: "2.5rem",
};

const THEME_CLASS: Record<ReadingSettings["theme"], string> = {
  white: "rm-theme-white",
  warm: "rm-theme-warm",
  dark: "rm-theme-dark",
};

type AudioState = "resolving" | "ready" | "unavailable";

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(mq.matches);
    const handler = (e: MediaQueryListEvent) => setReduced(e.matches);
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, []);
  return reduced;
}

export default function ReadingMode({
  open,
  onClose,
  text,
  language,
  audioUrl,
  timings,
  adaptationId,
}: ReadingModeProps) {
  const [mounted, setMounted] = useState(false);
  const [settings, setSettings] = useState<ReadingSettings>(DEFAULT_READING);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [resolvedAudioUrl, setResolvedAudioUrl] = useState<string>("");
  const [resolvedTimings, setResolvedTimings] = useState<WordTiming[]>([]);
  const [audioState, setAudioState] = useState<AudioState>("resolving");
  const [notice, setNotice] = useState<string>("");

  const [isPlaying, setIsPlaying] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastIndexRef = useRef(-1);
  const lastScrollRef = useRef(0);
  const listenCountedRef = useRef(false);
  const resolveTokenRef = useRef(0);

  const reducedMotion = usePrefersReducedMotion();

  // Portal target must wait for client mount (SSR-safe, static export).
  useEffect(() => setMounted(true), []);

  // Load persisted settings once on open.
  useEffect(() => {
    if (open) setSettings(getReadingSettings());
  }, [open]);

  // Close on Esc.
  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [open, onClose]);

  // Lock body scroll while open.
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  const words = useMemo(
    () => buildWords(text, resolvedTimings),
    [text, resolvedTimings],
  );

  const searchableWords = useMemo(() => {
    const withIndex: { start_ms: number; wordIndex: number }[] = [];
    words.forEach((w, i) => {
      if (!w.isSpace) withIndex.push({ start_ms: w.start, wordIndex: i });
    });
    return withIndex;
  }, [words]);

  const sentenceFallback = useMemo<SentenceTiming[]>(() => {
    if (resolvedTimings.length > 0) return [];
    if (!duration || duration <= 0) return [];
    return buildSentenceFallback(words, duration);
  }, [words, resolvedTimings, duration]);

  const usingSentenceFallback =
    resolvedTimings.length === 0 && sentenceFallback.length > 0;

  // ---------- resolve audio + timings (priority order, spec §3.2) ----------
  useEffect(() => {
    if (!open) return;
    const token = ++resolveTokenRef.current;
    setNotice("");
    setActiveIndex(-1);
    lastIndexRef.current = -1;

    async function resolve() {
      // Case 1: audioUrl + non-empty timings.
      if (audioUrl && timings && timings.length > 0) {
        setResolvedAudioUrl(audioUrl);
        setResolvedTimings(timings);
        setAudioState("ready");
        return;
      }

      // Case 2: audioUrl present, timings empty — try sidecar.
      if (audioUrl) {
        setResolvedAudioUrl(audioUrl);
        const sidecar = await fetchTimingsSidecar(audioUrl);
        if (token !== resolveTokenRef.current) return;
        setResolvedTimings(sidecar); // [] falls through to sentence fallback
        setAudioState("ready");
        return;
      }

      // Case 3: no audioUrl — request fresh TTS (authed).
      try {
        const res = await postTTS(text, language);
        if (token !== resolveTokenRef.current) return;
        setResolvedAudioUrl(res.audio_url);
        setResolvedTimings(res.timings);
        setAudioState("ready");
      } catch (err) {
        if (token !== resolveTokenRef.current) return;
        const status = err instanceof ApiError ? err.status : 0;
        if (status === 401) {
          setNotice("Озвучка недоступна — можно читать самому.");
        } else if (status === 429) {
          setNotice("Слишком много запросов озвучки. Попробуй чуть позже.");
        } else {
          setNotice("Озвучка недоступна — можно читать самому.");
        }
        setAudioState("unavailable");
      }
    }

    void resolve();
  }, [open, audioUrl, timings, text, language, adaptationId]);

  // ---------- rAF sync loop ----------
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !isPlaying) return;

    const tick = () => {
      const tMs = audio.currentTime * 1000;
      let i: number;
      if (resolvedTimings.length > 0) {
        const idx = findActive(
          searchableWords.map((w) => ({ start_ms: w.start_ms })),
          tMs,
        );
        i = idx >= 0 ? searchableWords[idx].wordIndex : -1;
      } else if (sentenceFallback.length > 0) {
        const sIdx = findActive(sentenceFallback, tMs);
        i = sIdx >= 0 ? -1000 - sIdx : -1; // encode sentence index (see render)
      } else {
        i = -1;
      }
      if (i !== lastIndexRef.current) {
        lastIndexRef.current = i;
        setActiveIndex(i);
      }
      setCurrentTime(audio.currentTime);
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [isPlaying, resolvedTimings, searchableWords, sentenceFallback]);

  // Active word indices for the current frame (single word, or all words of
  // the active sentence in fallback mode).
  const activeWordIndices = useMemo(() => {
    if (activeIndex === -1) return new Set<number>();
    if (activeIndex <= -1000) {
      const sIdx = -1000 - activeIndex;
      const sentence = sentenceFallback[sIdx];
      return new Set(sentence ? sentence.wordIndices : []);
    }
    return new Set([activeIndex]);
  }, [activeIndex, sentenceFallback]);

  // ---------- autoscroll (throttled, centered) ----------
  useEffect(() => {
    if (activeWordIndices.size === 0) return;
    const now = Date.now();
    if (now - lastScrollRef.current < 250) return;
    lastScrollRef.current = now;
    let firstIndex = Infinity;
    activeWordIndices.forEach((idx) => {
      if (idx < firstIndex) firstIndex = idx;
    });
    const el = containerRef.current?.querySelector(
      `[data-wi="${firstIndex}"]`,
    );
    el?.scrollIntoView({
      block: "center",
      inline: "nearest",
      behavior: reducedMotion ? "auto" : "smooth",
    });
  }, [activeWordIndices, reducedMotion]);

  // ---------- apply settings: playbackRate ----------
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.playbackRate = settings.rate;
  }, [settings.rate, resolvedAudioUrl]);

  const updateSettings = useCallback((next: ReadingSettings) => {
    setSettings(next);
    saveReadingSettings(next);
  }, []);

  const handlePlayPause = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) {
      void audio.play();
    } else {
      audio.pause();
    }
  }, []);

  const handleRestart = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.currentTime = 0;
    setActiveIndex(-1);
    lastIndexRef.current = -1;
    if (audio.paused) void audio.play();
  }, []);

  const handleScrub = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.currentTime = Number(e.target.value);
    setCurrentTime(audio.currentTime);
  }, []);

  if (!mounted || !open) return null;

  const hasAudio = audioState === "ready" && !!resolvedAudioUrl;
  const fontSize = FONT_SCALE[settings.fontSize];

  const overlay = (
    <div
      className={`fixed inset-0 z-50 flex flex-col ${THEME_CLASS[settings.theme]}`}
      style={{ background: "var(--rm-bg)", color: "var(--rm-text)" }}
      role="dialog"
      aria-modal="true"
      aria-label="Режим чтения с озвучкой"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <div className="flex items-center gap-2 rounded-full bg-white/70 px-3 py-1.5 text-xs font-black tracking-wide text-ink/70 shadow-clay-soft">
          <Volume2 className="h-4 w-4" aria-hidden="true" />
          {language === "kk" ? "Қазақша" : "Русский"}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSettingsOpen((s) => !s)}
            aria-label="Настройки чтения"
            aria-expanded={settingsOpen}
            className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/80 text-ink shadow-clay-soft transition hover:scale-105 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
          >
            <Settings className="h-5 w-5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть режим чтения"
            className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/80 text-ink shadow-clay-soft transition hover:scale-105 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Settings panel */}
      {settingsOpen && (
        <div className="mx-4 mb-2 rounded-blob bg-white/90 p-4 shadow-clay-soft sm:mx-6">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <p className="mb-2 text-xs font-black uppercase tracking-wide text-ink/50">
                Размер текста
              </p>
              <div className="flex gap-2">
                {([1, 2, 3] as const).map((size) => (
                  <button
                    key={size}
                    type="button"
                    onClick={() => updateSettings({ ...settings, fontSize: size })}
                    aria-pressed={settings.fontSize === size}
                    className={`h-11 flex-1 rounded-xl text-sm font-extrabold transition focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 ${
                      settings.fontSize === size
                        ? "bg-gradient-to-r from-brand-400 to-brand-600 text-white shadow-clay"
                        : "bg-slate-100 text-ink/60 hover:bg-slate-200"
                    }`}
                  >
                    {"A".repeat(size)}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <p className="mb-2 text-xs font-black uppercase tracking-wide text-ink/50">
                Скорость озвучки
              </p>
              <div className="flex gap-2">
                {([0.75, 1, 1.25] as const).map((rate) => (
                  <button
                    key={rate}
                    type="button"
                    onClick={() => updateSettings({ ...settings, rate })}
                    aria-pressed={settings.rate === rate}
                    className={`h-11 flex-1 rounded-xl text-sm font-extrabold transition focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 ${
                      settings.rate === rate
                        ? "bg-gradient-to-r from-mint-400 to-sky-500 text-white shadow-clay-soft"
                        : "bg-slate-100 text-ink/60 hover:bg-slate-200"
                    }`}
                  >
                    {rate}x
                  </button>
                ))}
              </div>
            </div>

            <div>
              <p className="mb-2 text-xs font-black uppercase tracking-wide text-ink/50">
                Межбуквенный интервал
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() =>
                    updateSettings({
                      ...settings,
                      letterSpacing: Math.max(0, +(settings.letterSpacing - 0.01).toFixed(2)),
                    })
                  }
                  aria-label="Уменьшить интервал"
                  className="h-11 flex-1 rounded-xl bg-slate-100 text-lg font-extrabold text-ink/60 transition hover:bg-slate-200 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
                >
                  −
                </button>
                <button
                  type="button"
                  onClick={() =>
                    updateSettings({
                      ...settings,
                      letterSpacing: Math.min(0.12, +(settings.letterSpacing + 0.01).toFixed(2)),
                    })
                  }
                  aria-label="Увеличить интервал"
                  className="h-11 flex-1 rounded-xl bg-slate-100 text-lg font-extrabold text-ink/60 transition hover:bg-slate-200 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
                >
                  +
                </button>
              </div>
            </div>

            <div>
              <p className="mb-2 text-xs font-black uppercase tracking-wide text-ink/50">
                Межстрочный интервал
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() =>
                    updateSettings({
                      ...settings,
                      lineHeight: Math.max(1.2, +(settings.lineHeight - 0.1).toFixed(1)),
                    })
                  }
                  aria-label="Уменьшить межстрочный интервал"
                  className="h-11 flex-1 rounded-xl bg-slate-100 text-lg font-extrabold text-ink/60 transition hover:bg-slate-200 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
                >
                  −
                </button>
                <button
                  type="button"
                  onClick={() =>
                    updateSettings({
                      ...settings,
                      lineHeight: Math.min(3, +(settings.lineHeight + 0.1).toFixed(1)),
                    })
                  }
                  aria-label="Увеличить межстрочный интервал"
                  className="h-11 flex-1 rounded-xl bg-slate-100 text-lg font-extrabold text-ink/60 transition hover:bg-slate-200 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
                >
                  +
                </button>
              </div>
            </div>

            <div className="sm:col-span-2">
              <p className="mb-2 text-xs font-black uppercase tracking-wide text-ink/50">
                Тема
              </p>
              <div className="flex gap-2">
                {(
                  [
                    { id: "white", label: "Белая", swatch: "#ffffff" },
                    { id: "warm", label: "Тёплая", swatch: "#fdf6e3" },
                    { id: "dark", label: "Тёмная", swatch: "#2a2438" },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => updateSettings({ ...settings, theme: t.id })}
                    aria-pressed={settings.theme === t.id}
                    className={`flex h-11 flex-1 items-center justify-center gap-2 rounded-xl text-sm font-extrabold transition focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 ${
                      settings.theme === t.id
                        ? "bg-gradient-to-r from-sunny-300 to-sunny-500 text-ink shadow-clay-sunny"
                        : "bg-slate-100 text-ink/60 hover:bg-slate-200"
                    }`}
                  >
                    <span
                      className="h-4 w-4 rounded-full border border-black/10"
                      style={{ background: t.swatch }}
                      aria-hidden="true"
                    />
                    {t.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Notice (guest/quota/failure) */}
      {notice && (
        <div className="mx-4 mb-2 rounded-2xl bg-sunny-100 px-4 py-2.5 text-center text-sm font-bold text-ink/70 sm:mx-6">
          {notice}
        </div>
      )}

      {/* Reading text */}
      <div
        ref={containerRef}
        className="flex-1 overflow-y-auto px-4 sm:px-8"
        style={{ scrollPaddingBlock: "40vh" }}
      >
        <div
          className="mx-auto max-w-3xl py-[40vh] font-bold"
          style={{
            fontSize,
            letterSpacing: `${settings.letterSpacing}em`,
            lineHeight: settings.lineHeight,
          }}
        >
          {words.map((w, i) =>
            w.isSpace ? (
              <span key={i}>{w.text}</span>
            ) : (
              <span
                key={i}
                data-wi={i}
                className={
                  activeWordIndices.has(i) ? "rm-word rm-word-active" : "rm-word"
                }
              >
                {w.text}
              </span>
            ),
          )}
        </div>
      </div>

      {/* Audio element (hidden, controls are custom below) */}
      {hasAudio && (
        <audio
          ref={audioRef}
          src={`${API_URL}${resolvedAudioUrl}`}
          preload="auto"
          className="hidden"
          onPlay={() => {
            setIsPlaying(true);
            if (!listenCountedRef.current) {
              listenCountedRef.current = true;
              recordListen();
              recordActivity("reading");
            }
          }}
          onPause={() => setIsPlaying(false)}
          onEnded={() => {
            setIsPlaying(false);
            setActiveIndex(-1);
            lastIndexRef.current = -1;
          }}
          onLoadedMetadata={(e) => {
            setDuration(e.currentTarget.duration || 0);
            e.currentTarget.playbackRate = settings.rate;
          }}
          onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        />
      )}

      {/* Bottom controls */}
      <div className="border-t border-black/5 bg-white/70 px-4 py-3 backdrop-blur sm:px-6">
        {hasAudio ? (
          <div className="mx-auto flex max-w-3xl items-center gap-3">
            <button
              type="button"
              onClick={handleRestart}
              aria-label="Начать сначала"
              className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-white text-ink shadow-clay-soft transition hover:scale-105 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
            >
              <RotateCcw className="h-6 w-6" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={handlePlayPause}
              aria-label={isPlaying ? "Пауза" : "Слушать"}
              className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-r from-brand-400 to-brand-600 text-white shadow-clay transition hover:scale-105 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
            >
              {isPlaying ? (
                <Pause className="h-7 w-7" aria-hidden="true" />
              ) : (
                <Play className="h-7 w-7" aria-hidden="true" />
              )}
            </button>
            <input
              type="range"
              min={0}
              max={duration || 0}
              step={0.1}
              value={currentTime}
              onChange={handleScrub}
              aria-label="Перемотка"
              className="h-3 flex-1 cursor-pointer accent-brand-500"
            />
          </div>
        ) : audioState === "resolving" ? (
          <p className="text-center text-sm font-bold text-ink/50">
            Готовим озвучку…
          </p>
        ) : (
          <p className="text-center text-sm font-bold text-ink/50">
            Читай в своём темпе — настройки шрифта работают и без звука.
          </p>
        )}
        {usingSentenceFallback && hasAudio && (
          <p className="mt-1 text-center text-[0.7rem] font-semibold text-ink/40">
            Подсветка по предложениям (для этой записи нет точных таймингов слов)
          </p>
        )}
      </div>
    </div>
  );

  return createPortal(overlay, document.body);
}
