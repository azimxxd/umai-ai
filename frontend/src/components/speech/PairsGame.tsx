"use client";

/**
 * PairsGame — "Близкие звуки": различение оппозиционных звуков через
 * минимальные пары (дом/том, шар/жар, ...). Пары берутся из PICTURES
 * (pairPartner + pairSound); отдельного файла пар не заводим.
 *
 * Раунд: TTS называет одно слово пары, обе плитки пары показаны рядом
 * (TileSelectGrid mode="single"), ребёнок тапает услышанное слово.
 * Верно -> мягкое подтверждение; неверно -> подсветить верный ответ,
 * без "шейка"/красного. По завершении сессии — звёзды + GameResult.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, RotateCcw, Volume2, X } from "lucide-react";
import { PICTURES, pictureFor, type PictureEntry } from "@/data/speech/pictures";
import TileSelectGrid, { type TileItem } from "@/components/shared/TileSelectGrid";
import GameResult from "@/components/shared/GameResult";
import { useTtsAudio } from "@/lib/useTtsAudio";
import { recordActivity } from "@/lib/activity";
import { useLang } from "@/lib/i18n";

const SESSION_SIZE = 7;

interface MinimalPair {
  a: PictureEntry;
  b: PictureEntry;
  sound: string;
}

interface Round {
  pair: MinimalPair;
  /** Which side ("a" or "b") the TTS actually says this round. */
  target: "a" | "b";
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

/** Build the de-duplicated list of minimal pairs from the picture registry. */
function buildPairs(): MinimalPair[] {
  const seen = new Set<string>();
  const pairs: MinimalPair[] = [];
  for (const entry of PICTURES) {
    if (!entry.pairPartner || !entry.pairSound) continue;
    const key = [entry.word, entry.pairPartner].sort().join("|");
    if (seen.has(key)) continue;
    seen.add(key);
    const partner = pictureFor(entry.pairPartner) ?? {
      word: entry.pairPartner,
      initialSound: entry.pairSound.split("-")[1] ?? entry.pairSound,
      syllables: 1,
    };
    pairs.push({ a: entry, b: partner, sound: entry.pairSound });
  }
  return pairs;
}

function buildSession(pairs: MinimalPair[]): Round[] {
  if (pairs.length === 0) return [];
  const shuffled = shuffle(pairs);
  const pool: MinimalPair[] = [];
  while (pool.length < SESSION_SIZE) {
    pool.push(...shuffled);
  }
  return pool.slice(0, SESSION_SIZE).map((pair) => ({
    pair,
    target: Math.random() < 0.5 ? "a" : "b",
  }));
}

function starsFor(accuracy: number): 1 | 2 | 3 {
  if (accuracy >= 0.85) return 3;
  if (accuracy >= 0.6) return 2;
  return 1;
}

