"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { RotateCcw, Star, Trophy } from "@/components/icons";
import { useLang } from "@/lib/i18n";
import Celebration from "./Celebration";

export interface GameResultLabels {
  title?: string;
  body?: string;
  again?: string;
  toGames?: string;
  starsAria?: string;
}

export interface GameResultProps {
  stars?: 0 | 1 | 2 | 3;
  onRepeat: () => void;
  exitHref: string;
  labels?: GameResultLabels;
  primaryAction?: ReactNode;
  celebrate?: boolean;
}

export default function GameResult({
  stars,
  onRepeat,
  exitHref,
  labels,
  primaryAction,
  celebrate = stars == null || stars >= 2,
}: GameResultProps) {
  const { t } = useLang();
  const title = (labels?.title ?? t("result.title")).replace(/!$/, "");
  const againLabel = labels?.again ?? t("result.again");
  const toGamesLabel = labels?.toGames ?? t("result.toGames");
  const starsAria = labels?.starsAria ?? t("result.stars.aria", { stars: stars ?? 0 });

  return (
    <section
      aria-label={title}
      className="relative flex flex-col items-center gap-4 rounded-blob bg-white p-6 text-center shadow-clay-soft sm:p-10"
    >
      <Celebration active={celebrate} />
      <div className="grid h-16 w-16 place-items-center rounded-2xl bg-sunny-100 text-ink">
        <Trophy className="h-8 w-8" />
      </div>
      <div role="status" className="space-y-2">
        <h2 className="heading-4 text-ink">{title}</h2>
        {labels?.body && <p className="body-3 text-ink/70">{labels.body}</p>}
      </div>
      {stars != null && (
        <div className="flex items-center gap-2" role="img" aria-label={starsAria}>
          {[1, 2, 3].map((n) => (
            <Star
              key={n}
              className={`h-8 w-8 ${n <= stars ? "fill-sunny-300 text-sunny-500" : "text-ink/50"}`}
            />
          ))}
        </div>
      )}
      <div className="mt-2 flex w-full max-w-sm flex-col gap-2">
        {primaryAction}
        <button
          type="button"
          onClick={onRepeat}
          className={`flex min-h-12 items-center justify-center gap-2 rounded-xl px-4 py-2 button-md transition-transform hover:opacity-90 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 motion-reduce:transition-none motion-reduce:active:scale-100 ${primaryAction ? "bg-brand-50 text-brand-700 hover:bg-brand-100" : "bg-brand-500 text-white hover:bg-brand-600"}`}
        >
          <RotateCcw className="h-5 w-5" />
          {againLabel}
        </button>
        <Link
          href={exitHref}
          className="flex min-h-12 items-center justify-center rounded-xl px-4 py-2 button-md text-ink/70 transition-transform hover:bg-brand-50 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 motion-reduce:transition-none motion-reduce:active:scale-100"
        >
          {toGamesLabel}
        </Link>
      </div>
    </section>
  );
}
