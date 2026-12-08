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
import { Check, Volume2 } from "lucide-react";
import { useLang } from "@/lib/i18n";
import { useTtsAudio } from "@/lib/useTtsAudio";
import { recordActivity } from "@/lib/activity";
import { PICTURES, type PictureEntry } from "@/data/speech/pictures";
import TileSelectGrid from "@/components/shared/TileSelectGrid";
import PictureCard from "@/components/shared/PictureCard";
import GameResult from "@/components/shared/GameResult";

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
  const [index, setIndex] = useState(0);
  const [selected, setSelected] = useState<string[]>([]);
  const [checked, setChecked] = useState(false);
  const [accuracies, setAccuracies] = useState<number[]>([]);
  const [finished, setFinished] = useState(false);
  const [recorded, setRecorded] = useState(false);

  useEffect(() => {
    setRounds(buildSession());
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

  if (rounds.length === 0 && !finished) {
    return (
      <section
        aria-busy="true"
        className="flex flex-1 items-center justify-center rounded-blob bg-white p-10 shadow-clay-soft"
      >
        <div className="h-16 w-16 animate-pulse rounded-blob bg-brand-100" />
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

  if (!current) return null;

  return (
    <section
      aria-label={t("soundStart.aria")}
      className="flex flex-1 flex-col gap-5 rounded-blob bg-white p-6 shadow-clay-soft"
    >
      <div className="flex flex-col gap-1 text-sm font-extrabold text-ink/70">
        <span>{t("soundStart.status", { current: index + 1, total: rounds.length })}</span>
      </div>
      <div className="h-2.5 w-full overflow-hidden rounded-full bg-coral-50">
        <div
          className="h-full rounded-full bg-gradient-to-r from-coral-400 to-coral-500 transition-all duration-300"
          style={{ width: `${Math.round((index / rounds.length) * 100)}%` }}
        />
      </div>

      <div className="flex flex-col items-center gap-3 rounded-blob bg-gradient-to-br from-coral-50 to-white px-6 py-6 text-center shadow-clay-soft">
        <p className="text-2xl font-black leading-snug text-ink sm:text-3xl">
          {t("soundStart.prompt", { sound: current.sound.toUpperCase() })}
        </p>
        <button
          type="button"
          onClick={playInstruction}
          disabled={instructionAudio.loading}
          className="inline-flex items-center gap-2 rounded-2xl bg-coral-50 px-5 py-3 text-base font-extrabold text-coral-600 shadow-clay-soft transition hover:scale-[1.02] focus:outline-none focus-visible:ring-4 focus-visible:ring-coral-300 disabled:opacity-60"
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
                className={`relative flex min-h-[56px] items-center justify-center rounded-blob p-3 transition ${
                  isHit
                    ? "bg-mint-50 ring-4 ring-mint-400"
                    : isMiss
                      ? "bg-sunny-50 ring-4 ring-sunny-300"
                      : isWrongPick
                        ? "bg-slate-50 ring-2 ring-slate-200"
                        : "bg-white shadow-clay-soft"
                }`}
              >
                <PictureCard word={p.word} size="md" onSpeak={speakWord} showLabel />
                {isHit && (
                  <span
                    className="absolute right-2 top-2 inline-flex h-7 w-7 items-center justify-center rounded-full bg-mint-500 text-white shadow-clay-soft"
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
        <div className="flex flex-col gap-2 rounded-blob bg-mint-50 p-4 text-center">
          <p className="text-base font-extrabold text-mint-700">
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
            className="flex-1 rounded-2xl bg-gradient-to-r from-coral-400 to-coral-500 px-6 py-4 text-base font-extrabold text-white shadow-clay-coral transition hover:scale-[1.02] focus:outline-none focus-visible:ring-4 focus-visible:ring-coral-300 disabled:opacity-60"
          >
            <Check className="mr-2 inline h-5 w-5" aria-hidden="true" />
            {t("soundStart.check")}
          </button>
        ) : (
          <button
            type="button"
            onClick={nextRound}
            className="flex-1 rounded-2xl bg-gradient-to-r from-coral-400 to-coral-500 px-6 py-4 text-base font-extrabold text-white shadow-clay-coral transition hover:scale-[1.02] focus:outline-none focus-visible:ring-4 focus-visible:ring-coral-300"
          >
            {t("soundStart.next")}
          </button>
        )}
      </div>
    </section>
  );
}
