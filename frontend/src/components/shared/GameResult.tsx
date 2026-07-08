"use client";

/**
 * GameResult — shared end-of-game screen: 1-3 stars, a confetti burst
 * (>= 2 stars, respecting prefers-reduced-motion), and Repeat / Exit
 * actions. New speech exercises use this; existing games keep their inline
 * result screens (not migrated this iteration).
 */

import { useMemo } from "react";
import Link from "next/link";
import { RotateCcw, Sparkles, Star } from "lucide-react";
import { useLang } from "@/lib/i18n";

export interface GameResultLabels {
  /** Heading/message shown above the actions. */
  title?: string;
  again?: string;
  toGames?: string;
  /** aria-label for the star row. */
  starsAria?: string;
}

export interface GameResultProps {
  stars: 1 | 2 | 3;
  onRepeat: () => void;
  exitHref: string;
  labels?: GameResultLabels;
}

/** CSS/emoji confetti burst — mirrors TwisterGame; honors reduced motion. */
function ConfettiBurst() {
  const pieces = useMemo(
    () =>
      Array.from({ length: 16 }, (_, i) => ({
        id: i,
        left: Math.round(Math.random() * 100),
        delay: Math.round(Math.random() * 300),
        duration: 1300 + Math.round(Math.random() * 800),
        emoji: ["🎉", "⭐", "✨", "🎊"][i % 4],
        size: 15 + Math.round(Math.random() * 12),
      })),
    [],
  );
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
      {pieces.map((p) => (
        <span
          key={p.id}
          className="game-result-confetti-piece"
          style={{
            left: `${p.left}%`,
            fontSize: `${p.size}px`,
            animationDelay: `${p.delay}ms`,
            animationDuration: `${p.duration}ms`,
          }}
        >
          {p.emoji}
        </span>
      ))}
      <style jsx>{`
        .game-result-confetti-piece {
          position: absolute;
          top: -10%;
          animation-name: game-result-confetti-fall;
          animation-timing-function: ease-in;
          animation-fill-mode: forwards;
        }
        @keyframes game-result-confetti-fall {
          0% {
            transform: translateY(0) rotate(0deg);
            opacity: 1;
          }
          100% {
            transform: translateY(420px) rotate(340deg);
            opacity: 0;
          }
        }
        @media (prefers-reduced-motion: reduce) {
          .game-result-confetti-piece {
            animation: none;
            opacity: 0;
          }
        }
      `}</style>
    </div>
  );
}

export default function GameResult({ stars, onRepeat, exitHref, labels }: GameResultProps) {
  const { t } = useLang();
  const title = labels?.title ?? t("result.title");
  const againLabel = labels?.again ?? t("result.again");
  const toGamesLabel = labels?.toGames ?? t("result.toGames");
  const starsAria = labels?.starsAria ?? t("result.stars.aria", { stars });

  return (
    <section
      aria-label={title}
      className="relative flex flex-1 flex-col items-center justify-center gap-5 overflow-hidden rounded-blob bg-white p-10 text-center shadow-clay-soft"
    >
      {stars >= 2 && <ConfettiBurst />}
      <div className="rounded-blob bg-gradient-to-br from-coral-400 to-coral-500 p-5 shadow-clay-coral">
        <Sparkles className="h-10 w-10 text-white" aria-hidden="true" />
      </div>
      <div className="flex items-center gap-2" role="img" aria-label={starsAria}>
        {[1, 2, 3].map((n) => (
          <Star
            key={n}
            className={`h-10 w-10 ${
              n <= stars ? "fill-sunny-400 text-sunny-500" : "fill-slate-200 text-slate-200"
            }`}
            aria-hidden="true"
          />
        ))}
      </div>
      <p className="text-lg font-extrabold text-ink/80">{title}</p>
      <div className="flex w-full flex-col gap-3 sm:flex-row">
        <button
          type="button"
          onClick={onRepeat}
          className="flex-1 rounded-2xl bg-gradient-to-r from-coral-400 to-coral-500 px-6 py-3 text-base font-extrabold text-white shadow-clay-coral transition hover:scale-105 focus:outline-none focus-visible:ring-4 focus-visible:ring-coral-300"
        >
          <RotateCcw className="mr-1.5 inline h-4 w-4" aria-hidden="true" />
          {againLabel}
        </button>
        <Link
          href={exitHref}
          className="flex-1 rounded-2xl bg-slate-100 px-6 py-3 text-base font-extrabold text-ink/70 transition hover:bg-slate-200 focus:outline-none focus-visible:ring-4 focus-visible:ring-coral-300"
        >
          {toGamesLabel}
        </Link>
      </div>
    </section>
  );
}
