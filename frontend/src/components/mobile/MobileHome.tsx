"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, CalendarHeart, Camera, Flame, Star } from "@/components/icons";
import type { Flashcard } from "@/lib/api";
import {
  getHistory,
  getLevel,
  getProfile,
  getStats,
  type HistoryEntry,
  type Stats,
  type UserProfile,
} from "@/lib/profile";
import { getActivity, getStreak, type ActivityData } from "@/lib/activity";
import { getNextActivitySuggestion } from "@/lib/suggest";
import { useProfileTick } from "@/lib/useProfileSync";
import { useLang } from "@/lib/i18n";
import { formatLocalizedDate } from "@/lib/formatDate";
import { isNative } from "@/lib/platform";
import { hasSeenTutorial, TUTORIAL_SEEN_EVENT } from "@/lib/tutorial";
import BottomNav from "@/components/mobile/BottomNav";
import FlipCard from "@/components/shared/FlipCard";
import InstallHint from "@/components/mobile/InstallHint";
import A11yOnboarding from "@/components/shared/A11yOnboarding";
import TutorialOverlay from "@/components/shared/TutorialOverlay";
import Avatar from "@/components/shared/Avatar";
import ProgressPath from "@/components/shared/ProgressPath";
import NextActivityCard from "@/components/shared/NextActivityCard";

/** Milliseconds in a day, for the deterministic daily-card pick. */
const DAY_MS = 86_400_000;

/** All flashcards from the whole history, flattened newest-first. */
function allFlashcards(history: HistoryEntry[]): Flashcard[] {
  return history.flatMap((h) => h.result.flashcards ?? []);
}

