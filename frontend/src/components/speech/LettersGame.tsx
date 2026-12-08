"use client";

/**
 * LettersGame — "Буквы → слово" drill.
 *
 * Each round shows a picture word (from the shared PICTURES registry, only
 * entries with a real `file` so the child always sees an image). Its letters
 * are shuffled into a TileTray; the child assembles them. Once assembled
 * correctly, the child says the word aloud (useVoiceAnswer), or falls back
 * to self-assessment buttons when the mic/SpeechRecognition is unavailable.
 *
 * Session = 5 rounds, sorted short -> long (1-3 syllables). Stars (1-3) are
 * derived from the success ratio, mirroring TwisterGame's starsFor().
 */

import { useEffect, useMemo, useState } from "react";
import { RotateCcw, ThumbsUp, Volume2 } from "lucide-react";
import { useLang } from "@/lib/i18n";
import { useTtsAudio } from "@/lib/useTtsAudio";
import { useVoiceAnswer } from "@/lib/useVoiceAnswer";
import { recordActivity } from "@/lib/activity";
import { PICTURES } from "@/data/speech/pictures";
import PictureCard from "@/components/shared/PictureCard";
import TileTray from "@/components/shared/TileTray";
import GameResult from "@/components/shared/GameResult";

const SESSION_SIZE = 5;

/** Fisher-Yates shuffle, returns a new array. */
function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/** Splits a word into letters for the tile tray. */
function lettersOf(word: string): string[] {
  return word.split("");
}

/** Scrambles a word's letters, guaranteeing a different order when possible. */
function scramble(word: string): string[] {
  const letters = lettersOf(word);
  if (letters.length < 2) return letters;
  let attempt = shuffle(letters);
  let guard = 0;
  while (attempt.join("") === letters.join("") && guard < 5) {
    attempt = shuffle(letters);
    guard += 1;
  }
  return attempt;
}

/** Builds a 5-round session: pictures with a file, 1-3 syllables, short -> long. */
function buildSession(): string[] {
  const pool = PICTURES.filter(
    (p) => p.file && p.syllables >= 1 && p.syllables <= 3,
  );
  const sorted = shuffle(pool).sort((a, b) => a.syllables - b.syllables);
  return sorted.slice(0, SESSION_SIZE).map((p) => p.word);
}

function starsFor(successRatio: number): 1 | 2 | 3 {
  if (successRatio >= 0.8) return 3;
  if (successRatio >= 0.5) return 2;
  return 1;
}

type Phase = "assemble" | "say";

