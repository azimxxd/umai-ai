"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowLeft,
  ArrowRight,
  Mic,
  Pause,
  Play,
  RotateCcw,
  Settings,
  Star,
  Volume2,
  X,
} from "@/components/icons";
import { API_URL, ApiError, type KeyTerm, type WordTiming } from "@/lib/api";
import { getToken } from "@/lib/auth";
import { useLang } from "@/lib/i18n";
import type { ReadingKey } from "@/lib/i18n-reading";
import { recordListen } from "@/lib/profile";
import { recordActivity } from "@/lib/activity";
import { PendingSyncError } from "@/lib/sync";
import {
  audioRecordingSupported,
  fetchServerSttAvailable,
  matchWords,
  speechSupported,
  startRecognition,
  startServerRecordingRecognition,
  type RecognitionHandle,
} from "@/lib/speech";
import {
  DEFAULT_READING,
  buildSentenceFallback,
  buildWords,
  cleanWordToken,
  fetchReadingSessions,
  fetchTimingsSidecar,
  findActive,
  findMatchingKeyTerm,
  getReadingSettings,
  normalizeDisplayText,
  postReadingSession,
  postTTS,
  postWordTTS,
  saveReadingSettings,
  splitSyllables,
  type ReadingSession,
  type ReadingSettings,
  type SentenceTiming,
  type Word,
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
  keyTerms?: KeyTerm[];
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
  1: "text-read-lg",
  2: "text-3xl",
  3: "text-4xl",
};

const THEME_CLASS: Record<ReadingSettings["theme"], string> = {
  white: "rm-theme-white",
  warm: "rm-theme-warm",
  dark: "rm-theme-dark",
};

const SPACING_SETTINGS = [
  { key: "letterSpacing", min: 0, max: 0.12, step: 0.01, precision: 2 },
  { key: "lineHeight", min: 1.2, max: 3, step: 0.1, precision: 1 },
  { key: "wordSpacing", min: 0, max: 0.5, step: 0.05, precision: 2 },
] as const;

const CONTROL_CLASS =
  "min-h-12 min-w-12 rounded-xl focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 enabled:active:opacity-90 motion-safe:enabled:active:scale-[0.98] motion-safe:transition-[transform,opacity] disabled:cursor-not-allowed disabled:opacity-50";
const PRIMARY_CLASS = "bg-brand-500 text-white enabled:hover:bg-brand-600";
// Follows the reading theme (white, warm, dark), not the app-wide dark theme.
const SECONDARY_CLASS =
  "border border-[color:var(--rm-stroke)] bg-[var(--rm-panel)] text-[color:var(--rm-text)] enabled:hover:bg-[var(--rm-choice-hover)]";
const ICON_BUTTON_CLASS = `flex h-12 w-12 shrink-0 items-center justify-center ${CONTROL_CLASS}`;
const ACTION_CLASS = `button-md inline-flex items-center justify-center gap-2 px-4 py-2 ${CONTROL_CLASS}`;
const SETTINGS_CHOICE_CLASS = `button-sm flex flex-1 items-center justify-center px-2 py-2 ${CONTROL_CLASS}`;
const UNSELECTED_CLASS =
  "bg-[var(--rm-choice)] text-[color:var(--rm-text)] enabled:hover:bg-[var(--rm-choice-hover)]";

type Translate = ReturnType<typeof useLang>["t"];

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
  saveMessage?: ReadingKey;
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

function fluencyDeltaMessage(result: SpeechResult, t: Translate): string {
  if (result.wcpm === null) return t("reading.result.unmeasured");
  if (typeof result.previousWcpm !== "number") {
    return t("reading.result.firstTrial");
  }

  const delta = Math.round(result.wcpm - result.previousWcpm);
  if (delta > 0) return t("reading.result.faster", { n: delta });
  if (delta === 0) return t("reading.result.samePace");
  return t("reading.result.slower", { n: Math.abs(delta) });
}

