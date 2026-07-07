"use client";

import { useEffect, useState } from "react";
import {
  Award,
  BookOpen,
  Flame,
  GraduationCap,
  Headphones,
  Layers,
  Medal,
  Moon,
  Pencil,
  Settings2,
  Star,
  Trophy,
  Type,
  Volume2,
} from "lucide-react";
import {
  AVATARS,
  BADGES,
  getLevel,
  getProfile,
  getStats,
  PAGES_PER_LEVEL,
  saveProfile,
  type Stats,
  type UserProfile,
} from "@/lib/profile";
import { getActivity } from "@/lib/activity";
import { getReadingSettings, saveReadingSettings, type ReadingSettings } from "@/lib/reading";
import {
  applySettings,
  getSettings,
  saveSettings,
  type AppSettings,
} from "@/lib/settings";
import { useProfileTick } from "@/lib/useProfileSync";
import { useLang } from "@/lib/i18n";
import DesktopShell from "@/components/desktop/DesktopShell";
import LangSwitch from "@/components/shared/LangSwitch";
import Avatar from "@/components/shared/Avatar";

const RATE_OPTIONS: ReadingSettings["rate"][] = [0.75, 1, 1.25];
const FONT_SIZE_OPTIONS: AppSettings["appFontSize"][] = [1, 2, 3];

const BADGE_ICONS: Record<string, typeof Star> = {
  "first-page": Star,
  "five-pages": Trophy,
  "ten-flips": Medal,
  listener: Award,
  "streak-3": Flame,
  "streak-7": Flame,
  "quiz-master": GraduationCap,
  reader: BookOpen,
};

