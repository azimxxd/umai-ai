"use client";

/**
 * SoundStartGame — "Звук в начале": find all pictures that start with the
 * target sound. 3 rounds per session, sounds never repeat within a session.
 *
 * Mirrors TwisterGame's phase shape (intro implicit in round setup / active /
 * result) and reuses the shared building blocks: TileSelectGrid for the
 * picture grid, useTtsAudio for instruction + word playback, GameResult for
 * the end screen, recordActivity for local stats.
 */

import { useEffect, useMemo, useState } from "react";
import { Check, Volume2 } from "@/components/icons";
import { useLang } from "@/lib/i18n";
import { useTtsAudio } from "@/lib/useTtsAudio";
import { recordActivity } from "@/lib/activity";
import { PICTURES, type PictureEntry } from "@/data/speech/pictures";
import TileSelectGrid from "@/components/shared/TileSelectGrid";
import PictureCard from "@/components/shared/PictureCard";
import GameResult from "@/components/shared/GameResult";
import SpeechProgress from "./SpeechProgress";

const ROUNDS = 3;
const GRID_SIZE = 7;
const MIN_TARGETS = 2;
const MAX_TARGETS = 3;

/** Sounds with >= 2 drawable (file-having) pictures — the only sounds that
 * make a fair "find all" round. */
const CANDIDATE_SOUNDS = ["с", "ш", "л", "р", "д", "м", "к"];

interface Round {
  sound: string;
  targets: PictureEntry[];
  distractors: PictureEntry[];
  tiles: PictureEntry[];
}

/** Fisher-Yates shuffle, returns a new array. */
function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function drawablePicturesFor(sound: string): PictureEntry[] {
  return PICTURES.filter((p) => p.file && p.initialSound === sound);
}

function buildRound(sound: string, usedWords: Set<string>): Round | null {
  const pool = drawablePicturesFor(sound).filter((p) => !usedWords.has(p.word));
  if (pool.length < MIN_TARGETS) return null;

  const targetCount = Math.min(MAX_TARGETS, pool.length, Math.max(MIN_TARGETS, pool.length));
  const targets = shuffle(pool).slice(0, Math.min(targetCount, pool.length));

  const distractorPool = PICTURES.filter(
    (p) => p.file && p.initialSound !== sound && !usedWords.has(p.word),
  );
  const distractorCount = Math.max(GRID_SIZE - targets.length, 0);
  const distractors = shuffle(distractorPool).slice(0, distractorCount);

  const tiles = shuffle([...targets, ...distractors]);
  return { sound, targets, distractors, tiles };
}

function buildSession(): Round[] {
  const usedWords = new Set<string>();
  const soundOrder = shuffle(CANDIDATE_SOUNDS);
  const rounds: Round[] = [];

  for (const sound of soundOrder) {
    if (rounds.length >= ROUNDS) break;
    const round = buildRound(sound, usedWords);
    if (!round) continue;
    round.targets.forEach((t) => usedWords.add(t.word));
    round.distractors.forEach((d) => usedWords.add(d.word));
    rounds.push(round);
  }
  return rounds;
}

function starsFor(avgAccuracy: number): 1 | 2 | 3 {
  if (avgAccuracy >= 0.85) return 3;
  if (avgAccuracy >= 0.6) return 2;
  return 1;
}