export default function LettersGame() {
  const { lang, t } = useLang();
  // Picture words are Russian-only, so material audio and ASR stay "ru" regardless of UI language.
  const tts = useTtsAudio("ru");
  const [queue, setQueue] = useState<string[]>(() => buildSession());
  const [index, setIndex] = useState(0);
  const [phase, setPhase] = useState<Phase>("assemble");
  const [scrambled, setScrambled] = useState<string[]>(() =>
    queue[0] ? scramble(queue[0]) : [],
  );
  const [assembled, setAssembled] = useState("");
  const [hint, setHint] = useState(false);
  const [successes, setSuccesses] = useState<boolean[]>([]);
  const [finished, setFinished] = useState(false);
  const [recorded, setRecorded] = useState(false);

  const current = queue[index];
  const voice = useVoiceAnswer({ accept: current ? [current] : [], lang: "ru" });

  // Reset per-round state when moving to a new word.
  useEffect(() => {
    if (!current) return;
    setScrambled(scramble(current));
    setAssembled("");
    setHint(false);
    setPhase("assemble");
    voice.reset();
    // voice.reset is stable across renders (useCallback in useVoiceAnswer).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current]);

  useEffect(() => {
    if (finished && !recorded) {
      const ratio =
        successes.length > 0
          ? successes.filter(Boolean).length / successes.length
          : 0;
      recordActivity("speech", { stars: starsFor(ratio) });
      setRecorded(true);
    }
  }, [finished, recorded, successes]);

  function handleAssembledChange(value: string) {
    setAssembled(value);
    if (!current) return;
    if (value.length === current.length) {
      if (value === current) {
        setHint(false);
        setPhase("say");
      } else {
        setHint(true);
      }
    } else {
      setHint(false);
    }
  }

  function advance(success: boolean) {
    setSuccesses((prev) => [...prev, success]);
    window.setTimeout(() => {
      setIndex((i) => {
        const next = i + 1;
        if (next >= queue.length) {
          setFinished(true);
          return i;
        }
        return next;
      });
    }, 900);
  }

  function retrySameWord() {
    if (!current) return;
    setScrambled(scramble(current));
    setAssembled("");
    setHint(false);
    setPhase("assemble");
  }

  function restart() {
    const next = buildSession();
    setQueue(next);
    setIndex(0);
    setSuccesses([]);
    setFinished(false);
    setRecorded(false);
  }

  // Advance once a voice/self-assessment result comes in.
  useEffect(() => {
    if (phase === "say" && voice.result) {
      advance(voice.result.ok);
    }
    // advance is intentionally not in deps — it only reads current state via closures.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [voice.result, phase]);

  if (queue.length === 0) {
    return (
      <section
        aria-label={t("letters.empty.aria")}
        className="flex flex-1 flex-col items-center justify-center gap-4 rounded-blob bg-white p-10 text-center shadow-clay-soft"
      >
        <p className="text-lg font-extrabold text-ink/80">{t("letters.empty.title")}</p>
        <p className="max-w-xs text-sm font-semibold leading-relaxed text-ink/60">
          {t("letters.empty.body")}
        </p>
      </section>
    );
  }

  if (finished) {
    const ratio =
      successes.length > 0
        ? successes.filter(Boolean).length / successes.length
        : 0;
    const stars = starsFor(ratio);
    return (
      <GameResult
        stars={stars}
        onRepeat={restart}
        exitHref="/cards"
        labels={{
          title:
            stars === 3
              ? t("letters.result.3")
              : stars === 2
                ? t("letters.result.2")
                : t("letters.result.1"),
          again: t("result.again"),
          toGames: t("result.toGames"),
          starsAria: t("result.stars.aria", { stars }),
        }}
      />
    );
  }

  return (
    <section
      aria-label={t("letters.aria")}
      className="flex flex-1 flex-col gap-5 rounded-blob bg-white p-6 shadow-clay-soft"
    >
      <div className="flex flex-col gap-1 text-sm font-extrabold text-ink/70">
        <span>{t("letters.status", { current: index + 1, total: queue.length })}</span>
      </div>
      <div className="h-2.5 w-full overflow-hidden rounded-full bg-coral-50">
        <div
          className="h-full rounded-full bg-gradient-to-r from-coral-400 to-coral-500 transition-all duration-300"
          style={{ width: `${Math.round((index / queue.length) * 100)}%` }}
        />
      </div>

      <div className="flex flex-col items-center gap-3">
        <PictureCard word={current} onSpeak={() => tts.play(current)} size="lg" />
        <button
          type="button"
          onClick={() => tts.play(current)}
          disabled={tts.loading}
          className="inline-flex items-center gap-2 rounded-2xl bg-coral-50 px-5 py-3 text-base font-extrabold text-coral-600 shadow-clay-soft transition hover:scale-[1.02] focus:outline-none focus-visible:ring-4 focus-visible:ring-coral-300 disabled:opacity-60"
        >
          <Volume2 className="h-5 w-5" aria-hidden="true" />
          {tts.loading ? t("letters.listen.loading") : t("voice.listen")}
        </button>
      </div>

      {phase === "assemble" && (
        <>
          <TileTray
            letters={scrambled}
            onChange={handleAssembledChange}
            ariaLabel={t("letters.tray.aria")}
          />
          {hint && (
            <p className="text-center text-base font-extrabold text-coral-600">
              {t("letters.hint.retry")}
            </p>
          )}
          {assembled.length === current.length && assembled !== current && (
            <button
              type="button"
              onClick={retrySameWord}
              className="inline-flex items-center justify-center gap-2 self-center rounded-2xl bg-slate-100 px-6 py-3 text-base font-extrabold text-ink/70 transition hover:bg-slate-200 focus:outline-none focus-visible:ring-4 focus-visible:ring-coral-300"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              {t("letters.hint.tryAgain")}
            </button>
          )}
        </>
      )}

      {phase === "say" && (
        <div className="flex flex-col items-center gap-4">
          <p className="text-center text-lg font-black text-ink">
            {t("letters.say.prompt", { word: current })}
          </p>

          {voice.supported ? (
            <div className="flex w-full flex-col items-center gap-2">
              <button
                type="button"
                onClick={voice.listening ? voice.stop : voice.start}
                className="w-full max-w-xs rounded-2xl bg-gradient-to-r from-coral-400 to-coral-500 px-6 py-4 text-base font-extrabold text-white shadow-clay-coral transition hover:scale-[1.02] focus:outline-none focus-visible:ring-4 focus-visible:ring-coral-300"
              >
                {voice.listening ? t("voice.stop") : t("voice.tryIt")}
              </button>
              {voice.listening && (
                <p className="text-center text-sm font-semibold text-ink/60">
                  {t("voice.listening")}
                </p>
              )}
              {voice.error && (
                <p className="text-center text-sm font-semibold text-ink/60">{voice.error}</p>
              )}
            </div>
          ) : (
            <div className="flex w-full max-w-xs flex-col gap-2">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => voice.confirmSelf(true)}
                  className="flex-1 rounded-2xl bg-gradient-to-r from-coral-400 to-coral-500 px-4 py-4 text-base font-extrabold text-white shadow-clay-coral transition hover:scale-[1.02] focus:outline-none focus-visible:ring-4 focus-visible:ring-coral-300"
                >
                  <ThumbsUp className="mr-1.5 inline h-4 w-4" aria-hidden="true" />
                  {t("voice.self.ok")}
                </button>
                <button
                  type="button"
                  onClick={() => voice.confirmSelf(false)}
                  className="flex-1 rounded-2xl bg-slate-100 px-4 py-4 text-base font-extrabold text-ink/70 transition hover:bg-slate-200 focus:outline-none focus-visible:ring-4 focus-visible:ring-coral-300"
                >
                  <RotateCcw className="mr-1.5 inline h-4 w-4" aria-hidden="true" />
                  {t("voice.self.retry")}
                </button>
              </div>
              <p className="text-center text-utility font-semibold text-ink/60">
                {t("voice.noMic")}
              </p>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