export default function DesktopProfile() {
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  const [editingName, setEditingName] = useState(false);
  const [readingSettings, setReadingSettings] = useState<ReadingSettings | null>(null);
  const [appSettings, setAppSettings] = useState<AppSettings | null>(null);
  const tick = useProfileTick();
  const { t } = useLang();

  const RATE_LABELS: Record<ReadingSettings["rate"], string> = {
    0.75: t("settings.rate.slow"),
    1: t("settings.rate.normal"),
    1.25: t("settings.rate.fast"),
  };
  const FONT_SIZE_LABELS: Record<AppSettings["appFontSize"], string> = {
    1: t("settings.fontSize.a"),
    2: t("settings.fontSize.aa"),
    3: t("settings.fontSize.aaa"),
  };
  const PROGRESS_ROWS = [
    {
      key: "adapted" as keyof Stats,
      label: t("profile.progress.pages"),
      icon: BookOpen,
      className: "from-mint-400 to-mint-500",
      unit: t("profile.progress.pages.unit"),
    },
    {
      key: "flipped" as keyof Stats,
      label: t("profile.progress.cards"),
      icon: Layers,
      className: "from-sky-400 to-sky-500",
      unit: t("profile.progress.cards.unit"),
    },
    {
      key: "listened" as keyof Stats,
      label: t("profile.progress.audio"),
      icon: Headphones,
      className: "from-brand-400 to-brand-600",
      unit: t("profile.progress.audio.unit"),
    },
  ];

  useEffect(() => {
    setProfile(getProfile());
    setStats(getStats());
    setReadingSettings(getReadingSettings());
    setAppSettings(getSettings());
  }, [tick]);

  const updateRate = (rate: ReadingSettings["rate"]) => {
    const next = { ...(readingSettings ?? getReadingSettings()), rate };
    setReadingSettings(next);
    saveReadingSettings(next);
  };

  const updateAppSettings = (patch: Partial<AppSettings>) => {
    const next = { ...(appSettings ?? getSettings()), ...patch };
    setAppSettings(next);
    saveSettings(next);
    applySettings(next);
  };

  if (!profile || !stats || !readingSettings || !appSettings) {
    return (
      <DesktopShell>
        <div className="p-8" aria-busy="true">
          <div className="h-64 animate-pulse rounded-blob bg-brand-100" />
        </div>
      </DesktopShell>
    );
  }

  const { level, progressPct } = getLevel(stats);
  const update = (next: UserProfile) => {
    setProfile(next);
    saveProfile(next);
  };

  return (
    <DesktopShell>
      <div className="p-8">
        <div className="mb-6 flex items-center justify-between gap-3">
          <h1 className="text-2xl font-black text-ink">{t("profile.title")}</h1>
          <LangSwitch />
        </div>

        <div className="grid gap-6 lg:grid-cols-[minmax(320px,0.8fr)_1.2fr]">
          {/* ============ Left: avatar card ============ */}
          <section
            aria-label={t("profile.avatar.aria")}
            className="flex flex-col items-center gap-5 rounded-blob bg-gradient-to-br from-brand-400 via-brand-500 to-brand-700 p-8 shadow-clay"
          >
            <div
              className="animate-float flex h-28 w-28 items-center justify-center rounded-full bg-gradient-to-br from-sunny-400 to-sunny-500 text-6xl shadow-clay-sunny"
              role="img"
              aria-label={t("profile.avatar.display", { a: profile.avatar })}
            >
              <Avatar avatar={profile.avatar} className="h-full w-full" alt="" />
            </div>

            {editingName ? (
              <input
                autoFocus
                defaultValue={profile.name}
                maxLength={24}
                aria-label={t("profile.name.editAria")}
                onBlur={(e) => {
                  update({
                    ...profile,
                    name: e.target.value.trim() || t("profile.name.default"),
                  });
                  setEditingName(false);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                }}
                className="rounded-2xl border-0 bg-white/20 px-4 py-2 text-center text-2xl font-extrabold text-white placeholder-white/60 focus:outline-none focus:ring-4 focus:ring-white/40"
              />
            ) : (
              <button
                type="button"
                onClick={() => setEditingName(true)}
                className="flex items-center gap-2 rounded-2xl px-4 py-2 text-2xl font-extrabold text-white transition hover:bg-white/15 focus:outline-none focus-visible:ring-4 focus-visible:ring-white/40"
                aria-label={t("profile.name.editHint", { name: profile.name })}
              >
                {profile.name}
                <Pencil className="h-5 w-5 text-white/90" aria-hidden="true" />
              </button>
            )}

            <div
              role="radiogroup"
              aria-label={t("login.avatar.aria")}
              className="flex flex-wrap justify-center gap-2.5"
            >
              {AVATARS.map((a) => (
                <button
                  key={a}
                  type="button"
                  role="radio"
                  aria-checked={profile.avatar === a}
                  aria-label={t("login.avatar.aria.one", { a })}
                  onClick={() => update({ ...profile, avatar: a })}
                  className={`flex h-12 w-12 items-center justify-center rounded-2xl text-2xl transition focus:outline-none focus-visible:ring-4 focus-visible:ring-white/50 ${
                    profile.avatar === a
                      ? "bg-white shadow-clay-soft"
                      : "bg-white/20 hover:bg-white/35"
                  }`}
                >
                  <Avatar avatar={a} className="h-full w-full" alt="" />
                </button>
              ))}
            </div>
          </section>

          {/* ============ Right: level + badges + progress ============ */}
          <div className="flex flex-col gap-6">
            {/* Level card (dark) */}
            <section
              aria-label={t("profile.level.aria")}
              className="rounded-blob bg-ink p-6 shadow-clay-soft"
            >
              <div className="mb-3 flex items-center justify-between">
                <p className="text-lg font-extrabold text-white">{t("profile.level.title")}</p>
                <p className="flex items-center gap-1.5 text-lg font-black text-sunny-400">
                  <Star
                    className="h-5 w-5 fill-sunny-400"
                    aria-hidden="true"
                  />
                  {t("home.level", { level })}
                </p>
              </div>
              <div
                role="progressbar"
                aria-valuenow={progressPct}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label={t("profile.level.title")}
                className="h-4 overflow-hidden rounded-full bg-white/15"
              >
                <div
                  className="h-full rounded-full bg-gradient-to-r from-sunny-400 to-sunny-500 transition-all duration-500"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <p className="mt-2 text-xs font-bold text-white/90">
                {t("profile.level.pagesLeft", {
                  n: PAGES_PER_LEVEL - (stats.adapted % PAGES_PER_LEVEL),
                  level: level + 1,
                })}
              </p>
            </section>

            {/* Badges */}
            <section
              aria-label={t("profile.badges.aria")}
              className="rounded-blob bg-gradient-to-br from-brand-500 to-brand-700 p-6 shadow-clay"
            >
              <p className="mb-4 text-lg font-extrabold text-white">{t("profile.badges.title")}</p>
              <div className="grid grid-cols-4 gap-3">
                {BADGES.map((b) => {
                  const Icon = BADGE_ICONS[b.id] ?? Star;
                  const earned = b.earned(stats, getActivity());
                  return (
                    <div
                      key={b.id}
                      className={`flex flex-col items-center gap-2 rounded-2xl p-4 text-center ${
                        earned ? "bg-white/20" : "bg-black/20 opacity-50"
                      }`}
                      aria-label={`${b.label}: ${
                        earned ? t("profile.badges.earned") : t("profile.badges.notEarned")
                      }`}
                    >
                      <Icon
                        className={`h-8 w-8 ${earned ? "text-sunny-300" : "text-white/90"}`}
                        aria-hidden="true"
                      />
                      <span className="text-xs font-extrabold leading-tight text-white">
                        {b.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Progress rows */}
            <section
              aria-label={t("profile.progress.aria")}
              className="flex flex-col gap-3"
            >
              <p className="font-extrabold text-ink">
                {t("profile.progress.title")} <span aria-hidden="true">🚀</span>
              </p>
              {PROGRESS_ROWS.map(
                ({ key, label, icon: Icon, className, unit }) => (
                  <div
                    key={key}
                    className={`flex items-center justify-between rounded-blob bg-gradient-to-r px-5 py-4 shadow-clay-soft ${className}`}
                  >
                    <div className="flex items-center gap-3">
                      <div className="rounded-2xl bg-white/30 p-2">
                        <Icon
                          className="h-5 w-5 text-white"
                          aria-hidden="true"
                        />
                      </div>
                      <p className="font-extrabold text-white">{label}</p>
                    </div>
                    <p className="text-right font-black text-white">
                      {stats[key]}
                      <span className="block text-utility font-bold uppercase tracking-wide text-white/90">
                        {unit}
                      </span>
                    </p>
                  </div>
                ),
              )}
            </section>
          </div>
        </div>

        {/* Accessibility settings */}
        <section
          aria-label={t("settings.aria")}
          className="mt-6 rounded-blob bg-white p-6 shadow-clay-soft"
        >
          <p className="mb-5 flex items-center gap-2 text-lg font-extrabold text-ink">
            <Settings2 className="h-5 w-5 text-brand-500" aria-hidden="true" />
            {t("settings.title")}
          </p>

          <div className="grid gap-6 sm:grid-cols-4">
            {/* Voice rate */}
            <div>
              <p className="mb-2 flex items-center gap-1.5 text-sm font-extrabold text-ink/70">
                <Volume2 className="h-4 w-4" aria-hidden="true" />
                {t("settings.rate.title")}
              </p>
              <div
                role="radiogroup"
                aria-label={t("settings.rate.title")}
                className="grid grid-cols-3 gap-2"
              >
                {RATE_OPTIONS.map((rate) => (
                  <button
                    key={rate}
                    type="button"
                    role="radio"
                    aria-checked={readingSettings.rate === rate}
                    onClick={() => updateRate(rate)}
                    className={`min-h-11 rounded-2xl px-3 py-2.5 text-sm font-extrabold transition focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 ${
                      readingSettings.rate === rate
                        ? "bg-brand-500 text-white shadow-clay-soft"
                        : "bg-brand-50 text-ink/60 hover:bg-brand-100"
                    }`}
                  >
                    {RATE_LABELS[rate]}
                  </button>
                ))}
              </div>
            </div>

            {/* Reduce motion */}
            <div>
              <p className="mb-2 text-sm font-extrabold text-ink/70">
                {t("settings.reduceMotion")}
              </p>
              <button
                type="button"
                role="switch"
                aria-checked={appSettings.reduceMotion}
                aria-label={t("settings.reduceMotion")}
                onClick={() =>
                  updateAppSettings({ reduceMotion: !appSettings.reduceMotion })
                }
                className={`relative h-8 w-14 rounded-full transition focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 ${
                  appSettings.reduceMotion ? "bg-brand-500" : "bg-brand-100"
                }`}
              >
                <span
                  className={`absolute top-1 h-6 w-6 rounded-full bg-white shadow-clay-soft transition-transform ${
                    appSettings.reduceMotion ? "translate-x-7" : "translate-x-1"
                  }`}
                />
              </button>
            </div>

            {/* Dark theme */}
            <div>
              <p className="mb-2 flex items-center gap-1.5 text-sm font-extrabold text-ink/70">
                <Moon className="h-4 w-4" aria-hidden="true" />
                {t("settings.darkTheme")}
              </p>
              <button
                type="button"
                role="switch"
                aria-checked={appSettings.darkTheme}
                aria-label={t("settings.darkTheme")}
                onClick={() =>
                  updateAppSettings({ darkTheme: !appSettings.darkTheme })
                }
                className={`relative h-9 w-16 rounded-full transition focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 ${
                  appSettings.darkTheme ? "bg-brand-500" : "bg-brand-100"
                }`}
              >
                <span
                  className={`absolute top-1 h-7 w-7 rounded-full bg-white shadow-clay-soft transition-transform ${
                    appSettings.darkTheme ? "translate-x-8" : "translate-x-1"
                  }`}
                />
              </button>
            </div>

            {/* App font size */}
            <div>
              <p className="mb-2 flex items-center gap-1.5 text-sm font-extrabold text-ink/70">
                <Type className="h-4 w-4" aria-hidden="true" />
                {t("settings.fontSize.title")}
              </p>
              <div
                role="radiogroup"
                aria-label={t("settings.fontSize.title")}
                className="grid grid-cols-3 gap-2"
              >
                {FONT_SIZE_OPTIONS.map((size) => (
                  <button
                    key={size}
                    type="button"
                    role="radio"
                    aria-checked={appSettings.appFontSize === size}
                    onClick={() => updateAppSettings({ appFontSize: size })}
                    className={`min-h-11 rounded-2xl px-3 py-2.5 text-sm font-extrabold transition focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 ${
                      appSettings.appFontSize === size
                        ? "bg-brand-500 text-white shadow-clay-soft"
                        : "bg-brand-50 text-ink/60 hover:bg-brand-100"
                    }`}
                  >
                    {FONT_SIZE_LABELS[size]}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </section>
      </div>
    </DesktopShell>
  );
}
