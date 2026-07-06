"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Camera,
  Flame,
  History,
  Layers,
  Sparkles,
  Star,
  Upload,
  UserRound,
} from "lucide-react";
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
import { getStreak } from "@/lib/activity";
import { isNative } from "@/lib/platform";
import { useProfileTick } from "@/lib/useProfileSync";
import { useLang } from "@/lib/i18n";
import BottomNav from "@/components/mobile/BottomNav";
import FlipCard from "@/components/shared/FlipCard";
import InstallHint from "@/components/mobile/InstallHint";
import Avatar from "@/components/shared/Avatar";

const WEEK_GOAL = 5;

/** Milliseconds in a day, for the deterministic daily-card pick. */
const DAY_MS = 86_400_000;

/** All flashcards from the whole history, flattened newest-first. */
function allFlashcards(history: HistoryEntry[]): Flashcard[] {
  return history.flatMap((h) => h.result.flashcards ?? []);
}

/** Monday 00:00 of the current local week. */
function startOfWeek(now: Date): Date {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const weekday = (d.getDay() + 6) % 7; // Mon = 0 … Sun = 6
  d.setDate(d.getDate() - weekday);
  return d;
}

export default function MobileHome() {
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  const [history, setHistory] = useState<HistoryEntry[] | null>(null);
  const tick = useProfileTick();
  const { t } = useLang();

  // localStorage is client-only — read after mount, like MobileProfile.
  useEffect(() => {
    setProfile(getProfile());
    setStats(getStats());
    setHistory(getHistory());
  }, [tick]);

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

  const weekPages = useMemo(() => {
    if (!history) return 0;
    const from = startOfWeek(new Date()).getTime();
    return history.filter((h) => {
      const t = new Date(h.date).getTime();
      return !Number.isNaN(t) && t >= from;
    }).length;
  }, [history]);

  // History dates seed the streak on a fresh device after server sync
  // (documented compromise — see lib/activity.ts).
  const streak = useMemo(
    () => getStreak(history ? history.map((h) => h.date) : []),
    [history],
  );

  // Loading skeleton until localStorage is read (matches MobileProfile).
  if (!profile || !stats || history === null) {
    return (
      <>
        <main className="bg-confetti mx-auto max-w-2xl p-6 pb-24" aria-busy="true">
          <div className="h-32 animate-pulse rounded-blob bg-brand-100" />
          <div className="mt-5 h-56 animate-pulse rounded-blob bg-brand-100" />
        </main>
        <BottomNav />
      </>
    );
  }

  const { level } = getLevel(stats);
  const weekPct = Math.min(100, Math.round((weekPages / WEEK_GOAL) * 100));

  const captureTile = isNative()
    ? {
        icon: Camera,
        label: t("home.action.capture"),
        href: "/dashboard?action=capture",
        card: "from-brand-400 to-brand-600 shadow-clay",
      }
    : {
        icon: Upload,
        label: t("home.action.upload"),
        href: "/dashboard?action=pick",
        card: "from-brand-400 to-brand-600 shadow-clay",
      };

  const actions = [
    captureTile,
    {
      icon: History,
      label: t("home.action.history"),
      href: "/dashboard",
      card: "from-sunny-300 to-sunny-500 shadow-clay-sunny",
    },
    {
      icon: Layers,
      label: t("home.action.cards"),
      href: "/cards",
      card: "from-mint-400 to-mint-500 shadow-clay-soft",
    },
    {
      icon: UserRound,
      label: t("home.action.profile"),
      href: "/profile",
      card: "from-sky-400 to-sky-500 shadow-clay-soft",
    },
  ];

  return (
    <>
      <main className="bg-confetti mx-auto flex min-h-screen max-w-2xl flex-col gap-5 p-6 pb-24">
        {/* ---------- Header: greeting + level chip ---------- */}
        <header className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className="flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-br from-sunny-300 to-sunny-500 text-3xl shadow-clay-sunny"
              role="img"
              aria-label={t("profile.avatar.display", { a: profile.avatar })}
            >
              <Avatar avatar={profile.avatar} className="h-full w-full" alt="" />
            </div>
            <div>
              <h1 className="text-2xl font-black leading-tight text-ink">
                {t("home.greeting", { name: profile.name })}
              </h1>
              <p className="text-sm font-semibold text-ink/50">
                {t("home.subgreeting")} <span aria-hidden="true">✨</span>
              </p>
            </div>
          </div>
          <div className="flex shrink-0 flex-col items-end gap-1.5">
            <span className="flex items-center gap-1.5 rounded-full bg-gradient-to-r from-sunny-300 to-sunny-400 px-4 py-2 text-sm font-black text-ink shadow-clay-sunny">
              <Star className="h-4 w-4 fill-ink/80" aria-hidden="true" />
              {t("home.level", { level })}
            </span>
            {streak > 0 && (
              <span
                className="flex items-center gap-1 rounded-full bg-gradient-to-r from-orange-400 to-red-500 px-3 py-1 text-xs font-black text-white shadow-clay-soft"
                aria-label={t("home.streak.aria", {
                  n: streak,
                  unit: t(streak === 1 ? "home.streak.day" : "home.streak.days"),
                })}
              >
                <Flame className="h-3.5 w-3.5 fill-white/90" aria-hidden="true" />
                {t("home.streak", {
                  n: streak,
                  unit: t(streak === 1 ? "home.streak.day" : "home.streak.days"),
                })}
              </span>
            )}
          </div>
        </header>

        <InstallHint />

        {/* ---------- Task of the day ---------- */}
        {dailyCard ? (
          <section
            aria-label={t("home.task.aria")}
            className="rounded-blob bg-gradient-to-br from-brand-400 to-brand-600 p-6 shadow-clay"
          >
            <p className="mb-3 flex items-center gap-2 text-xs font-extrabold uppercase tracking-widest text-white/80">
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              {t("home.task.label")}
            </p>
            <p className="mb-4 text-lg font-extrabold leading-snug text-white">
              {t("home.task.prompt")}
            </p>
            {/* FlipCard records the flip itself and matches the app's flip mechanic. */}
            <FlipCard card={dailyCard} index={0} />
          </section>
        ) : (
          <section
            aria-label={t("home.task.first.aria")}
            className="rounded-blob bg-gradient-to-br from-brand-400 to-brand-600 p-7 text-center shadow-clay"
          >
            <div className="animate-float mx-auto mb-4 inline-flex rounded-blob bg-white/25 p-4">
              <Sparkles className="h-9 w-9 text-white" aria-hidden="true" />
            </div>
            <p className="mb-2 text-xl font-black text-white">
              {t("home.task.first.title")}
            </p>
            <p className="mx-auto mb-5 max-w-xs text-sm font-semibold leading-relaxed text-white/85">
              {t("home.task.first.body")}
            </p>
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-2 rounded-2xl bg-white px-6 py-3 text-base font-extrabold text-brand-600 shadow-clay-soft transition hover:scale-105 focus:outline-none focus-visible:ring-4 focus-visible:ring-white/60"
            >
              {t("home.task.first.cta")}
            </Link>
          </section>
        )}

        {/* ---------- 2×2 action grid ---------- */}
        <section aria-label={t("home.actions.aria")} className="grid grid-cols-2 gap-4">
          {actions.map(({ icon: Icon, label, href, card }) => (
            <Link
              key={label}
              href={href}
              className={`flex flex-col gap-3 rounded-blob bg-gradient-to-br p-5 text-white transition hover:scale-[1.03] focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 ${card}`}
            >
              <span className="inline-flex w-fit rounded-2xl bg-white/25 p-2.5">
                <Icon className="h-6 w-6" aria-hidden="true" />
              </span>
              <span className="text-base font-extrabold leading-tight drop-shadow-sm">
                {label}
              </span>
            </Link>
          ))}
        </section>

        {/* ---------- Week progress ---------- */}
        <section
          aria-label={t("home.week.aria")}
          className="rounded-blob bg-white p-6 shadow-clay-soft"
        >
          <div className="mb-3 flex items-center justify-between">
            <p className="font-extrabold text-ink">{t("home.week.title")}</p>
            <p className="font-black text-brand-600">
              {weekPages}{" "}
              <span className="text-sm font-bold text-ink/40">
                / {WEEK_GOAL} {t("home.week.unit")}
              </span>
            </p>
          </div>
          <div
            role="progressbar"
            aria-valuenow={weekPct}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={t("home.week.aria")}
            className="h-4 overflow-hidden rounded-full bg-brand-50"
          >
            <div
              className="h-full rounded-full bg-gradient-to-r from-mint-400 to-mint-500 transition-all duration-500"
              style={{ width: `${weekPct}%` }}
            />
          </div>
          <p className="mt-2 text-xs font-bold text-ink/50">
            {weekPages === 0
              ? `${t("home.week.empty")} 🚀`
              : weekPages >= WEEK_GOAL
                ? `${t("home.week.done")} 🎉`
                : t("home.week.remaining", { n: WEEK_GOAL - weekPages })}
          </p>
        </section>
      </main>
      <BottomNav />
    </>
  );
}
