"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Check, RotateCcw, Sparkles, Volume2 } from "@/components/icons";
import Celebration from "@/components/shared/Celebration";
import { API_URL, ApiError, type KeyTerm } from "@/lib/api";
import { getToken } from "@/lib/auth";
import { useLang } from "@/lib/i18n";
import {
  normalizeDisplayText,
  postWordDrill,
  postWordTTS,
  splitSyllables,
  type WordDrillResult,
  type WordDrillWord,
} from "@/lib/reading";

type LoadState = "loading" | "ready" | "empty" | "error";
type DrillStep = "listen" | "syllables" | "build" | "phrase" | "meaning" | "celebrate";

function cacheKey(adaptationId: string): string {
  return `umai.wordDrill:v2:${adaptationId}`;
}

function shuffle<T>(values: T[]): T[] {
  const copy = [...values];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  if (copy.length > 1 && copy.every((value, index) => value === values[index])) {
    [copy[0], copy[1]] = [copy[1], copy[0]];
  }
  return copy;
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

function phraseParts(phrase: string, word: string): { text: string; match: boolean }[] {
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const parts = phrase.split(new RegExp(`(${escaped})`, "gi"));
  return parts.filter(Boolean).map((text) => ({
    text,
    match: text.localeCompare(word, undefined, { sensitivity: "base" }) === 0,
  }));
}

const CYRILLIC_WORD_RE = /[А-Яа-яЁёӘәҒғҚқҢңӨөҰұҮүҺһІі]{4,}/g;

/** Client-side fallback drill for guest/demo sessions (no backend auth required). */
function buildLocalWordDrill(
  text: string,
  language: string,
  keyTerms: KeyTerm[],
): WordDrillResult {
  const normalizedText = normalizeDisplayText(text);
  const sentences = normalizedText
    .split(/(?<=[.!?…])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const normalize = (w: string) => w.toLowerCase().replace(/ё/g, "е");
  const seen = new Set<string>();
  const picked: { word: string; term?: KeyTerm }[] = [];

  for (const kt of keyTerms) {
    const clean = kt.term.trim().split(/\s+/)[0]?.replace(/[^А-Яа-яЁёӘәҒғҚқҢңӨөҰұҮүҺһІі]/g, "") ?? "";
    if (!clean) continue;
    const syllables = splitSyllables(clean, language);
    if (syllables.length < 2) continue;
    const key = normalize(clean);
    if (seen.has(key)) continue;
    seen.add(key);
    picked.push({ word: clean, term: kt });
    if (picked.length >= 5) break;
  }

  if (picked.length < 5) {
    const matches = Array.from(normalizedText.matchAll(CYRILLIC_WORD_RE), (m) => m[0]);
    matches.sort((a, b) => b.length - a.length);
    for (const raw of matches) {
      const syllables = splitSyllables(raw, language);
      if (syllables.length < 2) continue;
      const key = normalize(raw);
      if (seen.has(key)) continue;
      seen.add(key);
      picked.push({ word: raw });
      if (picked.length >= 5) break;
    }
  }

  const words: WordDrillWord[] = picked.map(({ word, term }) => {
    const norm = normalize(word);
    const context =
      normalizeDisplayText(term?.context_sentence ?? "") ||
      sentences.find((s) => normalize(s).includes(norm)) ||
      (language === "kk" ? `Мәтінде «${word}» сөзі бар.` : `В тексте есть слово «${word}».`);

    let meaningOptions: string[] | null = null;
    let correctMeaning: string | null = null;
    if (term?.explanation?.trim() && keyTerms.length >= 2) {
      const correct = term.explanation.trim();
      const distractors = keyTerms
        .map((other) => other.explanation.trim())
        .filter((exp) => exp && exp !== correct);
      const uniqueDistractors = Array.from(new Set(distractors)).slice(0, 2);
      if (uniqueDistractors.length >= 1) {
        meaningOptions = [correct, ...uniqueDistractors];
        correctMeaning = correct;
      }
    }

    return {
      word,
      syllables: splitSyllables(word, language),
      phrase: context,
      audio_url: "",
      meaning_options: meaningOptions,
      correct_meaning: correctMeaning,
    };
  });

  return { words };
}

function hasSpeechVoiceFor(language: string): boolean {
  if (
    typeof window === "undefined" ||
    !("speechSynthesis" in window) ||
    typeof SpeechSynthesisUtterance === "undefined"
  ) {
    return false;
  }
  const prefix = language === "kk" ? "kk" : "ru";
  return window.speechSynthesis
    .getVoices()
    .some((v) => v.lang.toLowerCase().startsWith(prefix));
}

export default function WordDrill({
  adaptationId,
  text,
  language,
  keyTerms,
  onStartReading,
  onComplete,
  completeLabel,
}: {
  adaptationId: string;
  text: string;
  language: string;
  keyTerms: KeyTerm[];
  onStartReading: () => void;
  onComplete?: () => void;
  completeLabel?: string;
}) {
  const { t } = useLang();
  const [state, setState] = useState<LoadState>("loading");
  const [words, setWords] = useState<WordDrillWord[]>([]);
  const [index, setIndex] = useState(0);
  const [step, setStep] = useState<DrillStep>("listen");
  const [activeSyllable, setActiveSyllable] = useState<number | null>(null);
  const [buildProgress, setBuildProgress] = useState(0);
  const [usedSyllableIds, setUsedSyllableIds] = useState<number[]>([]);
  const [shake, setShake] = useState(false);
  const [errorKey, setErrorKey] = useState("result.drill.error");
  const [audioLoading, setAudioLoading] = useState(false);
  const [listenNotice, setListenNotice] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const wordUrlCacheRef = useRef<Map<string, string>>(new Map());
  const playTokenRef = useRef(0);

  const current = words[index];
  const finished = state === "ready" && words.length > 0 && index >= words.length;
  const shuffledSyllables = useMemo(() => {
    if (!current) return [];
    const base = current.syllables.map((text, originalIndex) => ({
      text,
      originalIndex,
      isDistractor: false,
    }));
    if (current.syllables.length === 2) {
      const own = new Set(current.syllables.map((s) => s.toLowerCase()));
      const distractor = words
        .flatMap((w) => w.syllables)
        .find((s) => s.trim().length >= 2 && !own.has(s.toLowerCase()));
      if (distractor) {
        base.push({ text: distractor, originalIndex: -1, isDistractor: true });
      }
    }
    return shuffle(base);
  }, [current, words]);
  const meaningOptions = useMemo(
    () => shuffle(Array.from(new Set(current?.meaning_options ?? []))),
    [current],
  );

  const resetProgress = useCallback(() => {
    playTokenRef.current += 1;
    audioRef.current?.pause();
    setIndex(0);
    setActiveSyllable(null);
    setBuildProgress(0);
    setUsedSyllableIds([]);
    setAudioLoading(false);
    setListenNotice(false);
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
    if (!getToken()) {
      const local = buildLocalWordDrill(text, language, keyTerms);
      setWords(local.words);
      setState(local.words.length > 0 ? "ready" : "empty");
      return;
    }
    try {
      const result = await postWordDrill(text, language, keyTerms);
      writeCached(adaptationId, result);
      setWords(result.words);
      setState(result.words.length > 0 ? "ready" : "empty");
    } catch (err) {
      const status = err instanceof ApiError ? err.status : 0;
      if (status === 401 || status === 0) {
        const local = buildLocalWordDrill(text, language, keyTerms);
        setWords(local.words);
        setState(local.words.length > 0 ? "ready" : "empty");
        return;
      }
      if (status === 429) setErrorKey("result.drill.quota");
      else setErrorKey("result.drill.error");
      setState("error");
    }
  }, [adaptationId, keyTerms, language, resetProgress, text]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(
    () => () => {
      playTokenRef.current += 1;
      audioRef.current?.pause();
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // ignore cancellation issues
        }
      }
    },
    [],
  );

  useEffect(() => {
    if (!current) return;
    playTokenRef.current += 1;
    audioRef.current?.pause();
    setStep("listen");
    setActiveSyllable(null);
    setBuildProgress(0);
    setUsedSyllableIds([]);
    setShake(false);
    setAudioLoading(false);
    setListenNotice(false);

    // Silently prefetch neural audio for the current word so Listen feels instant.
    const key = `${language}:${current.word.toLowerCase()}`;
    if (!current.audio_url && !wordUrlCacheRef.current.has(key)) {
      let cancelled = false;
      void postWordTTS(current.word, language)
        .then((url) => {
          if (!cancelled && url) wordUrlCacheRef.current.set(key, url);
        })
        .catch(() => {
          // Silent prefetch: never surface an error before the child taps Listen.
        });
      return () => {
        cancelled = true;
      };
    }
  }, [current, language]);

  useEffect(() => {
    if (step !== "syllables" || !current) return;
    setActiveSyllable(0);
    const interval = window.setInterval(() => {
      setActiveSyllable((value) => Math.min((value ?? 0) + 1, current.syllables.length - 1));
    }, 650);
    const timeout = window.setTimeout(() => {
      window.clearInterval(interval);
      setActiveSyllable(null);
      setStep("build");
    }, Math.max(1, current.syllables.length) * 650 + 350);
    return () => {
      window.clearInterval(interval);
      window.clearTimeout(timeout);
    };
  }, [current, step]);

  useEffect(() => {
    if (step !== "celebrate") return;
    const timeout = window.setTimeout(() => setIndex((value) => value + 1), 1200);
    return () => window.clearTimeout(timeout);
  }, [step]);

  const progressLabel = t("result.drill.progress", {
    current: Math.min(index + 1, Math.max(words.length, 1)),
    total: Math.max(words.length, 1),
  });

  const playWordAudio = useCallback(
    async (advanceAfter: boolean) => {
      if (!current) return;
      const token = ++playTokenRef.current;
      setListenNotice(false);

      const finish = () => {
        if (playTokenRef.current !== token) return;
        setAudioLoading(false);
        if (advanceAfter) setStep("syllables");
      };

      const speakFallback = (): boolean => {
        if (!hasSpeechVoiceFor(language)) return false;
        try {
          window.speechSynthesis.cancel();
          const utterance = new SpeechSynthesisUtterance(current.word);
          utterance.lang = language === "kk" ? "kk-KZ" : "ru-RU";
          utterance.rate = 0.78;
          utterance.onend = finish;
          utterance.onerror = () => {
            if (playTokenRef.current !== token) return;
            setAudioLoading(false);
            if (advanceAfter) setStep("syllables");
          };
          setAudioLoading(false);
          window.speechSynthesis.speak(utterance);
          return true;
        } catch {
          return false;
        }
      };

      const key = `${language}:${current.word.toLowerCase()}`;
      let url = current.audio_url || wordUrlCacheRef.current.get(key) || "";
      if (!url) {
        setAudioLoading(true);
        try {
          url = await postWordTTS(current.word, language);
          if (playTokenRef.current !== token) return;
          if (url) wordUrlCacheRef.current.set(key, url);
        } catch {
          if (playTokenRef.current !== token) return;
          url = "";
        }
      }

      if (url) {
        try {
          const audio = audioRef.current ?? new Audio();
          audioRef.current = audio;
          audio.pause();
          audio.currentTime = 0;
          audio.src = audioSrc(url);
          audio.onended = finish;
          audio.onerror = () => {
            if (playTokenRef.current !== token) return;
            if (!speakFallback()) {
              setAudioLoading(false);
              if (advanceAfter) {
                setListenNotice(true);
                window.setTimeout(() => {
                  if (playTokenRef.current === token) setStep("syllables");
                }, 900);
              }
            }
          };
          setAudioLoading(false);
          await audio.play();
          return;
        } catch {
          if (playTokenRef.current !== token) return;
        }
      }

      if (!speakFallback()) {
        setAudioLoading(false);
        if (advanceAfter) {
          setListenNotice(true);
          window.setTimeout(() => {
            if (playTokenRef.current === token) setStep("syllables");
          }, 900);
        }
      }
    },
    [current, language],
  );

  function chooseSyllable(id: number, text: string, isDistractor = false) {
    if (shake || (!isDistractor && usedSyllableIds.includes(id))) return;
    if (isDistractor || text !== current.syllables[buildProgress]) {
      setBuildProgress(0);
      setUsedSyllableIds([]);
      setShake(true);
      window.setTimeout(() => setShake(false), 420);
      return;
    }
    const next = buildProgress + 1;
    setBuildProgress(next);
    setUsedSyllableIds((ids) => [...ids, id]);
    if (next === current.syllables.length) {
      window.setTimeout(() => setStep("phrase"), 350);
    }
  }

  function chooseMeaning(option: string) {
    if (shake) return;
    if (option !== current.correct_meaning) {
      setShake(true);
      window.setTimeout(() => setShake(false), 420);
      return;
    }
    setStep("celebrate");
  }

  if (state === "loading") {
    return (
      <div aria-busy="true" aria-label={t("result.drill.loading")} className="space-y-4 rounded-blob bg-white p-4 sm:p-6">
        <div aria-hidden="true" className="h-3 w-24 rounded bg-brand-100" />
        <div aria-hidden="true" className="h-24 rounded-2xl bg-brand-50" />
        <div aria-hidden="true" className="h-12 rounded-xl bg-brand-100" />
      </div>
    );
  }

  if (state === "error") {
    return (
      <div className="mx-auto flex max-w-md flex-col items-center gap-4 rounded-2xl bg-coral-50 px-6 py-6 text-center">
        <p role="alert" className="body-1 text-coral-600">{t(errorKey)}</p>
        <button type="button" onClick={() => void load()} className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-white px-6 body-4 text-ink shadow-clay-soft focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 motion-safe:transition-transform motion-safe:active:scale-[0.98] hover:opacity-90">
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
          {t("result.drill.retry")}
        </button>
      </div>
    );
  }

  if (state === "empty") {
    return <div className="mx-auto max-w-md rounded-2xl bg-brand-50 px-6 py-6 text-center body-1 text-ink">{t("result.drill.empty")}</div>;
  }

  if (finished) {
    return (
      <div className="mx-auto flex max-w-md flex-col items-center gap-4 py-8 text-center">
        <div className="flex h-16 w-16 items-center justify-center rounded-full bg-mint-100 text-mint-700 shadow-clay-soft"><Check className="h-8 w-8" aria-hidden="true" /></div>
        <h2 className="heading-5 text-ink">{t("result.drill.finished", { n: words.length })}</h2>
        {onComplete ? (
          <>
            <button type="button" onClick={onComplete} className="flex min-h-12 w-full items-center justify-center rounded-2xl bg-brand-500 px-4 py-3 button-md text-white shadow-clay-soft focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 motion-safe:transition-transform motion-safe:active:scale-[0.98] hover:bg-brand-600">{completeLabel ?? t("result.step.nextQuestions")}</button>
            <button type="button" onClick={onStartReading} className="h-12 w-full rounded-xl bg-white px-6 body-4 text-ink shadow-clay-soft focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 motion-safe:transition-transform motion-safe:active:scale-[0.98] hover:opacity-90">{t("result.drill.readPage")}</button>
          </>
        ) : (
          <button type="button" onClick={onStartReading} className="flex min-h-12 w-full items-center justify-center rounded-2xl bg-brand-500 px-4 py-3 button-md text-white shadow-clay-soft focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 motion-safe:transition-transform motion-safe:active:scale-[0.98] hover:opacity-90">{t("result.drill.readPage")}</button>
        )}
        <button type="button" onClick={resetProgress} className="h-12 rounded-xl bg-white px-6 body-4 text-ink shadow-clay-soft focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 motion-safe:transition-transform motion-safe:active:scale-[0.98] hover:opacity-90">{t("result.drill.restart")}</button>
      </div>
    );
  }

  return (
    <div className="mx-auto flex max-w-xl flex-col gap-6">
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-3">
          <p aria-live="polite" className="caption-1 text-ink/70">{progressLabel}</p>
          <div className="flex items-center gap-1.5" aria-hidden="true">
            {words.map((w, i) => (
              <span
                key={`${w.word}-${i}`}
                className={`h-2.5 rounded-full transition-all ${
                  i < index
                    ? "w-2.5 bg-mint-500"
                    : i === index
                      ? "w-5 bg-brand-500"
                      : "w-2.5 bg-brand-100"
                }`}
              />
            ))}
          </div>
        </div>
        <div role="progressbar" aria-label={progressLabel} aria-valuenow={index} aria-valuemax={words.length} className="h-2 overflow-hidden rounded-full bg-brand-100">
          <div className="h-full rounded-full bg-brand-500 transition-[width] duration-300" style={{ width: `${(index / words.length) * 100}%` }} />
        </div>
      </div>

      <section className="relative rounded-blob bg-white p-4 sm:p-6 shadow-clay-soft">
        <Celebration active={step === "celebrate"} />

        {step === "listen" && (
          <div className="flex min-h-48 flex-col items-center justify-center gap-5 text-center">
            <p className="title-3 text-brand-700">{t("result.drill.stepListen")}</p>
            <p className="heading-3 w-full break-words text-ink">{current.word}</p>
            <button
              type="button"
              disabled={audioLoading}
              onClick={() => void playWordAudio(true)}
              className="flex min-h-16 items-center justify-center gap-3 rounded-2xl bg-brand-500 px-8 heading-6 text-white shadow-clay motion-safe:transition-transform hover:bg-brand-600 disabled:opacity-70 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 motion-safe:active:scale-[0.98]"
            >
              <Volume2 className="h-6 w-6" aria-hidden="true" />
              {audioLoading ? t("result.drill.loadingAudio") : t("result.drill.listen")}
            </button>
            {listenNotice ? (
              <p role="status" className="caption-2 text-ink/60">
                {t("result.drill.audioUnavailable")}
              </p>
            ) : (
              <button
                type="button"
                onClick={() => {
                  playTokenRef.current += 1;
                  audioRef.current?.pause();
                  setStep("syllables");
                }}
                className="caption-1 inline-flex min-h-10 items-center gap-1.5 rounded-xl px-3 py-1.5 text-ink/55 transition hover:bg-brand-50 hover:text-ink focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
              >
                {t("result.drill.skipAudio")}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>
        )}

        {step === "syllables" && (
          <div className="flex min-h-48 flex-col items-center justify-center gap-6 text-center">
            <p className="title-3 text-brand-700">{t("result.drill.stepSyllables")}</p>
            <div className="flex flex-wrap justify-center gap-2">
              {current.syllables.map((syllable, i) => <span key={`${syllable}-${i}`} className={`rounded-2xl px-4 py-3 heading-4 ${activeSyllable === i ? "bg-sky-100 text-ink" : "bg-brand-50 text-brand-700"}`}>{syllable}</span>)}
            </div>
          </div>
        )}

        {step === "build" && (
          <div className="flex min-h-48 flex-col items-center justify-center gap-6 text-center">
            <p className="title-3 text-brand-700">{t("result.drill.stepBuild")}</p>
            <div className="flex min-h-12 flex-wrap justify-center gap-1 heading-4 text-ink">{current.syllables.slice(0, buildProgress).map((part, i) => <span key={`${part}-${i}`}>{part}</span>)}</div>
            <div className={`flex flex-wrap justify-center gap-3 rounded-xl p-2 ${shake ? "bg-coral-50" : ""}`}>
              {shuffledSyllables.map((syllable) => (
                <button
                  key={`${syllable.originalIndex}-${syllable.text}`}
                  type="button"
                  disabled={!syllable.isDistractor && usedSyllableIds.includes(syllable.originalIndex)}
                  onClick={() => chooseSyllable(syllable.originalIndex, syllable.text, syllable.isDistractor)}
                  className="min-h-12 rounded-2xl bg-brand-50 px-6 heading-5 text-brand-700 shadow-clay-soft motion-safe:transition-transform hover:opacity-90 disabled:opacity-30 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 motion-safe:active:scale-[0.98] disabled:cursor-not-allowed disabled:active:scale-100"
                >
                  {syllable.text}
                </button>
              ))}
            </div>
          </div>
        )}

        {step === "phrase" && (
          <div className="flex min-h-48 flex-col items-center justify-center gap-6 text-center">
            <div className="flex items-center justify-center gap-2">
              <p className="title-3 text-brand-700">{t("result.drill.stepPhrase")}</p>
              <button
                type="button"
                disabled={audioLoading}
                onClick={() => void playWordAudio(false)}
                aria-label={t("result.drill.replayWord")}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600 transition hover:bg-brand-100 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
              >
                <Volume2 className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <p className="heading-6 leading-relaxed text-ink/75">{phraseParts(normalizeDisplayText(current.phrase), current.word).map((part, i) => part.match ? <mark key={i} className="rounded-lg bg-brand-100 px-1 text-ink">{part.text}</mark> : <span key={i}>{part.text}</span>)}</p>
            <button type="button" onClick={() => setStep(meaningOptions.length >= 2 && current.correct_meaning ? "meaning" : "celebrate")} className="flex min-h-12 items-center gap-2 rounded-2xl bg-brand-500 px-4 button-md text-white shadow-clay-soft focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 motion-safe:transition-transform motion-safe:active:scale-[0.98] hover:opacity-90">{t("result.drill.continue")}<ArrowRight className="h-5 w-5" aria-hidden="true" /></button>
          </div>
        )}

        {step === "meaning" && (
          <div className="flex min-h-48 flex-col items-center justify-center gap-4 text-center">
            <p className="title-3 text-brand-700">{t("result.drill.stepMeaning")}</p>
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <p className="heading-4 break-words text-ink">{current.word}</p>
              <button
                type="button"
                disabled={audioLoading}
                onClick={() => void playWordAudio(false)}
                aria-label={t("result.drill.replayWord")}
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600 transition hover:bg-brand-100 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
              >
                <Volume2 className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            <div className={`flex w-full flex-col gap-3 rounded-xl p-2 ${shake ? "bg-coral-50" : ""}`}>{meaningOptions.map((option) => <button key={option} type="button" onClick={() => chooseMeaning(option)} className="min-h-12 rounded-xl bg-brand-50 px-4 py-3 text-left button-md text-ink/80 shadow-clay-soft motion-safe:transition-transform hover:bg-brand-100 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 motion-safe:active:scale-[0.98]">{option}</button>)}</div>
          </div>
        )}

        {step === "celebrate" && (
          <div className="flex min-h-48 flex-col items-center justify-center gap-4 text-center">
            <div className="rounded-blob bg-sunny-100 p-6 shadow-clay-soft"><Sparkles className="h-8 w-8 text-ink" aria-hidden="true" /></div>
            <p className="heading-4 text-ink">{t("result.drill.celebration")}</p>
            <p className="body-1 text-ink/60">{t("result.drill.wordProgress", { current: index + 1, total: words.length })}</p>
          </div>
        )}
      </section>

      <p role="status" className="sr-only">{shake ? t("result.q.tryAgain") : ""}</p>
    </div>
  );
}
