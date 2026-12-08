"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  BookOpen,
  CalendarHeart,
  Camera,
  Clock,
  Headphones,
  Layers,
} from "@/components/icons";
import type { Flashcard } from "@/lib/api";
import {
  getHistory,
  getStats,
  type HistoryEntry,
  type Stats,
} from "@/lib/profile";
import { getActivity, type ActivityData } from "@/lib/activity";
import { getNextActivitySuggestion } from "@/lib/suggest";
import { useProfileTick } from "@/lib/useProfileSync";
import { useLang } from "@/lib/i18n";
import { isNative } from "@/lib/platform";
import DesktopShell from "@/components/desktop/DesktopShell";
import FlipCard from "@/components/shared/FlipCard";
import TutorialOverlay from "@/components/shared/TutorialOverlay";
import ProgressPath from "@/components/shared/ProgressPath";
import NextActivityCard from "@/components/shared/NextActivityCard";

const langChip = (language: string) =>
  language === "kk"
    ? { label: "ҚАЗ", className: "bg-mint-100 text-mint-500" }
    : { label: "РУС", className: "bg-sky-100 text-sky-500" };

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString("ru-RU", {
    day: "numeric",
    month: "long",
  });

export default function DesktopHome() {
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [stats, setStats] = useState<Stats>({
    adapted: 0,
    flipped: 0,
    listened: 0,
  });
  const [activity, setActivity] = useState<ActivityData>({
    dates: [],
    practiceSessions: 0,
    quizBestStars: 0,
    readingSessions: 0,
    speechSessions: 0,
    speechBestStars: 0,
    lastKindDay: {},
  });
  const tick = useProfileTick();
  const { t } = useLang();

  const STAT_BARS = [
    {
      key: "adapted" as keyof Stats,
      label: t("home.stats.adapted"),
      icon: BookOpen,
      className: "bg-mint-500",
    },
    {
      key: "flipped" as keyof Stats,
      label: t("home.stats.flipped"),
      icon: Layers,
      className: "bg-sky-500",
    },
    {
      key: "listened" as keyof Stats,
      label: t("home.stats.listened"),
      icon: Headphones,
      className: "bg-brand-500",
    },
  ];

  useEffect(() => {
    setHistory(getHistory());
    setStats(getStats());
    setActivity(getActivity());
  }, [tick]);

  const suggestion = getNextActivitySuggestion(history, activity);
  const captureHref = isNative() ? "/dashboard?action=capture" : "/dashboard?action=pick";

  // Deterministic "flashcard of the day" across the whole history.
  const dailyCard = useMemo<Flashcard | null>(() => {
    const cards = history.flatMap((h) => h.result.flashcards);
    if (cards.length === 0) return null;
    const daysSinceEpoch = Math.floor(Date.now() / 86_400_000);
    return cards[daysSinceEpoch % cards.length];
  }, [history]);

  const recent = history.slice(0, 6);
  const maxStat = Math.max(stats.adapted, stats.flipped, stats.listened, 1);
  const hasStats = stats.adapted + stats.flipped + stats.listened > 0;

  return (
    <DesktopShell>
      <TutorialOverlay />
      <div className="mx-auto grid max-w-screen-xl gap-6 p-8 xl:grid-cols-[1.6fr_1fr]">
        {/* ================= Left column ================= */}
        <div className="flex flex-col gap-6">
          {/* Hero: one primary action, art beside the copy (never under it) */}
          <section className="grid overflow-hidden rounded-3xl bg-white shadow-clay-soft lg:grid-cols-[1.4fr_1fr]">
            <div className="flex flex-col justify-center gap-4 p-8 xl:p-10">
              <h1 className="heading-4 text-ink">
                {t("home.hero.title1")}
                <br />
                {t("home.hero.title2")}
              </h1>
              <p className="body-3 max-w-md text-ink/70">{t("home.hero.subtitle")}</p>
              <Link
                href={captureHref}
                className="button-md mt-2 inline-flex min-h-12 w-fit items-center gap-2 whitespace-nowrap rounded-2xl bg-brand-500 px-6 py-3 text-white transition hover:bg-brand-600 active:scale-[0.98] focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
              >
                <Camera className="h-5 w-5" aria-hidden="true" />
                {t("home.hero.cta")}
              </Link>
            </div>
            <div className="relative min-h-64 bg-brand-50">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/hero-inclusive-reading-clay.webp"
                alt=""
                className="absolute inset-0 h-full w-full object-cover"
              />
            </div>
          </section>

          {/* Recent pages */}
          <section
            aria-label={t("home.recent.aria")}
            className="rounded-3xl bg-white p-6 shadow-clay-soft"
          >
            <h2 className="heading-6 mb-4 flex items-center gap-2 text-ink">
              <Clock className="h-5 w-5 text-brand-500" aria-hidden="true" />
              {t("home.recent.title")}
            </h2>

            {recent.length === 0 ? (
              <div className="flex items-center gap-4 rounded-2xl bg-paper p-6">
                <div className="rounded-2xl bg-white p-3">
                  <BookOpen className="h-6 w-6 text-brand-500" aria-hidden="true" />
                </div>
                <div className="flex flex-col gap-1">
                  <p className="body-1 text-ink">{t("home.recent.empty.title")}</p>
                  <p className="body-6 text-ink/60">{t("home.recent.empty.body")}</p>
                  <Link
                    href="/dashboard?action=demo"
                    className="body-4 mt-1 w-fit font-semibold text-brand-600 underline underline-offset-2"
                  >
                    {t("demo.open")}
                  </Link>
                </div>
              </div>
            ) : (
              <ul className="grid gap-3 sm:grid-cols-2">
                {recent.map((h) => {
                  const chip = langChip(h.language);
                  return (
                    <li key={h.id}>
                      <Link
                        href="/dashboard"
                        className="flex h-full flex-col gap-2 rounded-2xl border border-slate-200 bg-white p-4 transition hover:border-brand-200 hover:bg-brand-50 active:scale-[0.98] focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="caption-4 text-ink/60">{formatDate(h.date)}</span>
                          <span className={`caption-3 rounded-full px-2 py-0.5 ${chip.className}`}>
                            {chip.label}
                          </span>
                        </div>
                        <p className="body-6 line-clamp-2 text-ink/75">
                          {h.preview || t("home.recent.fallback")}
                        </p>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>

        {/* ================= Right column ================= */}
        <div className="flex flex-col gap-6">
          {/* "start"/"read" point to the same capture flow as the main button: show it once. */}
        {suggestion !== "start" && suggestion !== "read" && (
          <NextActivityCard kind={suggestion} captureHref={captureHref} />
        )}

          <section className="rounded-3xl bg-white p-6 shadow-clay-soft">
            <ProgressPath stats={stats} />
          </section>

          {/* Task of the day */}
          <section
            aria-label={t("home.task.aria")}
            className="rounded-3xl bg-white p-6 shadow-clay-soft"
          >
            <h2 className="heading-6 mb-4 flex items-center gap-2 text-ink">
              <CalendarHeart className="h-5 w-5 text-coral-500" aria-hidden="true" />
              {t("home.task.label")}
            </h2>
            {dailyCard ? (
              <FlipCard card={dailyCard} index={0} />
            ) : (
              <div className="flex flex-col gap-1 rounded-2xl bg-paper p-6">
                <p className="body-1 text-ink">{t("home.task.empty.title")}</p>
                <p className="body-6 text-ink/60">{t("home.task.empty.body")}</p>
              </div>
            )}
          </section>

          {/* Statistics: only once there is something to show */}
          {hasStats && (
            <section
              aria-label={t("home.stats.aria")}
              className="rounded-3xl bg-white p-6 shadow-clay-soft"
            >
              <h2 className="heading-6 mb-4 text-ink">{t("home.stats.title")}</h2>
              <div className="flex flex-col gap-4">
                {STAT_BARS.map(({ key, label, icon: Icon, className }) => {
                  const value = stats[key];
                  const pct = Math.round((value / maxStat) * 100);
                  return (
                    <div key={key}>
                      <div className="mb-2 flex items-center justify-between">
                        <p className="body-5 flex items-center gap-2 text-ink/70">
                          <Icon className="h-4 w-4 text-ink/60" aria-hidden="true" />
                          {label}
                        </p>
                        <p className="body-4 tabular-nums text-ink">{value}</p>
                      </div>
                      <div
                        role="progressbar"
                        aria-valuenow={value}
                        aria-valuemin={0}
                        aria-valuemax={maxStat}
                        aria-label={label}
                        className="h-2 overflow-hidden rounded-full bg-slate-100"
                      >
                        <div
                          className={`h-full origin-left rounded-full transition-transform duration-500 ${className}`}
                          style={{ transform: `scaleX(${value === 0 ? 0 : Math.max(pct, 8) / 100})` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      </div>
    </DesktopShell>
  );
}
