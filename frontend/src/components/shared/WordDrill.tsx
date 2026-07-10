"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Check, Loader2, RotateCcw, Sparkles, Volume2 } from "lucide-react";
import Celebration from "@/components/shared/Celebration";
import { API_URL, ApiError, type KeyTerm } from "@/lib/api";
import { useLang } from "@/lib/i18n";
import {
  postWordDrill,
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

export default function WordDrill({
  adaptationId,
  text,
  language,
  keyTerms,
  onStartReading,
}: {
  adaptationId: string;
  text: string;
  language: string;
  keyTerms: KeyTerm[];
  onStartReading: () => void;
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
  const [audioUnavailable, setAudioUnavailable] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const current = words[index];
  const finished = state === "ready" && words.length > 0 && index >= words.length;
  const shuffledSyllables = useMemo(
    () => current ? shuffle(current.syllables.map((text, originalIndex) => ({ text, originalIndex }))) : [],
    [current],
  );
  const meaningOptions = useMemo(
    () => shuffle(Array.from(new Set(current?.meaning_options ?? []))),
    [current],
  );

  const resetProgress = useCallback(() => {
    setIndex(0);
    setActiveSyllable(null);
    setBuildProgress(0);
    setUsedSyllableIds([]);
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
      const result = await postWordDrill(text, language, keyTerms);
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
  }, [adaptationId, keyTerms, language, resetProgress, text]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => () => audioRef.current?.pause(), []);

  useEffect(() => {
    if (!current) return;
    const hasAudio = Boolean(current.audio_url);
    setStep(hasAudio ? "listen" : "syllables");
    setActiveSyllable(null);
    setBuildProgress(0);
    setUsedSyllableIds([]);
    setShake(false);
    setAudioUnavailable(!hasAudio);
  }, [current]);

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

  const playCurrent = useCallback(() => {
    if (!current?.audio_url) {
      setStep("syllables");
      return;
    }
    const audio = audioRef.current ?? new Audio();
    audioRef.current = audio;
    audio.pause();
    audio.currentTime = 0;
    audio.src = audioSrc(current.audio_url);
    audio.onended = () => setStep("syllables");
    audio.onerror = () => {
      setAudioUnavailable(true);
      setStep("syllables");
    };
    void audio.play().catch(() => {
      setAudioUnavailable(true);
      setStep("syllables");
    });
  }, [current]);

  function chooseSyllable(id: number, text: string) {
    if (shake || usedSyllableIds.includes(id)) return;
    if (text !== current.syllables[buildProgress]) {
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
      <div className="flex min-h-64 flex-col items-center justify-center gap-3 text-center">
        <Loader2 className="h-8 w-8 animate-spin text-brand-500" aria-hidden="true" />
        <p className="text-base font-extrabold text-ink/70">{t("result.drill.loading")}</p>
      </div>
    );
  }

  if (state === "error") {
    return (
      <div className="mx-auto flex max-w-md flex-col items-center gap-4 rounded-2xl bg-coral-50 px-5 py-6 text-center">
        <p className="text-base font-extrabold text-ink">{t(errorKey)}</p>
        <button type="button" onClick={() => void load()} className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-white px-5 text-sm font-extrabold text-ink shadow-clay-soft focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300">
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
          {t("result.drill.retry")}
        </button>
      </div>
    );
  }

  if (state === "empty") {
    return <div className="mx-auto max-w-md rounded-2xl bg-sunny-100 px-5 py-6 text-center text-base font-extrabold text-ink">{t("result.drill.empty")}</div>;
  }

  if (finished) {
    return (
      <div className="mx-auto flex max-w-md flex-col items-center gap-4 py-8 text-center">
        <div className="flex h-16 w-16 items-center justify-center rounded-full bg-mint-100 text-mint-600 shadow-clay-soft"><Check className="h-8 w-8" aria-hidden="true" /></div>
        <p className="text-2xl font-black text-ink">{t("result.drill.finished", { n: words.length })}</p>
        <button type="button" onClick={onStartReading} className="flex min-h-14 w-full items-center justify-center rounded-2xl bg-gradient-to-r from-mint-400 to-sky-500 px-5 py-3 text-base font-extrabold text-white shadow-clay-soft focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300">{t("result.drill.readPage")}</button>
        <button type="button" onClick={resetProgress} className="h-11 rounded-xl bg-white px-5 text-sm font-extrabold text-ink shadow-clay-soft focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300">{t("result.drill.restart")}</button>
      </div>
    );
  }

  return (
    <div className="mx-auto flex max-w-xl flex-col gap-5">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-black uppercase tracking-wide text-ink/60">{progressLabel}</p>
        <div className="flex gap-1" aria-hidden="true">
          {words.map((word, i) => <span key={`${word.word}-${i}`} className={`h-2 w-7 rounded-full ${i <= index ? "bg-mint-400" : "bg-slate-200"}`} />)}
        </div>
      </div>

      <section className="relative overflow-hidden rounded-blob bg-white p-6 shadow-clay-soft">
        <Celebration active={step === "celebrate"} />

        {step === "listen" && (
          <div className="flex min-h-56 flex-col items-center justify-center gap-5 text-center">
            <p className="text-sm font-extrabold uppercase tracking-widest text-brand-600">{t("result.drill.stepListen")}</p>
            <p className="text-4xl font-black text-ink">{current.word}</p>
            <button type="button" onClick={playCurrent} className="flex min-h-16 items-center justify-center gap-3 rounded-2xl bg-gradient-to-r from-brand-400 to-brand-600 px-7 text-lg font-extrabold text-white shadow-clay transition hover:scale-105 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300">
              <Volume2 className="h-6 w-6" aria-hidden="true" />
              {t("result.drill.listen")}
            </button>
          </div>
        )}

        {step === "syllables" && (
          <div className="flex min-h-56 flex-col items-center justify-center gap-6 text-center">
            <p className="text-sm font-extrabold uppercase tracking-widest text-brand-600">{t("result.drill.stepSyllables")}</p>
            <div className="flex flex-wrap justify-center gap-2">
              {current.syllables.map((syllable, i) => <span key={`${syllable}-${i}`} className={`rounded-2xl px-4 py-3 text-3xl font-black transition-all duration-300 ${activeSyllable === i ? "scale-110 bg-sunny-400 text-ink-fixed shadow-clay-sunny" : "bg-brand-50 text-brand-700"}`}>{syllable}</span>)}
            </div>
          </div>
        )}

        {step === "build" && (
          <div className="flex min-h-56 flex-col items-center justify-center gap-5 text-center">
            <p className="text-sm font-extrabold uppercase tracking-widest text-brand-600">{t("result.drill.stepBuild")}</p>
            <div className="flex min-h-14 flex-wrap justify-center gap-1 text-3xl font-black text-ink">{current.syllables.slice(0, buildProgress).map((part, i) => <span key={`${part}-${i}`}>{part}</span>)}</div>
            <div className={`flex flex-wrap justify-center gap-3 ${shake ? "drill-shake" : ""}`}>
              {shuffledSyllables.map((syllable) => <button key={syllable.originalIndex} type="button" disabled={usedSyllableIds.includes(syllable.originalIndex)} onClick={() => chooseSyllable(syllable.originalIndex, syllable.text)} className="min-h-14 rounded-2xl bg-brand-50 px-5 text-2xl font-black text-brand-700 shadow-clay-soft transition hover:scale-105 disabled:opacity-30 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300">{syllable.text}</button>)}
            </div>
          </div>
        )}

        {step === "phrase" && (
          <div className="flex min-h-56 flex-col items-center justify-center gap-6 text-center">
            <p className="text-sm font-extrabold uppercase tracking-widest text-brand-600">{t("result.drill.stepPhrase")}</p>
            <p className="text-xl font-extrabold leading-relaxed text-ink/75">{phraseParts(current.phrase, current.word).map((part, i) => part.match ? <mark key={i} className="rounded-lg bg-sunny-300 px-1 text-ink-fixed">{part.text}</mark> : <span key={i}>{part.text}</span>)}</p>
            <button type="button" onClick={() => setStep(meaningOptions.length >= 2 && current.correct_meaning ? "meaning" : "celebrate")} className="flex min-h-12 items-center gap-2 rounded-2xl bg-gradient-to-r from-mint-400 to-sky-500 px-6 font-extrabold text-white shadow-clay-soft focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300">{t("result.drill.continue")}<ArrowRight className="h-5 w-5" aria-hidden="true" /></button>
          </div>
        )}

        {step === "meaning" && (
          <div className="flex min-h-56 flex-col items-center justify-center gap-4 text-center">
            <p className="text-sm font-extrabold uppercase tracking-widest text-brand-600">{t("result.drill.stepMeaning")}</p>
            <p className="text-3xl font-black text-ink">{current.word}</p>
            <div className={`flex w-full flex-col gap-3 ${shake ? "drill-shake" : ""}`}>{meaningOptions.map((option) => <button key={option} type="button" onClick={() => chooseMeaning(option)} className="rounded-2xl bg-slate-50 px-5 py-4 text-left text-base font-bold leading-snug text-ink/80 shadow-clay-soft transition hover:bg-brand-50 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300">{option}</button>)}</div>
          </div>
        )}

        {step === "celebrate" && (
          <div className="flex min-h-56 flex-col items-center justify-center gap-4 text-center">
            <div className="animate-float rounded-blob bg-gradient-to-br from-sunny-400 to-sunny-500 p-5 shadow-clay-sunny"><Sparkles className="h-9 w-9 text-ink-fixed" aria-hidden="true" /></div>
            <p className="text-3xl font-black text-ink">{t("result.drill.celebration")}</p>
            <p className="text-base font-extrabold text-ink/60">{t("result.drill.wordProgress", { current: index + 1, total: words.length })}</p>
          </div>
        )}
      </section>

      {audioUnavailable && <p className="rounded-xl bg-sunny-100 px-3 py-2 text-center text-sm font-bold text-ink/70">{t("result.drill.audioUnavailable")}</p>}

      <style jsx>{`
        .drill-shake { animation: drill-shake-kf 420ms ease-in-out; }
        @keyframes drill-shake-kf {
          0%, 100% { transform: translateX(0); }
          25% { transform: translateX(-6px); }
          50% { transform: translateX(6px); }
          75% { transform: translateX(-4px); }
        }
        @media (prefers-reduced-motion: reduce) {
          .drill-shake { animation: none; }
        }
      `}</style>
    </div>
  );
}
