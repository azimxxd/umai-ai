"use client";

/**
 * StoriesGame — "Сказки с вопросами" speech drill.
 *
 * Flow: pick a story → listen with karaoke word-highlighting → answer 3-4
 * one-word comprehension questions by voice → stars result.
 *
 * ReadingMode reuse decision (documented per task): ReadingMode is a
 * full-screen portal overlay bound to the adaptation result (requires
 * `adaptationId`, owns its own settings/themes/speech-self mode and records
 * `reading` activity on play). It cannot be embedded into a game phase without
 * breaking its contract. So the karaoke here is a lightweight inline
 * `StoryReader` built on the SAME primitives from lib/reading.ts
 * (postTTS, buildWords, findActive, buildSentenceFallback) — one postTTS per
 * story, cached, no auto-spam.
 *
 * Product accent: SOUND first. Pictures are secondary hints only.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pause, Play, RotateCcw, Volume2, Mic, Square, ThumbsUp } from "@/components/icons";
import { API_URL } from "@/lib/api";
import {
  postTTS,
  buildWords,
  findActive,
  buildSentenceFallback,
  type WordTiming,
  type SentenceTiming,
} from "@/lib/reading";
import { useTtsAudio } from "@/lib/useTtsAudio";
import { useVoiceAnswer } from "@/lib/useVoiceAnswer";
import { recordActivity } from "@/lib/activity";
import { useLang } from "@/lib/i18n";
import PictureCard from "@/components/shared/PictureCard";
import GameResult from "@/components/shared/GameResult";
import SpeechProgress from "./SpeechProgress";
import { STORIES, type Story } from "@/data/speech/stories";

const MAX_ATTEMPTS = 2;

function starsFor(ratio: number): 1 | 2 | 3 {
  if (ratio >= 0.8) return 3;
  if (ratio >= 0.5) return 2;
  return 1;
}

// ---------------------------------------------------------------------------
// StoryReader — inline karaoke block (lib/reading.ts primitives)
// ---------------------------------------------------------------------------

interface StoryReaderProps {
  story: Story;
  lang: string;
  onDone: () => void;
  doneLabel: string;
  labels: {
    loading: string;
    play: string;
    pause: string;
    restart: string;
    unavailable: string;
    listenHint: string;
  };
}

type ReaderState = "loading" | "ready" | "unavailable";

function StoryReader({ story, lang, onDone, doneLabel, labels }: StoryReaderProps) {
  const [state, setState] = useState<ReaderState>("loading");
  const [audioUrl, setAudioUrl] = useState("");
  const [timings, setTimings] = useState<WordTiming[]>([]);
  const [isPlaying, setIsPlaying] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [duration, setDuration] = useState(0);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastIndexRef = useRef(-1);
  const tokenRef = useRef(0);

  // One postTTS per story (do not spam the authed, rate-limited endpoint).
  useEffect(() => {
    const token = ++tokenRef.current;
    setState("loading");
    setAudioUrl("");
    setTimings([]);
    setActiveIndex(-1);
    lastIndexRef.current = -1;

    (async () => {
      try {
        const res = await postTTS(story.text, lang);
        if (token !== tokenRef.current) return;
        setAudioUrl(res.audio_url);
        setTimings(res.timings);
        setState("ready");
      } catch {
        if (token !== tokenRef.current) return;
        setState("unavailable");
      }
    })();

    return () => {
      tokenRef.current += 1;
    };
  }, [story.text, lang]);

  const words = useMemo(() => buildWords(story.text, timings), [story.text, timings]);

  const searchableWords = useMemo(() => {
    const out: { start_ms: number; wordIndex: number }[] = [];
    words.forEach((w, i) => {
      if (!w.isSpace) out.push({ start_ms: w.start, wordIndex: i });
    });
    return out;
  }, [words]);

  const sentenceFallback = useMemo<SentenceTiming[]>(() => {
    if (timings.length > 0) return [];
    if (!duration || duration <= 0) return [];
    return buildSentenceFallback(words, duration);
  }, [words, timings, duration]);

  // rAF highlight loop (word-level, or sentence-level fallback).
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !isPlaying) return;

    const tick = () => {
      const tMs = audio.currentTime * 1000;
      let i: number;
      if (timings.length > 0) {
        const idx = findActive(
          searchableWords.map((w) => ({ start_ms: w.start_ms })),
          tMs,
        );
        i = idx >= 0 ? searchableWords[idx].wordIndex : -1;
      } else if (sentenceFallback.length > 0) {
        const sIdx = findActive(sentenceFallback, tMs);
        i = sIdx >= 0 ? -1000 - sIdx : -1;
      } else {
        i = -1;
      }
      if (i !== lastIndexRef.current) {
        lastIndexRef.current = i;
        setActiveIndex(i);
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [isPlaying, timings, searchableWords, sentenceFallback]);

  const activeWordIndices = useMemo(() => {
    if (activeIndex === -1) return new Set<number>();
    if (activeIndex <= -1000) {
      const sentence = sentenceFallback[-1000 - activeIndex];
      return new Set(sentence ? sentence.wordIndices : []);
    }
    return new Set([activeIndex]);
  }, [activeIndex, sentenceFallback]);

  const handlePlayPause = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) void audio.play().catch(() => setIsPlaying(false));
    else audio.pause();
  }, []);

  const handleRestart = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.currentTime = 0;
    setActiveIndex(-1);
    lastIndexRef.current = -1;
    void audio.play().catch(() => setIsPlaying(false));
  }, []);

  const hasAudio = state === "ready" && !!audioUrl;

  return (
    <div className="flex flex-1 flex-col gap-6">
      {/* Story text (read-mode scale: 20px, lh 1.8) */}
      <div className="rounded-2xl bg-brand-50 px-4 py-6 shadow-clay-soft">
        <p className="title-1 leading-relaxed text-ink">
          {words.map((w, i) =>
            w.isSpace ? (
              <span key={i}>{w.text}</span>
            ) : (
              <span
                key={i}
                className={
                  activeWordIndices.has(i) ? "rounded bg-sky-100 text-ink" : undefined
                }
              >
                {w.text}
              </span>
            ),
          )}
        </p>
      </div>

      {/* Playback controls */}
      {state === "loading" ? (
        <div
          aria-busy="true"
          className="flex items-center justify-center gap-3 rounded-2xl bg-white px-6 py-6 shadow-clay-soft"
        >
          <span className="h-3 w-16 rounded bg-sky-100" aria-hidden="true" />
          <span className="body-4 text-ink/60">{labels.loading}</span>
        </div>
      ) : hasAudio ? (
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handleRestart}
            aria-label={labels.restart}
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-sky-50 text-ink shadow-clay-soft motion-safe:transition-transform hover:bg-sky-100 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 motion-safe:active:scale-[0.98]"
          >
            <RotateCcw className="h-6 w-6" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={handlePlayPause}
            aria-label={isPlaying ? labels.pause : labels.play}
            className="flex h-16 flex-1 items-center justify-center gap-2 rounded-2xl bg-sky-50 px-4 button-md text-ink motion-safe:transition-transform hover:bg-sky-100 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 motion-safe:active:scale-[0.98]"
          >
            {isPlaying ? (
              <Pause className="h-8 w-8" aria-hidden="true" />
            ) : (
              <Play className="h-8 w-8" aria-hidden="true" />
            )}
            {isPlaying ? labels.pause : labels.play}
          </button>
        </div>
      ) : (
        <p className="rounded-2xl bg-sky-50 px-4 py-3 text-center body-4 text-ink/70">
          {labels.unavailable}
        </p>
      )}

      {hasAudio && (
        <p className="text-center caption-3 text-ink/50">
          {labels.listenHint}
        </p>
      )}

      <button
        type="button"
        onClick={onDone}
        className="mt-auto min-h-12 rounded-2xl bg-brand-500 px-4 py-3 button-md text-white motion-safe:transition-transform hover:bg-brand-600 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 motion-safe:active:scale-[0.98]"
      >
        {doneLabel}
      </button>

      {hasAudio && (
        // eslint-disable-next-line jsx-a11y/media-has-caption
        <audio
          ref={audioRef}
          src={`${API_URL}${audioUrl}`}
          preload="auto"
          className="hidden"
          onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
          onPlay={() => setIsPlaying(true)}
          onPause={() => setIsPlaying(false)}
          onEnded={() => {
            setIsPlaying(false);
            setActiveIndex(-1);
            lastIndexRef.current = -1;
          }}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// QuestionPhase — one voiced question with voice answer + soft self-assessment
// ---------------------------------------------------------------------------

interface QuestionPhaseProps {
  story: Story;
  lang: string;
  onComplete: (correct: number, total: number) => void;
  t: (key: string, vars?: Record<string, string | number>) => string;
}

function QuestionPhase({ story, lang, onComplete, t }: QuestionPhaseProps) {
  const [index, setIndex] = useState(0);
  const [attempt, setAttempt] = useState(1);
  const [correctCount, setCorrectCount] = useState(0);
  const [revealed, setRevealed] = useState(false);

  const tts = useTtsAudio(lang as "ru" | "kk");
  const question = story.questions[index];
  const voice = useVoiceAnswer({
    accept: question.answers,
    lang: lang === "kk" ? "kk" : "ru",
  });

  const total = story.questions.length;
  const advancedRef = useRef(false);

  // Auto-voice the question when it appears.
  useEffect(() => {
    advancedRef.current = false;
    voice.reset();
    setAttempt(1);
    setRevealed(false);
    void tts.play(question.q);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index]);

  const goNext = useCallback(
    (wasCorrect: boolean) => {
      if (advancedRef.current) return;
      advancedRef.current = true;
      tts.stop();
      voice.stop();
      const nextCorrect = correctCount + (wasCorrect ? 1 : 0);
      if (index + 1 >= total) {
        onComplete(nextCorrect, total);
      } else {
        setCorrectCount(nextCorrect);
        setIndex((i) => i + 1);
      }
    },
    [correctCount, index, total, onComplete, tts, voice],
  );

  // React to voice recognition result.
  useEffect(() => {
    const r = voice.result;
    if (!r) return;
    if (r.self) return; // handled by confirmSelf buttons directly
    if (r.ok) {
      goNext(true);
    } else if (attempt >= MAX_ATTEMPTS) {
      setRevealed(true); // soft reveal, no "wrong!"
    } else {
      setAttempt((a) => a + 1);
      voice.reset();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [voice.result]);

  const primaryAnswer = question.answers[0];

  return (
    <div className="flex flex-1 flex-col gap-6">
      <SpeechProgress
        label={t("stories.qStatus", { current: index + 1, total })}
        completed={index}
        total={total}
      />

      {/* Question + speaker + hint picture (secondary) */}
      <div className="flex flex-col items-center gap-4 rounded-2xl bg-brand-50 px-4 py-8 text-center shadow-clay-soft">
        <p className="heading-5 leading-snug text-ink">{question.q}</p>
        <button
          type="button"
          onClick={() => void tts.play(question.q)}
          disabled={tts.loading}
          aria-label={t("voice.listen")}
          className="inline-flex min-h-12 items-center gap-2 rounded-2xl bg-sky-50 px-4 py-3 button-md text-ink motion-safe:transition-transform hover:bg-sky-100 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 disabled:opacity-60 motion-safe:active:scale-[0.98] disabled:cursor-not-allowed disabled:active:scale-100"
        >
          <Volume2 className="h-5 w-5" aria-hidden="true" />
          {tts.loading ? t("stories.loading") : t("voice.listen")}
        </button>
        {question.hintWord && (
          <PictureCard word={question.hintWord} size="md" />
        )}
      </div>

      {/* Voice answer / self-assessment */}
      {revealed ? (
        <div className="flex flex-col items-center gap-3 rounded-2xl bg-brand-50 px-4 py-4 text-center">
          <p className="body-1 text-ink/80">
            {t("stories.answerIs", { answer: primaryAnswer })}
          </p>
          <button
            type="button"
            onClick={() => goNext(false)}
            className="min-h-12 rounded-2xl bg-brand-500 px-8 py-3 button-md text-white shadow-clay-soft motion-safe:transition-transform hover:bg-brand-600 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 motion-safe:active:scale-[0.98]"
          >
            {t("stories.next")}
          </button>
        </div>
      ) : voice.supported ? (
        <div className="flex flex-col gap-3">
          {attempt > 1 && (
            <p className="text-center caption-3 text-ink/60">
              {t("stories.tryAgain")}
            </p>
          )}
          {voice.error && (
            <p className="text-center body-4 text-ink/60">{voice.error}</p>
          )}
          {voice.listening ? (
            <button
              type="button"
              onClick={voice.stop}
              className="min-h-12 rounded-2xl bg-brand-100 px-6 py-4 button-md text-brand-700 motion-safe:transition-transform hover:opacity-90 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 motion-safe:active:scale-[0.98]"
            >
              <Square className="mr-2 inline h-5 w-5" aria-hidden="true" />
              {t("voice.stop")}
            </button>
          ) : (
            <button
              type="button"
              onClick={voice.start}
              className="min-h-12 rounded-2xl bg-brand-500 px-6 py-4 button-md text-white shadow-clay-soft motion-safe:transition-transform hover:bg-brand-600 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 motion-safe:active:scale-[0.98]"
            >
              <Mic className="mr-2 inline h-5 w-5" aria-hidden="true" />
              {t("voice.tryIt")}
            </button>
          )}
        </div>
      ) : (
        // No mic: soft self-assessment (mirrors TwisterGame no-mic fallback).
        <div className="flex flex-col gap-2">
          <p className="text-center body-1 text-ink/70">
            {t("stories.answerIs", { answer: primaryAnswer })}
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => goNext(true)}
              className="min-h-12 flex-1 rounded-2xl bg-brand-500 px-4 py-4 button-md text-white shadow-clay-soft motion-safe:transition-transform hover:bg-brand-600 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 motion-safe:active:scale-[0.98]"
            >
              <ThumbsUp className="mr-2 inline h-4 w-4" aria-hidden="true" />
              {t("voice.self.ok")}
            </button>
            <button
              type="button"
              onClick={() => goNext(false)}
              className="min-h-12 flex-1 rounded-2xl bg-brand-50 px-4 py-4 button-md text-ink/70 motion-safe:transition-transform hover:bg-brand-100 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 motion-safe:active:scale-[0.98]"
            >
              <RotateCcw className="mr-2 inline h-4 w-4" aria-hidden="true" />
              {t("voice.self.retry")}
            </button>
          </div>
          <p className="text-center caption-3 text-ink/60">
            {t("voice.noMic")}
          </p>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// StoriesGame — top-level phase machine
// ---------------------------------------------------------------------------

type Phase =
  | { kind: "pick" }
  | { kind: "read"; story: Story }
  | { kind: "ask"; story: Story }
  | { kind: "result"; stars: 1 | 2 | 3; correct: number; total: number };

export default function StoriesGame() {
  const { lang, t } = useLang();
  const [phase, setPhase] = useState<Phase>({ kind: "pick" });

  const handleComplete = useCallback((correct: number, total: number) => {
    const ratio = total > 0 ? correct / total : 0;
    const stars = starsFor(ratio);
    recordActivity("speech", { stars });
    setPhase({ kind: "result", stars, correct, total });
  }, []);

  const readerLabels = useMemo(
    () => ({
      loading: t("stories.loading"),
      play: t("stories.play"),
      pause: t("stories.pause"),
      restart: t("stories.restart"),
      unavailable: t("stories.audioUnavailable"),
      listenHint: t("stories.listenHint"),
    }),
    [t],
  );

  if (phase.kind === "pick") {
    return (
      <section
        aria-label={t("stories.pick.aria")}
        className="flex flex-col gap-4 rounded-blob bg-white p-4 sm:p-6 shadow-clay-soft"
      >
        <h2 className="heading-6 text-ink">{t("stories.pick.title")}</h2>
        <div className="flex flex-col gap-3">
          {STORIES.map((story) => (
            <button
              key={story.id}
              type="button"
              onClick={() => setPhase({ kind: "read", story })}
              className="flex min-h-12 items-center gap-3 rounded-2xl bg-brand-50 p-3 text-left motion-safe:transition-transform hover:opacity-90 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 motion-safe:active:scale-[0.98]"
            >
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white text-brand-600 shadow-clay-soft">
                <Volume2 className="h-6 w-6" aria-hidden="true" />
              </span>
              <span className="heading-6 text-ink">{story.title}</span>
            </button>
          ))}
        </div>
      </section>
    );
  }

  if (phase.kind === "read") {
    return (
      <section
        aria-label={t("stories.read.aria")}
        className="flex flex-col rounded-blob bg-white p-4 sm:p-6 shadow-clay-soft"
      >
        <h2 className="mb-4 heading-6 text-ink">{phase.story.title}</h2>
        <StoryReader
          story={phase.story}
          lang={lang}
          onDone={() => setPhase({ kind: "ask", story: phase.story })}
          doneLabel={t("stories.toQuestions")}
          labels={readerLabels}
        />
      </section>
    );
  }

  if (phase.kind === "ask") {
    return (
      <section
        aria-label={t("stories.ask.aria")}
        className="flex flex-col rounded-blob bg-white p-4 sm:p-6 shadow-clay-soft"
      >
        <QuestionPhase
          key={phase.story.id}
          story={phase.story}
          lang={lang}
          onComplete={handleComplete}
          t={t}
        />
      </section>
    );
  }

  // result
  return (
    <GameResult
      stars={phase.stars}
      onRepeat={() => setPhase({ kind: "pick" })}
      exitHref="/cards"
      labels={{
        body: t("result.drill.wordProgress", { current: phase.correct, total: phase.total }),
        again: t("result.again"),
        toGames: t("result.toGames"),
      }}
    />
  );
}