export default function SoundStartGame() {
  const { lang, t } = useLang();
  const instructionAudio = useTtsAudio(lang);
  const wordAudio = useTtsAudio("ru"); // picture words are Russian-only

  const [rounds, setRounds] = useState<Round[]>([]);
  const [ready, setReady] = useState(false);
  const [index, setIndex] = useState(0);
  const [selected, setSelected] = useState<string[]>([]);
  const [checked, setChecked] = useState(false);
  const [accuracies, setAccuracies] = useState<number[]>([]);
  const [finished, setFinished] = useState(false);
  const [recorded, setRecorded] = useState(false);

  useEffect(() => {
    setRounds(buildSession());
    setReady(true);
  }, []);

  const current = rounds[index];
  const tileItems = useMemo(
    () => (current ? current.tiles.map((p) => ({ id: p.word, word: p.word })) : []),
    [current],
  );
  const targetIds = useMemo(
    () => new Set(current ? current.targets.map((p) => p.word) : []),
    [current],
  );
  const missedTargets = useMemo(
    () => (current ? current.targets.filter((p) => !selected.includes(p.word)) : []),
    [current, selected],
  );

  function playInstruction() {
    if (!current) return;
    void instructionAudio.play(
      t("soundStart.instructionPhrase", { sound: current.sound.toUpperCase() }),
    );
  }

  function speakWord(word: string) {
    void wordAudio.play(word);
  }

  function handleCheck() {
    if (!current || checked) return;
    setChecked(true);
    const correctSelected = selected.filter((id) => targetIds.has(id)).length;
    const wrongSelected = selected.filter((id) => !targetIds.has(id)).length;
    const total = current.targets.length;
    const pct = total > 0 ? Math.max(0, correctSelected - wrongSelected) / total : 0;
    setAccuracies((prev) => [...prev, Math.min(1, Math.max(0, pct))]);
  }

  function nextRound() {
    const next = index + 1;
    if (next >= rounds.length) {
      setFinished(true);
      return;
    }
    setIndex(next);
    setSelected([]);
    setChecked(false);
  }

  function restart() {
    setRounds(buildSession());
    setIndex(0);
    setSelected([]);
    setChecked(false);
    setAccuracies([]);
    setFinished(false);
    setRecorded(false);
  }

  useEffect(() => {
    if (finished && !recorded) {
      const avg =
        accuracies.length > 0 ? accuracies.reduce((a, b) => a + b, 0) / accuracies.length : 0;
      recordActivity("speech", { stars: starsFor(avg) });
      setRecorded(true);
    }
  }, [finished, recorded, accuracies]);

  if (!ready) {
    return (
      <section
        aria-busy="true"
        className="space-y-4 rounded-blob bg-white p-6 shadow-clay-soft"
      >
        <div aria-hidden="true" className="h-3 w-24 rounded bg-brand-100" />
        <div aria-hidden="true" className="h-24 rounded-2xl bg-brand-50" />
        <div aria-hidden="true" className="grid grid-cols-2 gap-3"><div className="h-24 rounded-2xl bg-brand-50" /><div className="h-24 rounded-2xl bg-brand-50" /></div>
      </section>
    );
  }

  if (finished) {
    const avg =
      accuracies.length > 0 ? accuracies.reduce((a, b) => a + b, 0) / accuracies.length : 0;
    const stars = starsFor(avg);
    return (
      <GameResult
        stars={stars}
        onRepeat={restart}
        exitHref="/cards"
        labels={{
          title:
            stars === 3
              ? t("soundStart.result.3")
              : stars === 2
                ? t("soundStart.result.2")
                : t("soundStart.result.1"),
          again: t("result.again"),
          toGames: t("result.toGames"),
        }}
      />
    );
  }

  if (!current) {
    return (
      <section className="rounded-blob bg-white p-6 text-center shadow-clay-soft">
        <h2 className="heading-6 text-ink">{t("letters.empty.title")}</h2>
        <p className="mt-2 body-3 text-ink/70">{t("letters.empty.body")}</p>
      </section>
    );
  }

  return (
    <section
      aria-label={t("soundStart.aria")}
      className="flex flex-col gap-6 rounded-blob bg-white p-4 shadow-clay-soft sm:p-6"
    >
      <SpeechProgress
        label={t("soundStart.status", { current: index + 1, total: rounds.length })}
        completed={index}
        total={rounds.length}
      />

      <div className="flex flex-col items-center gap-3 rounded-2xl bg-brand-50 px-4 py-6 text-center shadow-clay-soft">
        <p className="heading-5 text-ink">
          {t("soundStart.prompt", { sound: current.sound.toUpperCase() })}
        </p>
        <button
          type="button"
          onClick={playInstruction}
          disabled={instructionAudio.loading}
          className="min-h-12 inline-flex items-center gap-2 rounded-2xl bg-sky-50 px-4 py-3 button-md text-ink motion-safe:transition-transform hover:bg-sky-100 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 disabled:opacity-60 motion-safe:active:scale-[0.98] disabled:cursor-not-allowed disabled:active:scale-100"
        >
          <Volume2 className="h-5 w-5" aria-hidden="true" />
          {instructionAudio.loading ? t("soundStart.listen.loading") : t("soundStart.listen")}
        </button>
      </div>

      {!checked ? (
        <TileSelectGrid
          items={tileItems}
          selected={selected}
          mode="multi"
          onChange={setSelected}
          onSpeak={speakWord}
          ariaLabel={t("soundStart.grid.aria")}
        />
      ) : (
        <div
          role="group"
          aria-label={t("soundStart.grid.aria")}
          className="grid grid-cols-2 gap-3 sm:grid-cols-3"
        >
          {current.tiles.map((p) => {
            const isTarget = targetIds.has(p.word);
            const wasPicked = selected.includes(p.word);
            const isHit = isTarget && wasPicked;
            const isMiss = isTarget && !wasPicked;
            const isWrongPick = !isTarget && wasPicked;
            return (
              <div
                key={p.word}
                className={`relative flex min-h-12 items-center justify-center rounded-2xl p-2 ${
                  isHit
                    ? "bg-mint-50 ring-4 ring-mint-400"
                    : isMiss
                      ? "bg-brand-50 ring-2 ring-brand-300"
                      : isWrongPick
                        ? "bg-coral-50 ring-2 ring-coral-300"
                        : "bg-white shadow-clay-soft"
                }`}
              >
                <PictureCard word={p.word} size="md" onSpeak={speakWord} showLabel />
                {isHit && (
                  <span
                    className="absolute right-2 top-2 inline-flex h-8 w-8 items-center justify-center rounded-full bg-mint-100 text-mint-700 shadow-clay-soft"
                    aria-hidden="true"
                  >
                    <Check className="h-4 w-4" />
                  </span>
                )}
              </div>
            );
          })}
        </div>
      )}

      {checked && (
        <div role="status" className={`rounded-2xl p-4 text-center ${missedTargets.length === 0 ? "bg-mint-50 text-mint-700" : "bg-brand-50 text-ink"}`}>
          <p className="body-1">
            {missedTargets.length === 0
              ? t("soundStart.feedback.all")
              : t("soundStart.feedback.missed", {
                  words: missedTargets.map((p) => p.word).join(", "),
                })}
          </p>
        </div>
      )}

      <div className="flex flex-col gap-3 sm:flex-row">
        {!checked ? (
          <button
            type="button"
            onClick={handleCheck}
            disabled={selected.length === 0}
            className="min-h-12 flex-1 rounded-2xl bg-brand-500 px-6 py-4 button-md text-white shadow-clay-soft motion-safe:transition-transform focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 disabled:opacity-60 motion-safe:active:scale-[0.98] disabled:cursor-not-allowed disabled:active:scale-100 hover:bg-brand-600"
          >
            <Check className="mr-2 inline h-5 w-5" aria-hidden="true" />
            {t("soundStart.check")}
          </button>
        ) : (
          <button
            type="button"
            onClick={nextRound}
            className="min-h-12 flex-1 rounded-2xl bg-brand-500 px-6 py-4 button-md text-white shadow-clay-soft motion-safe:transition-transform hover:bg-brand-600 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 motion-safe:active:scale-[0.98]"
          >
            {t("soundStart.next")}
          </button>
        )}
      </div>
    </section>
  );
}
