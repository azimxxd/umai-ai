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
import { PendingSyncError } from "@/lib/sync";
import {
  matchWords,
  speechSupported,
  startRecognition,
  type RecognitionHandle,
} from "@/lib/speech";
import {
  DEFAULT_READING,
  buildSentenceFallback,
  buildWords,
  fetchReadingSessions,
  fetchTimingsSidecar,
  findActive,
  getReadingSettings,
  postReadingSession,
  postTTS,
  saveReadingSettings,
  splitSyllables,
  type ReadingSession,
  type ReadingSettings,
  type SentenceTiming,
} from "@/lib/reading";

export interface ReadingModeProps {
  open: boolean;
  onClose: () => void;
  text: string; // result.simplified_text — source of truth/fallback for words
  language: string; // "kk" | "ru"
  audioUrl?: string; // result.audio_url — if present, use directly (easy level only)
  timings?: WordTiming[]; // result.timings — inline, preferred (easy level only)
  adaptationId: string; // result.id — used to fetch fresh TTS if no audioUrl
  startInSpeak?: boolean;
  /**
   * v2, additive: easy/very_easy simplification tiers (mirrors
   * AdaptationResponse.levels in lib/api.ts, declared locally here so this
   * component stays independent of the api.ts contract). The precomputed
   * `audioUrl`/`timings` above apply ONLY to the `easy` tier — `very_easy`
   * has no precomputed audio and is always synthesized on the fly.
   */
  levels?: { easy?: string; very_easy?: string } | null;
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
type OverlayMode = "listen" | "speak";
type SpeechPhase = "idle" | "listening" | "finished";

interface SpeechResult {
  readCount: number;
  total: number;
  stars: number;
  wordFlags: boolean[];
  missedWords: string[];
  durationMs: number;
  wcpm: number | null;
  trialNumber: number;
  previousWcpm?: number | null;
  saveStatus: "saving" | "saved" | "pending" | "error";
  saveMessage?: string;
  /** True when the child self-reported reading (no speech recognition). */
  selfReported?: boolean;
}

function byTrialThenCreated(a: ReadingSession, b: ReadingSession): number {
  if (a.trial_number !== b.trial_number) return a.trial_number - b.trial_number;
  return new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
}

function latestAttempt(sessions: ReadingSession[]): ReadingSession | null {
  const sorted = [...sessions].sort(byTrialThenCreated);
  return sorted.length > 0 ? sorted[sorted.length - 1] : null;
}

function roundedWcpm(value: number): number {
  return Math.max(0, Math.round(value));
}

function fluencyDeltaMessage(result: SpeechResult): string {
  if (result.wcpm === null) return "Занятие завершено. Скорость и точность не измерялись.";
  if (typeof result.previousWcpm !== "number") {
    return "Это первая попытка для этого текста. Теперь есть с чем сравнить!";
  }

  const delta = Math.round(result.wcpm - result.previousWcpm);
  if (delta > 0) return `Ты стал быстрее на ${delta} слов/мин!`;
  if (delta === 0) return "Темп такой же. Повтор помогает читать увереннее.";
  return `Сейчас на ${Math.abs(delta)} слов/мин спокойнее. Можно разогнаться ещё раз.`;
}

function ttsFailureNotice(err: unknown): string {
  const status = err instanceof ApiError ? err.status : 0;
  if (status === 429) {
    return "Слишком много запросов озвучки. Попробуй чуть позже.";
  }
  return "Озвучка недоступна — можно читать самому.";
}

// U+2011 NON-BREAKING HYPHEN — visually joins syllables without becoming a
// line-wrap point (built via fromCharCode to keep the source file plain-ASCII).
const SYLLABLE_JOINER = String.fromCharCode(0x2011);

// Leading/trailing punctuation kept as-is; only the letter core is split
// into syllables. Words with no letter run (or a mid-word non-letter split,
// e.g. a hyphen) are returned unchanged — a safe, conservative fallback.
const WORD_CORE_RE = /^(\P{L}*)(\p{L}+)(\P{L}*)$/u;

function renderSyllableText(wordText: string, language: string): string {
  const match = wordText.match(WORD_CORE_RE);
  if (!match) return wordText;
  const [, prefix, core, suffix] = match;
  return `${prefix}${splitSyllables(core, language).join(SYLLABLE_JOINER)}${suffix}`;
}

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
  startInSpeak = false,
  levels,
}: ReadingModeProps) {
  const [mounted, setMounted] = useState(false);
  const [settings, setSettings] = useState<ReadingSettings>(DEFAULT_READING);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [activeLevel, setActiveLevelState] = useState<"easy" | "very_easy">(
    DEFAULT_READING.level,
  );

  // very_easy is only selectable when the backend actually sent it — older
  // history entries (pre-v2) have no `levels` at all.
  const hasVeryEasy = Boolean(levels?.very_easy);
  const activeText =
    (activeLevel === "very_easy" ? levels?.very_easy : levels?.easy) ?? text;

  const [resolvedAudioUrl, setResolvedAudioUrl] = useState<string>("");
  const [resolvedTimings, setResolvedTimings] = useState<WordTiming[]>([]);
  const [audioState, setAudioState] = useState<AudioState>("resolving");
  const [notice, setNotice] = useState<string>("");

  const [isPlaying, setIsPlaying] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [overlayMode, setOverlayMode] = useState<OverlayMode>("listen");
  const [speechPhase, setSpeechPhase] = useState<SpeechPhase>("idle");
  const [readWordFlags, setReadWordFlags] = useState<boolean[]>([]);
  const [speechMessage, setSpeechMessage] = useState("");
  const [speechResult, setSpeechResult] = useState<SpeechResult | null>(null);
  // True while running the no-mic "read aloud + self-report" speak flow.
  const [speechSelfMode, setSpeechSelfMode] = useState(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const recognitionRef = useRef<RecognitionHandle | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastIndexRef = useRef(-1);
  const lastScrollRef = useRef(0);
  const listenCountedRef = useRef(false);
  const resolveTokenRef = useRef(0);
  const speechTokenRef = useRef(0);
  const speechSaveTokenRef = useRef(0);
  const autoSpeakKeyRef = useRef("");
  const speechStartedAtRef = useRef(0);
  const speechTrialRef = useRef(1);
  const speechFinishedRef = useRef(false);
  const readWordFlagsRef = useRef<boolean[]>([]);
  const speechTargetsRef = useRef<{ targetWords: string[]; wordIndices: number[] }>({
    targetWords: [],
    wordIndices: [],
  });

  const reducedMotion = usePrefersReducedMotion();

  const stopRecognition = useCallback(() => {
    speechTokenRef.current += 1;
    const recognition = recognitionRef.current;
    if (!recognition) return;
    recognitionRef.current = null;
    try {
      recognition.stop();
    } catch (err) {
      console.warn("Speech recognition stop failed", err);
    }
  }, []);

  const resetAudioHighlight = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    setActiveIndex(-1);
    lastIndexRef.current = -1;
  }, []);

  const handleClose = useCallback(() => {
    stopRecognition();
    const audio = audioRef.current;
    if (audio) audio.muted = false;
    onClose();
  }, [onClose, stopRecognition]);

  // Portal target must wait for client mount (SSR-safe, static export).
  useEffect(() => setMounted(true), []);

  // Load persisted settings once on open; clamp the level to "easy" when
  // this text has no very_easy tier (older history entries, pre-v2).
  useEffect(() => {
    if (!open) return;
    const loaded = getReadingSettings();
    setSettings(loaded);
    setActiveLevelState(hasVeryEasy ? loaded.level : "easy");
  }, [open, hasVeryEasy]);

  useEffect(() => {
    speechSaveTokenRef.current += 1;
    speechTrialRef.current = 1;
  }, [adaptationId]);

  // Close on Esc.
  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") handleClose();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [open, handleClose]);

  // Lock body scroll while open.
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  // Stop speech recognition if the portal closes or unmounts mid-session.
  useEffect(() => {
    if (!open) {
      speechSaveTokenRef.current += 1;
      autoSpeakKeyRef.current = "";
      stopRecognition();
      const audio = audioRef.current;
      if (audio) audio.muted = false;
      setOverlayMode("listen");
      setSpeechPhase("idle");
      setSpeechMessage("");
      setSpeechResult(null);
      setSpeechSelfMode(false);
      setReadWordFlags([]);
      readWordFlagsRef.current = [];
      speechStartedAtRef.current = 0;
      speechFinishedRef.current = false;
      return;
    }

    return () => {
      stopRecognition();
    };
  }, [open, stopRecognition]);

  const words = useMemo(
    () => buildWords(activeText, resolvedTimings),
    [activeText, resolvedTimings],
  );

  const searchableWords = useMemo(() => {
    const withIndex: { start_ms: number; wordIndex: number }[] = [];
    words.forEach((w, i) => {
      if (!w.isSpace) withIndex.push({ start_ms: w.start, wordIndex: i });
    });
    return withIndex;
  }, [words]);

  const speechTargets = useMemo(() => {
    const targetWords: string[] = [];
    const wordIndices: number[] = [];
    words.forEach((w, i) => {
      if (!w.isSpace) {
        targetWords.push(w.text);
        wordIndices.push(i);
      }
    });
    return { targetWords, wordIndices };
  }, [words]);

  const totalSpeechWords = speechTargets.targetWords.length;
  const readCount = useMemo(
    () => readWordFlags.filter(Boolean).length,
    [readWordFlags],
  );
  const readWordIndices = useMemo(() => {
    const indices = new Set<number>();
    readWordFlags.forEach((read, i) => {
      if (!read) return;
      const wordIndex = speechTargets.wordIndices[i];
      if (typeof wordIndex === "number") indices.add(wordIndex);
    });
    return indices;
  }, [readWordFlags, speechTargets]);

  useEffect(() => {
    speechTargetsRef.current = speechTargets;
  }, [speechTargets]);

  useEffect(() => {
    readWordFlagsRef.current = readWordFlags;
  }, [readWordFlags]);

  useEffect(() => {
    if (overlayMode !== "speak") return;
    setReadWordFlags((prev) => {
      if (prev.length === totalSpeechWords) return prev;
      const next = Array.from(
        { length: totalSpeechWords },
        (_, i) => prev[i] ?? false,
      );
      readWordFlagsRef.current = next;
      return next;
    });
  }, [overlayMode, totalSpeechWords]);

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
      // very_easy has no precomputed audio (spec: audioUrl/timings apply to
      // `easy` only) — always synthesize it on the fly.
      if (activeLevel === "very_easy") {
        try {
          const res = await postTTS(activeText, language);
          if (token !== resolveTokenRef.current) return;
          setResolvedAudioUrl(res.audio_url);
          setResolvedTimings(res.timings);
          setAudioState("ready");
        } catch (err) {
          if (token !== resolveTokenRef.current) return;
          setNotice(ttsFailureNotice(err));
          setAudioState("unavailable");
        }
        return;
      }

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
        const res = await postTTS(activeText, language);
        if (token !== resolveTokenRef.current) return;
        setResolvedAudioUrl(res.audio_url);
        setResolvedTimings(res.timings);
        setAudioState("ready");
      } catch (err) {
        if (token !== resolveTokenRef.current) return;
        setNotice(ttsFailureNotice(err));
        setAudioState("unavailable");
      }
    }

    void resolve();
  }, [open, audioUrl, timings, activeText, activeLevel, language, adaptationId]);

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

  // ---------- reading window (dim everything off the active line) ----------
  // Imperative classList toggling (not React state per word) — word spans
  // are keyed by index and re-render on every audio tick, so tracking dim
  // state in React would mean one state slot per word.
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    if (!settings.readingWindow || activeWordIndices.size === 0) {
      container.querySelectorAll(".rm-word-dim").forEach((el) => {
        el.classList.remove("rm-word-dim");
      });
      return;
    }

    let firstIndex = Infinity;
    activeWordIndices.forEach((idx) => {
      if (idx < firstIndex) firstIndex = idx;
    });
    const activeEl = container.querySelector<HTMLElement>(
      `[data-wi="${firstIndex}"]`,
    );
    if (!activeEl) return;

    const activeTop = activeEl.offsetTop;
    const halfLine = Math.max(1, activeEl.offsetHeight) / 2;

    container.querySelectorAll<HTMLElement>("[data-wi]").forEach((el) => {
      const dim = Math.abs(el.offsetTop - activeTop) > halfLine;
      el.classList.toggle("rm-word-dim", dim);
    });
  }, [activeWordIndices, settings.readingWindow]);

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

  const selectLevel = useCallback(
    (level: "easy" | "very_easy") => {
      const audio = audioRef.current;
      if (audio) {
        audio.pause();
        audio.currentTime = 0;
      }
      setIsPlaying(false);
      setResolvedAudioUrl("");
      setResolvedTimings([]);
      setAudioState("resolving");
      setActiveLevelState(level);
      updateSettings({ ...settings, level });
    },
    [settings, updateSettings],
  );

  const persistSpeechResult = useCallback(
    async (result: SpeechResult, saveToken: number) => {
      let priorAttempts: ReadingSession[] = [];
      try {
        priorAttempts = (await fetchReadingSessions(adaptationId)).filter(
          (attempt) => attempt.assessment_source === "speech" &&
            attempt.language === language && attempt.text_level === activeLevel,
        );
      } catch {
        priorAttempts = [];
      }

      const maxPriorTrial = priorAttempts.reduce(
        (max, attempt) => Math.max(max, attempt.trial_number),
        0,
      );
      const trialNumber = Math.max(result.trialNumber, maxPriorTrial + 1);
      const previousAttempt = latestAttempt(priorAttempts);

      if (
        speechSaveTokenRef.current === saveToken &&
        trialNumber !== result.trialNumber
      ) {
        setSpeechResult((current) =>
          current ? { ...current, trialNumber } : current,
        );
      }

      try {
        const saved = await postReadingSession({
          text_id: adaptationId,
          trial_number: trialNumber,
          word_count: result.total,
          correct_words: result.selfReported ? 0 : result.readCount,
          missed_words: result.selfReported ? [] : result.missedWords,
          duration_ms: result.durationMs,
          assessment_source: result.selfReported ? "self_report" : "speech",
          language: language === "kk" ? "kk" : "ru",
          text_level: activeLevel,
        });

        let attemptsAfterSave: ReadingSession[] = priorAttempts;
        try {
          attemptsAfterSave = (await fetchReadingSessions(adaptationId)).filter(
            (attempt) => attempt.assessment_source === "speech" &&
              attempt.language === language && attempt.text_level === activeLevel,
          );
        } catch {
          attemptsAfterSave = priorAttempts;
        }

        const previousAfterSave =
          latestAttempt(attemptsAfterSave.filter((attempt) => attempt.id !== saved.id)) ??
          previousAttempt;
        const maxSavedTrial = attemptsAfterSave.reduce(
          (max, attempt) => Math.max(max, attempt.trial_number),
          trialNumber,
        );
        speechTrialRef.current = Math.max(speechTrialRef.current, maxSavedTrial + 1);

        if (speechSaveTokenRef.current !== saveToken) return;
        setSpeechResult((current) =>
          current
            ? {
                ...current,
                trialNumber: saved.trial_number,
                wcpm: saved.wcpm,
                previousWcpm: previousAfterSave?.wcpm ?? null,
                saveStatus: "saved",
                saveMessage: "Попытка сохранена.",
              }
            : current,
        );
      } catch (err) {
        if (speechSaveTokenRef.current !== saveToken) return;
        const message =
          err instanceof PendingSyncError ? err.message : err instanceof ApiError && err.status === 401
            ? "Войди, чтобы сохранить попытку и сравнить прогресс."
            : "Не удалось сохранить попытку. Показали результат на экране.";
        setSpeechResult((current) =>
          current
            ? {
                ...current,
                previousWcpm: previousAttempt?.wcpm ?? null,
                saveStatus: err instanceof PendingSyncError ? "pending" : "error",
                saveMessage: message,
              }
            : current,
        );
      }
    },
    [adaptationId, language, activeLevel],
  );

  const finishSpeechSession = useCallback(
    (matchedCount: number, stopCurrentRecognition: boolean, selfReported = false) => {
      if (speechFinishedRef.current) return;
      const targets = speechTargetsRef.current.targetWords;
      const total = targets.length;
      const currentFlags = targets.map((_, i) => Boolean(readWordFlagsRef.current[i]));
      const flagCount = currentFlags.filter(Boolean).length;
      const safeCount = Math.min(Math.max(flagCount || matchedCount, 0), total);
      if (safeCount <= 0 || total <= 0) return;

      speechFinishedRef.current = true;
      if (stopCurrentRecognition) stopRecognition();

      const startedAt = speechStartedAtRef.current || performance.now();
      const durationMs = Math.max(1, Math.round(performance.now() - startedAt));
      const ratio = safeCount / total;
      const stars = ratio >= 0.8 ? 3 : ratio >= 0.5 ? 2 : 1;
      const missedWords = selfReported ? [] : targets.filter((_, i) => !currentFlags[i]);
      const wcpm = selfReported ? null : safeCount / (durationMs / 60000);
      const trialNumber = speechTrialRef.current;
      speechTrialRef.current = trialNumber + 1;
      const saveToken = speechSaveTokenRef.current + 1;
      speechSaveTokenRef.current = saveToken;
      const result: SpeechResult = {
        readCount: safeCount,
        total,
        stars,
        wordFlags: currentFlags,
        missedWords,
        durationMs,
        wcpm,
        trialNumber,
        previousWcpm: null,
        saveStatus: "saving",
        selfReported,
      };
      if (selfReported) {
        try {
          window.localStorage.setItem(
            `umai:selfReported:${adaptationId}:${trialNumber}`,
            "1",
          );
        } catch {
          // Private-mode / storage-disabled is non-fatal — flag stays in state.
        }
      }
      setSpeechPhase("finished");
      setSpeechResult(result);
      recordActivity("speech", { stars });
      void persistSpeechResult(result, saveToken);
    },
    [adaptationId, persistSpeechResult, stopRecognition],
  );

  const endSpeechSessionGracefully = useCallback(
    (stopCurrentRecognition: boolean) => {
      if (!stopCurrentRecognition) {
        recognitionRef.current = null;
        speechTokenRef.current += 1;
      }
      const matchedCount = readWordFlagsRef.current.filter(Boolean).length;
      if (matchedCount > 0) {
        finishSpeechSession(matchedCount, stopCurrentRecognition);
        return;
      }
      if (stopCurrentRecognition) stopRecognition();
      speechStartedAtRef.current = 0;
      setSpeechPhase("idle");
      setSpeechMessage((message) =>
        message || "Можно попробовать ещё раз, когда будешь готов.",
      );
    },
    [finishSpeechSession, stopRecognition],
  );

  const startSpeechSession = useCallback(() => {
    speechTargetsRef.current = speechTargets;
    const targets = speechTargets.targetWords;
    if (targets.length === 0 || !speechSupported()) return;

    speechSaveTokenRef.current += 1;
    stopRecognition();

    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      audio.muted = true;
    }
    setIsPlaying(false);
    resetAudioHighlight();

    const emptyFlags = Array.from({ length: targets.length }, () => false);
    readWordFlagsRef.current = emptyFlags;
    speechFinishedRef.current = false;
    speechStartedAtRef.current = performance.now();
    setReadWordFlags(emptyFlags);
    setSpeechResult(null);
    setSpeechMessage("");
    setSpeechSelfMode(false);
    setOverlayMode("speak");
    setSpeechPhase("listening");

    const token = speechTokenRef.current + 1;
    speechTokenRef.current = token;
    const handle = startRecognition({
      lang: language === "kk" ? "kk" : "ru",
      onResult: (spokenWords, final) => {
        if (speechTokenRef.current !== token) return;
        if (!final) return;
        const currentTargets = speechTargetsRef.current.targetWords;
        const matches = matchWords(currentTargets, spokenWords);
        const next = matches;
        readWordFlagsRef.current = next;
        setReadWordFlags(next);
      },
      onError: (message) => {
        if (speechTokenRef.current !== token) return;
        setSpeechMessage(message || "Не удалось услышать голос. Попробуй ещё раз.");
        endSpeechSessionGracefully(true);
      },
      onEnd: () => {
        if (speechTokenRef.current !== token) return;
        endSpeechSessionGracefully(false);
      },
    });

    if (speechTokenRef.current !== token) {
      try {
        handle?.stop();
      } catch (err) {
        console.warn("Speech recognition stop failed", err);
      }
      return;
    }

    if (!handle) {
      speechStartedAtRef.current = 0;
      setSpeechPhase("idle");
      setSpeechMessage("Микрофон сейчас недоступен. Можно попробовать ещё раз.");
      return;
    }
    recognitionRef.current = handle;
  }, [
    endSpeechSessionGracefully,
    language,
    resetAudioHighlight,
    speechTargets,
    stopRecognition,
  ]);

  const handleStopSpeech = useCallback(() => {
    const matchedCount = readWordFlagsRef.current.filter(Boolean).length;
    if (matchedCount > 0) {
      finishSpeechSession(matchedCount, true);
      return;
    }
    stopRecognition();
    speechStartedAtRef.current = 0;
    setSpeechPhase("idle");
    setSpeechMessage("Можно начать ещё раз, когда будешь готов.");
  }, [finishSpeechSession, stopRecognition]);

  // No-mic fallback: child reads aloud, the timer measures duration, then
  // taps "Я прочитал!" to self-report. WCPM is still computed from duration
  // with every target word counted as read.
  const startSelfReportSession = useCallback(() => {
    speechTargetsRef.current = speechTargets;
    const targets = speechTargets.targetWords;
    if (targets.length === 0) return;

    speechSaveTokenRef.current += 1;
    stopRecognition();

    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      audio.muted = true;
    }
    setIsPlaying(false);
    resetAudioHighlight();

    const emptyFlags = Array.from({ length: targets.length }, () => false);
    readWordFlagsRef.current = emptyFlags;
    speechFinishedRef.current = false;
    speechStartedAtRef.current = performance.now();
    // Bump the token so any stray recognition callback is ignored.
    speechTokenRef.current += 1;
    setReadWordFlags(emptyFlags);
    setSpeechResult(null);
    setSpeechMessage("Читай вслух, а когда закончишь — нажми «Я прочитал!».");
    setSpeechSelfMode(true);
    setOverlayMode("speak");
    setSpeechPhase("listening");
  }, [resetAudioHighlight, speechTargets, stopRecognition]);

  const handleSelfReportDone = useCallback(() => {
    const targets = speechTargetsRef.current.targetWords;
    const total = targets.length;
    if (total === 0) return;
    const allRead = targets.map(() => true);
    readWordFlagsRef.current = allRead;
    setReadWordFlags(allRead);
    finishSpeechSession(total, false, true);
  }, [finishSpeechSession]);

  // Route the "Теперь ты!" / "Ещё раз" buttons to the right flow.
  const beginSpeech = useCallback(() => {
    if (speechSupported()) startSpeechSession();
    else startSelfReportSession();
  }, [startSelfReportSession, startSpeechSession]);

  const returnToListenMode = useCallback(() => {
    speechSaveTokenRef.current += 1;
    stopRecognition();
    const audio = audioRef.current;
    if (audio) audio.muted = false;
    resetAudioHighlight();
    readWordFlagsRef.current = [];
    speechStartedAtRef.current = 0;
    speechFinishedRef.current = false;
    setReadWordFlags([]);
    setSpeechResult(null);
    setSpeechMessage("");
    setSpeechSelfMode(false);
    setSpeechPhase("idle");
    setOverlayMode("listen");
  }, [resetAudioHighlight, stopRecognition]);

  useEffect(() => {
    if (overlayMode !== "speak" || speechPhase !== "listening") return;
    if (speechSelfMode) return;
    if (totalSpeechWords > 0 && readCount >= totalSpeechWords) {
      finishSpeechSession(readCount, true);
    }
  }, [
    finishSpeechSession,
    overlayMode,
    readCount,
    speechSelfMode,
    speechPhase,
    totalSpeechWords,
  ]);

  useEffect(() => {
    if (!open || !startInSpeak) return;
    const key = `${adaptationId}:${activeText}`;
    if (autoSpeakKeyRef.current === key) return;
    autoSpeakKeyRef.current = key;
    const timer = window.setTimeout(() => beginSpeech(), 0);
    return () => window.clearTimeout(timer);
  }, [adaptationId, activeText, beginSpeech, open, startInSpeak]);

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
  const hasSpeechTargets = totalSpeechWords > 0;
  const micSupported = speechSupported();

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
            onClick={handleClose}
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
              <p className="mb-2 text-xs font-black uppercase tracking-wide text-ink/60">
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
              <p className="mb-2 text-xs font-black uppercase tracking-wide text-ink/60">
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
              <p className="mb-2 text-xs font-black uppercase tracking-wide text-ink/60">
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
              <p className="mb-2 text-xs font-black uppercase tracking-wide text-ink/60">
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
              <p className="mb-2 text-xs font-black uppercase tracking-wide text-ink/60">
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
                        ? "bg-gradient-to-r from-sunny-400 to-sunny-500 text-ink-fixed shadow-clay-sunny"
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

            {hasVeryEasy && (
              <div className="sm:col-span-2">
                <p className="mb-2 text-xs font-black uppercase tracking-wide text-ink/60">
                  {language === "kk" ? "Мәтін деңгейі" : "Уровень текста"}
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => selectLevel("easy")}
                    aria-pressed={activeLevel === "easy"}
                    className={`h-11 flex-1 rounded-xl text-sm font-extrabold transition focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 ${
                      activeLevel === "easy"
                        ? "bg-gradient-to-r from-brand-400 to-brand-600 text-white shadow-clay"
                        : "bg-slate-100 text-ink/60 hover:bg-slate-200"
                    }`}
                  >
                    {language === "kk" ? "Қарапайым" : "Обычный"}
                  </button>
                  <button
                    type="button"
                    onClick={() => selectLevel("very_easy")}
                    aria-pressed={activeLevel === "very_easy"}
                    className={`h-11 flex-1 rounded-xl text-sm font-extrabold transition focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 ${
                      activeLevel === "very_easy"
                        ? "bg-gradient-to-r from-brand-400 to-brand-600 text-white shadow-clay"
                        : "bg-slate-100 text-ink/60 hover:bg-slate-200"
                    }`}
                  >
                    {language === "kk" ? "Өте оңай" : "Совсем просто"}
                  </button>
                </div>
              </div>
            )}

            <div>
              <p className="mb-2 text-xs font-black uppercase tracking-wide text-ink/60">
                {language === "kk" ? "Буындар" : "Слоги"}
              </p>
              <button
                type="button"
                onClick={() =>
                  updateSettings({ ...settings, syllables: !settings.syllables })
                }
                aria-pressed={settings.syllables}
                className={`h-11 w-full rounded-xl text-sm font-extrabold transition focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 ${
                  settings.syllables
                    ? "bg-gradient-to-r from-brand-400 to-brand-600 text-white shadow-clay"
                    : "bg-slate-100 text-ink/60 hover:bg-slate-200"
                }`}
              >
                {settings.syllables
                  ? language === "kk"
                    ? "Қосулы"
                    : "Включено"
                  : language === "kk"
                    ? "Өшірулі"
                    : "Выключено"}
              </button>
            </div>

            <div>
              <p className="mb-2 text-xs font-black uppercase tracking-wide text-ink/60">
                {language === "kk" ? "Оқу терезесі" : "Окно чтения"}
              </p>
              <button
                type="button"
                onClick={() =>
                  updateSettings({
                    ...settings,
                    readingWindow: !settings.readingWindow,
                  })
                }
                aria-pressed={settings.readingWindow}
                className={`h-11 w-full rounded-xl text-sm font-extrabold transition focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 ${
                  settings.readingWindow
                    ? "bg-gradient-to-r from-brand-400 to-brand-600 text-white shadow-clay"
                    : "bg-slate-100 text-ink/60 hover:bg-slate-200"
                }`}
              >
                {settings.readingWindow
                  ? language === "kk"
                    ? "Қосулы"
                    : "Включено"
                  : language === "kk"
                    ? "Өшірулі"
                    : "Выключено"}
              </button>
            </div>

            <div>
              <p className="mb-2 text-xs font-black uppercase tracking-wide text-ink/60">
                {language === "kk" ? "Сөз аралығы" : "Интервал между словами"}
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() =>
                    updateSettings({
                      ...settings,
                      wordSpacing: Math.max(0, +(settings.wordSpacing - 0.05).toFixed(2)),
                    })
                  }
                  aria-label={language === "kk" ? "Аралықты азайту" : "Уменьшить интервал"}
                  className="h-11 flex-1 rounded-xl bg-slate-100 text-lg font-extrabold text-ink/60 transition hover:bg-slate-200 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
                >
                  −
                </button>
                <button
                  type="button"
                  onClick={() =>
                    updateSettings({
                      ...settings,
                      wordSpacing: Math.min(0.5, +(settings.wordSpacing + 0.05).toFixed(2)),
                    })
                  }
                  aria-label={language === "kk" ? "Аралықты арттыру" : "Увеличить интервал"}
                  className="h-11 flex-1 rounded-xl bg-slate-100 text-lg font-extrabold text-ink/60 transition hover:bg-slate-200 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
                >
                  +
                </button>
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
          className="mx-auto py-[40vh] font-bold"
          style={{
            maxWidth: "60ch",
            fontSize,
            letterSpacing: `${settings.letterSpacing}em`,
            lineHeight: settings.lineHeight,
            wordSpacing: `${settings.wordSpacing}em`,
          }}
        >
          {words.map((w, i) =>
            w.isSpace ? (
              <span key={i}>{w.text}</span>
            ) : (
              <span
                key={i}
                data-wi={i}
                className={[
                  "rm-word",
                  overlayMode === "speak" && readWordIndices.has(i)
                    ? "rm-word-read"
                    : "",
                  overlayMode === "listen" && activeWordIndices.has(i)
                    ? "rm-word-active"
                    : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                {settings.syllables ? renderSyllableText(w.text, language) : w.text}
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
        {overlayMode === "speak" ? (
          <div className="mx-auto flex max-w-3xl flex-col items-center gap-3 text-center">
            <p className="text-sm font-black text-ink/70">
              Прочитано {readCount} из {totalSpeechWords}
            </p>
            {speechMessage && (
              <p className="text-sm font-bold text-ink/60">{speechMessage}</p>
            )}
            {speechResult ? (
              <div className="w-full rounded-2xl bg-white/90 px-4 py-4 text-left shadow-clay-soft">
                <p className="text-lg font-black text-ink">
                  {speechResult.selfReported
                    ? "Ты завершил чтение!"
                    : `Распознано ${speechResult.readCount} из ${speechResult.total} слов`}
                </p>
                <p
                  className="mt-1 text-center text-2xl"
                  aria-label={`Звёзд: ${speechResult.stars}`}
                >
                  {"⭐".repeat(speechResult.stars)}
                </p>
                <div className="mt-3 grid gap-2 text-sm font-bold text-ink/70 sm:grid-cols-2">
                  <div className="rounded-xl bg-mint-50 px-3 py-2">
                    <span className="block text-utility font-black uppercase text-mint-600">
                      Автооценка скорости
                    </span>
                    <span className="text-base text-ink">
                      {speechResult.wcpm === null ? "Не измерялась" : `${roundedWcpm(speechResult.wcpm)} слов/мин`}
                    </span>
                  </div>
                  <div className="rounded-xl bg-sky-50 px-3 py-2">
                    <span className="block text-utility font-black uppercase text-sky-600">
                      Попытка
                    </span>
                    <span className="text-base text-ink">
                      №{speechResult.trialNumber}
                    </span>
                  </div>
                </div>
                {speechResult.selfReported && (
                  <p className="mt-2 rounded-xl bg-sky-50 px-3 py-2 text-center text-xs font-bold text-sky-700">
                    📖 Записано с твоих слов (без микрофона).
                  </p>
                )}
                <p className="mt-3 rounded-xl bg-sunny-100 px-3 py-2 text-center text-sm font-extrabold text-ink">
                  {speechResult.saveStatus === "saving"
                    ? "Сравниваем с прошлой попыткой..."
                    : fluencyDeltaMessage(speechResult)}
                </p>
                {speechResult.saveMessage && (
                  <p
                    className={`mt-2 text-center text-xs font-bold ${
                      speechResult.saveStatus === "error"
                        ? "text-coral-500"
                        : "text-ink/50"
                    }`}
                  >
                    {speechResult.saveMessage}
                  </p>
                )}
                <div className="mt-3 rounded-xl bg-white px-3 py-2 shadow-inner">
                  <p className="text-sm font-black text-ink">
                    Потренируем эти слова:
                  </p>
                  {speechResult.missedWords.length > 0 ? (
                    <p className="mt-1 text-sm font-bold leading-relaxed text-ink/70">
                      {speechResult.missedWords.join(", ")}
                    </p>
                  ) : (
                    <p className="mt-1 text-sm font-bold text-mint-600">
                      Сегодня все слова получились.
                    </p>
                  )}
                </div>
                <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                  <button
                    type="button"
                    onClick={beginSpeech}
                    className="flex h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-mint-400 to-sky-500 px-4 text-sm font-extrabold text-white shadow-clay-soft focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
                  >
                    <RotateCcw className="h-4 w-4" aria-hidden="true" />
                    Прочитать ещё раз
                  </button>
                  <button
                    type="button"
                    onClick={returnToListenMode}
                    className="h-12 flex-1 rounded-xl bg-white px-4 text-sm font-extrabold text-ink shadow-clay-soft focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
                  >
                    Слушать
                  </button>
                </div>
              </div>
            ) : speechPhase === "listening" ? (
              speechSelfMode ? (
                <button
                  type="button"
                  onClick={handleSelfReportDone}
                  className="h-12 rounded-xl bg-gradient-to-r from-mint-400 to-sky-500 px-6 text-sm font-extrabold text-white shadow-clay-soft focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
                >
                  Я прочитал! ✅
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleStopSpeech}
                  className="h-12 rounded-xl bg-white px-6 text-sm font-extrabold text-ink shadow-clay-soft focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
                >
                  Стоп
                </button>
              )
            ) : (
              <div className="flex w-full flex-col gap-2 sm:flex-row">
                <button
                  type="button"
                  onClick={beginSpeech}
                  className="h-12 flex-1 rounded-xl bg-gradient-to-r from-mint-400 to-sky-500 px-4 text-sm font-extrabold text-white shadow-clay-soft focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
                >
                  Ещё раз
                </button>
                <button
                  type="button"
                  onClick={returnToListenMode}
                  className="h-12 flex-1 rounded-xl bg-white px-4 text-sm font-extrabold text-ink shadow-clay-soft focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
                >
                  Слушать
                </button>
              </div>
            )}
          </div>
        ) : (
          <>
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
              <p className="text-center text-sm font-bold text-ink/60">
                Готовим озвучку…
              </p>
            ) : (
              <p className="text-center text-sm font-bold text-ink/60">
                Читай в своём темпе — настройки шрифта работают и без звука.
              </p>
            )}
            {hasSpeechTargets && (
              <div className="mx-auto mt-3 flex max-w-3xl flex-col items-center gap-1.5">
                <button
                  type="button"
                  onClick={beginSpeech}
                  className="h-12 rounded-xl bg-gradient-to-r from-mint-400 to-sky-500 px-5 text-sm font-extrabold text-white shadow-clay-soft focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
                >
                  {micSupported ? "Теперь ты! 🎤" : "Теперь ты! 📖"}
                </button>
                {!micSupported && (
                  <p className="max-w-md text-center text-utility font-semibold text-ink/60">
                    Проверка голосом работает в Chrome или Edge. Здесь можно
                    прочитать вслух и отметить, что получилось — скорость чтения
                    всё равно посчитаем.
                  </p>
                )}
              </div>
            )}
            {usingSentenceFallback && hasAudio && (
              <p className="mt-1 text-center text-utility font-semibold text-ink/60">
                Подсветка по предложениям (для этой записи нет точных таймингов слов)
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );

  return createPortal(overlay, document.body);
}
