"use client";

/** Single visual progress metaphor for the level system: Umai the mascot
 * walking a short path of steps toward the next level. Replaces separate
 * "level %" bars + "week goal" bars scattered across Home/sidebar — a kid
 * only needs to read dots, not percentages. Reuses profile.ts's existing
 * level math (no new backend, no new stat). */
import { Star } from "lucide-react";
import { getLevel, PAGES_PER_LEVEL, type Stats } from "@/lib/profile";
import { useLang } from "@/lib/i18n";

export default function ProgressPath({
  stats,
  variant = "full",
  tone = "light",
  showLevel = true,
  className = "",
}: {
  stats: Stats;
  /** "full" = home card (bigger mascot, level pill, caption).
   * "compact" = tight spaces like the desktop sidebar. */
  variant?: "full" | "compact";
  /** "dark" = sitting on a dark/ink surface (desktop sidebar). */
  tone?: "light" | "dark";
  showLevel?: boolean;
  className?: string;
}) {
  const { t } = useLang();
  const { level } = getLevel(stats);
  const stepsCompleted = stats.adapted % PAGES_PER_LEVEL;
  const stepsLeft = PAGES_PER_LEVEL - stepsCompleted;
  const compact = variant === "compact";
  const dark = tone === "dark";

  const captionClass = dark ? "text-white/90" : "text-ink/60";
  const futureDotClass = dark ? "bg-white/15" : "bg-slate-100";

  return (
    <div
      className={`flex items-center ${compact ? "gap-3" : "flex-col gap-3 text-center"} ${className}`}
      role="group"
      aria-label={t("progress.aria", { level, n: stepsLeft })}
    >
      <div className={`flex items-center ${compact ? "" : "flex-col gap-2"}`}>
        <span
          aria-hidden="true"
          className={`umai-rise shrink-0 rounded-full bg-cover shadow-clay-sunny ${
            compact ? "h-9 w-9" : "h-16 w-16"
          }`}
          style={{
            backgroundImage: "url(/tutorial/umai-mascot-hello.webp)",
            backgroundPosition: "62% 38%",
          }}
        />
        {showLevel && !compact && (
          <span className="flex items-center gap-1.5 rounded-full bg-gradient-to-r from-sunny-400 to-sunny-500 px-3 py-1 text-xs font-black text-ink-fixed shadow-clay-sunny">
            <Star className="h-3.5 w-3.5 fill-ink/80" aria-hidden="true" />
            {t("home.level", { level })}
          </span>
        )}
      </div>

      <div className={`flex flex-1 flex-col gap-1.5 ${compact ? "" : "items-center"}`}>
        <div className="flex items-center gap-1.5">
          {Array.from({ length: PAGES_PER_LEVEL }, (_, i) => {
            const filled = i < stepsCompleted;
            const isNext = i === stepsCompleted;
            return (
              <span
                key={i}
                aria-hidden="true"
                className={`rounded-full transition-all ${compact ? "h-2.5 w-2.5" : "h-4 w-4"} ${
                  filled
                    ? "bg-gradient-to-br from-mint-400 to-mint-500"
                    : isNext
                      ? "umai-progress-next bg-white ring-2 ring-sunny-400"
                      : futureDotClass
                }`}
              />
            );
          })}
        </div>
        <p className={`text-utility font-bold ${captionClass}`}>
          {t("progress.stepsLeft", { n: stepsLeft })}
        </p>
      </div>
    </div>
  );
}