export default function MobileHome() {
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  const [history, setHistory] = useState<HistoryEntry[] | null>(null);
  const [activity, setActivity] = useState<ActivityData | null>(null);
  const [tutorialSeen, setTutorialSeen] = useState(false);
  const tick = useProfileTick();
  const { lang, t } = useLang();

  // localStorage is client-only — read after mount, like MobileProfile.
  useEffect(() => {
    setProfile(getProfile());
    setStats(getStats());
    setHistory(getHistory());
    setActivity(getActivity());
    setTutorialSeen(hasSeenTutorial());
  }, [tick]);

  useEffect(() => {
    const onSeen = () => setTutorialSeen(true);
    window.addEventListener(TUTORIAL_SEEN_EVENT, onSeen);
    return () => window.removeEventListener(TUTORIAL_SEEN_EVENT, onSeen);
  }, []);

  const cards = useMemo(
    () => (history ? allFlashcards(history) : []),
    [history],
  );

  // Deterministic "card of the day": stable index for the whole calendar day.
  const dailyCard = useMemo(() => {
    if (cards.length === 0) return null;
    const dayIndex = Math.floor(Date.now() / DAY_MS);
    return cards[dayIndex % cards.length];
  }, [cards]);

  // History dates seed the streak on a fresh device after server sync
  // (documented compromise — see lib/activity.ts).
  const streak = useMemo(
    () => getStreak(history ? history.map((h) => h.date) : []),
    [history],
  );

  // Loading skeleton until localStorage is read (matches MobileProfile).
  if (!profile || !stats || history === null || activity === null) {
    return (
      <>
        <main className="mx-auto flex max-w-2xl flex-col gap-4 p-4" aria-busy="true">
          <div className="h-14 w-48 animate-pulse rounded-2xl bg-slate-200/70" />
          <div className="h-36 animate-pulse rounded-3xl bg-slate-200/70" />
          <div className="h-24 animate-pulse rounded-3xl bg-slate-200/70" />
        </main>
        <BottomNav />
      </>
    );
  }

  const { level } = getLevel(stats);
  const suggestion = getNextActivitySuggestion(history, activity);
  const latestLesson = history[0] ?? null;

  const captureHref = isNative() ? "/dashboard?action=capture" : "/dashboard?action=pick";

  return (
    <>
      <main id="main" className="mx-auto flex min-h-screen max-w-2xl flex-col gap-4 p-4">
        {/* ---------- Header: greeting + level chip ---------- */}
        <header className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className="flex h-12 w-12 items-center justify-center overflow-hidden rounded-full bg-sunny-100"
              role="img"
              aria-label={t("profile.avatar.display", { a: profile.avatar })}
            >
              <Avatar avatar={profile.avatar} className="h-full w-full" alt="" />
            </div>
            <div>
              <h1 className="heading-5 text-ink">
                {t("home.greeting", {
                  name: profile.name === "Ученик" ? t("profile.name.default") : profile.name,
                })}
              </h1>
              <p className="body-6 text-ink/60">{t("home.subgreeting")}</p>
            </div>
          </div>
          <div className="flex shrink-0 flex-col items-end gap-2">
            <span className="button-sm flex items-center gap-1 rounded-full bg-sunny-100 px-3 py-1 text-ink">
              <Star className="h-4 w-4 text-sunny-500" aria-hidden="true" />
              {t("home.level", { level })}
            </span>
            {streak > 0 && (
              <span
                className="button-xsm flex items-center gap-1 rounded-full bg-coral-50 px-3 py-1 text-coral-600"
                aria-label={t("home.streak.aria", {
                  n: streak,
                  unit: t(streak === 1 ? "home.streak.day" : "home.streak.days"),
                })}
              >
                <Flame className="h-4 w-4" aria-hidden="true" />
                {t("home.streak", {
                  n: streak,
                  unit: t(streak === 1 ? "home.streak.day" : "home.streak.days"),
                })}
              </span>
            )}
          </div>
        </header>

        {tutorialSeen && (history.length > 0 || activity.dates.length > 0) && (
          <InstallHint />
        )}
        {tutorialSeen && <A11yOnboarding />}
        <TutorialOverlay />

        {/* ---------- What's next (single suggested action) ---------- */}
        {/* "start"/"read" point to the same capture flow as the main button: show it once. */}
        {suggestion !== "start" && suggestion !== "read" && (
          <NextActivityCard kind={suggestion} captureHref={captureHref} />
        )}

        {/* ---------- Primary path ---------- */}
        <section aria-label={t("home.actions.aria")}>
          <Link
            href={captureHref}
            className="flex min-h-36 items-center gap-4 rounded-3xl bg-brand-500 p-6 text-white transition hover:bg-brand-600 active:scale-[0.98] focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
          >
            <span className="rounded-2xl bg-white/15 p-4">
              <Camera className="h-8 w-8" aria-hidden="true" />
            </span>
            <span className="flex min-w-0 flex-col gap-1">
              <span className="heading-6">
                {t("home.action.capturePage")}
              </span>
              <span className="body-5 block text-white/80">
                {t("home.ai.hero.caption")}
              </span>
            </span>
          </Link>
          {history !== null && history.length === 0 ? (
            <Link
              href="/dashboard?action=demo"
              className="mt-3 flex min-h-12 flex-col justify-center gap-0.5 rounded-2xl border border-slate-200 bg-white px-5 py-3 transition hover:border-brand-200 hover:bg-brand-50 active:scale-[0.98] focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
            >
              <span className="button-sm text-brand-700">{t("demo.open")}</span>
              <span className="caption-5 text-ink/60">{t("demo.hint")}</span>
            </Link>
          ) : latestLesson && (
            <Link
              href={`/dashboard?id=${encodeURIComponent(latestLesson.id)}`}
              className="mt-3 flex min-h-12 items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-3 transition hover:border-brand-200 hover:bg-brand-50 active:scale-[0.98] focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
            >
              <span className="min-w-0 flex-1">
                <span className="mb-1 flex items-center gap-2">
                  <span className="caption-3 text-brand-700">{t("home.continue.title")}</span>
                  <span className="caption-4 text-ink/50">
                    {formatLocalizedDate(latestLesson.date, lang)}
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                      latestLesson.language === "kk"
                        ? "bg-mint-100 text-mint-500"
                        : "bg-sky-100 text-sky-500"
                    }`}
                  >
                    {latestLesson.language === "kk" ? "ҚАЗ" : "РУС"}
                  </span>
                </span>
                <span className="body-6 line-clamp-2 block text-ink/75">
                  {latestLesson.preview || t("home.recent.fallback")}
                </span>
              </span>
              <ArrowRight className="h-5 w-5 shrink-0 text-brand-600" aria-hidden="true" />
            </Link>
          )}
        </section>


        {/* ---------- Task of the day ---------- */}
        {dailyCard ? (
          <section
            aria-label={t("home.task.aria")}
            className="rounded-3xl bg-white p-6 shadow-clay-soft"
          >
            <p className="caption-3 mb-2 flex items-center gap-2 text-coral-600">
              <CalendarHeart className="h-4 w-4" aria-hidden="true" />
              {t("home.task.label")}
            </p>
            <p className="body-1 mb-4 text-ink">
              {t("home.task.prompt")}
            </p>
            {/* FlipCard records the flip itself and matches the app's flip mechanic. */}
            <FlipCard card={dailyCard} index={0} />
          </section>
        ) : (
          <section
            aria-label={t("home.task.first.aria")}
            className="flex items-center gap-4 rounded-3xl bg-white p-6 shadow-clay-soft"
          >
            <div className="shrink-0 rounded-2xl bg-coral-50 p-3">
              <CalendarHeart className="h-6 w-6 text-coral-500" aria-hidden="true" />
            </div>
            <div className="flex flex-col gap-1">
              <p className="body-1 text-ink">
                {history.length > 0 ? t("home.task.empty.title") : t("home.task.label")}
              </p>
              <p className="body-6 text-ink/60">
                {history.length > 0 ? t("home.task.empty.body") : t("home.task.first.body")}
              </p>
            </div>
          </section>
        )}

        {/* ---------- Growth path (single level-progress metaphor) ---------- */}
        <section className="rounded-3xl bg-white p-6 shadow-clay-soft">
          <ProgressPath stats={stats} />
        </section>
      </main>
      <BottomNav />
    </>
  );
}
