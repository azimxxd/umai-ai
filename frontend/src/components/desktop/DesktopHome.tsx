"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  CalendarHeart,
  Camera,
  Clock,
  Flame,
  Headphones,
  Layers,
  Mic,
  Sparkles,
  Volume2,
  Wand2,
} from "lucide-react";
import type { Flashcard } from "@/lib/api";
import {
  getHistory,
  getStats,
  type HistoryEntry,
  type Stats,
} from "@/lib/profile";
import { getStreak } from "@/lib/activity";
import { useProfileTick } from "@/lib/useProfileSync";
import { useLang } from "@/lib/i18n";
import DesktopShell from "@/components/desktop/DesktopShell";
import FlipCard from "@/components/shared/FlipCard";
import TutorialOverlay from "@/components/shared/TutorialOverlay";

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
  const tick = useProfileTick();
  const { t } = useLang();

  const STAT_BARS = [
    {
      key: "adapted" as keyof Stats,
      label: t("home.stats.adapted"),
      icon: BookOpen,
      className: "from-mint-400 to-mint-500",
    },
    {
      key: "flipped" as keyof Stats,
      label: t("home.stats.flipped"),
      icon: Layers,
      className: "from-sky-400 to-sky-500",
    },
    {
      key: "listened" as keyof Stats,
      label: t("home.stats.listened"),
      icon: Headphones,
      className: "from-brand-400 to-brand-600",
    },
  ];

  useEffect(() => {
    setHistory(getHistory());
    setStats(getStats());
  }, [tick]);

  // Deterministic "flashcard of the day" across the whole history.
  const dailyCard = useMemo<Flashcard | null>(() => {
    const cards = history.flatMap((h) => h.result.flashcards);
    if (cards.length === 0) return null;
    const daysSinceEpoch = Math.floor(Date.now() / 86_400_000);
    return cards[daysSinceEpoch % cards.length];
  }, [history]);

  // History dates seed the streak on a fresh device after server sync
  // (documented compromise — see lib/activity.ts).
  const streak = useMemo(
    () => getStreak(history.map((h) => h.date)),
    [history],
  );

  const recent = history.slice(0, 6);
  const maxStat = Math.max(stats.adapted, stats.flipped, stats.listened, 1);

  return (
    <DesktopShell>
      <TutorialOverlay />
      <div className="grid gap-6 p-8 xl:grid-cols-[1.6fr_1fr]">
        {/* ================= Left column ================= */}
        <div className="flex flex-col gap-6">
          {/* Hero */}
          <section className="relative overflow-hidden rounded-blob bg-gradient-to-br from-brand-500 via-brand-600 to-brand-700 p-10 shadow-clay">
            <div
              className="animate-float absolute -right-6 -top-6 h-32 w-32 rounded-full bg-sunny-400/30 blur-2xl"
              aria-hidden="true"
            />
            <div className="relative max-w-xl">
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <p className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-xs font-extrabold uppercase tracking-wide text-white/90">
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  {t("home.ai.badge")}
                </p>
                {streak > 0 && (
                  <p
                    className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-orange-400 to-red-500 px-3 py-1 text-xs font-black text-white shadow-clay-soft"
                    aria-label={t("home.streak.aria", {
                      n: streak,
                      unit: t(streak === 1 ? "home.streak.day" : "home.streak.days"),
                    })}
                  >
                    <Flame className="h-3.5 w-3.5 fill-white/90" aria-hidden="true" />
                    {streak} {t(streak === 1 ? "home.streak.day" : "home.streak.days")}{" "}
                    {t("home.streak.daysInARow")}
                  </p>
                )}
              </div>
              <h1 className="text-4xl font-black leading-tight text-white">
                {t("home.hero.title1")}{" "}
                <span className="text-sunny-300">{t("home.hero.title2")}</span>
              </h1>
              <p className="mt-3 text-lg font-semibold leading-relaxed text-white/90">
                {t("home.hero.subtitle")}
              </p>
              <div
                aria-label={t("home.ai.flow.title")}
                className="mt-5 flex flex-wrap items-center gap-2"
              >
                <span className="flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5 text-sm font-bold text-white">
                  <Camera className="h-4 w-4" aria-hidden="true" />
                  {t("home.ai.flow.step1")}
                </span>
                <ArrowRight className="h-4 w-4 text-white/60" aria-hidden="true" />
                <span className="flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5 text-sm font-bold text-white">
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                  {t("home.ai.flow.step2")}
                </span>
                <ArrowRight className="h-4 w-4 text-white/60" aria-hidden="true" />
                <span className="flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5 text-sm font-bold text-white">
                  <Volume2 className="h-4 w-4" aria-hidden="true" />
                  {t("home.ai.flow.step3")}
                </span>
              </div>
              <Link
                href="/dashboard"
                className="mt-6 inline-flex items-center gap-2 rounded-2xl bg-ink px-7 py-4 text-lg font-extrabold text-white shadow-clay-soft transition hover:scale-105 hover:bg-black focus:outline-none focus-visible:ring-4 focus-visible:ring-white/50"
              >
                {t("home.hero.cta")}
                <ArrowRight className="h-5 w-5" aria-hidden="true" />
              </Link>
            </div>
          </section>

          {/* AI powers */}
          <section className="rounded-blob bg-white p-5 shadow-clay-soft">
            <h2 className="mb-3 flex items-center gap-2 text-lg font-black text-ink">
              <Sparkles className="h-5 w-5 text-brand-500" aria-hidden="true" />
              {t("home.ai.caps.title")}
            </h2>
            <div
              aria-label={t("home.ai.caps.aria")}
              className="grid grid-cols-2 gap-2 sm:grid-cols-4"
            >
              <p className="flex items-center gap-2 rounded-2xl bg-brand-50 px-3 py-2 text-sm font-bold text-ink">
                <Wand2 className="h-4 w-4 text-brand-500" aria-hidden="true" />
                {t("home.ai.cap.simplify")} <span aria-hidden="true">✨</span>
              </p>
              <p className="flex items-center gap-2 rounded-2xl bg-brand-50 px-3 py-2 text-sm font-bold text-ink">
                <BookOpen className="h-4 w-4 text-brand-500" aria-hidden="true" />
                {t("home.ai.cap.explain")} <span aria-hidden="true">✨</span>
              </p>
              <p className="flex items-center gap-2 rounded-2xl bg-brand-50 px-3 py-2 text-sm font-bold text-ink">
                <Volume2 className="h-4 w-4 text-brand-500" aria-hidden="true" />
                {t("home.ai.cap.read")} <span aria-hidden="true">✨</span>
              </p>
              <p className="flex items-center gap-2 rounded-2xl bg-brand-50 px-3 py-2 text-sm font-bold text-ink">
                <Mic className="h-4 w-4 text-brand-500" aria-hidden="true" />
                {t("home.ai.cap.listen")} <span aria-hidden="true">✨</span>
              </p>
            </div>
          </section>

          {/* Recent adaptations */}
          <section
            aria-label={t("home.recent.aria")}
            className="rounded-blob bg-white p-6 shadow-clay-soft"
          >
            <h2 className="mb-4 flex items-center gap-2 text-lg font-black text-ink">
              <Clock className="h-5 w-5 text-brand-500" aria-hidden="true" />
              {t("home.recent.title")}
            </h2>

            {recent.length === 0 ? (
              <div className="flex flex-col items-center gap-3 rounded-blob bg-brand-50/60 p-8 text-center">
                <div className="animate-float rounded-blob bg-gradient-to-br from-brand-400 to-brand-600 p-4 shadow-clay">
                  <BookOpen className="h-7 w-7 text-white" aria-hidden="true" />
                </div>
                <p className="font-extrabold text-ink">{t("home.recent.empty.title")}</p>
                <p className="max-w-xs text-sm font-semibold text-ink/60">
                  {t("home.recent.empty.body")}
                </p>
              </div>
            ) : (
              <ul className="grid gap-3 sm:grid-cols-2">
                {recent.map((h) => {
                  const chip = langChip(h.language);
                  return (
                    <li key={h.id}>
                      <Link
                        href="/dashboard"
                        className="flex h-full flex-col gap-2 rounded-blob border-2 border-slate-100 bg-white p-4 transition hover:border-brand-200 hover:bg-brand-50/40 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-ink/60">
                            {formatDate(h.date)}
                          </span>
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-utility font-black tracking-wide ${chip.className}`}
                          >
                            {chip.label}
                          </span>
                        </div>
                        <p className="line-clamp-2 text-sm font-semibold leading-snug text-ink/75">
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
          {/* Task of the day */}
          <section
            aria-label={t("home.task.aria")}
            className="rounded-blob bg-gradient-to-br from-brand-500 to-brand-700 p-6 shadow-clay"
          >
            <h2 className="mb-4 flex items-center gap-2 text-lg font-black text-white">
              <CalendarHeart className="h-5 w-5 text-sunny-300" aria-hidden="true" />
              {t("home.task.label")}
            </h2>

            {dailyCard ? (
              <FlipCard card={dailyCard} index={0} />
            ) : (
              <div className="flex flex-col items-center gap-3 rounded-blob bg-white/10 p-6 text-center">
                <p className="font-extrabold text-white">
                  {t("home.task.empty.title")}
                </p>
                <p className="max-w-xs text-sm font-semibold text-white/90">
                  {t("home.task.empty.body")}
                </p>
              </div>
            )}
          </section>

          {/* Statistics */}
          <section
            aria-label={t("home.stats.aria")}
            className="rounded-blob bg-white p-6 shadow-clay-soft"
          >
            <h2 className="mb-5 flex items-center gap-2 text-lg font-black text-ink">
              <Sparkles className="h-5 w-5 text-brand-500" aria-hidden="true" />
              {t("home.stats.title")}
            </h2>
            <div className="flex flex-col gap-5">
              {STAT_BARS.map(({ key, label, icon: Icon, className }) => {
                const value = stats[key];
                const pct = Math.round((value / maxStat) * 100);
                return (
                  <div key={key}>
                    <div className="mb-1.5 flex items-center justify-between">
                      <p className="flex items-center gap-2 text-sm font-extrabold text-ink/70">
                        <Icon
                          className="h-4 w-4 text-ink/60"
                          aria-hidden="true"
                        />
                        {label}
                      </p>
                      <p className="text-sm font-black text-ink">{value}</p>
                    </div>
                    <div
                      role="progressbar"
                      aria-valuenow={value}
                      aria-valuemin={0}
                      aria-valuemax={maxStat}
                      aria-label={label}
                      className="h-3 overflow-hidden rounded-full bg-slate-100"
                    >
                      <div
                        className={`h-full rounded-full bg-gradient-to-r transition-all duration-500 ${className}`}
                        style={{ width: `${value === 0 ? 0 : Math.max(pct, 8)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      </div>
    </DesktopShell>
  );
}