function ttsFailureNotice(err: unknown): ReadingKey {
  return err instanceof ApiError && err.status === 429
    ? "reading.audio.quota"
    : "reading.audio.unavailable";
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
  keyTerms,
}: ReadingModeProps) {
  const { lang, t } = useLang();
  const settingsId = useId();
  const formatNumber = useMemo(() => new Intl.NumberFormat(lang), [lang]);
  const [mounted, setMounted] = useState(false);
  const [settings, setSettings] = useState<ReadingSettings>(DEFAULT_READING);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [activeLevel, setActiveLevelState] = useState<"easy" | "very_easy">(
    DEFAULT_READING.level,
  );

  // very_easy is only selectable when the backend actually sent it — older
  // history entries (pre-v2) have no `levels` at all.
  const hasVeryEasy = Boolean(levels?.very_easy);
  const activeText = useMemo(
    () =>
      normalizeDisplayText(
        (activeLevel === "very_easy" ? levels?.very_easy : levels?.easy) ?? text,
      ),
    [activeLevel, levels?.easy, levels?.very_easy, text],
  );

  const [resolvedAudioUrl, setResolvedAudioUrl] = useState<string>("");
  const [resolvedTimings, setResolvedTimings] = useState<WordTiming[]>([]);
  const [audioState, setAudioState] = useState<AudioState>("resolving");
  const [notice, setNotice] = useState<ReadingKey | "">("");

  const [isPlaying, setIsPlaying] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [overlayMode, setOverlayMode] = useState<OverlayMode>("listen");
  const [speechPhase, setSpeechPhase] = useState<SpeechPhase>("idle");
  const [serverSttAvailable, setServerSttAvailable] = useState(false);
  const [speechTranscribing, setSpeechTranscribing] = useState(false);
  const [readWordFlags, setReadWordFlags] = useState<boolean[]>([]);
  const [speechMessage, setSpeechMessage] = useState<ReadingKey | "">("");
  const [speechResult, setSpeechResult] = useState<SpeechResult | null>(null);
  // True while running the no-mic "read aloud + self-report" speak flow.
  const [speechSelfMode, setSpeechSelfMode] = useState(false);
  const [selectedWord, setSelectedWord] = useState<{
    wi: number;
    raw: string;
    clean: string;
    syllables: string[];
    term: KeyTerm | null;
  } | null>(null);
  const [wordAudioState, setWordAudioState] = useState<
    "idle" | "loading" | "playing" | "unavailable"
  >("idle");
  const [focusPara, setFocusPara] = useState(0);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const wordAudioElRef = useRef<HTMLAudioElement | null>(null);
  const wordAudioCacheRef = useRef<Map<string, string>>(new Map());
  const wordAudioTokenRef = useRef(0);
  const dialogRef = useRef<HTMLDivElement | null>(null);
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

  const stopWordAudio = useCallback(() => {
    wordAudioTokenRef.current += 1;
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore speechSynthesis cancellation issues in restricted browsers.
      }
    }
    if (wordAudioElRef.current) {
      wordAudioElRef.current.pause();
      wordAudioElRef.current = null;
    }
    setWordAudioState("idle");
  }, []);

  const closeSelectedWord = useCallback(() => {
    stopWordAudio();
    setSelectedWord(null);
  }, [stopWordAudio]);

  const pronounceWord = useCallback(
    async (word: string) => {
      const target = word.trim();
      if (!target) return;
      stopWordAudio();

      const mainAudio = audioRef.current;
      if (mainAudio && !mainAudio.paused) {
        mainAudio.pause();
      }

      const token = ++wordAudioTokenRef.current;

      const langPrefix = language === "kk" ? "kk" : "ru";
      const playSpeechFallback = () => {
        if (
          typeof window !== "undefined" &&
          "speechSynthesis" in window &&
          typeof SpeechSynthesisUtterance !== "undefined"
        ) {
          const voices = window.speechSynthesis.getVoices();
          const hasVoice = voices.some((v) =>
            v.lang.toLowerCase().startsWith(langPrefix),
          );
          if (hasVoice) {
            try {
              const utterance = new SpeechSynthesisUtterance(target);
              utterance.lang = language === "kk" ? "kk-KZ" : "ru-RU";
              utterance.rate = 0.78;
              utterance.onend = () => {
                if (wordAudioTokenRef.current === token) setWordAudioState("idle");
              };
              utterance.onerror = (ev) => {
                if (wordAudioTokenRef.current !== token) return;
                setWordAudioState(
                  ev.error === "canceled" || ev.error === "interrupted"
                    ? "idle"
                    : "unavailable",
                );
              };
              setWordAudioState("playing");
              window.speechSynthesis.speak(utterance);
              return true;
            } catch {
              return false;
            }
          }
        }
        return false;
      };

      // Prefer cached neural word TTS (consistent voice, works for Kazakh & guests).
      const cacheKey = `${language}:${target.toLowerCase()}`;
      try {
        setWordAudioState("loading");
        let url = wordAudioCacheRef.current.get(cacheKey);
        if (!url) {
          url = await postWordTTS(target, language);
          if (wordAudioTokenRef.current !== token) return;
          if (url) wordAudioCacheRef.current.set(cacheKey, url);
        }
        if (url) {
          const el = new Audio(`${API_URL}${url}`);
          wordAudioElRef.current = el;
          el.onended = () => {
            if (wordAudioTokenRef.current === token) setWordAudioState("idle");
          };
          el.onerror = () => {
            if (wordAudioTokenRef.current !== token) return;
            if (!playSpeechFallback()) setWordAudioState("unavailable");
          };
          setWordAudioState("playing");
          await el.play();
          return;
        }
      } catch {
        if (wordAudioTokenRef.current !== token) return;
      }

      if (!playSpeechFallback() && wordAudioTokenRef.current === token) {
        setWordAudioState("unavailable");
      }
    },
    [language, stopWordAudio],
  );

  const handleClose = useCallback(() => {
    stopRecognition();
    stopWordAudio();
    setSelectedWord(null);
    const audio = audioRef.current;
    if (audio) audio.muted = false;
    onClose();
  }, [onClose, stopRecognition, stopWordAudio]);

  // Portal target must wait for client mount (SSR-safe, static export).
  useEffect(() => setMounted(true), []);

  // Load persisted settings once on open; clamp the level to "easy" when
  // this text has no very_easy tier (older history entries, pre-v2).
  useEffect(() => {
    if (!open) return;
    const loaded = getReadingSettings();
    setSettings(loaded);
    setActiveLevelState(hasVeryEasy ? loaded.level : "easy");
    void fetchServerSttAvailable(API_URL).then(setServerSttAvailable);
  }, [open, hasVeryEasy]);

  useEffect(() => {
    speechSaveTokenRef.current += 1;
    speechTrialRef.current = 1;
  }, [adaptationId]);

  // Keep keyboard navigation in the overlay and restore the launcher's focus.
  useEffect(() => {
    if (!open || !mounted) return;
    const previousFocus = document.activeElement;
    dialogRef.current?.focus();
    return () => {
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) {
        previousFocus.focus();
      }
    };
  }, [mounted, open]);

  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (selectedWord) {
          closeSelectedWord();
          return;
        }
        if (settingsOpen) {
          setSettingsOpen(false);
          return;
        }
        handleClose();
        return;
      }

      const dialog = dialogRef.current;
      if (e.key !== "Tab" || !dialog) return;
      const controls = dialog.querySelectorAll<HTMLElement>(
        'button:enabled, input:enabled, [tabindex="0"]',
      );
      const first = controls[0];
      const last = controls[controls.length - 1];
      const focused = document.activeElement;
      if (
        !dialog.contains(focused) ||
        focused === dialog ||
        focused === (e.shiftKey ? first : last)
      ) {
        e.preventDefault();
        (e.shiftKey ? last : first)?.focus();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [open, handleClose, selectedWord, closeSelectedWord, settingsOpen]);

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
      stopWordAudio();
      const audio = audioRef.current;
      if (audio) audio.muted = false;
      setOverlayMode("listen");
      setSpeechPhase("idle");
      setSpeechMessage("");
      setSpeechResult(null);
      setSpeechSelfMode(false);
      setReadWordFlags([]);
      setSelectedWord(null);
      setFocusPara(0);
      readWordFlagsRef.current = [];
      speechStartedAtRef.current = 0;
      speechFinishedRef.current = false;
      return;
    }

    return () => {
      stopRecognition();
      stopWordAudio();
    };
  }, [open, stopRecognition, stopWordAudio]);

  const words = useMemo(
    () => buildWords(activeText, resolvedTimings),
    [activeText, resolvedTimings],
  );

  const { paragraphs, paraByWi } = useMemo(() => {
    const groups: Array<{
      index: number;
      items: Array<{ word: Word; wi: number; term: KeyTerm | null }>;
    }> = [{ index: 0, items: [] }];
    const map = new Map<number, number>();

    words.forEach((word, wi) => {
      if (word.isSpace && word.text.includes("\n")) {
        if (groups[groups.length - 1].items.length > 0) {
          groups.push({ index: groups.length, items: [] });
        }
        return;
      }
      const pIdx = groups.length - 1;
      const term = word.isSpace ? null : findMatchingKeyTerm(word.text, keyTerms);
      groups[pIdx].items.push({ word, wi, term });
      map.set(wi, pIdx);
    });

    if (groups.length > 1 && groups[groups.length - 1].items.length === 0) {
      groups.pop();
    }

    // Fallback: if the text has no newlines (e.g. single-block passages), split into
    // sentence chunks so Reading Window focus navigation still works step-by-step.
    if (groups.length === 1 && groups[0].items.length > 0) {
      const sentenceGroups: typeof groups = [{ index: 0, items: [] }];
      const sentenceMap = new Map<number, number>();
      for (const item of groups[0].items) {
        if (
          item.word.isSpace &&
          sentenceGroups[sentenceGroups.length - 1].items.length === 0
        ) {
          continue;
        }
        const sIdx = sentenceGroups.length - 1;
        sentenceGroups[sIdx].items.push(item);
        sentenceMap.set(item.wi, sIdx);
        if (!item.word.isSpace && /[.!?…]$/.test(item.word.text)) {
          sentenceGroups.push({ index: sentenceGroups.length, items: [] });
        }
      }
      if (
        sentenceGroups.length > 1 &&
        sentenceGroups[sentenceGroups.length - 1].items.length === 0
      ) {
        sentenceGroups.pop();
      }
      if (sentenceGroups.length > 1) {
        return { paragraphs: sentenceGroups, paraByWi: sentenceMap };
      }
    }

    return { paragraphs: groups, paraByWi: map };
  }, [words, keyTerms]);

  useEffect(() => {
    setFocusPara(0);
    closeSelectedWord();
  }, [activeText, adaptationId, closeSelectedWord]);

  const searchableWords = useMemo(() => {
    const withIndex: { start_ms: number; end_ms: number; wordIndex: number }[] = [];
    words.forEach((w, i) => {
      if (!w.isSpace && w.start >= 0) {
        withIndex.push({ start_ms: w.start, end_ms: w.end, wordIndex: i });
      }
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
      if (resolvedTimings.length > 0 && searchableWords.length > 0) {
        const idx = findActive(searchableWords, tMs);
        const match = idx >= 0 ? searchableWords[idx] : null;
        i = match && tMs <= match.end_ms + 700 ? match.wordIndex : -1;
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

    if (!settings.readingWindow || !isPlaying || activeWordIndices.size === 0) {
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
  }, [activeWordIndices, isPlaying, settings.readingWindow]);

  // Keep chunk focus synced while audio is playing, and scroll manual focus chunk into view.
  useEffect(() => {
    if (!settings.readingWindow || !isPlaying || activeWordIndices.size === 0) return;
    let firstIndex = Infinity;
    activeWordIndices.forEach((idx) => {
      if (idx < firstIndex) firstIndex = idx;
    });
    const pIdx = paraByWi.get(firstIndex);
    if (typeof pIdx === "number") setFocusPara(pIdx);
  }, [activeWordIndices, isPlaying, paraByWi, settings.readingWindow]);

  useEffect(() => {
    if (!open || !settings.readingWindow || isPlaying || paragraphs.length <= 1) {
      return;
    }
    const el = containerRef.current?.querySelector<HTMLElement>(
      `[data-para="${focusPara}"]`,
    );
    el?.scrollIntoView({
      block: "center",
      inline: "nearest",
      behavior: reducedMotion ? "auto" : "smooth",
    });
  }, [open, focusPara, settings.readingWindow, isPlaying, paragraphs.length, reducedMotion]);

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
                saveMessage: "reading.result.saved",
              }
            : current,
        );
      } catch (err) {
        if (speechSaveTokenRef.current !== saveToken) return;
        const message = err instanceof PendingSyncError
          ? "reading.result.pending"
          : err instanceof ApiError && err.status === 401
            ? "reading.result.signIn"
            : "reading.result.saveError";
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
        message || "reading.speech.retryReady",
      );
    },
    [finishSpeechSession, stopRecognition],
  );

  const useServerStt =
    serverSttAvailable &&
    audioRecordingSupported() &&
    (language === "kk" || !speechSupported());

  const startSpeechSession = useCallback(() => {
    speechTargetsRef.current = speechTargets;
    const targets = speechTargets.targetWords;
    const canRecord = useServerStt || speechSupported();
    if (targets.length === 0 || !canRecord) return;

    speechSaveTokenRef.current += 1;
    stopRecognition();
    closeSelectedWord();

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
    setSpeechTranscribing(false);
    setSpeechSelfMode(false);
    setOverlayMode("speak");
    setSpeechPhase("listening");

    const token = speechTokenRef.current + 1;
    speechTokenRef.current = token;
    const callbacks = {
      lang: (language === "kk" ? "kk" : "ru") as "kk" | "ru",
      onResult: (spokenWords: string[], final: boolean) => {
        if (speechTokenRef.current !== token) return;
        if (!final) return;
        const currentTargets = speechTargetsRef.current.targetWords;
        const next = matchWords(currentTargets, spokenWords);
        readWordFlagsRef.current = next;
        setReadWordFlags(next);
      },
      onError: () => {
        if (speechTokenRef.current !== token) return;
        setSpeechTranscribing(false);
        setSpeechMessage("reading.speech.recognitionError");
        endSpeechSessionGracefully(true);
      },
      onEnd: () => {
        if (speechTokenRef.current !== token) return;
        setSpeechTranscribing(false);
        endSpeechSessionGracefully(false);
      },
    };
    const handle = useServerStt
      ? startServerRecordingRecognition({
          ...callbacks,
          apiUrl: API_URL,
          onTranscribing: () => {
            if (speechTokenRef.current !== token) return;
            setSpeechTranscribing(true);
            setSpeechMessage("reading.speech.transcribing");
          },
        })
      : startRecognition(callbacks);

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
      setSpeechMessage("reading.speech.micUnavailable");
      return;
    }
    recognitionRef.current = handle;
  }, [
    closeSelectedWord,
    endSpeechSessionGracefully,
    language,
    resetAudioHighlight,
    speechTargets,
    stopRecognition,
    useServerStt,
  ]);

  const handleStopSpeech = useCallback(() => {
    const matchedCount = readWordFlagsRef.current.filter(Boolean).length;
    if (matchedCount > 0) {
      finishSpeechSession(matchedCount, true);
      return;
    }
    if (useServerStt && recognitionRef.current) {
      // Trigger upload + Whisper transcription; onResult/onEnd will finish cleanly.
      recognitionRef.current.stop();
      return;
    }
    stopRecognition();
    speechStartedAtRef.current = 0;
    setSpeechPhase("idle");
    setSpeechMessage("reading.speech.retryReady");
  }, [finishSpeechSession, stopRecognition, useServerStt]);

  // No-mic fallback: time the reading and let the child confirm completion.
  const startSelfReportSession = useCallback(() => {
    speechTargetsRef.current = speechTargets;
    const targets = speechTargets.targetWords;
    if (targets.length === 0) return;

    speechSaveTokenRef.current += 1;
    stopRecognition();
    closeSelectedWord();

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
    setSpeechMessage("reading.speech.selfPrompt");
    setSpeechSelfMode(true);
    setOverlayMode("speak");
    setSpeechPhase("listening");
  }, [closeSelectedWord, resetAudioHighlight, speechTargets, stopRecognition]);

  const handleSelfReportDone = useCallback(() => {
    const targets = speechTargetsRef.current.targetWords;
    const total = targets.length;
    if (total === 0) return;
    const allRead = targets.map(() => true);
    readWordFlagsRef.current = allRead;
    setReadWordFlags(allRead);
    finishSpeechSession(total, false, true);
  }, [finishSpeechSession]);

  // Start the supported read-aloud flow.
  const beginSpeech = useCallback(() => {
    if (speechSupported() || useServerStt) startSpeechSession();
    else startSelfReportSession();
  }, [startSelfReportSession, startSpeechSession, useServerStt]);

  const returnToListenMode = useCallback(() => {
    speechSaveTokenRef.current += 1;
    stopRecognition();
    closeSelectedWord();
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
  }, [closeSelectedWord, resetAudioHighlight, stopRecognition]);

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

  const handleWordTap = useCallback(
    (wi: number, raw: string, term: KeyTerm | null) => {
      const mainAudio = audioRef.current;
      if (mainAudio && !mainAudio.paused) {
        mainAudio.pause();
      }
      setSettingsOpen(false);
      if (selectedWord?.wi === wi) {
        closeSelectedWord();
        return;
      }
      stopWordAudio();
      const clean = cleanWordToken(raw) || raw;
      const syllables = splitSyllables(clean, language);
      setSelectedWord({ wi, raw, clean, syllables, term });
    },
    [closeSelectedWord, language, selectedWord?.wi, stopWordAudio],
  );

  if (!mounted || !open) return null;

  const hasAudio = audioState === "ready" && !!resolvedAudioUrl;
  const fontSize = FONT_SCALE[settings.fontSize];
  const hasSpeechTargets = totalSpeechWords > 0;
  const micSupported = speechSupported() || useServerStt;
  const textLang = language === "kk" ? "kk" : "ru";
  const canTapWord =
    overlayMode === "listen" ||
    (overlayMode === "speak" && speechPhase !== "listening");
  const manualFocusActive =
    settings.readingWindow &&
    !isPlaying &&
    paragraphs.length > 1;

  const chromeButtonClass =
    "border border-[var(--rm-stroke)] bg-[var(--rm-panel)] enabled:hover:bg-[var(--rm-choice-hover)]";
  const settingsLabelClass = "caption-3 mb-2 text-[color:var(--rm-muted)]";

  const overlay = (
    <div
      ref={dialogRef}
      className={`fixed inset-0 z-50 flex flex-col bg-[var(--rm-bg)] font-sans text-[color:var(--rm-text)] ${THEME_CLASS[settings.theme]}`}
      role="dialog"
      aria-modal="true"
      aria-label={t("reading.title")}
      lang={lang}
      tabIndex={-1}
    >
      <div className="mx-auto flex w-full max-w-3xl shrink-0 items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <div className="caption-1 flex items-center gap-2 rounded-xl border border-[var(--rm-stroke)] bg-[var(--rm-panel)] px-3 py-2">
          <Volume2 className="h-4 w-4" aria-hidden="true" />
          <span lang={textLang}>{t(`reading.language.${textLang}`)}</span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setSettingsOpen((s) => {
                const next = !s;
                if (next) closeSelectedWord();
                return next;
              });
            }}
            aria-label={t("reading.settings.title")}
            aria-expanded={settingsOpen}
            aria-controls={settingsOpen ? settingsId : undefined}
            className={`${ICON_BUTTON_CLASS} ${chromeButtonClass} aria-expanded:border-brand-300`}
          >
            <Settings className="h-5 w-5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={handleClose}
            aria-label={t("reading.close")}
            className={`${ICON_BUTTON_CLASS} ${chromeButtonClass}`}
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {settingsOpen && (
        <section
          id={settingsId}
          aria-label={t("reading.settings.title")}
          className="mx-auto mb-2 flex min-h-0 w-full max-w-3xl flex-col px-4 sm:px-6"
        >
          <div className="grid max-h-[42dvh] min-h-0 gap-4 overflow-y-auto overscroll-contain rounded-2xl border border-[var(--rm-stroke)] bg-[var(--rm-panel)] p-4 sm:grid-cols-2">
            {hasVeryEasy && (
              <fieldset className="min-w-0 sm:col-span-2">
                <legend className={settingsLabelClass}>{t("reading.settings.level")}</legend>
                <div className="flex gap-2">
                  {([
                    { id: "easy", label: "reading.settings.level.easy" },
                    { id: "very_easy", label: "reading.settings.level.veryEasy" },
                  ] as const).map(({ id, label }) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => {
                        if (activeLevel !== id) selectLevel(id);
                      }}
                      aria-pressed={activeLevel === id}
                      className={`${SETTINGS_CHOICE_CLASS} ${activeLevel === id ? PRIMARY_CLASS : UNSELECTED_CLASS}`}
                    >
                      {t(label)}
                    </button>
                  ))}
                </div>
              </fieldset>
            )}

            <fieldset className="min-w-0">
              <legend className={settingsLabelClass}>{t("reading.settings.fontSize")}</legend>
              <div className="flex gap-2">
                {([1, 2, 3] as const).map((size) => (
                  <button
                    key={size}
                    type="button"
                    onClick={() => updateSettings({ ...settings, fontSize: size })}
                    aria-pressed={settings.fontSize === size}
                    className={`${SETTINGS_CHOICE_CLASS} ${settings.fontSize === size ? PRIMARY_CLASS : UNSELECTED_CLASS}`}
                  >
                    {t(`reading.settings.fontSize.${size}`)}
                  </button>
                ))}
              </div>
            </fieldset>

            <fieldset className="min-w-0">
              <legend className={settingsLabelClass}>{t("reading.settings.rate")}</legend>
              <div className="flex gap-2">
                {([0.75, 1, 1.25] as const).map((rate) => (
                  <button
                    key={rate}
                    type="button"
                    onClick={() => updateSettings({ ...settings, rate })}
                    aria-pressed={settings.rate === rate}
                    className={`${SETTINGS_CHOICE_CLASS} ${settings.rate === rate ? PRIMARY_CLASS : UNSELECTED_CLASS}`}
                  >
                    {t("reading.settings.rateValue", { rate: formatNumber.format(rate) })}
                  </button>
                ))}
              </div>
            </fieldset>

            <fieldset className="min-w-0 sm:col-span-2">
              <legend className={settingsLabelClass}>{t("reading.settings.theme")}</legend>
              <div className="flex gap-2">
                {(["white", "warm", "dark"] as const).map((theme) => (
                  <button
                    key={theme}
                    type="button"
                    onClick={() => updateSettings({ ...settings, theme })}
                    aria-pressed={settings.theme === theme}
                    className={`${SETTINGS_CHOICE_CLASS} gap-2 ${settings.theme === theme ? PRIMARY_CLASS : UNSELECTED_CLASS}`}
                  >
                    <span
                      className={`h-3 w-3 shrink-0 rounded-full border border-current bg-[var(--rm-bg)] ${THEME_CLASS[theme]}`}
                      aria-hidden="true"
                    />
                    {t(`reading.settings.theme.${theme}`)}
                  </button>
                ))}
              </div>
            </fieldset>

            {SPACING_SETTINGS.map(({ key, min, max, step, precision }) => {
              const value = settings[key];
              const label = `reading.settings.${key}`;
              return (
                <fieldset key={key} className="min-w-0">
                  <legend className={settingsLabelClass}>{t(label)}</legend>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={value <= min}
                      onClick={() => updateSettings({
                        ...settings,
                        [key]: Math.max(min, Number((value - step).toFixed(precision))),
                      })}
                      aria-label={t(`${label}.less`)}
                      className={`button-lg ${ICON_BUTTON_CLASS} ${UNSELECTED_CLASS}`}
                    >
                      −
                    </button>
                    <output className="body-1 flex-1 text-center tabular-nums">
                      {formatNumber.format(value)}
                    </output>
                    <button
                      type="button"
                      disabled={value >= max}
                      onClick={() => updateSettings({
                        ...settings,
                        [key]: Math.min(max, Number((value + step).toFixed(precision))),
                      })}
                      aria-label={t(`${label}.more`)}
                      className={`button-lg ${ICON_BUTTON_CLASS} ${UNSELECTED_CLASS}`}
                    >
                      +
                    </button>
                  </div>
                </fieldset>
              );
            })}

            {([
              { key: "syllables", label: "reading.settings.syllables" },
              { key: "readingWindow", label: "reading.settings.window" },
            ] as const).map(({ key, label }) => (
              <div key={key}>
                <p className={settingsLabelClass}>{t(label)}</p>
                <button
                  type="button"
                  onClick={() => updateSettings({ ...settings, [key]: !settings[key] })}
                  aria-label={t(label)}
                  aria-pressed={settings[key]}
                  className={`${SETTINGS_CHOICE_CLASS} w-full ${settings[key] ? PRIMARY_CLASS : UNSELECTED_CLASS}`}
                >
                  {t(settings[key] ? "reading.settings.on" : "reading.settings.off")}
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {notice && (
        <p
          role="status"
          className="body-5 mx-4 mb-2 rounded-xl bg-[var(--rm-notice)] px-4 py-2 text-center sm:mx-auto"
        >
          {t(notice)}
        </p>
      )}

      <div
        ref={containerRef}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-brand-300 sm:px-8"
        style={{ scrollPaddingBlock: "40vh" }}
        role="region"
        aria-label={t("reading.text")}
        tabIndex={0}
      >
        <div
          lang={textLang}
          className={`mx-auto max-w-[46ch] pb-[40vh] pt-8 font-semibold [overflow-wrap:anywhere] sm:pt-12 ${fontSize}`}
          style={{
            letterSpacing: `${settings.letterSpacing}em`,
            lineHeight: settings.lineHeight,
            wordSpacing: `${settings.wordSpacing}em`,
          }}
        >
          {paragraphs.map((p) => {
            const isDimmedPara = manualFocusActive && focusPara !== p.index;
            return (
              <p
                key={p.index}
                data-para={p.index}
                onClick={isDimmedPara ? () => setFocusPara(p.index) : undefined}
                className={`mb-5 last:mb-0 ${
                  isDimmedPara ? "rm-para-dim cursor-pointer" : ""
                }`}
              >
                {p.items.map(({ word: w, wi, term }) =>
                  w.isSpace ? (
                    <span key={wi}>{w.text}</span>
                  ) : (
                    <span
                      key={wi}
                      data-wi={wi}
                      role={canTapWord ? "button" : undefined}
                      tabIndex={canTapWord ? 0 : undefined}
                      onClick={
                        isDimmedPara
                          ? (e) => {
                              e.stopPropagation();
                              setFocusPara(p.index);
                              if (canTapWord) handleWordTap(wi, w.text, term);
                            }
                          : canTapWord
                            ? (e) => {
                                e.stopPropagation();
                                handleWordTap(wi, w.text, term);
                              }
                            : undefined
                      }
                      onKeyDown={
                        !isDimmedPara && canTapWord
                          ? (e) => {
                              if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                e.stopPropagation();
                                handleWordTap(wi, w.text, term);
                              }
                            }
                          : undefined
                      }
                      className={[
                        "rm-word",
                        !isDimmedPara && canTapWord ? "rm-word-interactive" : "",
                        term ? "rm-word-term" : "",
                        selectedWord?.wi === wi ? "rm-word-selected" : "",
                        overlayMode === "speak" && readWordIndices.has(wi)
                          ? "rm-word-read"
                          : "",
                        overlayMode === "listen" && activeWordIndices.has(wi)
                          ? "rm-word-active"
                          : "",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      {settings.syllables
                        ? renderSyllableText(w.text, language)
                        : w.text}
                    </span>
                  ),
                )}
              </p>
            );
          })}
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

      {selectedWord && (
        <section
          aria-label={selectedWord.clean}
          className="mx-4 mb-2 rounded-2xl border border-[var(--rm-stroke)] bg-[var(--rm-panel)] p-4 shadow-clay-soft sm:mx-auto sm:w-full sm:max-w-2xl"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5" lang={textLang}>
              {selectedWord.syllables.map((syl, idx) => (
                <span
                  key={`${syl}-${idx}`}
                  className="title-2 rounded-xl bg-[var(--rm-choice)] px-2.5 py-1 text-[color:var(--rm-text)]"
                >
                  {syl}
                </span>
              ))}
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => void pronounceWord(selectedWord.clean)}
                disabled={wordAudioState === "loading"}
                aria-label={t("reading.word.listen")}
                className={`${ACTION_CLASS} ${PRIMARY_CLASS} min-h-11 px-3`}
              >
                <Volume2 className="h-5 w-5 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline">{t("reading.word.listen")}</span>
              </button>
              <button
                type="button"
                onClick={closeSelectedWord}
                aria-label={t("reading.word.close")}
                className={`${ICON_BUTTON_CLASS} ${SECONDARY_CLASS} h-11 w-11 min-h-11 min-w-11`}
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
          </div>

          {selectedWord.term ? (
            <div className="mt-3 space-y-1.5" lang={textLang}>
              <p className="body-2 text-[color:var(--rm-text)]">
                {selectedWord.term.explanation}
              </p>
              {selectedWord.term.example && (
                <p className="body-5 text-[color:var(--rm-muted)]">
                  <span className="font-semibold">{t("reading.word.example")}:</span>{" "}
                  {selectedWord.term.example}
                </p>
              )}
            </div>
          ) : (
            <p className="body-5 mt-2 text-[color:var(--rm-muted)]">
              {t("reading.word.syllablesHint")}
            </p>
          )}

          {wordAudioState === "unavailable" && (
            <p role="status" className="caption-2 mt-2 text-[color:var(--rm-muted)]">
              {t("reading.word.audioUnavailable")}
            </p>
          )}
        </section>
      )}

      {manualFocusActive && (
        <div className="mx-4 mb-2 flex items-center justify-between gap-2 rounded-2xl border border-[var(--rm-stroke)] bg-[var(--rm-panel)] px-3 py-2 sm:mx-auto sm:w-full sm:max-w-2xl">
          <button
            type="button"
            disabled={focusPara <= 0}
            onClick={() => setFocusPara((p) => Math.max(0, p - 1))}
            aria-label={t("reading.focus.prev")}
            className={`${ACTION_CLASS} ${SECONDARY_CLASS} min-h-11 px-3`}
          >
            <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline">{t("reading.focus.prev")}</span>
          </button>
          <span className="caption-1 text-[color:var(--rm-muted)]">
            {t("reading.focus.progress", {
              current: focusPara + 1,
              total: paragraphs.length,
            })}
          </span>
          <button
            type="button"
            disabled={focusPara >= paragraphs.length - 1}
            onClick={() =>
              setFocusPara((p) => Math.min(paragraphs.length - 1, p + 1))
            }
            aria-label={t("reading.focus.next")}
            className={`${ACTION_CLASS} ${SECONDARY_CLASS} min-h-11 px-3`}
          >
            <span className="hidden sm:inline">{t("reading.focus.next")}</span>
            <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
          </button>
        </div>
      )}

      <div className="max-h-[60dvh] min-h-0 overflow-y-auto overscroll-contain rounded-t-2xl border border-[var(--rm-stroke)] bg-[var(--rm-surface)] px-4 py-3 sm:px-6">
        {overlayMode === "speak" ? (
          <div className="mx-auto flex max-w-3xl flex-col items-center gap-3 text-center">
            {speechResult ? (
              <section className="w-full rounded-2xl border border-[var(--rm-stroke)] bg-[var(--rm-panel)] p-4 text-left">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="heading-6">
                    {speechResult.selfReported
                      ? t("reading.result.finished")
                      : t("reading.speech.recognized", {
                          n: speechResult.readCount,
                          total: speechResult.total,
                        })}
                  </h2>
                  <div
                    className="flex gap-1 text-sunny-500"
                    aria-label={t("reading.result.stars", { n: speechResult.stars })}
                    role="img"
                  >
                    {Array.from({ length: speechResult.stars }, (_, i) => (
                      <Star key={i} weight="fill" className="h-6 w-6" aria-hidden="true" />
                    ))}
                  </div>
                </div>
                <dl className="mt-3 grid grid-cols-2 gap-2">
                  <div className="rounded-xl bg-[var(--rm-success)] px-3 py-2">
                    <dt className="caption-3">{t("reading.result.speed")}</dt>
                    <dd className="body-1">
                      {speechResult.wcpm === null
                        ? t("reading.result.speedUnmeasured")
                        : t("reading.result.speedValue", { n: roundedWcpm(speechResult.wcpm) })}
                    </dd>
                  </div>
                  <div className="rounded-xl bg-[var(--rm-sound)] px-3 py-2">
                    <dt className="caption-3">{t("reading.result.trial")}</dt>
                    <dd className="body-1">
                      {t("reading.result.trialNumber", { n: speechResult.trialNumber })}
                    </dd>
                  </div>
                </dl>
                {speechResult.selfReported && (
                  <p className="body-6 mt-3">{t("reading.result.selfReported")}</p>
                )}
                <div role="status" className="mt-3">
                  <p className="body-5">
                    {speechResult.saveStatus === "saving"
                      ? t("reading.result.comparing")
                      : fluencyDeltaMessage(speechResult, t)}
                  </p>
                  {speechResult.saveMessage && (
                    <p
                      className={`caption-2 mt-1 ${speechResult.saveStatus === "error"
                        ? "text-[color:var(--rm-error)]"
                        : "text-[color:var(--rm-muted)]"}`}
                    >
                      {t(speechResult.saveMessage)}
                    </p>
                  )}
                </div>
                {!speechResult.selfReported && (
                  <div className="mt-3 rounded-xl border border-[var(--rm-stroke)] px-3 py-2">
                    {speechResult.missedWords.length > 0 ? (
                      <>
                        <p className="body-4">{t("reading.result.practice")}</p>
                        <p lang={textLang} className="body-6 mt-1 [overflow-wrap:anywhere]">
                          {speechResult.missedWords.join(", ")}
                        </p>
                      </>
                    ) : (
                      <p className="body-5">{t("reading.result.allWords")}</p>
                    )}
                  </div>
                )}
                <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                  <button
                    type="button"
                    onClick={beginSpeech}
                    className={`${ACTION_CLASS} ${PRIMARY_CLASS} flex-1`}
                  >
                    <RotateCcw className="h-5 w-5 shrink-0" aria-hidden="true" />
                    {t("reading.result.readAgain")}
                  </button>
                  <button
                    type="button"
                    onClick={returnToListenMode}
                    className={`${ACTION_CLASS} ${SECONDARY_CLASS} flex-1`}
                  >
                    {t("reading.audio.listen")}
                  </button>
                </div>
              </section>
            ) : (
              <>
                {!speechSelfMode && (
                  <p role="status" className="body-1">
                    {t("reading.speech.progress", { n: readCount, total: totalSpeechWords })}
                  </p>
                )}
                {speechMessage && (
                  <p role="status" className="body-6 text-[color:var(--rm-muted)]">
                    {t(speechMessage, { done: t("reading.speech.done") })}
                  </p>
                )}
                {speechPhase === "listening" ? (
                  speechSelfMode ? (
                    <button
                      type="button"
                      onClick={handleSelfReportDone}
                      className={`${ACTION_CLASS} ${PRIMARY_CLASS}`}
                    >
                      {t("reading.speech.done")}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={speechTranscribing}
                      onClick={handleStopSpeech}
                      className={`${ACTION_CLASS} ${SECONDARY_CLASS}`}
                    >
                      {t("reading.speech.stop")}
                    </button>
                  )
                ) : (
                  <div className="flex w-full flex-col gap-2 sm:flex-row">
                    <button
                      type="button"
                      onClick={beginSpeech}
                      className={`${ACTION_CLASS} ${PRIMARY_CLASS} flex-1`}
                    >
                      {t("reading.speech.retry")}
                    </button>
                    <button
                      type="button"
                      onClick={returnToListenMode}
                      className={`${ACTION_CLASS} ${SECONDARY_CLASS} flex-1`}
                    >
                      {t("reading.audio.listen")}
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        ) : (
          <div className="mx-auto flex max-w-3xl flex-col gap-2">
            <div className={`flex flex-col gap-3 sm:flex-row sm:items-center ${hasAudio ? "" : "sm:justify-center"}`}>
              {hasAudio ? (
                <div className="flex flex-1 items-center gap-2">
                  <button
                    type="button"
                    onClick={handlePlayPause}
                    aria-label={t(isPlaying ? "reading.audio.pause" : "reading.audio.listen")}
                    className={`${ICON_BUTTON_CLASS} ${PRIMARY_CLASS}`}
                  >
                    {isPlaying ? (
                      <Pause className="h-6 w-6" aria-hidden="true" />
                    ) : (
                      <Play className="h-6 w-6" aria-hidden="true" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={handleRestart}
                    aria-label={t("reading.audio.restart")}
                    className={`${ICON_BUTTON_CLASS} ${SECONDARY_CLASS}`}
                  >
                    <RotateCcw className="h-5 w-5" aria-hidden="true" />
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={duration || 0}
                    step={0.1}
                    value={currentTime}
                    onChange={handleScrub}
                    disabled={duration <= 0}
                    aria-label={t("reading.audio.seek")}
                    className={`w-full flex-1 accent-brand-500 enabled:cursor-pointer enabled:hover:bg-[var(--rm-choice-hover)] ${CONTROL_CLASS}`}
                  />
                </div>
              ) : !notice && (
                <p role="status" className="body-5 flex-1 text-center text-[color:var(--rm-muted)] sm:text-left">
                  {t(audioState === "resolving" ? "reading.audio.loading" : "reading.audio.unavailable")}
                </p>
              )}
              {hasSpeechTargets && (
                <button
                  type="button"
                  onClick={beginSpeech}
                  className={`${ACTION_CLASS} ${SECONDARY_CLASS}`}
                >
                  <Mic className="h-5 w-5 shrink-0 text-brand-500" aria-hidden="true" />
                  {t("reading.speech.start")}
                </button>
              )}
            </div>
            {hasSpeechTargets && !micSupported && (
              <p className="caption-2 text-center text-[color:var(--rm-muted)] sm:text-right">
                {t("reading.speech.selfHelp")}
              </p>
            )}
            {usingSentenceFallback && hasAudio && (
              <p className="caption-2 text-center text-[color:var(--rm-muted)] sm:text-left">
                {t("reading.audio.sentenceHighlight")}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );

  return createPortal(overlay, document.body);
}