export default function PairsGame() {
  const { lang, t } = useLang();
  // Pair words are Russian-only: always voice them in Russian.
  const { play, playing, loading } = useTtsAudio("ru");

  const pairs = useMemo(() => buildPairs(), []);
  const [rounds, setRounds] = useState<Round[]>(() => buildSession(pairs));
  const [index, setIndex] = useState(0);
  const [selected, setSelected] = useState<string[]>([]);
  const [status, setStatus] = useState<"idle" | "correct" | "incorrect">("idle");
  const [correctCount, setCorrectCount] = useState(0);
  const [finished, setFinished] = useState(false);
  const [recorded, setRecorded] = useState(false);

  const autoPlayedRoundRef = useRef(-1);

  const current = rounds[index];
  const targetWord = current
    ? current.target === "a"
      ? current.pair.a.word
      : current.pair.b.word
    : "";

  const items: (TileItem & { word: string })[] = useMemo(() => {
    if (!current) return [];
    return [
      { id: current.pair.a.word, word: current.pair.a.word },
      { id: current.pair.b.word, word: current.pair.b.word },
    ];
  }, [current]);

  // Auto-play the target word once per round.
  useEffect(() => {
    if (!current) return;
    if (autoPlayedRoundRef.current === index) return;
    autoPlayedRoundRef.current = index;
    void play(targetWord);
  }, [current, index, targetWord, play]);

  useEffect(() => {
    if (finished && !recorded) {
      const accuracy = rounds.length > 0 ? correctCount / rounds.length : 0;
      recordActivity("speech", { stars: starsFor(accuracy) });
      setRecorded(true);
    }
  }, [finished, recorded, correctCount, rounds.length]);

  function handleChange(ids: string[]) {
    if (status !== "idle" || !current) return;
    setSelected(ids);
    const pickedWord = ids[0];
    if (!pickedWord) return;

    const isCorrect = pickedWord === targetWord;
    setStatus(isCorrect ? "correct" : "incorrect");
    if (isCorrect) setCorrectCount((c) => c + 1);

    window.setTimeout(() => {
      setIndex((i) => {
        const next = i + 1;
        if (next >= rounds.length) {
          setFinished(true);
          return i;
        }
        return next;
      });
      setSelected([]);
      setStatus("idle");
    }, 1300);
  }

  function restart() {
    const nextRounds = buildSession(pairs);
    setRounds(nextRounds);
    setIndex(0);
    setSelected([]);
    setStatus("idle");
    setCorrectCount(0);
    setFinished(false);
    setRecorded(false);
    autoPlayedRoundRef.current = -1;
  }

  // ---------- no pairs available ----------
  if (pairs.length === 0) {
    return (
      <section
        aria-label={t("pairs.empty.aria")}
        className="flex flex-1 flex-col items-center justify-center gap-4 rounded-blob bg-white p-10 text-center shadow-clay-soft"
      >
        <p className="text-lg font-extrabold text-ink/80">{t("pairs.empty.title")}</p>
        <p className="max-w-xs text-sm font-semibold leading-relaxed text-ink/60">
          {t("pairs.empty.body")}
        </p>
      </section>
    );
  }

  // ---------- finish screen ----------
  if (finished) {
    const accuracy = rounds.length > 0 ? correctCount / rounds.length : 0;
    const stars = starsFor(accuracy);
    return (
      <GameResult
        stars={stars}
        onRepeat={restart}
        exitHref="/cards"
        labels={{
          title:
            stars === 3
              ? t("pairs.result.3")
              : stars === 2
                ? t("pairs.result.2")
                : t("pairs.result.1"),
          again: t("result.again"),
          toGames: t("result.toGames"),
          starsAria: t("result.stars.aria", { stars }),
        }}
      />
    );
  }

  // ---------- round screen ----------
  return (
    <section
      aria-label={t("pairs.aria")}
      className="flex flex-1 flex-col gap-5 rounded-blob bg-white p-6 shadow-clay-soft"
    >
      <div className="flex flex-col gap-1 text-sm font-extrabold text-ink/70">
        <span>{t("pairs.status", { current: index + 1, total: rounds.length })}</span>
      </div>
      <div className="h-2.5 w-full overflow-hidden rounded-full bg-coral-50">
        <div
          className="h-full rounded-full bg-gradient-to-r from-coral-400 to-coral-500 transition-all duration-300"
          style={{ width: `${Math.round((index / rounds.length) * 100)}%` }}
        />
      </div>

      <button
        type="button"
        onClick={() => void play(targetWord)}
        disabled={loading}
        className="flex min-h-[56px] items-center justify-center gap-2 rounded-2xl bg-coral-50 px-6 py-4 text-base font-extrabold text-coral-600 shadow-clay-soft transition hover:scale-[1.02] focus:outline-none focus-visible:ring-4 focus-visible:ring-coral-300 disabled:opacity-60"
      >
        <Volume2 className="h-5 w-5" aria-hidden="true" />
        {loading ? t("pairs.listen.loading") : playing ? t("pairs.listen.playing") : t("voice.listen")}
      </button>

      <TileSelectGrid
        items={items}
        selected={selected}
        mode="single"
        onChange={handleChange}
        size="lg"
        ariaLabel={t("pairs.options.aria")}
      />

      <div className="flex min-h-[32px] items-center justify-center gap-2" aria-live="polite">
        {status === "correct" && (
          <p className="flex items-center gap-2 text-base font-extrabold text-mint-600">
            <Check className="h-5 w-5" aria-hidden="true" />
            {t("pairs.feedback.correct")}
          </p>
        )}
        {status === "incorrect" && (
          <p className="flex items-center gap-2 text-base font-extrabold text-coral-600">
            <X className="h-5 w-5" aria-hidden="true" />
            {t("pairs.feedback.incorrect", { word: targetWord })}
          </p>
        )}
      </div>

      <button
        type="button"
        onClick={restart}
        className="inline-flex items-center justify-center gap-1.5 self-center text-utility font-semibold text-ink/50 transition hover:text-ink/70"
      >
        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
        {t("speech.common.restart")}
      </button>
    </section>
  );
}
